import { apiCrm } from "../api-crm"

export interface ConfiguracaoDoEscritorio {
  id: string
  /** O agente pode mover o lead de etapa no funil */
  aiCanMoveLeadStage: boolean
  /** O agente pode aplicar etiquetas já cadastradas */
  aiCanTagLead: boolean
  /** De quantas em quantas horas consultar os processos na Judit; 0 desliga */
  processRefreshHours: number
  updatedAt: string
}

export function obterConfiguracao(): Promise<ConfiguracaoDoEscritorio> {
  return apiCrm.get("settings").json<ConfiguracaoDoEscritorio>()
}

/**
 * Atualiza só o que mudou.
 *
 * PATCH parcial de propósito: mandar o objeto inteiro faria a tela desligar
 * uma preferência de notificação que ela nem exibe.
 */
export function atualizarConfiguracao(
  dados: Partial<
    Pick<
      ConfiguracaoDoEscritorio,
      "aiCanMoveLeadStage" | "aiCanTagLead" | "processRefreshHours"
    >
  >
): Promise<ConfiguracaoDoEscritorio> {
  return apiCrm
    .patch("settings", { json: dados })
    .json<ConfiguracaoDoEscritorio>()
}
