"use client"

import { useOnboardingStore } from "@/stores/use-onboard-store"

import { HeaderSteps } from "../components/header-steps"
import {
  BotaoAvancar,
  BotaoVoltar,
  RodapeDoPasso,
  SecaoDoPasso,
} from "../components/partes"
import { GruposDeAvisos } from "@/app/(cacia)/(with-sidebar)/setting/(custom-sidebar)/notifications/components/grupos-de-avisos"
import { CHAVES_DE_AVISO } from "@/constants/avisos"
import { updateSetting } from "@/http/setting/update-setting"
import { SubmitHandler, useForm } from "react-hook-form"
import { SettinFormData, settingFormSchema } from "@/schemas/setting"
import { useEffect, useState } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useSetting } from "@/http/hooks/setting"
import { Toast } from "@/components/ui/toast"
import { useRouter } from "next/navigation"
import { useOfficeById } from "@/http/hooks/office"
import { updateOffice } from "@/http/office/udpate-office"
import { Spinner } from "@/components/ui/sppiner"
import { mensagemDeErro } from "@/utils/error-handlers"
import { useConnection } from "@/http/hooks/connection"
import { isConnectionWorking } from "@/utils/connection-status"

export function Form() {
  const { prevStep, resetStep } = useOnboardingStore()

  const router = useRouter()

  const [hasSuccess, setHasSuccess] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  const { mutate, settings } = useSetting(1)

  const { office } = useOfficeById()

  // O aviso de WhatsApp desconectado aparece uma vez, no topo — antes cada
  // cartão repetia o próprio selo.
  const { connection } = useConnection()
  const whatsappConectado = isConnectionWorking(connection)

  const isLoading = settings.length === 0 || !office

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

  if (isLoading) {
    return <Spinner />
  }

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

      const resultUpdateOffice = await updateOffice({
        name: office?.name ?? "",
        trade_name: office?.trade_name ?? "",
        description: office?.description ?? "",
        onboarding: true,
      })

      if (!resultUpdateOffice) {
        setHasError(true)
        setErrorMessage(mensagemDeErro(result.error))

        return
      }

      setTimeout(() => {
        resetStep()
        router.push("/dashboard")
      }, 1000)
    } catch {}
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col">
      <HeaderSteps />

      <SecaoDoPasso
        titulo="Notificações via WhatsApp"
        descricao="Escolha quando você e seus clientes devem ser notificados via WhatsApp."
      />

      {!whatsappConectado && (
        <p className="rounded-[12px] bg-ambar-fundo px-4 py-3 text-[13.5px] text-ambar">
          Conecte seu WhatsApp para ativar as notificações.
        </p>
      )}

      <div className="mt-7">
        <GruposDeAvisos control={control} emCaixas />
      </div>

      <RodapeDoPasso>
        <BotaoVoltar onClick={() => prevStep()} />
        <BotaoAvancar isLoading={isSubmitting}>Ir para o painel</BotaoAvancar>
      </RodapeDoPasso>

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
