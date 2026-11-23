import type { ChaveDeAviso } from "@/constants/avisos"

/** A configuração do escritório como a tela usa: uma chave por aviso. */
export type Setting = Record<ChaveDeAviso, boolean> & {
  _id: string
}
