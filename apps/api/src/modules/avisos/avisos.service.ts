import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  ConnectionStatus,
  MessageSender,
  MessageStatus,
  MessageType,
} from '@cacia/database';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { ChatsService } from '@/modules/chats/chats.service';
import {
  normalizarRemotejid,
  remotejidValido,
} from '@/modules/leads/remotejid';
import { FILA, type JobEnvioWhatsapp } from '@/worker/filas/filas';
import { PADRAO_DOS_AVISOS, type ChaveDeAviso } from './chaves';

const OPCOES_DO_JOB = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 5000 },
  removeOnComplete: true,
};

/**
 * Avisos por WhatsApp: para a equipe do escritório e para o lead/cliente.
 *
 * É o único lugar que lê as chaves de notificação (model Setting). Quem
 * dispara um aviso diz QUAL chave o governa e o texto; daqui para frente é
 * com este serviço: chave ligada, destinatário com número, conexão de pé.
 *
 * Nunca lança. Um aviso é consequência do que aconteceu, não parte dele: o
 * lead criado, o compromisso salvo, o andamento gravado não podem ser
 * desfeitos porque o WhatsApp estava desconectado. Devolve se o aviso foi
 * para a fila, para quem precisar saber (o lembrete precisa).
 */
@Injectable()
export class AvisosService {
  private readonly logger = new Logger(AvisosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly chats: ChatsService,
    @InjectQueue(FILA.ENVIO_WHATSAPP)
    private readonly envio: Queue<JobEnvioWhatsapp>,
  ) {}

  /** A chave está ligada para este escritório? */
  async ligado(officeId: string, chave: ChaveDeAviso): Promise<boolean> {
    const configuracao = await this.prisma.setting.findUnique({
      where: { officeId },
      select: { [chave]: true },
    });

    const valor = (configuracao as Record<string, unknown> | null)?.[chave];

    return typeof valor === 'boolean' ? valor : PADRAO_DOS_AVISOS[chave];
  }

  /**
   * Aviso para a equipe.
   *
   * O destinatário é `userId` quando informado (o lembrete vai para quem criou
   * o compromisso), e o dono do escritório nos demais casos. `autorId` evita
   * avisar a pessoa do que ela mesma acabou de fazer.
   */
  async avisarEquipe(params: {
    officeId: string;
    chave: ChaveDeAviso;
    texto: string;
    userId?: string;
    autorId?: string;
  }): Promise<boolean> {
    try {
      if (!(await this.ligado(params.officeId, params.chave))) return false;

      const userId =
        params.userId ?? (await this.donoDoEscritorio(params.officeId));
      if (!userId) return false;

      if (params.autorId && params.autorId === userId) return false;

      const usuario = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { phone: true },
      });

      if (!usuario?.phone || !remotejidValido(usuario.phone)) {
        this.logger.warn(
          `Aviso ${params.chave} não enviado: usuário ${userId} sem telefone`,
        );
        return false;
      }

      const conexao = await this.conexao(params.officeId);
      if (!conexao) return false;

      await this.envio.add(
        'enviar',
        {
          officeId: params.officeId,
          connectionId: conexao.id,
          para: normalizarRemotejid(usuario.phone),
          tipo: MessageType.TEXT,
          texto: params.texto,
        },
        OPCOES_DO_JOB,
      );

      return true;
    } catch (erro) {
      this.falhou(params.chave, erro);
      return false;
    }
  }

  /**
   * Aviso para o lead ou cliente.
   *
   * Entra na conversa como mensagem do assistente ANTES de sair. Duas razões:
   * a equipe vê na tela o que o contato recebeu, e o eco que o WhatsApp
   * devolve é reconhecido como nosso. Sem a linha gravada, o webhook tomava o
   * eco por alguém da equipe respondendo pelo celular e tirava a conversa da
   * IA — o contato que respondesse ao lembrete ficava sem resposta.
   */
  async avisarContato(params: {
    officeId: string;
    chave: ChaveDeAviso;
    texto: string;
    leadId?: string | null;
    customerId?: string | null;
  }): Promise<boolean> {
    try {
      if (!params.leadId && !params.customerId) return false;
      if (!(await this.ligado(params.officeId, params.chave))) return false;

      const contato = await this.contato(params);
      if (!contato?.remotejid) return false;

      const conexao = await this.conexao(params.officeId);
      if (!conexao) return false;

      const chat = await this.chats.encontrarOuCriar({
        officeId: params.officeId,
        leadId: contato.leadId,
        customerId: contato.customerId,
        nomeContato: contato.nome,
      });

      const mensagem = await this.chats.registrarMensagem({
        officeId: params.officeId,
        chatId: chat.id,
        leadId: contato.leadId,
        customerId: contato.customerId,
        remetente: MessageSender.AGENT,
        tipo: MessageType.TEXT,
        texto: params.texto,
        status: MessageStatus.PENDING,
      });

      try {
        await this.envio.add(
          'enviar',
          {
            officeId: params.officeId,
            connectionId: conexao.id,
            para: contato.remotejid,
            tipo: MessageType.TEXT,
            texto: params.texto,
            chatId: chat.id,
            messageId: mensagem.id,
          },
          OPCOES_DO_JOB,
        );
      } catch (erro) {
        await this.prisma.message.update({
          where: { id: mensagem.id },
          data: { status: MessageStatus.FAILED },
        });
        throw erro;
      }

      return true;
    } catch (erro) {
      this.falhou(params.chave, erro);
      return false;
    }
  }

  private async donoDoEscritorio(officeId: string): Promise<string | null> {
    const escritorio = await this.prisma.office.findUnique({
      where: { id: officeId },
      select: { ownerId: true },
    });

    return escritorio?.ownerId ?? null;
  }

  /** Cliente tem prioridade, como no webhook: é o cadastro mais completo. */
  private async contato(params: {
    officeId: string;
    leadId?: string | null;
    customerId?: string | null;
  }): Promise<{
    remotejid: string;
    nome: string;
    leadId?: string;
    customerId?: string;
  } | null> {
    if (params.customerId) {
      const cliente = await this.prisma.customer.findFirst({
        where: {
          id: params.customerId,
          officeId: params.officeId,
          deletedAt: null,
        },
        select: { id: true, name: true, remotejid: true },
      });

      if (cliente) {
        return {
          remotejid: cliente.remotejid,
          nome: cliente.name,
          customerId: cliente.id,
        };
      }
    }

    if (params.leadId) {
      const lead = await this.prisma.lead.findFirst({
        where: { id: params.leadId, officeId: params.officeId, deletedAt: null },
        select: { id: true, name: true, remotejid: true },
      });

      if (lead) {
        return { remotejid: lead.remotejid, nome: lead.name, leadId: lead.id };
      }
    }

    return null;
  }

  /** A mesma escolha da resposta manual (ChatsService.conexaoParaEnvio). */
  private async conexao(officeId: string): Promise<{ id: string } | null> {
    const conexao = await this.prisma.connection.findFirst({
      where: { officeId, deletedAt: null, status: ConnectionStatus.CONNECTED },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });

    if (!conexao) {
      this.logger.warn(
        `Aviso não enviado: escritório ${officeId} sem WhatsApp conectado`,
      );
    }

    return conexao;
  }

  private falhou(chave: ChaveDeAviso, erro: unknown): void {
    this.logger.error(
      `Falha ao enviar o aviso ${chave}: ${
        erro instanceof Error ? erro.message : 'erro'
      }`,
    );
  }
}
