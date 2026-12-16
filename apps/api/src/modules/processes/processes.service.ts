import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProcessStatus, ProcessUpdateStatus } from '@cacia/database';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { JuditService } from '@/integrations/judit/judit.service';
import { janela, montarPaginacao } from '@/common/dto/paginacao.dto';
import {
  CAMPOS_DISPUTADOS_COM_A_JUDIT,
  type AtualizarProcessoDto,
  type CriarAndamentoDto,
  type CriarProcessoDto,
  type ListarProcessosDto,
} from './dto/process.dto';

const CAMPOS = {
  id: true,
  number: true,
  description: true,
  unit: true,
  type: true,
  status: true,
  updateStatus: true,
  customerId: true,
  instance: true,
  name: true,
  tribunal: true,
  tribunalAcronym: true,
  county: true,
  state: true,
  city: true,
  judge: true,
  phase: true,
  area: true,
  amount: true,
  currency: true,
  distributionDate: true,
  lastActivityAt: true,
  createdAt: true,
} as const;

/**
 * Alternativas de busca por texto.
 *
 * O número do processo só entra quando o termo tem dígitos — ver a mesma
 * regra em customers.service.ts. Sem isso, `contains: ''` casava com todos os
 * processos e a busca por texto virava uma listagem completa.
 */
function alternativasDeBusca(termo: string) {
  const digitos = termo.replace(/\D/g, '');

  return [
    { name: { contains: termo, mode: 'insensitive' as const } },
    { description: { contains: termo, mode: 'insensitive' as const } },
    ...(digitos ? [{ number: { contains: digitos } }] : []),
  ];
}

@Injectable()
export class ProcessesService {
  private readonly logger = new Logger(ProcessesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly judit: JuditService,
    private readonly config: ConfigService,
  ) {}

  async listar(officeId: string, dto: ListarProcessosDto) {
    const where = {
      officeId,
      deletedAt: null,
      ...(dto.status && { status: dto.status }),
      ...(dto.customerId && { customerId: dto.customerId }),
      ...(dto.search && { OR: alternativasDeBusca(dto.search) }),
    };

    const [data, total] = await Promise.all([
      this.prisma.process.findMany({
        where,
        select: {
          ...CAMPOS,
          customer: { select: { id: true, name: true } },
          _count: { select: { progresses: true, documents: true } },
        },
        orderBy: [{ lastActivityAt: 'desc' }, { createdAt: 'desc' }],
        ...janela(dto),
      }),
      this.prisma.process.count({ where }),
    ]);

    return montarPaginacao(data, total, dto);
  }

  async detalhar(officeId: string, id: string) {
    const processo = await this.prisma.process.findFirst({
      where: { id, officeId, deletedAt: null },
      select: {
        ...CAMPOS,
        // Vindos da Judit, em formato variável
        courts: true,
        classifications: true,
        subjects: true,
        parties: true,
        juditStatus: true,
        freeJustice: true,
        secrecyLevel: true,
        justiceDescription: true,
        // Capa do processo (PJe), preenchida à mão
        judicialClass: true,
        mainSubject: true,
        jurisdiction: true,
        judgingBody: true,
        filedAt: true,
        taxAmount: true,
        digitalCourt: true,
        injunction: true,
        priority: true,
        judicialPosition: true,
        competence: true,
        manualFields: true,
        // E-mail e telefone: a aba de informações do processo os exibe
        customer: {
          select: {
            id: true,
            name: true,
            document: true,
            email: true,
            remotejid: true,
          },
        },
      },
    });

    if (!processo) throw new NotFoundException('Processo não encontrado');

    return processo;
  }

  async criar(officeId: string, dto: CriarProcessoDto) {
    const numero = dto.number.replace(/\D/g, '');

    const cliente = await this.prisma.customer.findFirst({
      where: { id: dto.customerId, officeId, deletedAt: null },
      select: { id: true },
    });

    if (!cliente) throw new NotFoundException('Cliente não encontrado');

    const duplicado = await this.prisma.process.findFirst({
      where: { officeId, number: numero, deletedAt: null },
      select: { id: true },
    });

    if (duplicado) {
      throw new ConflictException(
        'Este processo já está cadastrado neste escritório',
      );
    }

    const processo = await this.prisma.process.create({
      data: {
        officeId,
        customerId: dto.customerId,
        number: numero,
        description: dto.description,
        unit: dto.unit,
        type: dto.type,
      },
      select: CAMPOS,
    });

    await this.ativarAcompanhamento(officeId, processo.id, numero);

    return processo;
  }

