import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CriarConexaoDto {
  /** Sem nome, a conexão recebe o nome do escritório. */
  @IsOptional() @IsString() @MaxLength(60) name?: string;

  @IsOptional() @IsBoolean() fallbackEnabled?: boolean;

  /**
   * Localização do proxy residencial. Se omitida, usa o endereço do
   * escritório — o número deve parecer estar onde o escritório está.
   */
  @IsOptional() @IsString() proxyState?: string;
  @IsOptional() @IsString() proxyCity?: string;
}

export class RenomearConexaoDto {
  @IsString()
  @MinLength(1, { message: 'Informe um nome' })
  @MaxLength(60, { message: 'Use até 60 caracteres' })
  name!: string;
}

/** Sem localização, reaproveita a atual da conexão ou a do escritório. */
export class ReconstruirConexaoDto {
  @IsOptional() @IsString() @MinLength(2) state?: string;
  @IsOptional() @IsString() @MinLength(2) city?: string;
}

export class CodigoDePareamentoDto {
  @IsString()
  @Matches(/^\+?\d[\d\s()-]{9,18}$/, {
    message: 'Use DDI + DDD + número (ex.: 5511999998888)',
  })
  phoneNumber!: string;
}
