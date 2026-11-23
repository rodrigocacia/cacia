import { FolderX } from "lucide-react"

import { getDocuments } from "@/http/document/get-documents"
import { getFolderById } from "@/http/folder/get-folder-by-id"

import { DocumentDetail } from "./detail"

export default async function FolderDetail({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: folderId } = await params

  // O detalhe da pasta na API traz só a contagem (_count), não a lista: os
  // arquivos vêm da listagem filtrada pela pasta, como nas abas de cliente.
  let folder
  let documentos
  try {
    ;[folder, documentos] = await Promise.all([
      getFolderById(folderId),
      getDocuments({ folderId }),
    ])
  } catch {
    return (
      <div className="mt-12 flex w-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <FolderX size={36} strokeWidth={1.5} className="text-tinta-3" />
          <p className="text-[14.5px] font-medium text-tinta-2">
            Pasta não encontrada.
          </p>
        </div>
      </div>
    )
  }

  return (
    <DocumentDetail
      documents={documentos.map((documento) => ({
        ...documento,
        content_url: documento.content_url ?? "",
        updated_at: documento.updated_at ?? documento.created_at ?? "",
      }))}
      folderId={folderId}
      isSystemFolder={folder?.system}
    />
  )
}
