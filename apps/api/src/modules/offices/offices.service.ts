import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@cacia/database';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { PromptService } from '@/ai/agente/prompt.service';
import { prepararEscritorio } from './preparar-escritorio';
import type { CriarEscritorioDto } from './dto/criar-escritorio.dto';
import type { AtualizarEscritorioDto } from './dto/atualizar-escritorio.dto';
import type { AdicionarMembroDto } from './dto/adicionar-membro.dto';
import type { AlterarPapelDto } from './dto/alterar-papel.dto';

const CAMPOS_PUBLICOS = {
  id: true,
  name: true,
  description: true,
  document: true,
  legalName: true,
  tradeName: true,
  remotejid: true,
  oabNumber: true,
  oabUf: true,
  status: true,
  onboarding: true,
  createdAt: true,
  addresses: {
    select: {
      id: true,
      cep: true,
      street: true,
      number: true,
      complement: true,
      neighborhood: true,
      city: true,
      state: true,
    },
  },
} as const;

@Injectable()
export class OfficesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prompt: PromptService,
  ) {}

  /** Escritórios de que o usuário é membro. */
  async listarDoUsuario(userId: string) {
    const vinculos = await this.prisma.officeMember.findMany({
      where: { userId, office: { deletedAt: null } },
      select: { role: true, office: { select: CAMPOS_PUBLICOS } },
      orderBy: { createdAt: 'asc' },
    });

    return vinculos.map((v) => ({ ...v.office, role: v.role }));
  }

  /**
   * Cria o escritório e o vínculo do dono na mesma transação.
   *
   * Sem transação, uma falha entre as duas escritas deixaria um escritório
   * sem nenhum membro — inacessível até para quem o criou, já que o
   * TenantGuard valida o acesso por office_members.
   */
  async criar(userId: string, dto: CriarEscritorioDto) {
    const duplicado = await this.prisma.office.findFirst({
      where: {
        document: dto.document,
        oabNumber: dto.oabNumber,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (duplicado) {
      throw new ConflictException(
        'Já existe um escritório com este documento e número de OAB',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const escritorio = await tx.office.create({
        data: {
          ownerId: userId,
          name: dto.name,
          description: dto.description,
          document: dto.document,
          legalName: dto.legalName,
          tradeName: dto.tradeName,
          oabNumber: dto.oabNumber,
          oabUf: dto.oabUf,
          remotejid: dto.remotejid,
          ...(dto.addresses?.length && {
            addresses: { create: dto.addresses },
          }),
        },
        select: CAMPOS_PUBLICOS,
      });

      await tx.officeMember.create({
        data: { userId, officeId: escritorio.id, role: Role.ADMIN },
      });

      await prepararEscritorio(tx, escritorio.id);

      return { ...escritorio, role: Role.ADMIN };
    });
  }

  async detalhar(officeId: string) {
    const escritorio = await this.prisma.office.findFirst({
      where: { id: officeId, deletedAt: null },
      select: { ...CAMPOS_PUBLICOS, addresses: true },
    });

    if (!escritorio) throw new NotFoundException('Escritório não encontrado');

    return escritorio;
  }

  async atualizar(officeId: string, dto: AtualizarEscritorioDto) {
    const { addresses, ...dadosDoEscritorio } = dto;

    const escritorio = await this.prisma.$transaction(async (tx) => {
      if (addresses) {
        // Substituição total: a tela envia o endereço inteiro, e um merge
        // parcial deixaria o bairro antigo junto da rua nova.
        await tx.officeAddress.deleteMany({ where: { officeId } });

        if (addresses.length > 0) {
          await tx.officeAddress.createMany({
            data: addresses.map((endereco) => ({ ...endereco, officeId })),
          });
        }
      }

      return tx.office.update({
        where: { id: officeId },
        data: dadosDoEscritorio,
        select: CAMPOS_PUBLICOS,
      });
    });

    // O nome do escritório abre o prompt do agente. Sem invalidar, ele
    // continuaria se apresentando pelo nome antigo por até 15 minutos.
    await this.prompt.invalidar(officeId);

    return escritorio;
  }

  async listarMembros(officeId: string) {
    const [escritorio, membros] = await Promise.all([
      this.prisma.office.findUnique({
        where: { id: officeId },
        select: { ownerId: true },
      }),
      this.prisma.officeMember.findMany({
        where: { officeId, user: { deletedAt: null } },
        select: {
          role: true,
          createdAt: true,
          user: {
            select: { id: true, name: true, email: true, avatar: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return membros.map((m) => ({
      ...m.user,
      role: m.role,
      memberSince: m.createdAt,
      // A tela precisa saber: o dono não pode ser removido nem rebaixado
      isOwner: m.user.id === escritorio?.ownerId,
    }));
  }

  /**
   * Troca o papel de um membro.
   *
   * Duas travas, as mesmas da remoção: o dono é sempre administrador, e o
   * escritório nunca fica sem administrador — senão ninguém conseguiria
   * mais gerir a equipe nem o treinamento da IA.
   *
   * O papel é lido do banco a cada requisição (TenantGuard), então a mudança
   * vale na próxima chamada da pessoa, sem novo login.
   */
  async alterarPapel(officeId: string, userId: string, dto: AlterarPapelDto) {
    const [escritorio, vinculo] = await Promise.all([
      this.prisma.office.findUniqueOrThrow({
        where: { id: officeId },
        select: { ownerId: true },
      }),
      this.prisma.officeMember.findUnique({
        where: { userId_officeId: { userId, officeId } },
        select: { id: true, role: true },
      }),
    ]);

    if (!vinculo) {
      throw new NotFoundException('Este usuário não é membro do escritório');
    }

    if (vinculo.role === dto.role) return { userId, role: dto.role };

    if (escritorio.ownerId === userId && dto.role !== Role.ADMIN) {
      throw new BadRequestException(
        'O dono do escritório é sempre administrador',
      );
    }

    if (vinculo.role === Role.ADMIN) {
      const administradores = await this.prisma.officeMember.count({
        where: { officeId, role: Role.ADMIN },
      });

      if (administradores <= 1) {
        throw new BadRequestException(
          'O escritório precisa de ao menos um administrador',
        );
      }
    }

    await this.prisma.officeMember.update({
      where: { id: vinculo.id },
      data: { role: dto.role },
    });

    return { userId, role: dto.role };
  }

  async adicionarMembro(officeId: string, dto: AdicionarMembroDto) {
    const usuario = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
      select: { id: true, name: true, email: true, avatar: true },
    });

    if (!usuario) {
      throw new NotFoundException('Não há usuário cadastrado com este e-mail');
    }

    const jaEhMembro = await this.prisma.officeMember.findUnique({
      where: { userId_officeId: { userId: usuario.id, officeId } },
      select: { userId: true },
    });

    if (jaEhMembro) {
      throw new ConflictException('Este usuário já é membro do escritório');
    }

    await this.prisma.officeMember.create({
      data: { userId: usuario.id, officeId, role: dto.role },
    });

    return { ...usuario, role: dto.role };
  }

  /**
   * Remove um membro.
   *
   * O dono não pode ser removido: ele responde pelo escritório no gateway de
   * pagamento, e sem membros o escritório fica inacessível.
   */
  async removerMembro(officeId: string, userId: string): Promise<void> {
    const escritorio = await this.prisma.office.findUniqueOrThrow({
      where: { id: officeId },
      select: { ownerId: true },
    });

    if (escritorio.ownerId === userId) {
      throw new BadRequestException(
        'O dono do escritório não pode ser removido',
      );
    }

    const vinculo = await this.prisma.officeMember.findUnique({
      where: { userId_officeId: { userId, officeId } },
      select: { id: true },
    });

    if (!vinculo) {
      throw new NotFoundException('Este usuário não é membro do escritório');
    }

    await this.prisma.officeMember.delete({ where: { id: vinculo.id } });
  }
}
