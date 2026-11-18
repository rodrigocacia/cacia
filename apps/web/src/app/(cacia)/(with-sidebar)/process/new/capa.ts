import type { CapaDoProcesso } from "@/http/process/update-process"
import type { CreateProcessFormData } from "@/schemas/process"
import type { Process } from "@/types/process"

/**
 * Conversões entre o formulário (texto, como o usuário digita) e a API
 * (datas ISO, números, booleanos) para os campos da capa do processo.
 */

type SimNao = "" | "sim" | "nao"

/** "2025-03-31" ou "2025-03-31T00:00:00.000Z" → "31/03/2025" */
export function deData(valor: string | null | undefined): string {
  if (!valor) return ""
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ""
}

/** "31/03/2025" → "2025-03-31"; vazio → null */
export function paraData(valor: string | undefined): string | null {
  if (!valor) return null
  const [d, m, a] = valor.split("/")
  return `${a}-${m}-${d}`
}

/** 120000 → "120.000,00" */
export function deValor(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return ""
  const n = Number(valor)
  if (Number.isNaN(n)) return ""
  return n.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** "120.000,00" → 120000; vazio → null */
export function paraValor(valor: string | undefined): number | null {
  if (!valor) return null
  const n = Number(valor.replace(/\./g, "").replace(",", "."))
  return Number.isNaN(n) ? null : n
}

function deBooleano(valor: boolean | null | undefined): SimNao {
  if (valor === null || valor === undefined) return ""
  return valor ? "sim" : "nao"
}

function paraBooleano(valor: SimNao | undefined): boolean | null {
  if (valor === "sim") return true
  if (valor === "nao") return false
  return null
}

const texto = (v: string | undefined) => v?.trim() || null

/** Valores iniciais do formulário a partir do processo salvo. */
export function capaParaFormulario(
  process: Process
): Partial<CreateProcessFormData> {
  return {
    judicial_class: process.judicial_class ?? "",
    main_subject: process.main_subject ?? "",
    jurisdiction: process.jurisdiction ?? "",
    judging_body: process.judging_body ?? "",
    filed_at: deData(process.filed_at),
    distribution_date: deData(process.distribution_date),
    amount: deValor(process.amount),
    tax_amount: deValor(process.tax_amount),
    secrecy:
      process.secrecy_level === null || process.secrecy_level === undefined
        ? ""
        : process.secrecy_level > 0
          ? "sim"
          : "nao",
    digital_court: deBooleano(process.digital_court),
    free_justice: deBooleano(process.free_justice),
    injunction: deBooleano(process.injunction),
    priority: process.priority ?? "",
    judicial_position: process.judicial_position ?? "",
    competence: process.competence ?? "",
  }
}

/**
 * Corpo da edição com SÓ os campos que o usuário mexeu.
 *
 * Mandar tudo marcaria valor da causa, justiça gratuita, sigilo e
 * distribuição como "corrigidos à mão" a cada edição — e a Judit deixaria de
 * atualizá-los mesmo sem ninguém ter tocado neles.
 */
export function capaParaApi(
  dados: CreateProcessFormData,
  alterados: Partial<Record<keyof CreateProcessFormData, unknown>>,
  process: Process
): CapaDoProcesso {
  const capa: CapaDoProcesso = {}
  const mudou = (campo: keyof CreateProcessFormData) => !!alterados[campo]

  if (mudou("judicial_class")) capa.judicial_class = texto(dados.judicial_class)
  if (mudou("main_subject")) capa.main_subject = texto(dados.main_subject)
  if (mudou("jurisdiction")) capa.jurisdiction = texto(dados.jurisdiction)
  if (mudou("judging_body")) capa.judging_body = texto(dados.judging_body)
  if (mudou("priority")) capa.priority = texto(dados.priority)
  if (mudou("judicial_position"))
    capa.judicial_position = texto(dados.judicial_position)
  if (mudou("competence")) capa.competence = texto(dados.competence)

  if (mudou("filed_at")) capa.filed_at = paraData(dados.filed_at)
  if (mudou("distribution_date"))
    capa.distribution_date = paraData(dados.distribution_date)

  if (mudou("amount")) capa.amount = paraValor(dados.amount)
  if (mudou("tax_amount")) capa.tax_amount = paraValor(dados.tax_amount)

  if (mudou("digital_court"))
    capa.digital_court = paraBooleano(dados.digital_court)
  if (mudou("free_justice"))
    capa.free_justice = paraBooleano(dados.free_justice)
  if (mudou("injunction")) capa.injunction = paraBooleano(dados.injunction)

  if (mudou("secrecy")) {
    const atual = process.secrecy_level ?? 0
    capa.secrecy_level =
      dados.secrecy === "sim"
        ? Math.max(atual, 1)
        : dados.secrecy === "nao"
          ? 0
          : null
  }

  return capa
}
