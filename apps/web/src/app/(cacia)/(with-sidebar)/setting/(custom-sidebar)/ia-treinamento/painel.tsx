"use client"

import { useRef, useState } from "react"
import { FileText, PenLine, RotateCcw, Trash2, Upload } from "lucide-react"
import useSWR from "swr"

import { Spinner } from "@/components/ui/sppiner"
import { Toast } from "@/components/ui/toast"
import { mensagemDoErro } from "@/http/api-crm"
import {
  atualizarConhecimento,
  criarConhecimentoEmTexto,
  enviarArquivoDeConhecimento,
  EXTENSOES_ACEITAS,
  listarAgentes,
  listarConhecimentos,
  MAXIMO_DE_INSTRUCOES,
  MAXIMO_DE_TEXTO,
  reindexarConhecimento,
  removerConhecimento,
  salvarInstrucoes,
  souAdministrador,
  type AgenteDoEscritorio,
  type Conhecimento,
  type SituacaoDaIndexacao,
  type TipoDeAgente,
} from "@/http/crm/treinamento"

import { Cartao, RodapeDoCartao } from "../../_ui/cartao"

const CAMPO =
  "w-full rounded-[10px] border border-filete-forte bg-white px-3.5 text-[14.5px] text-tinta outline-none transition placeholder:text-gray-400 focus:border-acao focus:shadow-[0_0_0_3px_#D7EBEE]"

