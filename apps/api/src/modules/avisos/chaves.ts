/**
 * As chaves de aviso por WhatsApp, com o padrão de cada uma.
 *
 * O padrão espelha o `@default` do schema (model Setting). Ele vale quando o
 * escritório ainda não tem a linha de configuração: sem isto, um escritório
 * anterior ao módulo de configurações não receberia aviso nenhum, nem o
 * lembrete que sempre recebeu.
 */
export const PADRAO_DOS_AVISOS = {
  // Para o lead/cliente
  notifyClientNewEvent: true,
  notifyClientEventChanged: false,
  notifyClientEventReminder: true,
  notifyClientUpdateProcess: true,

  // Para a equipe
  notifyLawyerNewLead: true,
  notifyLawyerHandoff: true,
  notifyLawyerNewCustomer: true,
  notifyLawyerNewMarkLead: true,
  notifyLawyerNewMarkCustomer: true,
  notifyLawyerNewDocument: true,
  notifyLawyerNewEvent: true,
  notifyLawyerEventReminder: true,
  notifyLawyerUpdateProcess: true,
} as const;

export type ChaveDeAviso = keyof typeof PADRAO_DOS_AVISOS;

export const CHAVES_DE_AVISO = Object.keys(
  PADRAO_DOS_AVISOS,
) as ChaveDeAviso[];
