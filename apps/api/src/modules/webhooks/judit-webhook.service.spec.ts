import { describe, expect, it, vi } from 'vitest';
import { JuditWebhookService } from './judit-webhook.service';
import { dubleDeAvisos } from '@/modules/avisos/avisos.duble';
import type { PrismaService } from '@/infra/prisma/prisma.service';
import type { EventoJudit } from './judit-webhook.service';

/**
 * O sistema anterior chamava a consulta pontual da Judit no cadastro do
 * processo e nunca mais. Movimentações posteriores não chegavam: o produto
 * virava um cadastro de processos, quando deveria ser um acompanhamento.
 */

const PROCESSO = {
  id: 'proc-1',
  officeId: 'escritorio-1',
  number: '12345678901234567890',
  customerId: 'cliente-1',
};

function montar(
  opcoes: {
    processo?: typeof PROCESSO | null;
    criados?: number;
    andamentosAnteriores?: number;
  } = {},
) {
  const findFirst = vi
    .fn()
    .mockResolvedValue(
      opcoes.processo === undefined ? PROCESSO : opcoes.processo,
    );
  const createMany = vi.fn().mockResolvedValue({ count: opcoes.criados ?? 0 });
  const criarNotificacao = vi.fn().mockResolvedValue({});

  const prisma = {
    process: {
      findFirst,
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn().mockResolvedValue({
        number: PROCESSO.number,
        customerId: 'cliente-1',
        customer: { name: 'Maria Silva' },
        office: { ownerId: 'dono-1' },
      }),
    },
    progress: {
      createMany,
      // Já tinha andamento: o que chega é novidade, não a carga inicial
      count: vi.fn().mockResolvedValue(opcoes.andamentosAnteriores ?? 1),
    },
    notification: { create: criarNotificacao },
  } as unknown as PrismaService;

  const avisos = dubleDeAvisos();

  return {
    servico: new JuditWebhookService(prisma, avisos.avisos),
    avisarEquipe: avisos.avisarEquipe,
    avisarContato: avisos.avisarContato,
    findFirst,
    createMany,
    criarNotificacao,
    prisma,
  };
}

function evento(extra: Partial<EventoJudit> = {}): EventoJudit {
  return {
    tracking_id: 'trk-1',
    response_data: {
      name: 'Ação de cobrança',
      status: 'Em andamento',
      phase: 'Conhecimento',
      steps: [
        {
          step_id: 's1',
          content: 'Petição inicial protocolada',
          step_date: '2026-01-10',
        },
        { step_id: 's2', content: 'Citação expedida', step_date: '2026-01-20' },
      ],
    },
    ...extra,
  };
}

