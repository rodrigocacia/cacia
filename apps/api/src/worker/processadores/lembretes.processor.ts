import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { ReminderStatus } from '@cacia/database';
import { PrismaService } from '@/infra/prisma/prisma.service';
import { AvisosService } from '@/modules/avisos/avisos.service';
import { textoDoLembrete } from '@/modules/avisos/textos';
import { RemindersService } from '@/modules/reminders/reminders.service';
import { FILA, type JobLembrete } from '../filas/filas';

/**
 * Envia um lembrete pelo WhatsApp: para o contato do compromisso e para quem
 * o criou, cada um governado pela sua chave nas configurações.
 *
 * A ordem aqui é deliberada e corrige a falha do sistema anterior:
 * reserva primeiro, envia depois, confirma por último. Se o processo cair no
 * meio, o lembrete fica em PROCESSING e não é reenviado por engano.
 */
@Processor(FILA.LEMBRETES)
export class LembretesProcessor extends WorkerHost {
  private readonly logger = new Logger(LembretesProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reminders: RemindersService,
    private readonly avisos: AvisosService,
  ) {
    super();
  }

  async process(job: Job<JobLembrete>): Promise<{ enviado: boolean }> {
    const { reminderId, tentativaAtual } = job.data;

    // Reserva ANTES de enviar. Dois workers que peguem o mesmo lembrete
    // disputam esta troca, e só um recebe true.
    const reservou = await this.reminders.reservar(reminderId);

    if (!reservou) {
      this.logger.log(`Lembrete ${reminderId} já reservado por outro worker`);
      return { enviado: false };
    }

    try {
      const lembrete = await this.prisma.reminder.findUnique({
        where: { id: reminderId },
        select: {
          officeId: true,
          userId: true,
          leadId: true,
          customerId: true,
          title: true,
          description: true,
          event: { select: { title: true, startTime: true } },
        },
      });

      if (!lembrete) {
        await this.reminders.marcarFalha(reminderId, 2, 'Lembrete não encontrado');
        return { enviado: false };
      }

      const temContato = Boolean(lembrete.leadId || lembrete.customerId);

      const [contatoLigado, equipeLigada] = await Promise.all([
        temContato
          ? this.avisos.ligado(lembrete.officeId, 'notifyClientEventReminder')
          : Promise.resolve(false),
        this.avisos.ligado(lembrete.officeId, 'notifyLawyerEventReminder'),
      ]);

      // Ninguém para avisar por decisão do escritório: não é falha, e tentar
      // de novo daria o mesmo resultado.
      if (!contatoLigado && !equipeLigada) {
        await this.prisma.reminder.update({
          where: { id: reminderId },
          data: {
            status: ReminderStatus.CANCELLED,
            errorMessage: 'Avisos de lembrete desligados nas configurações',
          },
        });
        return { enviado: false };
      }

      const texto = textoDoLembrete(lembrete);

      const [foiAoContato, foiAEquipe] = await Promise.all([
        contatoLigado
          ? this.avisos.avisarContato({
              officeId: lembrete.officeId,
              chave: 'notifyClientEventReminder',
              leadId: lembrete.leadId,
              customerId: lembrete.customerId,
              texto,
            })
          : Promise.resolve(false),
        equipeLigada
          ? this.avisos.avisarEquipe({
              officeId: lembrete.officeId,
              chave: 'notifyLawyerEventReminder',
              userId: lembrete.userId,
              texto,
            })
          : Promise.resolve(false),
      ]);

      if (!foiAoContato && !foiAEquipe) {
        // WhatsApp desconectado ou destinatário sem número: pode resolver até
        // a próxima tentativa, então volta para a fila de tentativas.
        await this.reminders.marcarFalha(
          reminderId,
          tentativaAtual,
          'Nenhum destinatário alcançável: WhatsApp desconectado ou sem telefone',
        );
        return { enviado: false };
      }

      await this.reminders.marcarEnviado(reminderId);

      return { enviado: true };
    } catch (erro) {
      await this.reminders.marcarFalha(
        reminderId,
        tentativaAtual,
        erro instanceof Error ? erro.message : 'erro desconhecido',
      );
      throw erro;
    }
  }
}
