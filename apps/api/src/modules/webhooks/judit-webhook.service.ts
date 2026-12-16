import { Injectable, Logger } from '@nestjs/common';
import {
  NotificationType,
  ProcessUpdateStatus,
  type Prisma,
} from '@cacia/database';
import { AvisosService } from '@/modules/avisos/avisos.service';
import { paraContato, paraEquipe } from '@/modules/avisos/textos';
import { PrismaService } from '@/infra/prisma/prisma.service';

export interface AndamentoJudit {
  step_id: string;
  step_date?: string;
  content?: string;
}

export interface ParteJudit {
  name?: string;
  side?: string;
  person_type?: string;
  main_document?: string;
  lawyers?: { name?: string }[];
}

export interface DadosProcessoJudit {
  code?: string;
  name?: string;
  instance?: number;
  status?: string;
  phase?: string;
  area?: string;
  justice?: string;
  tribunal?: string;
  tribunal_acronym?: string;
  county?: string;
  state?: string;
  city?: string;
  judge?: string;
  distribution_date?: string;
  amount?: number;
  currency?: string;
  free_justice?: boolean;
  secrecy_level?: number;
  justice_description?: string;
  situation?: string;
  courts?: unknown;
  classifications?: unknown;
  subjects?: unknown;
  parties?: ParteJudit[];
  /** Nome usado pelo sistema anterior; a Judit atual manda `parties`. */
  partie?: ParteJudit[];
  steps?: AndamentoJudit[];
  last_step?: AndamentoJudit;
}

/**
 * Corpo que a Judit envia ao callback.
 *
 * Os dados vêm DENTRO de `payload` — `reference_type` diz se a origem é uma
 * consulta (`request`) ou o monitoramento (`tracking`), e `reference_id` é o
 * id correspondente. A versão anterior deste serviço lia `request_id` e
 * `response_data` na raiz do corpo: nenhum evento real casava com processo
 * algum, e a ficha ficava só com número e status.
 *
 * Os campos da raiz continuam aceitos (formato plano) por compatibilidade.
 */
export interface EventoJudit {
  event_type?: string;
  reference_type?: 'request' | 'tracking' | string;
  reference_id?: string;
  payload?: {
    request_id?: string;
    origin?: string;
    origin_id?: string;
    /** `lawsuit` traz dados; `application_info`/`application_error` não. */
    response_type?: string;
    response_data?: DadosProcessoJudit;
  };
  // Formato plano
  request_id?: string;
  tracking_id?: string;
  response_type?: string;
  response_data?: DadosProcessoJudit;
}

/**
 * Quanto tempo depois do primeiro andamento as partes da carga inicial ainda
 * podem chegar. O custo: andamento realmente novo nessa primeira hora vai só
 * para o sino, sem WhatsApp.
 */
const JANELA_DA_CARGA_INICIAL_MS = 60 * 60 * 1000;

interface EventoNormalizado {
  trackingId?: string;
  requestId?: string;
  responseType?: string;
  dados?: DadosProcessoJudit;
}

function normalizar(evento: EventoJudit): EventoNormalizado {
  const payload = evento.payload;

  if (!payload) {
    return {
      trackingId: evento.tracking_id,
      requestId: evento.request_id,
      responseType: evento.response_type,
      dados: evento.response_data,
    };
  }

  const ehMonitoramento =
    evento.reference_type === 'tracking' || payload.origin === 'tracking';

  return {
    trackingId: ehMonitoramento
      ? (evento.reference_id ?? payload.origin_id)
      : undefined,
    requestId:
      payload.request_id ??
      (evento.reference_type === 'request' ? evento.reference_id : undefined),
    responseType: payload.response_type,
    dados: payload.response_data,
  };
}

/**
 * Recebe as atualizações da Judit.
 *
 * Chega por dois caminhos: a consulta pontual do cadastro (`request_id`) e o
 * monitoramento contínuo (`tracking_id`). O segundo é a novidade — antes só
 * existia o primeiro, e movimentações posteriores nunca chegavam.
 */