describe('JuditWebhookService', () => {
  describe('localização do processo', () => {
    it('prefere o tracking_id ao request_id', async () => {
      // O tracking_id é o vínculo permanente; o request_id pertence a uma
      // consulta específica e pode se repetir entre processos
      const { servico, findFirst } = montar();

      await servico.processar(evento({ request_id: 'req-1' }));

      const where = (
        findFirst.mock.calls[0]?.[0] as { where: Record<string, unknown> }
      ).where;
      expect(where.juditTrackingId).toBe('trk-1');
      expect(where.requestId).toBeUndefined();
    });

    it('usa o request_id quando não há tracking_id', async () => {
      const { servico, findFirst } = montar();

      await servico.processar({
        request_id: 'req-1',
        response_data: { steps: [] },
      });

      const where = (
        findFirst.mock.calls[0]?.[0] as { where: Record<string, unknown> }
      ).where;
      expect(where.requestId).toBe('req-1');
    });

    it('ignora evento sem processo correspondente', async () => {
      const { servico, createMany } = montar({ processo: null });

      await servico.processar(evento());

      expect(createMany).not.toHaveBeenCalled();
    });
  });

  describe('envelope real da Judit', () => {
    // A Judit envia { reference_type, reference_id, payload: { ... } }. A
    // versão anterior lia request_id/response_data na raiz e descartava tudo.
    it('localiza pelo tracking quando reference_type é tracking', async () => {
      const { servico, findFirst, prisma } = montar();

      await servico.processar({
        event_type: 'response_created',
        reference_type: 'tracking',
        reference_id: 'trk-9',
        payload: {
          request_id: 'req-novo',
          response_type: 'lawsuit',
          response_data: { judge: 'FULANO', free_justice: true },
        },
      });

      const where = (
        findFirst.mock.calls[0]?.[0] as { where: Record<string, unknown> }
      ).where;
      expect(where.juditTrackingId).toBe('trk-9');

      const args = (prisma.process.updateMany as ReturnType<typeof vi.fn>).mock
        .calls[0]?.[0] as { data: { judge: string; freeJustice: boolean } };
      expect(args.data.judge).toBe('FULANO');
      expect(args.data.freeJustice).toBe(true);
    });

    it('localiza pelo request_id do payload numa consulta', async () => {
      const { servico, findFirst } = montar();

      await servico.processar({
        reference_type: 'request',
        reference_id: 'req-7',
        payload: {
          request_id: 'req-7',
          response_type: 'lawsuit',
          response_data: { steps: [] },
        },
      });

      const where = (
        findFirst.mock.calls[0]?.[0] as { where: Record<string, unknown> }
      ).where;
      expect(where.requestId).toBe('req-7');
    });

    it('ignora avisos que não trazem processo', async () => {
      const { servico, findFirst } = montar();

      await servico.processar({
        reference_type: 'request',
        reference_id: 'req-7',
        payload: {
          request_id: 'req-7',
          response_type: 'application_info',
        },
      });

      expect(findFirst).not.toHaveBeenCalled();
    });

    it('não sobrescreve a ficha com a resposta de instância superior', async () => {
      const { servico, prisma, createMany } = montar({
        processo: { ...PROCESSO, instance: 1 } as typeof PROCESSO,
      });

      await servico.processar(
        evento({
          response_data: {
            instance: 2,
            steps: [{ step_id: 'x', content: 'Recurso distribuído' }],
          },
        }),
      );

      expect(prisma.process.updateMany).not.toHaveBeenCalled();
      expect(createMany).toHaveBeenCalledOnce();
    });
  });

  describe('correções do advogado', () => {
    it('não sobrescreve campo corrigido à mão', async () => {
      const { servico, prisma } = montar({
        processo: {
          ...PROCESSO,
          manualFields: ['amount', 'freeJustice'],
        } as typeof PROCESSO,
      });

      await servico.processar(
        evento({
          response_data: { amount: 5, free_justice: false, judge: 'X' },
        }),
      );

      const args = (prisma.process.updateMany as ReturnType<typeof vi.fn>).mock
        .calls[0]?.[0] as { data: Record<string, unknown> };
      expect(args.data).not.toHaveProperty('amount');
      expect(args.data).not.toHaveProperty('freeJustice');
      expect(args.data.judge).toBe('X');
    });
  });

  describe('andamentos', () => {
    it('deixa a deduplicação para o banco', async () => {
      // O sistema anterior comparava em memória, o que deixava passar
      // duplicata quando dois eventos chegavam ao mesmo tempo
      const { servico, createMany } = montar({ criados: 2 });

      await servico.processar(evento());

      const args = createMany.mock.calls[0]?.[0] as { skipDuplicates: boolean };
      expect(args.skipDuplicates).toBe(true);
    });

    it('descarta andamento sem conteúdo', async () => {
      const { servico, createMany } = montar({ criados: 1 });

      await servico.processar(
        evento({
          response_data: {
            steps: [
              { step_id: 's1', content: 'Válido' },
              { step_id: 's2', content: '   ' },
              { step_id: 's3' },
            ],
          },
        }),
      );

      const args = createMany.mock.calls[0]?.[0] as { data: unknown[] };
      expect(args.data).toHaveLength(1);
    });

    it('não grava nada quando não há andamento válido', async () => {
      const { servico, createMany } = montar();

      await servico.processar(evento({ response_data: { steps: [] } }));

      expect(createMany).not.toHaveBeenCalled();
    });
  });

  describe('notificação', () => {
    it('avisa o dono do escritório quando há andamento novo', async () => {
      const { servico, criarNotificacao } = montar({ criados: 2 });

      await servico.processar(evento());

      expect(criarNotificacao).toHaveBeenCalledOnce();
      const args = criarNotificacao.mock.calls[0]?.[0] as {
        data: { typeDetail: string; userId: string };
      };
      expect(args.data.typeDetail).toContain('2');
      expect(args.data.userId).toBe('dono-1');
    });

    it('não notifica quando todos os andamentos já eram conhecidos', async () => {
      // createMany com skipDuplicates devolve count 0
      const { servico, criarNotificacao } = montar({ criados: 0 });

      await servico.processar(evento());

      expect(criarNotificacao).not.toHaveBeenCalled();
    });

    it('avisa por WhatsApp a equipe e o cliente, cada um pela sua chave', async () => {
      const { servico, avisarEquipe, avisarContato } = montar({ criados: 1 });

      await servico.processar(evento());

      expect(avisarEquipe).toHaveBeenCalledWith(
        expect.objectContaining({ chave: 'notifyLawyerUpdateProcess' }),
      );
      expect(avisarContato).toHaveBeenCalledWith(
        expect.objectContaining({
          chave: 'notifyClientUpdateProcess',
          customerId: 'cliente-1',
        }),
      );
    });

    it('na carga inicial do histórico, só o sino — nada de WhatsApp', async () => {
      const { servico, criarNotificacao, avisarEquipe, avisarContato } =
        montar({ criados: 40, andamentosAnteriores: 0 });

      await servico.processar(evento());

      expect(criarNotificacao).toHaveBeenCalledOnce();
      expect(avisarEquipe).not.toHaveBeenCalled();
      expect(avisarContato).not.toHaveBeenCalled();
    });

    it('só conta andamentos da Judit gravados antes da última hora', async () => {
      // A carga inicial chega em partes (uma por instância). A segunda parte
      // encontra os andamentos da primeira, gravados segundos antes, e não
      // pode tratá-los como histórico já conhecido. Em 16/12/2026 isso
      // mandou "119 novos andamentos" ao cliente na carga inicial.
      const { servico, prisma } = montar({ criados: 119 });
      const antes = Date.now();

      await servico.processar(evento());

      const where = (prisma.progress.count as ReturnType<typeof vi.fn>).mock
        .calls[0]?.[0].where as {
        createdAt: { lt: Date };
        NOT: { stepId: { startsWith: string } };
      };
      const limite = where.createdAt.lt.getTime();
      expect(antes - limite).toBeGreaterThanOrEqual(60 * 60 * 1000);
      expect(antes - limite).toBeLessThan(60 * 60 * 1000 + 5_000);
      // Lançamento manual não torna o histórico da Judit "novidade"
      expect(where.NOT).toEqual({ stepId: { startsWith: 'manual:' } });
    });
  });

  describe('status vindo da Judit', () => {
    it('preserva o valor original em vez de encaixá-lo no enum', async () => {
      // A Judit devolve string livre; forçá-la no enum canônico quebraria a
      // gravação e perderia a informação
      const { servico, prisma } = montar({ criados: 0 });

      await servico.processar(evento());

      const args = (prisma.process.updateMany as ReturnType<typeof vi.fn>).mock
        .calls[0]?.[0] as { data: { juditStatus: string } };
      expect(args.data.juditStatus).toBe('Em andamento');
    });
  });

  describe('resiliência', () => {
    it('não propaga erro — a Judit reenviaria e duplicaria andamentos', async () => {
      const { servico, prisma } = montar();
      vi.spyOn(prisma.process, 'findFirst').mockRejectedValue(
        new Error('banco fora do ar'),
      );

      await expect(servico.processar(evento())).resolves.toBeUndefined();
    });
  });
});

describe('JuditWebhookService — envelope real da Judit', () => {
  it('lê o monitoramento pelo reference_id e grava os andamentos', async () => {
    const { servico, findFirst, createMany } = montar({ criados: 1 });

    await servico.processar({
      event_type: 'response_created',
      reference_type: 'tracking',
      reference_id: 'trk-9',
      payload: {
        request_id: 'req-diario',
        origin: 'tracking',
        origin_id: 'trk-9',
        response_data: {
          steps: [{ step_id: 'x1', content: 'Sentença publicada' }],
        },
      },
    });

    expect(findFirst.mock.calls[0]?.[0].where).toMatchObject({
      juditTrackingId: 'trk-9',
    });
    expect(createMany).toHaveBeenCalledTimes(1);
  });

  it('não consulta o banco quando o evento não traz identificador', async () => {
    const { servico, findFirst } = montar();

    await servico.processar({
      payload: { response_data: { steps: [] } },
    });

    expect(findFirst).not.toHaveBeenCalled();
  });
});