  /**
   * Registra consulta e MONITORAMENTO CONTÍNUO na Judit.
   *
   * O sistema anterior chamava apenas a consulta pontual, no cadastro, e nunca
   * mais. Movimentações posteriores não chegavam: o produto virava um cadastro
   * de processos, quando deveria ser um acompanhamento.
   *
   * Falhar aqui não desfaz o cadastro — o processo existe e pode ser
   * acompanhado depois. Fica em ERROR, aparece em GET /processes/unmonitored
   * e a varredura do worker tenta de novo.
   *
   * Pública porque essa nova tentativa vem de fora: do processador de fila,
   * sem requisição HTTP por trás.
   */
  async ativarAcompanhamento(
    officeId: string,
    processId: string,
    numero: string,
  ): Promise<void> {
    if (!this.judit.estaConfigurado()) {
      this.logger.warn('Judit não configurada — processo sem acompanhamento');
      return;
    }

    const callback = this.urlDoCallbackJudit();

    // Consulta e monitoramento são independentes: a falha de um não pode
    // descartar o outro. Antes, com Promise.all, o 404 do monitoramento
    // jogava fora o request_id da consulta, e a resposta dela chegava ao
    // webhook "sem processo correspondente".
    const [consulta, monitoramento] = await Promise.allSettled([
      this.judit.consultar(numero, callback),
      this.judit.monitorar(numero, callback),
    ]);

    for (const [nome, r] of [
      ['consulta', consulta],
      ['monitoramento', monitoramento],
    ] as const) {
      if (r.status === 'rejected') {
        this.logger.error(
          `Falha na ${nome} da Judit para o processo ${numero}: ${
            r.reason instanceof Error ? r.reason.message : 'erro'
          }`,
        );
      }
    }

    const algumOk =
      consulta.status === 'fulfilled' || monitoramento.status === 'fulfilled';

    await this.prisma.process.update({
      where: { id: processId },
      data: {
        ...(consulta.status === 'fulfilled' && {
          requestId: consulta.value.request_id,
          juditQueriedAt: new Date(),
        }),
        ...(monitoramento.status === 'fulfilled' && {
          juditTrackingId: monitoramento.value.tracking_id,
        }),
        updateStatus: algumOk
          ? ProcessUpdateStatus.PROCESSING
          : ProcessUpdateStatus.ERROR,
      },
    });
  }

  /** A Judit não envia cabeçalhos próprios: o token do webhook vai na URL. */
  private urlDoCallbackJudit(): string {
    return `${this.config.getOrThrow<string>('APP_WEBHOOK_URL')}/webhooks/judit?token=${encodeURIComponent(
      this.config.getOrThrow<string>('CACIA_TOOL_API_KEY'),
    )}`;
  }

  /**
   * Pede de novo à Judit os dados do processo.
   *
   * Serve aos processos cujos dados nunca chegaram — o webhook antigo
   * descartava todo evento — e a quem quer a ficha atualizada agora, sem
   * esperar a próxima movimentação. Sem monitoramento ativo, registra também
   * o monitoramento.
   */
  async reconsultar(officeId: string, id: string) {
    const processo = await this.prisma.process.findFirst({
      where: { id, officeId, deletedAt: null },
      select: { id: true, number: true, juditTrackingId: true },
    });

    if (!processo) throw new NotFoundException('Processo não encontrado');

    if (!processo.juditTrackingId) {
      await this.ativarAcompanhamento(officeId, processo.id, processo.number);
      return { updateStatus: await this.statusDeAtualizacao(processo.id) };
    }

    // Sem o token a Judit recebia 403 e a resposta da reconsulta se perdia.
    const callback = this.urlDoCallbackJudit();
    const consulta = await this.judit.consultar(processo.number, callback);

    await this.prisma.process.update({
      where: { id: processo.id },
      data: {
        requestId: consulta.request_id,
        juditQueriedAt: new Date(),
        updateStatus: ProcessUpdateStatus.PROCESSING,
      },
    });

    return { updateStatus: ProcessUpdateStatus.PROCESSING };
  }

