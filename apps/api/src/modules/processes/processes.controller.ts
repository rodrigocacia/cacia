import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentOffice } from '@/auth/decorators/current-office.decorator';
import { PaginacaoDto } from '@/common/dto/paginacao.dto';
import { ProcessesService } from './processes.service';
import {
  AtualizarProcessoDto,
  CriarAndamentoDto,
  CriarProcessoDto,
  ListarProcessosDto,
} from './dto/process.dto';

@Controller('processes')
export class ProcessesController {
  constructor(private readonly processes: ProcessesService) {}

  @Get()
  listar(@CurrentOffice() officeId: string, @Query() dto: ListarProcessosDto) {
    return this.processes.listar(officeId, dto);
  }

  /**
   * Processos sem monitoramento contínuo na Judit.
   * Antes, processo sem acompanhamento parecia apenas processo parado.
   */
  @Get('unmonitored')
  semAcompanhamento(@CurrentOffice() officeId: string) {
    return this.processes.listarSemAcompanhamento(officeId);
  }

  @Get(':id')
  detalhar(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.processes.detalhar(officeId, id);
  }

  /** Pede de novo à Judit os dados do processo. */
  @Post(':id/refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  reconsultar(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.processes.reconsultar(officeId, id);
  }

  @Get(':id/progresses')
  andamentos(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() dto: PaginacaoDto,
  ) {
    return this.processes.listarAndamentos(officeId, id, dto);
  }

  @Post(':id/progresses')
  criarAndamento(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CriarAndamentoDto,
  ) {
    return this.processes.criarAndamento(officeId, id, dto);
  }

  @Post()
  criar(@CurrentOffice() officeId: string, @Body() dto: CriarProcessoDto) {
    return this.processes.criar(officeId, dto);
  }

  @Patch(':id')
  atualizar(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarProcessoDto,
  ) {
    return this.processes.atualizar(officeId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remover(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.processes.remover(officeId, id);
  }
}
