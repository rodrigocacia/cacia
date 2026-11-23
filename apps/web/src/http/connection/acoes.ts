"use server"

import { HTTPError } from "ky"

import { api } from "../api-client"
import { normalizarConexao } from "./get-connection"

import { Connection } from "@/types/connection"

/**
 * Ações da conexão WhatsApp.
 *
 * Devolvem `{ ok, erro }` em vez de lançar: a mensagem de erro de uma server
 * action não chega ao navegador em produção, e é ela que diz ao usuário o
 * que fazer ("o serviço não respondeu, tente em alguns minutos").
 */
export type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: string }

/** Estado da sessão no provedor, consultado na hora. */
export type EstadoAoVivo =
  | "STOPPED"
  | "STARTING"
  | "SCAN_QR_CODE"
  | "WORKING"
  | "FAILED"
  | "ORPHANED"
  | "UNREACHABLE"

export interface StatusAoVivo {
  state: EstadoAoVivo
  proxy_configured: boolean | null
}

export interface QrCode {
  status: EstadoAoVivo
  data: { qr_code: string; base64: string } | null
}

export type ConexaoReconstruida = Connection & {
  proxy_applied: boolean
  proxy_kept: boolean
}

// Gerar QR ou código pode reiniciar a sessão e esperar ela subir (~20 s)
const ESPERA_LONGA = 60_000

async function executar<T>(
  chamada: () => Promise<T>,
  padrao: string
): Promise<Resultado<T>> {
  try {
    return { ok: true, dados: await chamada() }
  } catch (erro) {
    if (erro instanceof HTTPError) {
      const corpo = (await erro.response.json().catch(() => null)) as {
        message?: string | string[]
      } | null
      const mensagem = Array.isArray(corpo?.message)
        ? corpo.message[0]
        : corpo?.message

      if (mensagem) return { ok: false, erro: mensagem }
    }

    if (erro instanceof Error && erro.name === "TimeoutError") {
      return {
        ok: false,
        erro: "O serviço de WhatsApp demorou para responder. Tente de novo.",
      }
    }

    return { ok: false, erro: padrao }
  }
}

export async function criarConexao(nome: string) {
  return executar(async () => {
    const criada = await api
      .post("connections", { json: { name: nome, fallbackEnabled: true } })
      .json<Connection & { provider?: string }>()

    return (await normalizarConexao(criada)) as Connection
  }, "Não foi possível criar a conexão. Tente de novo.")
}

export async function renomearConexao(id: string, nome: string) {
  return executar(
    () =>
      api.put(`connections/${id}`, { json: { name: nome } }).json<Connection>(),
    "Não foi possível salvar o nome."
  )
}

export async function statusDaConexao(id: string) {
  return executar(
    () =>
      api
        .get(`connections/${id}/status`, {
          headers: { "Cache-Control": "no-store" },
          retry: 0,
        })
        .json<StatusAoVivo>(),
    "Não foi possível consultar a situação da conexão."
  )
}

export async function gerarQrCode(id: string) {
  return executar(
    () =>
      api
        .get(`connections/${id}/qrcode?ts=${Date.now()}`, {
          headers: { "Cache-Control": "no-store" },
          timeout: ESPERA_LONGA,
          retry: 0,
        })
        .json<QrCode>(),
    "Não foi possível gerar o QR Code. Tente de novo."
  )
}

export async function gerarCodigoDePareamento(id: string, telefone: string) {
  return executar(
    () =>
      api
        .post(`connections/${id}/pairing-code`, {
          json: { phoneNumber: telefone },
          timeout: ESPERA_LONGA,
          retry: 0,
        })
        .json<{ code: string }>(),
    "Não foi possível gerar o código. Use o QR Code."
  )
}

export async function reconstruirConexao(
  id: string,
  local: { state?: string; city?: string }
) {
  return executar(
    () =>
      api
        .post(`connections/${id}/rebuild`, {
          json: local,
          timeout: ESPERA_LONGA,
          retry: 0,
        })
        .json<ConexaoReconstruida>(),
    "Não foi possível reconstruir a conexão. Tente de novo."
  )
}

export async function desconectarConexao(id: string) {
  return executar(async () => {
    await api.post(`connections/${id}/disconnect`)
  }, "Não foi possível desconectar. Tente de novo.")
}

export async function excluirConexao(id: string) {
  return executar(async () => {
    await api.delete(`connections/${id}`, { timeout: ESPERA_LONGA, retry: 0 })
  }, "Não foi possível excluir a conexão. Tente de novo.")
}
