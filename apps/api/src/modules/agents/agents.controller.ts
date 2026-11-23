import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Role } from '@cacia/database';
import { CurrentOffice } from '@/auth/decorators/current-office.decorator';
import { CurrentOfficeRole } from '@/auth/decorators/current-office-role.decorator';
import { AgentsService } from './agents.service';
import { AtualizarAgenteDto, CriarAgenteDto } from './dto/agent.dto';

@Controller('agents')
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  listar(@CurrentOffice() officeId: string) {
    return this.agents.listar(officeId);
  }

  @Get(':id')
  detalhar(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.agents.detalhar(officeId, id);
  }

  @Post()
  criar(@CurrentOffice() officeId: string, @Body() dto: CriarAgenteDto) {
    return this.agents.criar(officeId, dto);
  }

  /**
   * Saudação e tom seguem abertos a qualquer membro, como sempre foram. As
   * instruções, não: o texto livre muda o que a IA diz a todo contato, e é
   * decisão de administrador — a mesma regra da base de conhecimento.
   */
  @Patch(':id')
  atualizar(
    @CurrentOffice() officeId: string,
    @CurrentOfficeRole() papel: Role | undefined,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarAgenteDto,
  ) {
    if (dto.instructions !== undefined && papel !== Role.ADMIN) {
      throw new ForbiddenException(
        'Apenas administradores do escritório podem alterar as instruções do assistente',
      );
    }

    return this.agents.atualizar(officeId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remover(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.agents.remover(officeId, id);
  }
}
