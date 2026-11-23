"use server"

import { api } from "../api-client"

/**
 * Link temporário (assinado, ~15 min) para abrir o arquivo.
 *
 * O `content_url` da listagem é a chave interna do storage, não um endereço:
 * usado direto como `src`, o navegador pedia ao próprio app e dava 404.
 */
export async function linkDoDocumento(
  documentId: string
): Promise<string | null> {
  try {
    const { url } = await api
      .get(`documents/${documentId}/download`)
      .json<{ url: string }>()

    return url
  } catch {
    return null
  }
}
