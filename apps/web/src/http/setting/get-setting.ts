"use server"

import { api } from "../api-client"

import { CHAVES_DE_AVISO, type ChaveDeAviso } from "@/constants/avisos"
import { Setting } from "@/types/setting"

export interface GetSettingResponse {
  data: Setting[]
  totalItems: number
  totalPages: number
  currentPage: number
  perPage: number
}

interface QueryParams {
  page: number
  search?: string
}

/** Como a configuração chega depois do adaptador (snake_case). */
type ConfiguracaoDaApi = Record<string, unknown>

/** `notifyClientNewEvent` → `notify_client_new_event`, como o adaptador entrega. */
function emSnakeCase(chave: string): string {
  return chave.replace(/[A-Z]/g, (letra) => `_${letra.toLowerCase()}`)
}

/**
 * Devolve as chaves de aviso com os nomes da API (camelCase).
 *
 * O adaptador transforma a resposta em snake_case; a tela e o PATCH usam o
 * nome do campo da API. Chave ausente vira `false` só para a tela não quebrar —
 * a API sempre devolve todas.
 */
function paraCamposDaTela(configuracao: ConfiguracaoDaApi): Setting {
  const avisos = Object.fromEntries(
    CHAVES_DE_AVISO.map((chave) => [
      chave,
      configuracao[emSnakeCase(chave)] === true,
    ])
  ) as Record<ChaveDeAviso, boolean>

  return { ...avisos, _id: String(configuracao.id ?? configuracao._id ?? "") }
}

export async function getSetting({ page, search }: QueryParams) {
  const queryParams = new URLSearchParams({
    page: page.toString(),
  })

  if (search) {
    queryParams.set("search", search)
  }

  const result = await api
    .get(`settings?${queryParams.toString()}`, {
      next: {
        tags: ["setting"],
        revalidate: 60,
      },
    })
    .json<GetSettingResponse | ConfiguracaoDaApi>()

  // A API devolve a configuração do escritório — um registro só, não uma
  // página. As telas leem `settings[0]` e esperam a lista; sem embrulhar, a
  // lista vinha sempre vazia e a etapa de notificações girava para sempre.
  if ("data" in result && Array.isArray(result.data)) {
    return {
      ...(result as GetSettingResponse),
      data: (result.data as ConfiguracaoDaApi[]).map(paraCamposDaTela),
    }
  }

  return {
    data: [paraCamposDaTela(result as ConfiguracaoDaApi)],
    totalItems: 1,
    totalPages: 1,
    currentPage: 1,
    perPage: 1,
  }
}
