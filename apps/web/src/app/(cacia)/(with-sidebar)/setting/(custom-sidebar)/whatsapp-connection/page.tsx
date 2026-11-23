import { SWRConfig } from "swr"

import { getConnection } from "@/http/connection/get-connection"

import { Detail } from "./detail"

/**
 * O QR Code não é buscado aqui: pedir o QR reinicia uma sessão parada, e isso
 * não pode acontecer só porque alguém abriu a página. O painel de pareamento
 * busca o QR quando o usuário pede.
 */
export default async function ProfessionalData() {
  const connection = await getConnection()

  return (
    <SWRConfig
      value={{
        fallback: {
          connection: connection,
        },
        revalidateOnFocus: true,
        revalidateIfStale: true,
        revalidateOnReconnect: true,
      }}
    >
      <Detail qrCode={null} />
    </SWRConfig>
  )
}
