import { Steps } from "./steps"

/**
 * O QR Code não é buscado aqui: pedir o QR reinicia uma sessão parada, e isso
 * não pode acontecer só porque alguém abriu a página. O passo de WhatsApp
 * busca o QR quando o usuário pede.
 */
export default function SignIn() {
  return <Steps qrCode={null} />
}
