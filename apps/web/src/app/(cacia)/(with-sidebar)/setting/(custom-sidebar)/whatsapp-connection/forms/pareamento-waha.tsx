"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import clsx from "clsx"
import { Copy, QrCode, RefreshCw, Smartphone, X } from "lucide-react"

import { Button } from "@/components/ui/custom-button"
import { Input } from "@/components/ui/custom-input"
import {
  gerarCodigoDePareamento,
  gerarQrCode,
  statusDaConexao,
} from "@/http/connection/acoes"

import { ErroConexao, QrConexao } from "./partes-conexao"

// O WhatsApp troca o QR a cada ~20 s; renovar antes evita QR vencido na tela
const RENOVAR_QR_MS = 15_000
// Sem leitura em 3 min, para de renovar: não adianta manter a sessão girando
const LIMITE_QR_MS = 3 * 60_000
const CONSULTAR_STATUS_MS = 4_000

type Modo = "qr" | "codigo"
type Etapa = "carregando" | "pronto" | "expirado" | "erro"

/**
 * Pareamento do número: QR Code ou código digitado no celular.
 *
 * Fica de olho na sessão enquanto aberto e avisa quando o número conecta.
 * Todo erro mostra o motivo e uma saída ("Tentar de novo").
 */
export function PainelDePareamento({
  conexaoId,
  onConectado,
  onFechar,
}: {
  conexaoId: string
  onConectado: () => void
  onFechar: () => void
}) {
  const [modo, setModo] = useState<Modo>("qr")
  const [etapa, setEtapa] = useState<Etapa>("carregando")
  const [qr, setQr] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const [telefone, setTelefone] = useState("")
  const [codigo, setCodigo] = useState<string | null>(null)
  const [gerandoCodigo, setGerandoCodigo] = useState(false)
  const [copiado, setCopiado] = useState(false)

  const inicioDoQr = useRef(0)
  const ativo = useRef(true)

  useEffect(() => {
    ativo.current = true
    return () => {
      ativo.current = false
    }
  }, [])

  const buscarQr = useCallback(
    async (primeiraVez: boolean) => {
      if (primeiraVez) {
        setEtapa("carregando")
        setErro(null)
        inicioDoQr.current = Date.now()
      }

      const resultado = await gerarQrCode(conexaoId)
      if (!ativo.current) return

      if (!resultado.ok) {
        // Falha numa renovação não apaga o QR que ainda pode valer
        if (primeiraVez) {
          setErro(resultado.erro)
          setEtapa("erro")
        }
        return
      }

      if (resultado.dados.status === "WORKING") {
        onConectado()
        return
      }

      if (resultado.dados.data?.base64) {
        setQr(resultado.dados.data.base64)
        setEtapa("pronto")
      }
    },
    [conexaoId, onConectado]
  )

  // QR: busca ao abrir e renova enquanto ninguém lê
  useEffect(() => {
    if (modo !== "qr") return

    void buscarQr(true)

    const renovacao = setInterval(() => {
      if (Date.now() - inicioDoQr.current > LIMITE_QR_MS) {
        clearInterval(renovacao)
        setEtapa("expirado")
        setQr(null)
        return
      }
      void buscarQr(false)
    }, RENOVAR_QR_MS)

    return () => clearInterval(renovacao)
  }, [modo, buscarQr])

  // Situação da sessão: fecha o painel assim que o número conecta
  useEffect(() => {
    const consulta = setInterval(async () => {
      const resultado = await statusDaConexao(conexaoId)
      if (ativo.current && resultado.ok && resultado.dados.state === "WORKING") {
        onConectado()
      }
    }, CONSULTAR_STATUS_MS)

    return () => clearInterval(consulta)
  }, [conexaoId, onConectado])

  const pedirCodigo = async () => {
    setGerandoCodigo(true)
    setErro(null)
    setCodigo(null)

    const resultado = await gerarCodigoDePareamento(conexaoId, telefone)
    if (!ativo.current) return

    setGerandoCodigo(false)

    if (!resultado.ok) {
      setErro(resultado.erro)
      return
    }

    setCodigo(resultado.dados.code)
  }

  const copiar = async () => {
    if (!codigo) return
    await navigator.clipboard.writeText(codigo).catch(() => undefined)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  const trocarModo = (novo: Modo) => {
    if (novo === modo) return
    setErro(null)
    setModo(novo)
  }

  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-filete bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-[10px] border border-filete p-1">
          <BotaoModo ativo={modo === "qr"} onClick={() => trocarModo("qr")}>
            <QrCode size={15} strokeWidth={1.8} /> QR Code
          </BotaoModo>
          <BotaoModo
            ativo={modo === "codigo"}
            onClick={() => trocarModo("codigo")}
          >
            <Smartphone size={15} strokeWidth={1.8} /> Código pelo número
          </BotaoModo>
        </div>

        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar"
          className="rounded-md p-1.5 text-tinta-3 hover:bg-gray-100"
        >
          <X size={18} strokeWidth={1.8} />
        </button>
      </div>

      {modo === "qr" && (
        <>
          {etapa === "carregando" && (
            <p className="text-[13.5px] text-tinta-2">
              Preparando o QR Code. Se a sessão estava parada, ela é reiniciada
              agora; isso pode levar alguns segundos…
            </p>
          )}

          {etapa === "pronto" && qr && (
            <QrConexao
              base64={qr}
              instrucao={
                <>
                  No celular, abra o WhatsApp e vá em Aparelhos conectados &gt;
                  Conectar aparelho. O QR se renova sozinho.
                </>
              }
            />
          )}

          {etapa === "expirado" && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-[13.5px] text-tinta-2">
                O QR Code expirou sem leitura. Gere outro quando estiver com o
                celular em mãos.
              </p>
              <Button
                type="button"
                variant="primary"
                iconLeft={<RefreshCw size={15} strokeWidth={1.8} />}
                onClick={() => buscarQr(true)}
              >
                Gerar novo QR Code
              </Button>
            </div>
          )}

          {etapa === "erro" && (
            <div className="flex flex-col items-start gap-3">
              {erro && <ErroConexao>{erro}</ErroConexao>}
              <Button
                type="button"
                variant="outline"
                iconLeft={<RefreshCw size={15} strokeWidth={1.8} />}
                onClick={() => buscarQr(true)}
              >
                Tentar de novo
              </Button>
            </div>
          )}
        </>
      )}

      {modo === "codigo" && (
        <div className="flex flex-col gap-3">
          <p className="text-[13.5px] text-tinta-2">
            Use quando estiver no próprio celular e não puder ler o QR.
            Informe o número que vai conectar, com DDI e DDD.
          </p>

          <div className="flex items-end gap-3 max-sm:flex-col max-sm:items-stretch">
            <div className="flex-1">
              <Input
                type="tel"
                label="Número do WhatsApp"
                iconName="phone"
                placeholder="Ex.: 5511999998888"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="primary"
              disabled={gerandoCodigo || telefone.replace(/\D/g, "").length < 10}
              isLoading={gerandoCodigo}
              onClick={pedirCodigo}
            >
              Gerar código
            </Button>
          </div>

          {erro && <ErroConexao>{erro}</ErroConexao>}

          {codigo && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <span className="tabular rounded-[10px] border border-filete px-4 py-2 text-[22px] font-semibold tracking-[0.2em] text-tinta">
                  {codigo}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  iconLeft={<Copy size={15} strokeWidth={1.8} />}
                  onClick={copiar}
                >
                  {copiado ? "Copiado" : "Copiar"}
                </Button>
              </div>
              <p className="text-[13px] text-tinta-3">
                No WhatsApp: Aparelhos conectados &gt; Conectar aparelho &gt;
                Conectar com número de telefone, e digite o código.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BotaoModo({
  ativo,
  onClick,
  children,
}: {
  ativo: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={clsx(
        "inline-flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[13px] font-medium transition-colors",
        ativo ? "bg-tinta text-papel" : "text-tinta-2 hover:bg-gray-100"
      )}
    >
      {children}
    </button>
  )
}
