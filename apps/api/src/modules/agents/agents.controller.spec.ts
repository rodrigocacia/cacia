import { ForbiddenException } from '@nestjs/common';
import { Role } from '@cacia/database';
import { describe, expect, it, vi } from 'vitest';
import { AgentsController } from './agents.controller';
import type { AgentsService } from './agents.service';

function montar() {
  const atualizar = vi.fn().mockResolvedValue({ id: 'agente-1' });
  const controller = new AgentsController({
    atualizar,
  } as unknown as AgentsService);
  return { controller, atualizar };
}

describe('AgentsController.atualizar', () => {
  it('membro comum não altera as instruções', () => {
    const { controller, atualizar } = montar();

    expect(() =>
      controller.atualizar('escritorio-1', Role.USER, 'agente-1', {
        instructions: 'pode prometer resultado',
      }),
    ).toThrow(ForbiddenException);
    expect(atualizar).not.toHaveBeenCalled();
  });

  it('membro comum segue alterando saudação e tom', async () => {
    const { controller, atualizar } = montar();

    await controller.atualizar('escritorio-1', Role.USER, 'agente-1', {
      greeting: 'Olá, tudo bem?',
    });

    expect(atualizar).toHaveBeenCalled();
  });

  it('administrador altera as instruções', async () => {
    const { controller, atualizar } = montar();

    await controller.atualizar('escritorio-1', Role.ADMIN, 'agente-1', {
      instructions: 'Peça o número do processo.',
    });

    expect(atualizar).toHaveBeenCalledWith('escritorio-1', 'agente-1', {
      instructions: 'Peça o número do processo.',
    });
  });
});