@Injectable()
export class JuditWebhookService {
  private readonly logger = new Logger(JuditWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
  ) {}

  async processar(evento: EventoJudit): Promise<void> {
    try {
      const normalizado = normalizar(evento);

      // Aviso de conclusão, erro ou pausa do monitoramento: não há processo
      // para atualizar.
      if (normalizado.responseType && normalizado.responseType !== 'lawsuit') {
        if (normalizado.responseType === 'application_error') {
          this.logger.warn(
            `Judit devolveu erro para ${
              normalizado.trackingId ?? normalizado.requestId
            }: ${JSON.stringify(normalizado.dados)}`,
          );
        }
        return;
      }

      const processo = await this.localizarProcesso(normalizado);

      if (!processo) {
        this.logger.warn(
          `Evento da Judit sem processo correspondente: ${
            normalizado.trackingId ??
            normalizado.requestId ??
            'sem identificador'
          }`,
        );
        return;
      }

      const dados = normalizado.dados;
      if (!dados) return;

      // A consulta devolve um resultado por instância. A ficha mostra a
      // instância mais baixa conhecida (onde a causa foi distribuída); a
      // resposta de um recurso não deve sobrescrevê-la.
      const instanciaSuperior =
        processo.instance != null &&
        dados.instance != null &&
        dados.instance > processo.instance;

      if (!instanciaSuperior) {
        await this.atualizarProcesso(
          processo.id,
          processo.officeId,
          dados,
          processo.manualFields ?? [],
        );
      }
      await this.registrarAndamentos(
        processo.id,
        processo.officeId,
        dados.steps ?? [],
      );
    } catch (erro) {
      // Não propaga: a Judit reenviaria e duplicaria os andamentos.
      this.logger.error(
        `Falha ao processar evento da Judit: ${
          erro instanceof Error ? erro.message : 'erro'
        }`,
      );
    }
  }

  private localizarProcesso(evento: EventoNormalizado) {
    // O tracking_id tem prioridade: é o vínculo permanente. O request_id
    // pertence a uma consulta específica e pode se repetir entre processos
    // se a Judit reaproveitar identificadores.
    const where = evento.trackingId
      ? { juditTrackingId: evento.trackingId }
      : evento.requestId
        ? { requestId: evento.requestId }
        : null;

    if (!where) return Promise.resolve(null);

    return this.prisma.process.findFirst({
      where: { ...where, deletedAt: null },
      select: {
        id: true,
        officeId: true,
        number: true,
        customerId: true,
        instance: true,
        manualFields: true,
      },
    });
  }

  private async atualizarProcesso(
    processId: string,
    officeId: string,
    dados: DadosProcessoJudit,
    corrigidosAMao: string[] = [],
  ): Promise<void> {
    const data: Prisma.ProcessUpdateManyMutationInput = {
      name: dados.name,
      instance: dados.instance,
      phase: dados.phase,
      area: dados.area,
      justice: dados.justice,
      tribunal: dados.tribunal,
      tribunalAcronym: dados.tribunal_acronym,
      county: dados.county,
      state: dados.state,
      city: dados.city,
      judge: dados.judge,
      distributionDate: dados.distribution_date,
      currency: dados.currency,
      freeJustice: dados.free_justice,
      secrecyLevel: dados.secrecy_level,
      justiceDescription: dados.justice_description,
      ...(dados.amount !== undefined && { amount: dados.amount }),
      // O status vem como string livre da Judit. Guardamos o valor original
      // em vez de tentar encaixá-lo no enum canônico e falhar.
      juditStatus: dados.status,
      courts: dados.courts as Prisma.InputJsonValue,
      classifications: dados.classifications as Prisma.InputJsonValue,
      subjects: dados.subjects as Prisma.InputJsonValue,
      parties: (dados.parties ?? dados.partie) as
        Prisma.InputJsonValue | undefined,
      updateStatus: ProcessUpdateStatus.DONE,
      lastActivityAt: new Date(),
    };

    // O que o advogado corrigiu à mão não é sobrescrito pela Judit
    for (const campo of corrigidosAMao) {
      delete (data as Record<string, unknown>)[campo];
    }

    await this.prisma.process.updateMany({
      where: { id: processId, officeId },
      data,
    });
  }

