import { z } from "zod"

import type { ChaveDeAviso } from "@/constants/avisos"

// Explícito, e não gerado da lista: o `satisfies` faz o TS recusar uma chave a
// mais ou a menos em relação a `ChaveDeAviso`.
export const settingFormSchema = z.object({
  notifyClientNewEvent: z.boolean(),
  notifyClientEventChanged: z.boolean(),
  notifyClientEventReminder: z.boolean(),
  notifyClientUpdateProcess: z.boolean(),
  notifyLawyerNewLead: z.boolean(),
  notifyLawyerHandoff: z.boolean(),
  notifyLawyerNewCustomer: z.boolean(),
  notifyLawyerNewDocument: z.boolean(),
  notifyLawyerNewMarkLead: z.boolean(),
  notifyLawyerNewMarkCustomer: z.boolean(),
  notifyLawyerNewEvent: z.boolean(),
  notifyLawyerEventReminder: z.boolean(),
  notifyLawyerUpdateProcess: z.boolean(),
} satisfies Record<ChaveDeAviso, z.ZodBoolean>)

export type SettinFormData = z.infer<typeof settingFormSchema>
