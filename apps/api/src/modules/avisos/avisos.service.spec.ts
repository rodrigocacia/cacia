import { describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';
import { MessageSender, MessageStatus } from '@cacia/database';
import type { PrismaService } from '@/infra/prisma/prisma.service';
import type { ChatsService } from '@/modules/chats/chats.service';
import type { JobEnvioWhatsapp } from '@/worker/filas/filas';
import { AvisosService } from './avisos.service';

function montar(
  opcoes: {
    configuracao?: Record<string, boolean> | null;
    telefone?: string | null;
    conexao?: { id: string } | null;
    cliente?: { id: string; name: string; remotejid: string } | null;
    lead?: { id: string; name: string; remotejid: string } | null;
    filaFalha?: boolean;
  } = {},
) {
  const add = opcoes.filaFalha
    ? vi.fn().mockRejectedValue(new Error('Redis fora'))
    : vi.fn().mockResolvedValue({});

  const atualizarMensagem = vi.fn().mockResolvedValue({});

  const prisma = {
    setting: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          opcoes.configuracao === undefined ? {} : opcoes.configuracao,
        ),
    },
    office: { findUnique: vi.fn().mockResolvedValue({ ownerId: 'dono-1' }) },
    user: {
      findUnique: vi.fn().mockResolvedValue({
        phone: opcoes.telefone === undefined ? '(11) 98888-7777' : opcoes.telefone,
      }),
    },
    connection: {
      findFirst: vi
        .fn()
        .mockResolvedValue(
          opcoes.conexao === undefined ? { id: 'conexao-1' } : opcoes.conexao,
        ),
    },
    customer: {
      findFirst: vi.fn().mockResolvedValue(opcoes.cliente ?? null),
    },
    lead: {
      findFirst: vi.fn().mockResolvedValue(
        opcoes.lead === undefined
          ? { id: 'lead-1', name: 'Ana Souza', remotejid: '5511977776666@c.us' }
          : opcoes.lead,
      ),
    },
    message: { update: atualizarMensagem },
  } as unknown as PrismaService;

  const encontrarOuCriar = vi.fn().mockResolvedValue({ id: 'chat-1' });
  const registrarMensagem = vi.fn().mockResolvedValue({ id: 'mensagem-1' });
  const chats = {
    encontrarOuCriar,
    registrarMensagem,
  } as unknown as ChatsService;

  return {
    servico: new AvisosService(
      prisma,
      chats,
      { add } as unknown as Queue<JobEnvioWhatsapp>,
    ),
    add,
    prisma,
    registrarMensagem,
    atualizarMensagem,
  };
}

describe('AvisosService', () => {
  describe('ligado', () => {
    it('lê a chave da configuração do escritório', async () => {
      const { servico } = montar({
        configuracao: { notifyLawyerNewLead: false },
      });

      await expect(
        servico.ligado('office-1', 'notifyLawyerNewLead'),
      ).resolves.toBe(false);
    });

    it('sem a linha de configuração, vale o padrão do schema', async () => {
      const { servico } = montar({ configuracao: null });

      // Lembrete ligado por padrão: era o comportamento antes da chave
      await expect(
        servico.ligado('office-1', 'notifyClientEventReminder'),
      ).resolves.toBe(true);
      // Remarcação desligada por padrão: mensagem nova para o cliente
      await expect(
        servico.ligado('office-1', 'notifyClientEventChanged'),
      ).resolves.toBe(false);
    });
  });

  describe('avisarEquipe', () => {
    it('envia ao telefone do dono, normalizado para o WhatsApp', async () => {
      const { servico, add } = montar();

      const foi = await servico.avisarEquipe({
        officeId: 'office-1',
        chave: 'notifyLawyerNewLead',
        texto: 'Novo lead',
      });

      expect(foi).toBe(true);
      const job = add.mock.calls[0]?.[1] as JobEnvioWhatsapp;
      expect(job.para).toBe('5511988887777@c.us');
      expect(job.connectionId).toBe('conexao-1');
      expect(job.texto).toBe('Novo lead');
    });

    it('não envia com a chave desligada', async () => {
      const { servico, add } = montar({
        configuracao: { notifyLawyerNewLead: false },
      });

      const foi = await servico.avisarEquipe({
        officeId: 'office-1',
        chave: 'notifyLawyerNewLead',
        texto: 'x',
      });

      expect(foi).toBe(false);
      expect(add).not.toHaveBeenCalled();
    });

    it('não avisa a pessoa do que ela mesma fez', async () => {
      const { servico, add } = montar();

      await servico.avisarEquipe({
        officeId: 'office-1',
        chave: 'notifyLawyerNewEvent',
        autorId: 'dono-1',
        texto: 'x',
      });

      expect(add).not.toHaveBeenCalled();
    });

    it('sem telefone ou sem conexão, desiste sem lançar', async () => {
      for (const opcoes of [{ telefone: null }, { conexao: null }]) {
        const { servico, add } = montar(opcoes);

        await expect(
          servico.avisarEquipe({
            officeId: 'office-1',
            chave: 'notifyLawyerNewLead',
            texto: 'x',
          }),
        ).resolves.toBe(false);
        expect(add).not.toHaveBeenCalled();
      }
    });

    it('falha da fila não lança', async () => {
      const { servico } = montar({ filaFalha: true });

      await expect(
        servico.avisarEquipe({
          officeId: 'office-1',
          chave: 'notifyLawyerNewLead',
          texto: 'x',
        }),
      ).resolves.toBe(false);
    });
  });

  describe('avisarContato', () => {
    it('grava na conversa como mensagem do assistente antes de enviar', async () => {
      const { servico, add, registrarMensagem } = montar();

      const foi = await servico.avisarContato({
        officeId: 'office-1',
        chave: 'notifyClientNewEvent',
        leadId: 'lead-1',
        texto: 'Seu compromisso está agendado',
      });

      expect(foi).toBe(true);

      // AGENT, e não SYSTEM: o eco do WhatsApp só é reconhecido como nosso
      // para USER/AGENT — senão a conversa sairia da IA.
      const gravada = registrarMensagem.mock.calls[0]?.[0] as {
        remetente: MessageSender;
        status: MessageStatus;
      };
      expect(gravada.remetente).toBe(MessageSender.AGENT);
      expect(gravada.status).toBe(MessageStatus.PENDING);

      const job = add.mock.calls[0]?.[1] as JobEnvioWhatsapp;
      expect(job.para).toBe('5511977776666@c.us');
      expect(job.chatId).toBe('chat-1');
      expect(job.messageId).toBe('mensagem-1');
    });

    it('sem contato vinculado não faz nada', async () => {
      const { servico, add, registrarMensagem } = montar();

      await expect(
        servico.avisarContato({
          officeId: 'office-1',
          chave: 'notifyClientNewEvent',
          texto: 'x',
        }),
      ).resolves.toBe(false);

      expect(registrarMensagem).not.toHaveBeenCalled();
      expect(add).not.toHaveBeenCalled();
    });

    it('falha ao enfileirar marca a mensagem como falha', async () => {
      const { servico, atualizarMensagem } = montar({ filaFalha: true });

      await expect(
        servico.avisarContato({
          officeId: 'office-1',
          chave: 'notifyClientNewEvent',
          leadId: 'lead-1',
          texto: 'x',
        }),
      ).resolves.toBe(false);

      expect(atualizarMensagem).toHaveBeenCalledWith({
        where: { id: 'mensagem-1' },
        data: { status: MessageStatus.FAILED },
      });
    });
  });
});
