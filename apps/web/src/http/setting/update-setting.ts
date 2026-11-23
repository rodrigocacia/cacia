/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"

import { updateTag } from "next/cache"

import type { ChaveDeAviso } from "@/constants/avisos"

import { api } from "../api-client"

export type UpdateSettingRequest = Partial<Record<ChaveDeAviso, boolean>>

/**
 * Salva as chaves de aviso.
 *
 * Os nomes já são os da API (`notifyClient*`, `notifyLawyer*`), em camelCase —
 * é como o DTO os recebe. PATCH parcial: o que não vier fica como está.
 */
export async function updateSetting(avisos: UpdateSettingRequest) {
  try {
    const result = await api
      .patch("settings", { json: avisos })
      .json<Record<string, unknown>>()

    updateTag("setting")

    return { success: true, data: result }
  } catch (err: any) {
    if (err.response) {
      const errorBody = await err.response.json()
      return {
        success: false,
        error: errorBody.message ?? "Erro na requisição",
      }
    }

    console.error("Erro inesperado:", err)
    return { success: false, error: "Erro interno no servidor" }
  }
}