  /**
   * Consulta avulsa agendada pela varredura periódica.
   *
   * Diferente do botão: não mexe em `updateStatus`. A ficha não deve mostrar
   * "Consultando tribunal…" a cada poucas horas, e uma resposta sem processo
   * (`application_info`) deixaria o status preso em PROCESSING.
   */
  async consultarAgendado(officeId: string, processId: string) {
    const processo = await this.prisma.process.findFirst({
      where: { id: processId, officeId, deletedAt: null },
      select: { id: true, number: true },
    });

    if (!processo) return;

    const consulta = await this.judit.consultar(
      processo.number,
      this.urlDoCallbackJudit(),
    );

    await this.prisma.process.update({
      where: { id: processo.id },
      data: { requestId: consulta.request_id, juditQueriedAt: new Date() },
    });
  }

  /**
   * Processos cuja consulta periódica venceu, de todos os escritórios.
   *
   * O intervalo é do escritório (`settings.process_refresh_hours`; sem linha
   * de configuração vale o padrão de 6 h). Só processos ativos e já
   * monitorados: os sem monitoramento são da varredura de retomada.
   *
   * A folga de 15 min evita que um intervalo de 6 h vire 6 h 30 só porque a
   * varredura roda de meia em meia hora.
   */
  async listarParaConsultaPeriodica(agora = new Date(), limite = 500) {
    const FOLGA_MS = 15 * 60 * 1000;
    const PADRAO = 6;

    const configuracoes = await this.prisma.setting.findMany({
      where: { processRefreshHours: { gt: 0 } },
      select: { processRefreshHours: true },
      distinct: ['processRefreshHours'],
    });
    const intervalos = new Set(configuracoes.map((c) => c.processRefreshHours));
    intervalos.add(PADRAO);

    const vencidos: { id: string; officeId: string; number: string }[] = [];

    for (const horas of intervalos) {
      const limiteData = new Date(
        agora.getTime() - horas * 60 * 60 * 1000 + FOLGA_MS,
      );

      const doEscritorio =
        horas === PADRAO
          ? {
              OR: [
                { setting: { is: { processRefreshHours: horas } } },
                { setting: { is: null } },
              ],
            }
          : { setting: { is: { processRefreshHours: horas } } };

      const lote = await this.prisma.process.findMany({
        where: {
          deletedAt: null,
          status: ProcessStatus.ACTIVE,
          juditTrackingId: { not: null },
          OR: [{ juditQueriedAt: null }, { juditQueriedAt: { lt: limiteData } }],
          office: { deletedAt: null, ...doEscritorio },
        },
        select: { id: true, officeId: true, number: true },
        orderBy: { juditQueriedAt: { sort: 'asc', nulls: 'first' } },
        take: limite - vencidos.length,
      });

      vencidos.push(...lote);
      if (vencidos.length >= limite) break;
    }

    return vencidos;
  }

  private async statusDeAtualizacao(id: string) {
    const atual = await this.prisma.process.findUnique({
      where: { id },
      select: { updateStatus: true },
    });
    return atual?.updateStatus;
  }

  /**
   * Processos sem acompanhamento, de todos os escritórios.
   *
   * Sem escopo de tenant de propósito: quem chama é a varredura do worker, que
   * não roda no contexto de uma requisição. O `officeId` de cada um viaja no
   * job e volta a limitar tudo dali em diante.
   *
   * Só os que já falharam: um processo recém-cadastrado ainda está em
   * PROCESSING e não deve ser tentado de novo por cima.
   */
  listarParaRetomarAcompanhamento(limite = 50) {
    return this.prisma.process.findMany({
      where: {
        deletedAt: null,
        juditTrackingId: null,
        updateStatus: ProcessUpdateStatus.ERROR,
      },
      select: { id: true, officeId: true, number: true },
      orderBy: { updatedAt: 'asc' },
      take: limite,
    });
  }

