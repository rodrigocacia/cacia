import { apiCrm } from "../api-crm"

// Mora em equipe.ts; reexportado para quem já importava daqui
export { souAdministrador } from "./equipe"

/** Teto das orientações livres — o mesmo validado pela API. */
export const MAXIMO_DE_INSTRUCOES = 4000

/** Teto do texto escrito na tela — acima disso, que venha como arquivo. */
export const MAXIMO_DE_TEXTO = 50_000

/** Formatos dos quais a API consegue extrair texto. */
export const EXTENSOES_ACEITAS = [".pdf", ".txt", ".md", ".csv"]

export type TipoDeAgente = "SUPPORT" | "PERSONAL"

export interface AgenteDoEscritorio {
  id: string
  type: TipoDeAgente
  name: string
  instructions: string | null
}

export type SituacaoDaIndexacao =
  "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "SKIPPED"

export interface Conhecimento {
  id: string
  title: string
  /** UPLOAD = arquivo; CREATE = texto escrito na tela */
  type: "UPLOAD" | "CREATE" | "ATTACHMENT"
  extension: string | null
  sizeBytes: number | null
  content: string | null
  vectorStatus: SituacaoDaIndexacao
  vectorChunksCount: number
  vectorErrorMessage: string | null
  createdAt: string
  updatedAt: string
}

export function listarAgentes(): Promise<AgenteDoEscritorio[]> {
  return apiCrm.get("agents").json<AgenteDoEscritorio[]>()
}

/** Texto vazio apaga as orientações. */
export function salvarInstrucoes(
  agentId: string,
  instructions: string
): Promise<AgenteDoEscritorio> {
  return apiCrm
    .patch(`agents/${agentId}`, { json: { instructions } })
    .json<AgenteDoEscritorio>()
}

export function listarConhecimentos(): Promise<Conhecimento[]> {
  return apiCrm.get("knowledge").json<Conhecimento[]>()
}

export function enviarArquivoDeConhecimento(
  arquivo: File,
  titulo?: string
): Promise<Conhecimento> {
  const corpo = new FormData()
  corpo.append("file", arquivo)
  if (titulo) corpo.append("title", titulo)

  // Upload pode passar do timeout padrão do ky (10 s) em PDF grande
  return apiCrm
    .post("knowledge/file", { body: corpo, timeout: 60_000 })
    .json<Conhecimento>()
}

export function criarConhecimentoEmTexto(dados: {
  title: string
  content: string
}): Promise<Conhecimento> {
  return apiCrm.post("knowledge/text", { json: dados }).json<Conhecimento>()
}

export function atualizarConhecimento(
  id: string,
  dados: { title?: string; content?: string }
): Promise<Conhecimento> {
  return apiCrm.patch(`knowledge/${id}`, { json: dados }).json<Conhecimento>()
}

export function reindexarConhecimento(id: string): Promise<Conhecimento> {
  return apiCrm.post(`knowledge/${id}/reindex`).json<Conhecimento>()
}

export async function removerConhecimento(id: string): Promise<void> {
  await apiCrm.delete(`knowledge/${id}`)
}
