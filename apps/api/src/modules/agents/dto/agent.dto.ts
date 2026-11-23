import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * Teto das orientações livres. Elas vão inteiras em toda mensagem; acima
 * disso o custo por resposta cresce sem ganho — o que é longo deve ir para a
 * base de conhecimento, que é buscada só quando é útil.
 */
export const MAXIMO_DE_INSTRUCOES = 4000;
import { AgentGender, AgentStyle, AgentType } from '@cacia/database';

export class CriarAgenteDto {
  @IsEnum(AgentType) type!: AgentType;

  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsEnum(AgentGender) gender?: AgentGender;

  @IsEnum(AgentStyle) style!: AgentStyle;

  /** Primeira frase que o agente envia ao iniciar um atendimento. */
  @IsString() @MinLength(5) greeting!: string;
}

export class AtualizarAgenteDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsEnum(AgentGender) gender?: AgentGender;
  @IsOptional() @IsEnum(AgentStyle) style?: AgentStyle;
  @IsOptional() @IsString() @MinLength(5) greeting?: string;

  /** Texto vazio apaga as orientações. */
  @IsOptional()
  @IsString()
  @MaxLength(MAXIMO_DE_INSTRUCOES)
  instructions?: string;
}
