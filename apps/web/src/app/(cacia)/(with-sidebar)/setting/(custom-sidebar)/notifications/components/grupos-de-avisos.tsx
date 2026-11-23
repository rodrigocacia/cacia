import Link from "next/link"
import clsx from "clsx"
import { Control } from "react-hook-form"

import { AVISOS } from "@/constants/avisos"
import { SettinFormData } from "@/schemas/setting"

import { LinhaNotificacao } from "./linha-notificacao"

interface GruposDeAvisosProps {
  control: Control<SettinFormData>
  /**
   * Cada grupo num contêiner com filete. O onboarding usa assim; dentro do
   * cartão de configurações o próprio cartão já faz esse papel.
   */
  emCaixas?: boolean
}

/**
 * Todas as chaves de aviso, por público e por assunto, a partir de `AVISOS`.
 *
 * A tela de configurações e a etapa do onboarding renderizam por aqui: assim
 * as duas nunca mostram listas diferentes.
 */
export function GruposDeAvisos({ control, emCaixas = false }: GruposDeAvisosProps) {
  return (
    <div className="flex flex-col gap-8">
      {AVISOS.map((publico, indice) => (
        <section
          key={publico.id}
          className={clsx(
            "flex flex-col gap-5",
            indice > 0 && !emCaixas && "border-t border-filete pt-7"
          )}
        >
          <header className="flex flex-col gap-1">
            <h3 className="rotulo">{publico.titulo}</h3>
            <p className="text-[13px] text-tinta-3">
              {publico.descricao}
              {publico.id === "equipe" && (
                <>
                  {" "}
                  <Link
                    href="/profile/my-data"
                    className="font-medium text-tinta underline underline-offset-2"
                  >
                    Conferir meu telefone
                  </Link>
                </>
              )}
            </p>
          </header>

          {publico.grupos.map((grupo) => (
            <div key={grupo.titulo} className="flex flex-col gap-3">
              <h4 className="text-[12px] font-semibold uppercase tracking-wide text-tinta-3">
                {grupo.titulo}
              </h4>

              <div
                className={clsx(
                  "flex flex-col",
                  emCaixas &&
                    "rounded-[14px] border border-filete bg-white px-5 py-4"
                )}
              >
                {grupo.avisos.map((aviso) => (
                  <LinhaNotificacao
                    key={aviso.chave}
                    name={aviso.chave}
                    control={control}
                    title={aviso.titulo}
                    description={aviso.descricao}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
