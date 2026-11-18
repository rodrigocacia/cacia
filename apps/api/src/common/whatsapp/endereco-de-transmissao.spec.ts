import { describe, expect, it } from 'vitest';
import { ehEnderecoDeTransmissao } from './endereco-de-transmissao';

describe('ehEnderecoDeTransmissao', () => {
  it.each([
    'status@broadcast',
    'Status@Broadcast',
    ' status@broadcast ',
    '1683838383@broadcast',
    '120363111111111111@newsletter',
  ])('reconhece %s', (endereco) => {
    expect(ehEnderecoDeTransmissao(endereco)).toBe(true);
  });

  it.each([
    '5511999998888',
    '5511999998888@c.us',
    '5511999998888@s.whatsapp.net',
    '120363000000@g.us',
    '123456789@lid',
    '',
    null,
    undefined,
  ])('não confunde pessoa, grupo ou vazio: %s', (endereco) => {
    expect(ehEnderecoDeTransmissao(endereco)).toBe(false);
  });
});
