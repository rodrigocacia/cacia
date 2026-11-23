"use client"

import { useEffect, useState } from "react"

import clsx from "clsx"
import { Check } from "lucide-react"
import { useForm, SubmitHandler } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { SettinFormData, settingFormSchema } from "@/schemas/setting"
import { Button } from "@/components/ui/custom-button"
import { GruposDeAvisos } from "./components/grupos-de-avisos"
import { CHAVES_DE_AVISO } from "@/constants/avisos"
import { useConnection } from "@/http/hooks/connection"
import { isConnectionWorking } from "@/utils/connection-status"
import { useSetting } from "@/http/hooks/setting"
import { updateSetting } from "@/http/setting/update-setting"
import { Toast } from "@/components/ui/toast"
import { mensagemDeErro } from "@/utils/error-handlers"

import { Cartao, RodapeDoCartao } from "../../_ui/cartao"

export function AdministratorDetail() {
  const [hasSuccess, setHasSuccess] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  const { mutate, settings } = useSetting(1)
  const { connection } = useConnection()
  const whatsappConectado = isConnectionWorking(connection)

  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<SettinFormData>({
    resolver: zodResolver(settingFormSchema),
  })

  useEffect(() => {
    const atual = settings[0]
    if (!atual) return

    reset(
      Object.fromEntries(
        CHAVES_DE_AVISO.map((chave) => [chave, atual[chave] ?? false])
      ) as SettinFormData
    )
  }, [reset, settings])

  const onSubmit: SubmitHandler<SettinFormData> = async (data) => {
    try {
      const result = await updateSetting(data)

      if (!result.success) {
        setHasError(true)
        setErrorMessage(mensagemDeErro(result.error))

        return
      }

      setHasSuccess(true)

      mutate()
    } catch {}
  }

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit(onSubmit)}>
      <Cartao
        titulo="Notificações via WhatsApp"
        descricao="Escolha quais avisos o assistente envia, e para quem."
        acao={
          <span className="inline-flex h-[22px] items-center gap-1.5 rounded-md border border-[#E3DED6] px-2 text-xs text-tinta-2">
            <span
              aria-hidden
              className={clsx(
                "h-1.5 w-1.5 rounded-full",
                whatsappConectado ? "bg-acao" : "bg-ambar-ponto"
              )}
            />
            {whatsappConectado ? "WhatsApp conectado" : "WhatsApp desconectado"}
          </span>
        }
      >
        <div className="flex flex-col gap-8">
          <GruposDeAvisos control={control} />

          <RodapeDoCartao>
            <Button
              type="submit"
              className="px-5"
              variant="primary"
              iconLeft={<Check size={16} />}
              disabled={isSubmitting}
              isLoading={isSubmitting}
            >
              Salvar
            </Button>
          </RodapeDoCartao>
        </div>
      </Cartao>

      {hasError && (
        <Toast
          onClose={() => setHasError(false)}
          variant="errorSolid"
          title="Erro ao atualizar notificações"
          description={errorMessage}
        />
      )}

      {hasSuccess && (
        <Toast
          onClose={() => setHasSuccess(false)}
          variant="successSolid"
          title="Notificações atualizadas com sucesso"
          description="As notificações foram atualizadas com sucesso"
        />
      )}
    </form>
  )
}
