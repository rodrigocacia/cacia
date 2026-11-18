"use client"

import { ReactNode } from "react"
import Link from "next/link"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"

import { ProcessBadge } from "@/components/ui/badge/proccess.badge"
import { Detalhe, GrupoDeDetalhes, Painel } from "@/components/tables/ficha"
import { Process, ProcessParty } from "@/types/process"
import { formatDocument, formatPhone, formatProcess } from "@/utils/formatters"

import { AtualizarDadosDoTribunal } from "./atualizar-dados"

interface ProcessDetailProps {
  process: Process
}

type ItemCodificado = { code?: string; name?: string } | null | undefined

/** "Usucapião Ordinária (10459)" — o mesmo formato do PJe. */
function comCodigo(itens: ItemCodificado[] | null | undefined): string[] {
  if (!Array.isArray(itens)) return []
  return itens
    .filter((item): item is { code?: string; name: string } => !!item?.name)
    .map((item) => (item.code ? `${item.name} (${item.code})` : item.name))
}

const NAO_INFORMADO = (
  <span className="font-normal text-tinta-3">Não informado</span>
)

function simOuNao(valor: boolean | null | undefined) {
  if (valor === null || valor === undefined) return null
  return valor ? "Sim" : "Não"
}

/**
 * Data para exibição. Data sem hora (ou meia-noite UTC) é lida como dia do
 * calendário: `new Date("2025-03-31")` no fuso de Brasília cairia em 30/03.
 */
function data(valor: string | null | undefined) {
  if (!valor) return null
  const soDia = /^(\d{4})-(\d{2})-(\d{2})(T00:00:00(\.000)?Z)?$/.exec(valor)
  if (soDia) return `${soDia[3]}/${soDia[2]}/${soDia[1]}`
  const d = new Date(valor)
  if (Number.isNaN(d.getTime())) return null
  return format(d, "dd/MM/yyyy", { locale: ptBR })
}

function moeda(valor: number | string | null | undefined) {
  if (valor === null || valor === undefined || valor === "") return null
  const n = Number(valor)
  if (Number.isNaN(n)) return null
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(n)
}

/** Linha que aparece sempre — vazia, mostra "Não informado", como a capa do PJe. */
function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  const vazio =
    children === null ||
    children === undefined ||
    children === "" ||
    (Array.isArray(children) && children.length === 0)

  return <Detalhe rotulo={rotulo}>{vazio ? NAO_INFORMADO : children}</Detalhe>
}

