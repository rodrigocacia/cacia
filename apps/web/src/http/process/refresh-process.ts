"use server"

import { updateTag } from "next/cache"
import { api } from "../api-client"

/** Pede à Judit, de novo, os dados do processo. A resposta chega por webhook. */
export async function refreshProcess(processId: string) {
  try {
    await api.post(`processes/${processId}/refresh`)
    updateTag("process")
    return { success: true as const }
  } catch (err: unknown) {
    const resposta = (err as { response?: Response }).response
    let mensagem = "Não foi possível consultar o tribunal agora"

    if (resposta) {
      try {
        const corpo = (await resposta.json()) as { message?: string }
        if (corpo?.message) mensagem = corpo.message
      } catch {
        // corpo vazio ou não-JSON: fica a mensagem padrão
      }
    }

    return { success: false as const, error: mensagem }
  }
}
