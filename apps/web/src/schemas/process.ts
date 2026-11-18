import { z } from "zod"

/** dd/mm/aaaa válida, ou vazio */
const dataOpcional = z
  .string()
  .optional()
  .refine(
    (v) => {
      if (!v) return true
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v)
      if (!m) return false
      const [, d, mes, a] = m.map(Number)
      const data = new Date(Date.UTC(a, mes - 1, d))
      return data.getUTCDate() === d && data.getUTCMonth() === mes - 1
    },
    { message: "Use o formato dd/mm/aaaa" }
  )

/** "", "sim" ou "nao" — vazio significa "não informado" */
const simNao = z.enum(["", "sim", "nao"]).optional()

export const createProcessFormSchema = z.object({
  customer_id: z.string().min(1, { message: "Insira um cliente válido" }),
  number: z.string().min(1, { message: "Insira um número de processo válido" }),
  description: z.string().min(1, { message: "Insira uma descrição" }),

  // Capa do processo (PJe) — só na edição
  judicial_class: z.string().max(255).optional(),
  main_subject: z.string().max(255).optional(),
  jurisdiction: z.string().max(255).optional(),
  judging_body: z.string().max(255).optional(),
  filed_at: dataOpcional,
  distribution_date: dataOpcional,
  amount: z.string().optional(),
  tax_amount: z.string().optional(),
  secrecy: simNao,
  digital_court: simNao,
  free_justice: simNao,
  injunction: simNao,
  priority: z.string().max(120).optional(),
  judicial_position: z.string().max(120).optional(),
  competence: z.string().max(120).optional(),
})

export type CreateProcessFormData = z.infer<typeof createProcessFormSchema>
