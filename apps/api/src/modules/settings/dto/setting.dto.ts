import { IsBoolean, IsIn, IsOptional } from 'class-validator';

/**
 * Intervalos aceitos para a consulta periódica à Judit, em horas. 0 desliga
 * (fica só o monitoramento diário). Lista fechada de propósito: cada consulta
 * é cobrada, e um intervalo livre de 1 h em todos os processos multiplicaria
 * o custo sem aviso.
 */
export const INTERVALOS_DE_CONSULTA_EM_HORAS = [0, 2, 4, 6, 12] as const;

/**
 * Preferências de notificação do escritório.
 *
 * Todos opcionais: a tela envia só o que mudou, e um PATCH parcial não pode
 * desligar o que não foi tocado.
 */
export class AtualizarConfiguracaoDto {
  @IsOptional() @IsBoolean() notifyClientNewEvent?: boolean;
  @IsOptional() @IsBoolean() notifyClientUpdateProcess?: boolean;
  @IsOptional() @IsBoolean() notifyClientEventReminder?: boolean;
  @IsOptional() @IsBoolean() notifyClientEventChanged?: boolean;

  @IsOptional() @IsBoolean() notifyLawyerNewLead?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerHandoff?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerNewCustomer?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerNewMarkLead?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerNewMarkCustomer?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerNewDocument?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerNewEvent?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerEventReminder?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerUpdateProcess?: boolean;
  @IsOptional() @IsBoolean() notifyLawyerUpdateSystem?: boolean;

  /**
   * Portoes do agente sobre o funil.
   *
   * Ficam aqui, e nao numa tela de IA a parte, porque sao decisao do
   * escritorio sobre o proprio processo comercial — nao ajuste de modelo.
   */
  @IsOptional() @IsBoolean() aiCanMoveLeadStage?: boolean;
  @IsOptional() @IsBoolean() aiCanTagLead?: boolean;

  @IsOptional()
  @IsIn(INTERVALOS_DE_CONSULTA_EM_HORAS)
  processRefreshHours?: (typeof INTERVALOS_DE_CONSULTA_EM_HORAS)[number];
}