function Lista({ itens }: { itens: string[] }) {
  if (itens.length === 1) return <>{itens[0]}</>
  return (
    <ul className="flex flex-col gap-0.5">
      {itens.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

/** Separa as partes em polos. Advogados aparecem junto da parte que representam. */
function porPolo(partes: ProcessParty[] | null | undefined) {
  const ativo: ProcessParty[] = []
  const passivo: ProcessParty[] = []
  const outros: ProcessParty[] = []

  for (const parte of Array.isArray(partes) ? partes : []) {
    if (!parte?.name) continue
    if (parte.person_type?.toLowerCase().startsWith("advogad")) continue

    const lado = parte.side?.toLowerCase()
    if (lado === "active") ativo.push(parte)
    else if (lado === "passive") passivo.push(parte)
    else outros.push(parte)
  }

  return { ativo, passivo, outros }
}

function Partes({
  titulo,
  partes,
}: {
  titulo: string
  partes: ProcessParty[]
}) {
  if (partes.length === 0) return null

  return (
    <GrupoDeDetalhes titulo={titulo}>
      <ul className="flex flex-col">
        {partes.map((parte, i) => {
          const advogados = (parte.lawyers ?? [])
            .map((a) => a?.name)
            .filter(Boolean)

          return (
            <li
              key={`${parte.name}-${i}`}
              className="border-b border-[#F1EEE8] py-2.5 text-[13.5px] last:border-b-0"
            >
              <p className="font-medium text-tinta">
                {parte.name}
                {parte.person_type && (
                  <span className="ml-1.5 font-normal text-tinta-3">
                    ({parte.person_type})
                  </span>
                )}
              </p>
              {parte.main_document && (
                <p className="tabular text-[12.5px] text-tinta-3">
                  {formatDocument(parte.main_document)}
                </p>
              )}
              {advogados.length > 0 && (
                <p className="mt-0.5 text-[12.5px] text-tinta-2">
                  Advogado(s): {advogados.join(", ")}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </GrupoDeDetalhes>
  )
}

export function ProcessDetail({ process }: ProcessDetailProps) {
  // Texto preenchido à mão prevalece; senão, o que veio da Judit
  const classes = process?.judicial_class
    ? [process.judicial_class]
    : comCodigo(process?.classifications)
  const assuntos = process?.main_subject
    ? [process.main_subject]
    : comCodigo(process?.subjects)

  const jurisdicao =
    process?.jurisdiction ||
    (process?.city
      ? `Comarca de ${process.city}${process.state ? ` / ${process.state}` : ""}`
      : null)

  // A Judit às vezes devolve a vara em `county`; só vale quando não há
  // órgão julgador em `courts`.
  const orgaos = comCodigo(process?.courts)
  const orgaoJulgador = process?.judging_body
    ? [process.judging_body]
    : orgaos.length > 0
      ? orgaos
      : process?.county
        ? [process.county]
        : []

  const tribunal = [process?.tribunal_acronym, process?.justice_description]
    .filter(Boolean)
    .join(" · ")

  const sigilo =
    process?.secrecy_level === null || process?.secrecy_level === undefined
      ? null
      : process.secrecy_level > 0
        ? `Sim (nível ${process.secrecy_level})`
        : "Não"

  const { ativo, passivo, outros } = porPolo(process?.parties)
  const temPartes = ativo.length + passivo.length + outros.length > 0

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex min-w-0 flex-col gap-5">
        <Painel
          titulo="Dados do processo"
          acao={
            <AtualizarDadosDoTribunal
              processId={process?._id}
              status={process?.update_status}
            />
          }
        >
          <dl className="flex flex-col">
            <Detalhe rotulo="Número">
              <span className="tabular">{formatProcess(process?.number)}</span>
            </Detalhe>

            <Detalhe rotulo="Status">
              <span className="flex flex-wrap items-center gap-2">
                <ProcessBadge variant={process?.status} />
                {process?.judit_status && (
                  <span className="text-[12.5px] font-normal text-tinta-3">
                    No tribunal: {process.judit_status}
                  </span>
                )}
              </span>
            </Detalhe>

            {process?.name && <Detalhe rotulo="Partes">{process.name}</Detalhe>}

            {/* Capa do processo, na ordem do PJe */}
            <Campo rotulo="Classe judicial">
              {classes.length > 0 ? <Lista itens={classes} /> : null}
            </Campo>
            <Campo rotulo="Assunto">
              {assuntos.length > 0 ? <Lista itens={assuntos} /> : null}
            </Campo>
            <Campo rotulo="Jurisdição">{jurisdicao}</Campo>
            <Campo rotulo="Autuação">
              {data(process?.filed_at) && (
                <span className="tabular">{data(process?.filed_at)}</span>
              )}
            </Campo>
            <Campo rotulo="Última distribuição">
              {data(process?.distribution_date) && (
                <span className="tabular">
                  {data(process?.distribution_date)}
                </span>
              )}
            </Campo>
            <Campo rotulo="Valor da causa">
              {moeda(process?.amount) && (
                <span className="tabular">{moeda(process?.amount)}</span>
              )}
            </Campo>
            <Campo rotulo="Valor fiscal">
              {moeda(process?.tax_amount) && (
                <span className="tabular">{moeda(process?.tax_amount)}</span>
              )}
            </Campo>
            <Campo rotulo="Segredo de justiça?">{sigilo}</Campo>
            <Campo rotulo="Juízo 100% digital?">
              {simOuNao(process?.digital_court)}
            </Campo>
            <Campo rotulo="Justiça gratuita?">
              {simOuNao(process?.free_justice)}
            </Campo>
            <Campo rotulo="Tutela/liminar?">
              {simOuNao(process?.injunction)}
            </Campo>
            <Campo rotulo="Prioridade?">{process?.priority}</Campo>
            <Campo rotulo="Órgão julgador">
              {orgaoJulgador.length > 0 ? (
                <Lista itens={orgaoJulgador} />
              ) : null}
            </Campo>
            <Campo rotulo="Cargo judicial">{process?.judicial_position}</Campo>
            <Campo rotulo="Competência">{process?.competence}</Campo>

            {/* Extras que a consulta ao tribunal traz */}
            {process?.judge && <Detalhe rotulo="Juiz">{process.judge}</Detalhe>}
            {tribunal && <Detalhe rotulo="Tribunal">{tribunal}</Detalhe>}
            {process?.instance ? (
              <Detalhe rotulo="Instância">
                {process.instance}ª instância
              </Detalhe>
            ) : null}
            {process?.phase && <Detalhe rotulo="Fase">{process.phase}</Detalhe>}
            {process?.area && <Detalhe rotulo="Área">{process.area}</Detalhe>}
          </dl>
        </Painel>

        {temPartes && (
          <Painel titulo="Partes do processo" className="h-fit">
            <div className="flex flex-col gap-4">
              <Partes titulo="Polo ativo" partes={ativo} />
              <Partes titulo="Polo passivo" partes={passivo} />
              <Partes titulo="Outros participantes" partes={outros} />
            </div>
          </Painel>
        )}
      </div>

      {process?.customer ? (
        <Painel
          titulo="Cliente"
          className="h-fit"
          acao={
            <Link
              href={`/customer/${process?.customer?._id}/personal-information`}
              className="text-[12.5px] font-medium text-turquesa-profundo hover:underline"
            >
              Abrir ficha
            </Link>
          }
        >
          <GrupoDeDetalhes titulo="Dados do cliente">
            <Detalhe rotulo="Nome">
              <Link
                href={`/customer/${process?.customer?._id}/personal-information`}
                className="hover:text-turquesa-profundo hover:underline"
              >
                {process?.customer?.name}
              </Link>
            </Detalhe>

            <Detalhe rotulo="CPF/CNPJ">
              <span className="tabular">
                {formatDocument(process?.customer?.document)}
              </span>
            </Detalhe>

            <Detalhe rotulo="E-mail">
              {process?.customer?.email ? (
                <a
                  href={`mailto:${process?.customer?.email}`}
                  className="text-turquesa-profundo hover:underline"
                >
                  {process?.customer?.email}
                </a>
              ) : (
                "—"
              )}
            </Detalhe>

            <Detalhe rotulo="Telefone">
              <span className="tabular">
                {formatPhone(process?.customer?.remotejid)}
              </span>
            </Detalhe>
          </GrupoDeDetalhes>
        </Painel>
      ) : null}
    </div>
  )
}