const BOTAO_PRIMARIO =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-acao px-4 text-[14px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:bg-acao-escura disabled:cursor-not-allowed disabled:opacity-50"

const BOTAO_SECUNDARIO =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-filete-forte bg-white px-4 text-[14px] font-medium text-tinta transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"

const ROTULO_DO_AGENTE: Record<TipoDeAgente, string> = {
  SUPPORT: "Atendimento (WhatsApp)",
  PERSONAL: "Assistente pessoal",
}

const EXEMPLO_DE_INSTRUCOES = `Exemplos:
- Sempre peça o número do processo antes de falar sobre andamento.
- Não informe valores de honorários por mensagem; ofereça agendar uma consulta.
- Atendemos apenas causas trabalhistas e previdenciárias.`

const AVISO_SO_ADMIN =
  "Somente administradores do escritório alteram o treinamento. Você pode consultar o que está cadastrado."

export function PainelDeTreinamento() {
  const { data: admin, isLoading } = useSWR(
    "crm:sou-administrador",
    souAdministrador,
    { revalidateOnFocus: false }
  )

  if (isLoading) return <Spinner />

  const podeEditar = admin === true

  return (
    <div className="flex flex-col gap-6">
      {!podeEditar && (
        <p className="rounded-[12px] border border-filete bg-papel-2 px-5 py-3.5 text-[13px] text-tinta-2">
          {AVISO_SO_ADMIN}
        </p>
      )}
      <PainelDeInstrucoes podeEditar={podeEditar} />
      <PainelDeConhecimento podeEditar={podeEditar} />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Instruções                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Orientações livres do escritório, por agente.
 *
 * Elas entram no prompt DEPOIS das regras fixas e não as substituem — a tela
 * diz isso, para ninguém achar que escrever "pode prometer resultado" muda o
 * comportamento de segurança.
 */
function PainelDeInstrucoes({ podeEditar }: { podeEditar: boolean }) {
  const { data, isLoading, mutate } = useSWR<AgenteDoEscritorio[]>(
    "crm:agentes",
    listarAgentes,
    { revalidateOnFocus: false }
  )

  const agentes = (data ?? []).filter(
    (a) => a.type === "SUPPORT" || a.type === "PERSONAL"
  )

  const [tipo, setTipo] = useState<TipoDeAgente>("SUPPORT")
  const agente = agentes.find((a) => a.type === tipo) ?? agentes[0]

  // Rascunho por agente: trocar de aba não perde o que foi digitado, e sem
  // rascunho o campo mostra o que está gravado
  const [rascunhos, setRascunhos] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)

  const gravado = agente?.instructions ?? ""
  const texto = agente ? (rascunhos[agente.id] ?? gravado) : ""
  const alterado = texto !== gravado

  function setTexto(valor: string | null): void {
    if (!agente) return
    setRascunhos((atuais) => {
      const proximos = { ...atuais }
      if (valor === null) delete proximos[agente.id]
      else proximos[agente.id] = valor
      return proximos
    })
  }

  async function salvar(): Promise<void> {
    if (!agente) return

    setSalvando(true)
    setErro(null)

    try {
      const atualizado = await salvarInstrucoes(agente.id, texto)
      await mutate(
        (lista) =>
          lista?.map((a) =>
            a.id === atualizado.id
              ? { ...a, instructions: atualizado.instructions }
              : a
          ),
        { revalidate: false }
      )
      setTexto(null)
      setSalvo(true)
    } catch (falha) {
      setErro(await mensagemDoErro(falha, "Não foi possível salvar"))
    } finally {
      setSalvando(false)
    }
  }

  if (isLoading && !data) return <Spinner />

  if (!agente) {
    return (
      <Cartao titulo="Instruções do assistente">
        <p className="text-[13.5px] text-tinta-3">
          Nenhum assistente encontrado.
        </p>
      </Cartao>
    )
  }

  return (
    <Cartao
      titulo="Instruções do assistente"
      descricao="Como o assistente deve se comportar no seu escritório. Vale para toda conversa, a partir da próxima mensagem."
    >
      {agentes.length > 1 && (
        <div
          role="tablist"
          aria-label="Assistente"
          className="mb-5 inline-flex rounded-[10px] bg-gray-100 p-1"
        >
          {agentes.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={a.type === agente.type}
              disabled={salvando}
              onClick={() => {
                setTipo(a.type)
                setSalvo(false)
              }}
              className={`h-8 cursor-pointer rounded-[8px] px-3 text-[13px] font-medium transition ${
                a.type === agente.type
                  ? "bg-white text-tinta shadow-[0_1px_2px_rgba(21,19,17,0.12)]"
                  : "text-tinta-2 hover:text-tinta"
              }`}
            >
              {ROTULO_DO_AGENTE[a.type]}
            </button>
          ))}
        </div>
      )}

      <label
        htmlFor="instrucoes"
        className="mb-2 block text-[13px] font-medium text-tinta"
      >
        Orientações para {agente.name}
      </label>
      <textarea
        id="instrucoes"
        value={texto}
        onChange={(evento) => {
          setTexto(evento.target.value)
          setSalvo(false)
        }}
        maxLength={MAXIMO_DE_INSTRUCOES}
        readOnly={!podeEditar}
        rows={9}
        placeholder={EXEMPLO_DE_INSTRUCOES}
        className={`${CAMPO} resize-y py-3 leading-relaxed`}
      />

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3 text-[12.5px] text-tinta-3">
        <p className="max-w-[60ch]">
          As regras de segurança continuam valendo: o assistente nunca inventa
          informação jurídica nem promete resultado, mesmo que o texto acima
          peça. Material longo, como tabelas e políticas, rende mais na base de
          conhecimento abaixo.
        </p>
        <span className="font-mono tabular">
          {texto.length.toLocaleString("pt-BR")} /{" "}
          {MAXIMO_DE_INSTRUCOES.toLocaleString("pt-BR")}
        </span>
      </div>

      {podeEditar && (
        <div className="mt-6">
          <RodapeDoCartao>
            {salvo && !alterado && (
              <span className="mr-auto text-[13px] text-tinta-3">Salvo.</span>
            )}
            <button
              type="button"
              disabled={!alterado || salvando}
              onClick={() => setTexto(null)}
              className={BOTAO_SECUNDARIO}
            >
              Descartar
            </button>
            <button
              type="button"
              disabled={!alterado || salvando}
              onClick={() => void salvar()}
              className={BOTAO_PRIMARIO}
            >
              {salvando ? "Salvando…" : "Salvar instruções"}
            </button>
          </RodapeDoCartao>
        </div>
      )}

      {erro && (
        <Toast
          title="Não foi possível salvar"
          description={erro}
          variant="error"
          onClose={() => setErro(null)}
        />
      )}
    </Cartao>
  )
}

/* -------------------------------------------------------------------------- */
/* Base de conhecimento                                                       */
/* -------------------------------------------------------------------------- */

const SITUACAO: Record<
  SituacaoDaIndexacao,
  { rotulo: string; classe: string }
> = {
  PENDING: { rotulo: "Na fila", classe: "bg-gray-100 text-tinta-2" },
  PROCESSING: { rotulo: "Lendo…", classe: "bg-[#E8F3F5] text-[#1F5F6B]" },
  COMPLETED: { rotulo: "Pronto", classe: "bg-[#E7F4EC] text-[#22663F]" },
  FAILED: { rotulo: "Falhou", classe: "bg-[#FBEDEA] text-[#A23B2A]" },
  SKIPPED: { rotulo: "Sem texto", classe: "bg-[#FBF3E2] text-[#80591A]" },
}

function emAndamento(item: Conhecimento): boolean {
  return item.vectorStatus === "PENDING" || item.vectorStatus === "PROCESSING"
}

