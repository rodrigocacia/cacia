"use client"

import { useState } from "react"
import useSWR from "swr"

import { Spinner } from "@/components/ui/sppiner"
import { Toast } from "@/components/ui/toast"
import { mensagemDoErro } from "@/http/api-crm"
import {
  atualizarConfiguracao,
  obterConfiguracao,
  type ConfiguracaoDoEscritorio,
} from "@/http/crm/configuracoes"

import { Cartao } from "../../_ui/cartao"

/** Os mesmos valores que a API aceita (INTERVALOS_DE_CONSULTA_EM_HORAS). */
const OPCOES: Array<{ horas: number; titulo: string; descricao: string }> = [
  {
    horas: 2,
    titulo: "A cada 2 horas",
    descricao: "Para quem precisa saber das movimentações o quanto antes.",
  },
  { horas: 4, titulo: "A cada 4 horas", descricao: "Seis consultas por dia." },
  {
    horas: 6,
    titulo: "A cada 6 horas",
    descricao: "Quatro consultas por dia. É o padrão.",
  },
  { horas: 12, titulo: "A cada 12 horas", descricao: "Duas consultas por dia." },
  {
    horas: 0,
    titulo: "Uma vez por dia",
    descricao: "Só a conferência diária automática, em horário variável.",
  },
]

/**
 * De quanto em quanto tempo a CacIA confere no tribunal os processos ativos.
 *
 * O tribunal não avisa quando um processo anda: alguém precisa ir conferir.
 * A conferência diária acontece sempre; aqui o escritório escolhe consultas
 * extras ao longo do dia.
 */
export function PainelDeAtualizacaoDosProcessos() {
  const { data, isLoading, mutate } = useSWR<ConfiguracaoDoEscritorio>(
    "crm:configuracao",
    obterConfiguracao,
    { revalidateOnFocus: false }
  )

  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState<number | null>(null)

  async function escolher(horas: number): Promise<void> {
    setSalvando(horas)
    setErro(null)

    try {
      const atualizada = await atualizarConfiguracao({
        processRefreshHours: horas,
      })
      await mutate(atualizada, { revalidate: false })
    } catch (falha) {
      setErro(
        await mensagemDoErro(
          falha,
          "Não foi possível alterar. Apenas administradores do escritório podem."
        )
      )
    } finally {
      setSalvando(null)
    }
  }

  if (isLoading && !data) return <Spinner />

  const atual = data?.processRefreshHours ?? 6

  return (
    <Cartao
      titulo="Atualização dos processos"
      descricao="De quanto em quanto tempo a CacIA confere no tribunal se seus processos ativos tiveram movimentação. Quando houver novidade, ela aparece no processo e você recebe o aviso."
    >
      <div
        role="radiogroup"
        aria-label="Frequência da atualização"
        className="flex flex-col gap-2.5"
      >
        {OPCOES.map((opcao) => {
          const marcada = atual === opcao.horas

          return (
            <button
              key={opcao.horas}
              type="button"
              role="radio"
              aria-checked={marcada}
              disabled={salvando !== null}
              onClick={() => !marcada && void escolher(opcao.horas)}
              className={`flex items-start gap-3 rounded-[10px] border px-4 py-3.5 text-left transition outline-none focus-visible:ring-[3px] focus-visible:ring-nevoa-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                marcada
                  ? "border-acao bg-nevoa"
                  : "border-filete hover:border-gray-300"
              }`}
            >
              <span
                className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 ${
                  marcada ? "border-acao" : "border-gray-300"
                }`}
              >
                {marcada && <span className="h-2 w-2 rounded-full bg-acao" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-medium text-tinta">
                  {opcao.titulo}
                  {salvando === opcao.horas && " …"}
                </span>
                <span className="mt-0.5 block text-[13px] text-tinta-2">
                  {opcao.descricao}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <p className="mt-4 text-[12.5px] text-tinta-3">
        Vale para todos os processos ativos do escritório. Para conferir um
        processo agora, use “Atualizar dados do tribunal” na página dele.
      </p>

      {erro && (
        <Toast
          title="Não foi possível alterar"
          description={erro}
          variant="error"
          onClose={() => setErro(null)}
        />
      )}
    </Cartao>
  )
}
