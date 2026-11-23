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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@cacia/database';
import { CurrentOffice } from '@/auth/decorators/current-office.decorator';
import { RequerPapel } from '@/auth/decorators/office-role.decorator';
import { DocumentsService } from './documents.service';
import {
  AtualizarConhecimentoDto,
  CriarConhecimentoDto,
  EnviarArquivoDeConhecimentoDto,
} from './dto/conhecimento.dto';

interface ArquivoRecebido {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

/**
 * Base de conhecimento do escritório — o material que treina a IA.
 *
 * Mora sobre `Document` para herdar upload, extração, fila e índice, mas tem
 * rota própria: o que entra aqui muda o que a IA diz a qualquer contato, e
 * por isso a escrita é só de administrador.
 */
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  listar(@CurrentOffice() officeId: string) {
    return this.documents.listarConhecimento(officeId);
  }

  @RequerPapel(Role.ADMIN)
  @Post('file')
  @UseInterceptors(FileInterceptor('file'))
  enviarArquivo(
    @CurrentOffice() officeId: string,
    @UploadedFile() arquivo: ArquivoRecebido,
    @Body() dto: EnviarArquivoDeConhecimentoDto,
  ) {
    return this.documents.enviar({
      officeId,
      arquivo,
      title: dto.title,
      knowledgeBase: true,
    });
  }

  @RequerPapel(Role.ADMIN)
  @Post('text')
  criarTexto(
    @CurrentOffice() officeId: string,
    @Body() dto: CriarConhecimentoDto,
  ) {
    return this.documents.criarConhecimentoEmTexto(officeId, dto);
  }

  @RequerPapel(Role.ADMIN)
  @Patch(':id')
  atualizar(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarConhecimentoDto,
  ) {
    return this.documents.atualizarConhecimento(officeId, id, dto);
  }

  @RequerPapel(Role.ADMIN)
  @Post(':id/reindex')
  reindexar(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.documents.reindexarConhecimento(officeId, id);
  }

  @RequerPapel(Role.ADMIN)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remover(
    @CurrentOffice() officeId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.documents.removerConhecimento(officeId, id);
  }
}