function tamanho(bytes: number | null): string | null {
  if (!bytes) return null
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })} MB`
}

interface Rascunho {
  /** Ausente = material novo */
  id?: string
  title: string
  content: string
}

/**
 * Material que o assistente consulta quando precisa.
 *
 * Diferente das instruções, nada aqui vai inteiro em toda mensagem: os
 * trechos são buscados por semelhança com a pergunta. Por isso cabe material
 * longo, e por isso a situação da indexação aparece — um item "Na fila" ainda
 * não é encontrado pelo assistente.
 */
function PainelDeConhecimento({ podeEditar }: { podeEditar: boolean }) {
  const { data, isLoading, mutate } = useSWR<Conhecimento[]>(
    "crm:conhecimentos",
    listarConhecimentos,
    {
      revalidateOnFocus: false,
      // Enquanto algo está sendo lido, acompanha até ficar pronto
      refreshInterval: (atual) => (atual?.some(emAndamento) ? 3000 : 0),
    }
  )

  const itens = data ?? []

  const [rascunho, setRascunho] = useState<Rascunho | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const seletor = useRef<HTMLInputElement>(null)

  async function executar(acao: () => Promise<unknown>): Promise<boolean> {
    setOcupado(true)
    setErro(null)

    try {
      await acao()
      await mutate()
      return true
    } catch (falha) {
      setErro(
        await mensagemDoErro(
          falha,
          "Não foi possível concluir. Apenas administradores do escritório podem alterar o treinamento."
        )
      )
      return false
    } finally {
      setOcupado(false)
    }
  }

  async function enviar(arquivos: FileList | null): Promise<void> {
    const lista = Array.from(arquivos ?? [])
    if (lista.length === 0) return

    await executar(async () => {
      // Em série: vários PDFs grandes em paralelo disputam o mesmo upload
      for (const arquivo of lista) {
        await enviarArquivoDeConhecimento(arquivo)
      }
    })

    if (seletor.current) seletor.current.value = ""
  }

  async function salvarRascunho(): Promise<void> {
    if (!rascunho) return

    const dados = {
      title: rascunho.title.trim(),
      content: rascunho.content,
    }

    const ok = await executar(() =>
      rascunho.id
        ? atualizarConhecimento(rascunho.id, dados)
        : criarConhecimentoEmTexto(dados)
    )

    if (ok) setRascunho(null)
  }

  if (isLoading && !data) return <Spinner />

  const rascunhoValido =
    !!rascunho &&
    rascunho.title.trim().length >= 2 &&
    rascunho.content.trim().length > 0

  return (
    <Cartao
      titulo={
        <span className="flex items-baseline gap-2">
          Base de conhecimento
          <span className="font-mono text-xs font-normal text-tinta-3 tabular">
            {itens.length}
          </span>
        </span>
      }
      descricao="Políticas, áreas de atuação, documentos exigidos, tabelas de honorários. O assistente consulta este material antes de dizer que não sabe, inclusive com leads."
      acao={
        podeEditar && (
          <div className="flex gap-2">
            <input
              ref={seletor}
              type="file"
              multiple
              accept={EXTENSOES_ACEITAS.join(",")}
              className="hidden"
              onChange={(evento) => void enviar(evento.target.files)}
            />
            <button
              type="button"
              disabled={ocupado}
              onClick={() => seletor.current?.click()}
              className={BOTAO_SECUNDARIO}
            >
              <Upload size={15} strokeWidth={1.8} aria-hidden />
              Enviar arquivo
            </button>
            <button
              type="button"
              disabled={ocupado || rascunho !== null}
              onClick={() => setRascunho({ title: "", content: "" })}
              className={BOTAO_PRIMARIO}
            >
              <PenLine size={15} strokeWidth={1.8} aria-hidden />
              Escrever texto
            </button>
          </div>
        )
      }
      semRecuo
    >
      {rascunho && (
        <div className="flex flex-col gap-3 border-b border-filete bg-[#FBFAF8] px-7 py-5 max-md:px-5">
          <input
            value={rascunho.title}
            onChange={(evento) =>
              setRascunho({ ...rascunho, title: evento.target.value })
            }
            maxLength={200}
            aria-label="Título do material"
            placeholder="Título — ex.: Documentos para aposentadoria"
            className={`${CAMPO} h-11`}
            autoFocus
          />
          <textarea
            value={rascunho.content}
            onChange={(evento) =>
              setRascunho({ ...rascunho, content: evento.target.value })
            }
            maxLength={MAXIMO_DE_TEXTO}
            rows={10}
            aria-label="Conteúdo do material"
            placeholder="Escreva o que o assistente precisa saber sobre este assunto."
            className={`${CAMPO} resize-y py-3 leading-relaxed`}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-[12px] text-tinta-3 tabular">
              {rascunho.content.length.toLocaleString("pt-BR")} /{" "}
              {MAXIMO_DE_TEXTO.toLocaleString("pt-BR")}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setRascunho(null)}
                className={BOTAO_SECUNDARIO}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={ocupado || !rascunhoValido}
                onClick={() => void salvarRascunho()}
                className={BOTAO_PRIMARIO}
              >
                {ocupado ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {itens.length === 0 ? (
        <p className="px-7 py-6 text-[13.5px] text-tinta-3 max-md:px-5">
          Nenhum material cadastrado ainda. Envie um arquivo ou escreva um texto
          para o assistente começar a usar.
        </p>
      ) : (
        <ul className="flex flex-col">
          {itens.map((item) => {
            const situacao = SITUACAO[item.vectorStatus]
            const escrito = item.type === "CREATE"
            const detalhes = [
              escrito ? "Texto" : (item.extension?.toUpperCase() ?? "Arquivo"),
              tamanho(item.sizeBytes),
              item.vectorStatus === "COMPLETED"
                ? `${item.vectorChunksCount} trecho(s)`
                : null,
              new Date(item.updatedAt).toLocaleDateString("pt-BR"),
            ].filter(Boolean)

            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-3 border-t border-[#F1EEE8] px-7 py-3.5 first:border-t-0 max-md:px-5"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-gray-100 text-tinta-2">
                  {escrito ? (
                    <PenLine size={16} strokeWidth={1.7} aria-hidden />
                  ) : (
                    <FileText size={16} strokeWidth={1.7} aria-hidden />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-tinta">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-tinta-3">
                    {detalhes.join(" · ")}
                  </p>
                  {item.vectorStatus === "FAILED" &&
                    item.vectorErrorMessage && (
                      <p className="mt-1 text-[12.5px] text-[#A23B2A]">
                        {item.vectorErrorMessage}
                      </p>
                    )}
                  {item.vectorStatus === "SKIPPED" && (
                    <p className="mt-1 text-[12.5px] text-[#80591A]">
                      Não há texto legível no arquivo (imagem escaneada?). O
                      assistente não consegue usá-lo.
                    </p>
                  )}
                </div>

                <span
                  className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${situacao.classe}`}
                >
                  {situacao.rotulo}
                </span>

                {!podeEditar ? null : confirmando === item.id ? (
                  <span className="flex items-center gap-1 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmando(null)
                        void executar(() => removerConhecimento(item.id))
                      }}
                      className="h-8 cursor-pointer rounded-lg bg-[#FBEDEA] px-2.5 font-medium text-[#A23B2A] transition hover:bg-[#F6DDD7]"
                    >
                      Excluir mesmo
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmando(null)}
                      className="h-8 cursor-pointer rounded-lg px-2.5 text-tinta-2 transition hover:bg-gray-100"
                    >
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <span className="flex items-center gap-0.5">
                    {item.vectorStatus === "FAILED" && (
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() =>
                          void executar(() => reindexarConhecimento(item.id))
                        }
                        aria-label={`Tentar ler ${item.title} de novo`}
                        title="Tentar de novo"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-tinta-3 transition hover:bg-gray-100 hover:text-tinta disabled:opacity-30"
                      >
                        <RotateCcw size={15} strokeWidth={1.7} />
                      </button>
                    )}
                    {escrito && (
                      <button
                        type="button"
                        disabled={ocupado || rascunho !== null}
                        onClick={() =>
                          setRascunho({
                            id: item.id,
                            title: item.title,
                            content: item.content ?? "",
                          })
                        }
                        aria-label={`Editar ${item.title}`}
                        title="Editar"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-tinta-3 transition hover:bg-gray-100 hover:text-tinta disabled:opacity-30"
                      >
                        <PenLine size={15} strokeWidth={1.7} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => setConfirmando(item.id)}
                      aria-label={`Excluir ${item.title}`}
                      title="Excluir"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-tinta-3 transition hover:bg-[#FBEDEA] hover:text-[#A23B2A] disabled:opacity-30"
                    >
                      <Trash2 size={15} strokeWidth={1.7} />
                    </button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <p className="border-t border-filete px-7 py-4 text-[12.5px] text-tinta-3 max-md:px-5">
        Aceita PDF, TXT, MD e CSV de até 20 MB. PDF escaneado sem texto não é
        lido. Excluir um material o tira do assistente na hora.
      </p>

      {erro && (
        <Toast
          title="Não foi possível concluir"
          description={erro}
          variant="error"
          onClose={() => setErro(null)}
        />
      )}
    </Cartao>
  )
}
