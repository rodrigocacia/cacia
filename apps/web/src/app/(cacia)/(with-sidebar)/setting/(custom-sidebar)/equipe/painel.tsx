"use client"

import { useState } from "react"
import { Trash2, UserPlus } from "lucide-react"
import useSWR, { useSWRConfig } from "swr"

import { Spinner } from "@/components/ui/sppiner"
import { Toast } from "@/components/ui/toast"
import { mensagemDoErro } from "@/http/api-crm"
import {
  adicionarMembro,
  alterarPapel,
  euNoEscritorio,
  listarMembros,
  removerMembro,
  type EuNoEscritorio,
  type Membro,
  type PapelNoEscritorio,
} from "@/http/crm/equipe"

import { Cartao } from "../../_ui/cartao"

const CAMPO =
  "h-10 rounded-[10px] border border-filete-forte bg-white px-3 text-[14px] text-tinta outline-none transition placeholder:text-gray-400 focus:border-acao focus:shadow-[0_0_0_3px_#D7EBEE] disabled:cursor-not-allowed disabled:opacity-60"

const BOTAO_PRIMARIO =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-acao px-4 text-[14px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:bg-acao-escura disabled:cursor-not-allowed disabled:opacity-50"

const ROTULO: Record<PapelNoEscritorio, string> = {
  ADMIN: "Administrador",
  USER: "Membro",
}

const O_QUE_CADA_PAPEL_FAZ =
  "Administradores gerem a equipe, os dados do escritório, o funil e o treinamento do assistente. Membros atendem, cuidam de leads, clientes e processos."

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase()
}

/**
 * Quem tem acesso ao escritório, e com que papel.
 *
 * Duas travas vêm da API e a tela só as antecipa: o dono é sempre
 * administrador e não pode sair, e o escritório nunca fica sem
 * administrador.
 */
