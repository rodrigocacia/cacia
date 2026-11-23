"use client"

import { ReactNode, useState } from "react"

import { Button } from "@/components/ui/custom-button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"

import { ErroConexao } from "./partes-conexao"

/**
 * Confirmação de ação destrutiva da conexão (desconectar, excluir).
 *
 * O erro aparece dentro da própria janela: fechar e mostrar um aviso solto
 * deixaria o usuário sem saber se a ação aconteceu.
 */
export function ConfirmarAcao({
  aberto,
  titulo,
  descricao,
  rotuloConfirmar,
  onConfirmar,
  onFechar,
}: {
  aberto: boolean
  titulo: string
  descricao: ReactNode
  rotuloConfirmar: string
  onConfirmar: () => Promise<string | null>
  onFechar: () => void
}) {
  const [executando, setExecutando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const fechar = () => {
    if (executando) return
    setErro(null)
    onFechar()
  }

  const confirmar = async () => {
    setExecutando(true)
    setErro(null)

    const falha = await onConfirmar()

    setExecutando(false)

    if (falha) {
      setErro(falha)
      return
    }

    onFechar()
  }

  return (
    <Dialog open={aberto} onOpenChange={(abrir) => !abrir && fechar()}>
      <DialogContent className="px-[30px]">
        <DialogTitle className="font-display text-[22px] leading-tight text-tinta">
          {titulo}
        </DialogTitle>
        <DialogDescription className="text-[14.5px] leading-[1.5] text-tinta-2">
          {descricao}
        </DialogDescription>

        {erro && <ErroConexao>{erro}</ErroConexao>}

        <div className="mt-4 flex w-full items-center justify-end gap-2.5 max-sm:flex-col-reverse">
          <Button
            variant="outline"
            type="button"
            onClick={fechar}
            disabled={executando}
            className="max-sm:w-full"
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            type="button"
            onClick={confirmar}
            isLoading={executando}
            disabled={executando}
            className="max-sm:w-full"
          >
            {rotuloConfirmar}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
