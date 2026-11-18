"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { RefreshCw } from "lucide-react"

import { Toast } from "@/components/ui/toast"
import { refreshProcess } from "@/http/process/refresh-process"
import { Process } from "@/types/process"

/**
 * Pede de novo ao tribunal (via Judit) os dados do processo.
 *
 * A resposta não vem na hora: a Judit consulta o tribunal e devolve por
 * webhook, em segundos ou minutos. Por isso o aviso fala em "alguns minutos".
 */
export function AtualizarDadosDoTribunal({
  processId,
  status,
}: {
  processId: string
  status?: Process["update_status"]
}) {
  const router = useRouter()
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<{
    tipo: "ok" | "erro"
    texto: string
  } | null>(null)

  const consultando = status === "PROCESSING"

  async function atualizar() {
    setEnviando(true)
    const resultado = await refreshProcess(processId)
    setEnviando(false)

    if (resultado.success) {
      setAviso({
        tipo: "ok",
        texto:
          "Consulta enviada ao tribunal. Os dados aparecem aqui em alguns minutos — recarregue a página.",
      })
      router.refresh()
    } else {
      setAviso({ tipo: "erro", texto: resultado.error })
    }
  }

  return (
    <>
      <div className="flex items-center gap-2.5">
        {consultando && (
          <span className="text-[12px] text-tinta-3">
            Consultando tribunal…
          </span>
        )}
        {status === "ERROR" && (
          <span className="text-[12px] text-[#A23B2A]">Falha na consulta</span>
        )}
        <button
          type="button"
          onClick={atualizar}
          disabled={enviando}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-turquesa-profundo hover:underline disabled:opacity-50"
        >
          <RefreshCw
            size={13}
            strokeWidth={1.8}
            className={enviando ? "animate-spin" : ""}
          />
          {enviando ? "Enviando…" : "Atualizar dados do tribunal"}
        </button>
      </div>

      {aviso && (
        <Toast
          onClose={() => setAviso(null)}
          variant={aviso.tipo === "ok" ? "successSolid" : "errorSolid"}
          title={
            aviso.tipo === "ok"
              ? "Consulta enviada"
              : "Não foi possível consultar"
          }
          description={aviso.texto}
        />
      )}
    </>
  )
}