  /**
   * Grava os andamentos novos.
   *
   * A deduplicação é do banco: `@@unique([processId, stepId])`. O sistema
   * anterior comparava em memória, o que deixava passar duplicata sempre que
   * dois eventos chegassem ao mesmo tempo.
   */
  private async registrarAndamentos(
    processId: string,
    officeId: string,
    andamentos: AndamentoJudit[],
  ): Promise<void> {
    const validos = andamentos.filter(
      (a) => a.step_id && a.content && a.content.trim() !== '',
    );

    if (validos.length === 0) return;

    // Carga inicial do histórico não é novidade: avisar o cliente de "nova
    // movimentação" por andamentos de anos atrás seria alarme falso.
    //
    // A Judit entrega essa carga em várias partes (uma por instância), quase
    // ao mesmo tempo. "Nenhum andamento gravado" só valia para a primeira; a
    // segunda já via os da primeira e disparava WhatsApp para equipe e
    // cliente. Por isso conta apenas o que veio da Judit ANTES da janela:
    // se tudo o que existe chegou na última hora, ainda é a mesma carga.
    // Lançamentos manuais (`manual:`) também não contam.
    const cargaInicial =
      (await this.prisma.progress.count({
        where: {
          processId,
          officeId,
          NOT: { stepId: { startsWith: 'manual:' } },
          createdAt: { lt: new Date(Date.now() - JANELA_DA_CARGA_INICIAL_MS) },
        },
      })) === 0;

    const { count } = await this.prisma.progress.createMany({
      data: validos.map((a) => ({
        officeId,
        processId,
        stepId: a.step_id,
        title: a.content?.slice(0, 120),
        description: a.content ?? '',
        releaseAt: a.step_date ? new Date(a.step_date) : null,
      })),
      // A constraint do banco recusa os repetidos; sem isso a inserção inteira
      // falharia por causa de um único andamento já conhecido.
      skipDuplicates: true,
    });

    if (count === 0) return;

    this.logger.log(`${count} andamento(s) novo(s) no processo ${processId}`);

    await this.notificar(processId, officeId, count, cargaInicial);
  }

  private async notificar(
    processId: string,
    officeId: string,
    quantidade: number,
    cargaInicial: boolean,
  ): Promise<void> {
    const processo = await this.prisma.process.findUnique({
      where: { id: processId },
      select: {
        number: true,
        customerId: true,
        customer: { select: { name: true } },
        office: { select: { ownerId: true } },
      },
    });

    if (!processo) return;

    // O sino continua independente das chaves: elas são do WhatsApp.

    await this.prisma.notification.create({
      data: {
        officeId,
        userId: processo.office.ownerId,
        type: NotificationType.PROGRESS_UPDATE,
        typeId: processId,
        typeTitle: `${processo.number.slice(0, 8)}… (${processo.customer.name})`,
        typeDetail: `${quantidade} novo(s) andamento(s)`,
      },
    });

    if (cargaInicial) return;

    await this.avisos.avisarEquipe({
      officeId,
      chave: 'notifyLawyerUpdateProcess',
      texto: paraEquipe.andamentos({
        numero: processo.number,
        cliente: processo.customer.name,
        quantidade,
      }),
    });

    // Para o cliente vai só o aviso de que houve movimentação, sem o teor:
    // o andamento cru do tribunal precisa da leitura do advogado antes. Se o
    // cliente responder, a IA consulta o processo pela ferramenta.
    await this.avisos.avisarContato({
      officeId,
      chave: 'notifyClientUpdateProcess',
      customerId: processo.customerId,
      texto: paraContato.movimentacaoNoProcesso({
        nome: processo.customer.name,
        numero: processo.number,
      }),
    });
  }
}