export function PainelDeEquipe() {
  const { mutate: revalidar } = useSWRConfig()

  const eu = useSWR<EuNoEscritorio>("crm:eu-no-escritorio", euNoEscritorio, {
    revalidateOnFocus: false,
  })
  const membros = useSWR<Membro[]>("crm:membros", listarMembros, {
    revalidateOnFocus: false,
  })

  const [email, setEmail] = useState("")
  const [papelNovo, setPapelNovo] = useState<PapelNoEscritorio>("USER")
  const [ocupado, setOcupado] = useState(false)
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const lista = membros.data ?? []
  const podeEditar = eu.data?.administrador === true
  const administradores = lista.filter((m) => m.role === "ADMIN").length

  async function executar(
    acao: () => Promise<unknown>,
    sucesso?: string
  ): Promise<boolean> {
    setOcupado(true)
    setErro(null)

    try {
      await acao()
      await membros.mutate()
      if (sucesso) setAviso(sucesso)
      return true
    } catch (falha) {
      setErro(await mensagemDoErro(falha))
      return false
    } finally {
      setOcupado(false)
    }
  }

  async function adicionar(): Promise<void> {
    const endereco = email.trim().toLowerCase()
    if (!endereco) return

    const ok = await executar(
      () => adicionarMembro({ email: endereco, role: papelNovo }),
      `${endereco} agora tem acesso ao escritório.`
    )

    if (ok) {
      setEmail("")
      setPapelNovo("USER")
    }
  }

  async function trocarPapel(
    membro: Membro,
    papel: PapelNoEscritorio
  ): Promise<void> {
    const ok = await executar(() => alterarPapel(membro.id, papel))

    // Quem se rebaixou perde o acesso de administrador nesta mesma tela e no
    // treinamento — revalida o que depende disso
    if (ok && membro.id === eu.data?.userId) {
      await Promise.all([eu.mutate(), revalidar("crm:sou-administrador")])
    }
  }

  if ((eu.isLoading && !eu.data) || (membros.isLoading && !membros.data)) {
    return <Spinner />
  }

  return (
    <div className="flex flex-col gap-6">
      {!podeEditar && (
        <p className="rounded-[12px] border border-filete bg-papel-2 px-5 py-3.5 text-[13px] text-tinta-2">
          Somente administradores do escritório alteram a equipe. Você pode
          consultar quem tem acesso.
        </p>
      )}

      <Cartao
        titulo={
          <span className="flex items-baseline gap-2">
            Equipe
            <span className="font-mono text-xs font-normal text-tinta-3 tabular">
              {lista.length}
            </span>
          </span>
        }
        descricao={O_QUE_CADA_PAPEL_FAZ}
        semRecuo
      >
        {podeEditar && (
          <form
            onSubmit={(evento) => {
              evento.preventDefault()
              void adicionar()
            }}
            className="flex flex-wrap gap-2 border-b border-filete px-7 py-5 max-md:px-5"
          >
            <input
              type="email"
              value={email}
              onChange={(evento) => setEmail(evento.target.value)}
              required
              aria-label="E-mail da pessoa"
              placeholder="E-mail de quem já tem conta na CacIA"
              className={`${CAMPO} min-w-56 flex-1`}
            />
            <select
              value={papelNovo}
              onChange={(evento) =>
                setPapelNovo(evento.target.value as PapelNoEscritorio)
              }
              aria-label="Papel da pessoa"
              className={`${CAMPO} cursor-pointer`}
            >
              <option value="USER">{ROTULO.USER}</option>
              <option value="ADMIN">{ROTULO.ADMIN}</option>
            </select>
            <button
              type="submit"
              disabled={ocupado || email.trim().length === 0}
              className={BOTAO_PRIMARIO}
            >
              <UserPlus size={16} strokeWidth={1.8} aria-hidden />
              Adicionar
            </button>
          </form>
        )}

        <ul className="flex flex-col">
          {lista.map((membro) => {
            const souEu = membro.id === eu.data?.userId
            // O único administrador não pode ser rebaixado: a API recusaria
            const ultimoAdmin = membro.role === "ADMIN" && administradores <= 1
            const travado = membro.isOwner || ultimoAdmin

            return (
              <li
                key={membro.id}
                className="flex flex-wrap items-center gap-3 border-t border-[#F1EEE8] px-7 py-3.5 first:border-t-0 max-md:px-5"
              >
                {membro.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={membro.avatar}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[12.5px] font-semibold text-tinta-2">
                    {iniciais(membro.name)}
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium text-tinta">
                    <span className="truncate">{membro.name}</span>
                    {souEu && (
                      <span className="text-[12px] font-normal text-tinta-3">
                        (você)
                      </span>
                    )}
                    {membro.isOwner && (
                      <span className="rounded-full bg-[#E8F3F5] px-2 py-0.5 text-[11.5px] font-medium text-[#1F5F6B]">
                        Dono
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[12.5px] text-tinta-3">
                    {membro.email}
                  </p>
                </div>

                {podeEditar && !travado ? (
                  <select
                    value={membro.role}
                    disabled={ocupado}
                    onChange={(evento) =>
                      void trocarPapel(
                        membro,
                        evento.target.value as PapelNoEscritorio
                      )
                    }
                    aria-label={`Papel de ${membro.name}`}
                    className={`${CAMPO} h-9 cursor-pointer`}
                  >
                    <option value="USER">{ROTULO.USER}</option>
                    <option value="ADMIN">{ROTULO.ADMIN}</option>
                  </select>
                ) : (
                  <span
                    className="px-3 text-[13px] text-tinta-2"
                    title={
                      membro.isOwner
                        ? "O dono é sempre administrador"
                        : ultimoAdmin
                          ? "O escritório precisa de ao menos um administrador"
                          : undefined
                    }
                  >
                    {ROTULO[membro.role]}
                  </span>
                )}

                {podeEditar &&
                  !membro.isOwner &&
                  (confirmando === membro.id ? (
                    <span className="flex items-center gap-1 text-[12.5px]">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmando(null)
                          void executar(
                            () => removerMembro(membro.id),
                            `${membro.name} não tem mais acesso ao escritório.`
                          )
                        }}
                        className="h-8 cursor-pointer rounded-lg bg-[#FBEDEA] px-2.5 font-medium text-[#A23B2A] transition hover:bg-[#F6DDD7]"
                      >
                        Remover mesmo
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
                    <button
                      type="button"
                      disabled={ocupado || ultimoAdmin}
                      onClick={() => setConfirmando(membro.id)}
                      aria-label={`Remover ${membro.name}`}
                      title="Remover do escritório"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-tinta-3 transition hover:bg-[#FBEDEA] hover:text-[#A23B2A] disabled:cursor-default disabled:opacity-30"
                    >
                      <Trash2 size={15} strokeWidth={1.7} />
                    </button>
                  ))}
              </li>
            )
          })}
        </ul>

        <p className="border-t border-filete px-7 py-4 text-[12.5px] text-tinta-3 max-md:px-5">
          A pessoa precisa já ter conta na CacIA — ainda não há convite por
          e-mail. Remover ou trocar o papel vale na hora, sem novo login. A
          conta da pessoa continua existindo; ela só perde o acesso a este
          escritório.
        </p>
      </Cartao>

      {erro && (
        <Toast
          title="Não foi possível concluir"
          description={erro}
          variant="error"
          onClose={() => setErro(null)}
        />
      )}
      {aviso && (
        <Toast
          title="Pronto"
          description={aviso}
          variant="success"
          onClose={() => setAviso(null)}
        />
      )}
    </div>
  )
}
