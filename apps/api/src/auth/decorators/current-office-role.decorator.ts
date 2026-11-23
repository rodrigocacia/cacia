import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Role } from '@cacia/database';
import type { RequisicaoAutenticada } from '../tipos';

/**
 * Papel do usuário no escritório da requisição, já resolvido pelo TenantGuard.
 *
 * Para quando a exigência de papel depende do CONTEÚDO do pedido — o que
 * `@RequerPapel` não alcança, porque decide pela rota inteira.
 */
export const CurrentOfficeRole = createParamDecorator(
  (_dado: unknown, ctx: ExecutionContext): Role | undefined => {
    const req = ctx.switchToHttp().getRequest<RequisicaoAutenticada>();
    return req.officeRole;
  },
);
