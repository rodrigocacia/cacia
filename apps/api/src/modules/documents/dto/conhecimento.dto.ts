import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MAXIMO_TEXTO_DE_CONHECIMENTO } from '../documents.service';

export class EnviarArquivoDeConhecimentoDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) title?: string;
}

export class CriarConhecimentoDto {
  @IsString() @MinLength(2) @MaxLength(200) title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAXIMO_TEXTO_DE_CONHECIMENTO)
  content!: string;
}

export class AtualizarConhecimentoDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAXIMO_TEXTO_DE_CONHECIMENTO)
  content?: string;
}
