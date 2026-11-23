import { vi } from 'vitest';
import type { AvisosService } from './avisos.service';

/**
 * Dublê do AvisosService para os testes de quem dispara avisos.
 *
 * Responde como se tudo tivesse ido para a fila; quem quiser verificar o aviso
 * olha as chamadas de `avisarEquipe` e `avisarContato`.
 */
export function dubleDeAvisos(opcoes: { ligado?: boolean } = {}) {
  const avisarEquipe = vi.fn().mockResolvedValue(true);
  const avisarContato = vi.fn().mockResolvedValue(true);
  const ligado = vi.fn().mockResolvedValue(opcoes.ligado ?? true);

  return {
    avisos: { avisarEquipe, avisarContato, ligado } as unknown as AvisosService,
    avisarEquipe,
    avisarContato,
    ligado,
  };
}
