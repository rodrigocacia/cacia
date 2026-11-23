import { describe, expect, it } from 'vitest';
import { idDoTrecho } from './rag.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
