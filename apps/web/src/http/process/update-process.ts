/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"

import { updateTag } from "next/cache"

import { api } from "../api-client"

/** Capa do processo (PJe). `null` apaga o valor; ausente não mexe. */
export interface CapaDoProcesso {
  judicial_class?: string | null
  main_subject?: string | null
  jurisdiction?: string | null
  judging_body?: string | null
  /** AAAA-MM-DD */
  filed_at?: string | null
  /** AAAA-MM-DD — última distribuição */
  distribution_date?: string | null
  amount?: number | null
  tax_amount?: number | null
  secrecy_level?: number | null
  digital_court?: boolean | null
  free_justice?: boolean | null
  injunction?: boolean | null
  priority?: string | null
  judicial_position?: string | null
  competence?: string | null
}

export interface UpdateProcessRequest {
  process_id: string
  customer_id: string
  number: string
  description: string
  capa?: CapaDoProcesso
}

interface UpdateProcessResponse {
  office: string
  customer: string
  unit: string
  number: string
  description: string
  status: string
  documents: []
  events: []
  progress: []
  delete_at: null
  last_activity_at: null
  _id: string
}

export async function updateProcess({
  process_id,
  description,
  capa,
}: UpdateProcessRequest) {
  try {
    const result = await api
      .patch(`processes/${process_id}`, {
        // Número e cliente não vão: identificam o processo (e o acompanhamento
        // na Judit), e a API recusa a edição inteira (400) se vierem no corpo.
        json: { description, ...capa },
      })
      .json<UpdateProcessResponse>()

    updateTag("process")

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
