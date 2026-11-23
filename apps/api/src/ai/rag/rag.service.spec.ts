import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '@/infra/prisma/prisma.service';
import type { QdrantService } from '@/integrations/qdrant/qdrant.service';
import type { EmbeddingsService } from '../embeddings.service';
import { idDoTrecho, RagService } from './rag.service';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('idDoTrecho', () => {
  const documento = '67904027-ab54-45b2-bc42-239f85d2ded2';

  it('gera UUID, o único formato de texto que o Qdrant aceita como ID', () => {
    expect(idDoTrecho(documento, 0)).toMatch(UUID);
  });

  it('é determinístico: reindexar substitui o mesmo ponto', () => {
    expect(idDoTrecho(documento, 3)).toBe(idDoTrecho(documento, 3));
  });

  it('trechos diferentes não colidem', () => {
    expect(idDoTrecho(documento, 0)).not.toBe(idDoTrecho(documento, 1));
  });
});

describe('base de conhecimento', () => {
  function montar() {
    const inserir = vi.fn().mockResolvedValue(undefined);
    const buscar = vi.fn().mockResolvedValue([]);
    const qdrant = { inserir, buscar } as unknown as QdrantService;
    const embeddings = {
      gerar: vi.fn().mockResolvedValue([0.1]),
      gerarEmLote: vi.fn().mockResolvedValue([[0.1]]),
    } as unknown as EmbeddingsService;
    const prisma = {
      document: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    return { rag: new RagService(prisma, qdrant, embeddings), inserir, buscar };
  }

  it('indexa como knowledge e nunca amarra a um cliente', async () => {
    const { rag, inserir } = montar();

    await rag.indexar({
      officeId: 'escritorio-1',
      documentId: 'doc-1',
      customerId: 'cliente-1',
      trechos: ['honorários de 30%'],
      tipo: 'knowledge',
    });

    const [pontos] = inserir.mock.calls[0] as [
      Array<{ payload: Record<string, unknown> }>,
    ];
    expect(pontos[0]?.payload.kind).toBe('knowledge');
    expect(pontos[0]?.payload.customerId).toBeUndefined();
  });

  it('busca filtrada só pelo escritório e pelo tipo knowledge', async () => {
    const { rag, buscar } = montar();

    await rag.buscarConhecimento({ officeId: 'escritorio-1', pergunta: 'x' });

    expect(buscar.mock.calls[0]?.[1]).toEqual({
      officeId: 'escritorio-1',
      kind: 'knowledge',
    });
  });
});
