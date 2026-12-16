import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Queue } from 'bullmq';
import { ProcessesService } from '@/modules/processes/processes.service';
import { FILA, type JobAcompanhamentoProcesso } from '../filas/filas';

/** Espaço entre uma consulta e a seguinte, para não disparar tudo de uma vez. */
const ESPACAMENTO_MS = 2_000;

/**
 * Consulta periódica à Judit, além do monitoramento diário dela.
 *
 * O monitoramento da Judit confere cada processo uma vez por dia, em horário
 * que ela escolhe. Para a movimentação chegar antes, a CacIA pede consultas
 * avulsas no intervalo configurado pelo escritório (padrão de 6 h, ajustável
 * em Configurações → Atualização dos processos).
 *
 * Roda de meia em meia hora; quem decide se um processo venceu é
 * `listarParaConsultaPeriodica`, pela data da última consulta.
 */
@Injectable()
export class ConsultaPeriodicaTarefa {
  private readonly logger = new Logger(ConsultaPeriodicaTarefa.name);
  private executando = false;

  constructor(
    private readonly processes: ProcessesService,
    @InjectQueue(FILA.ACOMPANHAMENTO_PROCESSO)
    private readonly fila: Queue<JobAcompanhamentoProcesso>,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES, { name: 'consulta-periodica-judit' })
  async varrer(): Promise<void> {
    if (this.executando) return;

    this.executando = true;

    try {
      const vencidos = await this.processes.listarParaConsultaPeriodica();

      if (vencidos.length === 0) return;

      this.logger.log(
        `${vencidos.length} processo(s) com consulta periódica vencida`,
      );

      await this.fila.addBulk(
        vencidos.map((processo, i) => ({
          name: 'consultar',
          data: {
            officeId: processo.officeId,
            processId: processo.id,
            numero: processo.number,
          },
          opts: {
            // Mesmo id enquanto o job existir: a próxima varredura não
            // duplica uma consulta que ainda está na fila.
            jobId: `consulta-${processo.id}`,
            delay: i * ESPACAMENTO_MS,
            attempts: 2,
            backoff: { type: 'exponential' as const, delay: 60_000 },
            removeOnComplete: true,
            removeOnFail: 200,
          },
        })),
      );
    } catch (erro) {
      this.logger.error(
        `Falha na consulta periódica: ${
          erro instanceof Error ? erro.message : 'erro'
        }`,
      );
    } finally {
      this.executando = false;
    }
  }
}
