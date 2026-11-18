import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ProcessStatus, ProcessType } from '@cacia/database';
import { PaginacaoDto } from '@/common/dto/paginacao.dto';

export class CriarProcessoDto {
  @IsUUID()
  customerId!: string;

  /** Número CNJ, apenas dígitos */
  @IsString()
  @Length(20, 20, { message: 'O número CNJ tem 20 dígitos' })
  @Transform(({ value }: { value: string }) => value?.replace(/\D/g, ''))
  number!: string;

  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsEnum(ProcessType) type?: ProcessType;
}

/** Texto curto opcional; vazio vira nulo (apaga o campo). */
const textoOuNulo = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/**
 * Edição do processo.
 *
 * Os campos da capa do PJe aceitam `null` para apagar o valor. `@IsOptional`
 * deixa passar null e undefined sem validar — undefined não mexe no campo.
 */
export class AtualizarProcessoDto {
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsEnum(ProcessType) type?: ProcessType;
  @IsOptional() @IsEnum(ProcessStatus) status?: ProcessStatus;

  // Capa do processo (PJe)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(textoOuNulo)
  judicialClass?: string | null;
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(textoOuNulo)
  mainSubject?: string | null;
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(textoOuNulo)
  jurisdiction?: string | null;
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Transform(textoOuNulo)
  judgingBody?: string | null;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(textoOuNulo)
  priority?: string | null;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(textoOuNulo)
  judicialPosition?: string | null;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Transform(textoOuNulo)
  competence?: string | null;

  /** Autuação, AAAA-MM-DD */
  @IsOptional() @IsDateString() filedAt?: string | null;
  /** Última distribuição, AAAA-MM-DD */
  @IsOptional() @IsDateString() distributionDate?: string | null;

  /** Valor da causa */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount?: number | null;
  /** Valor fiscal */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  taxAmount?: number | null;

  @IsOptional() @IsBoolean() freeJustice?: boolean | null;
  @IsOptional() @IsBoolean() digitalCourt?: boolean | null;
  @IsOptional() @IsBoolean() injunction?: boolean | null;
  /** 0 = público; 1 a 5 = níveis de sigilo */
  @IsOptional() @IsInt() @Min(0) @Max(5) secrecyLevel?: number | null;
}

/**
 * Campos que a Judit também preenche. Quando o advogado os edita, entram em
 * `manualFields` e o webhook deixa de sobrescrevê-los.
 */
export const CAMPOS_DISPUTADOS_COM_A_JUDIT = [
  'amount',
  'freeJustice',
  'secrecyLevel',
  'distributionDate',
] as const;

export class ListarProcessosDto extends PaginacaoDto {
  @IsOptional() @IsEnum(ProcessStatus) status?: ProcessStatus;
  @IsOptional() @IsUUID() customerId?: string;
}

/**
 * Andamento lançado à mão.
 *
 * Os que vêm da Judit chegam pelo webhook e trazem `stepId`. Este é o do
 * advogado, que registra o que aconteceu fora do sistema — uma audiência, uma
 * conversa com a parte contrária.
 */
export class CriarAndamentoDto {
  @IsString()
  @MinLength(2)
  @Transform(({ value }: { value: string }) => value?.trim())
  description!: string;

  @IsOptional() @IsString() title?: string;

  /** Quando o andamento aconteceu. Ausente, vale agora. */
  @IsOptional() @IsDateString() releaseAt?: string;
}