  listarSemAcompanhamento(officeId: string) {
    return this.prisma.process.findMany({
      where: { officeId, deletedAt: null, juditTrackingId: null },
      select: {
        id: true,
        number: true,
        updateStatus: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async atualizar(officeId: string, id: string, dto: AtualizarProcessoDto) {
    const atual = await this.prisma.process.findFirst({
      where: { id, officeId, deletedAt: null },
      select: { manualFields: true },
    });

    if (!atual) throw new NotFoundException('Processo não encontrado');

    const { filedAt, ...resto } = dto;

    // Editado à mão passa a valer mais que a próxima resposta da Judit
    const editados = CAMPOS_DISPUTADOS_COM_A_JUDIT.filter(
      (campo) => dto[campo] !== undefined,
    );
    const manualFields = [...new Set([...atual.manualFields, ...editados])];

    return this.prisma.process.update({
      where: { id },
      data: {
        ...resto,
        ...(filedAt !== undefined && {
          filedAt: filedAt ? new Date(filedAt) : null,
        }),
        ...(editados.length > 0 && { manualFields }),
      },
      select: CAMPOS,
    });
  }

  /**
   * Exclusão lógica, com o monitoramento encerrado na Judit.
   *
   * Sem encerrar, o escritório continuaria pagando o acompanhamento de um
   * processo que excluiu — e os webhooks seguiriam chegando para um registro
   * que ninguém vê mais.
   */
  async remover(officeId: string, id: string): Promise<void> {
    const processo = await this.prisma.process.findFirst({
      where: { id, officeId, deletedAt: null },
      select: { juditTrackingId: true },
    });

    if (!processo) throw new NotFoundException('Processo não encontrado');

    await this.prisma.process.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    if (!processo.juditTrackingId) return;

    // Depois da exclusão e sem propagar: o processo já saiu da vista do
    // usuário, e uma indisponibilidade da Judit não pode desfazer isso.
    await this.judit
      .pararMonitoramento(processo.juditTrackingId)
      .catch((erro: Error) => {
        this.logger.warn(
          `Processo ${id} excluído, mas o monitoramento ${processo.juditTrackingId} segue ativo na Judit: ${erro.message}`,
        );
      });
  }

  /**
   * Lança um andamento à mão.
   *
   * O `stepId` fica vazio: ele identifica o andamento na Judit e serve para
   * não gravar o mesmo duas vezes. Um lançamento manual não tem esse par, e
   * a constraint `@@unique([processId, stepId])` só admite UM registro com
   * string vazia por processo — por isso o id é gerado aqui.
   */
  async criarAndamento(
    officeId: string,
    processId: string,
    dto: CriarAndamentoDto,
  ) {
    await this.garantirQueExiste(officeId, processId);

    const andamento = await this.prisma.progress.create({
      data: {
        officeId,
        processId,
        title: dto.title ?? dto.description.slice(0, 120),
        description: dto.description,
        releaseAt: dto.releaseAt ? new Date(dto.releaseAt) : new Date(),
        stepId: `manual:${randomUUID()}`,
      },
      select: {
        id: true,
        title: true,
        description: true,
        releaseAt: true,
        createdAt: true,
      },
    });

    await this.prisma.process.update({
      where: { id: processId },
      data: { lastActivityAt: new Date() },
    });

    return andamento;
  }

  /** Andamentos do processo, do mais recente para o mais antigo. */
  async listarAndamentos(
    officeId: string,
    processId: string,
    dto: { page: number; limit: number },
  ) {
    await this.garantirQueExiste(officeId, processId);

    const where = { officeId, processId, deletedAt: null };

    const [data, total] = await Promise.all([
      this.prisma.progress.findMany({
        where,
        select: {
          id: true,
          title: true,
          description: true,
          releaseAt: true,
          createdAt: true,
        },
        orderBy: [{ releaseAt: 'desc' }, { createdAt: 'desc' }],
        ...janela(dto),
      }),
      this.prisma.progress.count({ where }),
    ]);

    return montarPaginacao(data, total, dto);
  }

  private async garantirQueExiste(officeId: string, id: string): Promise<void> {
    const existe = await this.prisma.process.findFirst({
      where: { id, officeId, deletedAt: null },
      select: { id: true },
    });

    if (!existe) throw new NotFoundException('Processo não encontrado');
  }
}
