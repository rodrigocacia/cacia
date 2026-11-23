/**
 * Os avisos por WhatsApp que o escritório pode ligar e desligar.
 *
 * Fonte única da tela de configurações, da etapa do onboarding e das chamadas
 * à API. A `chave` é o nome do campo na API (model Setting) e cada uma tem um
 * envio de verdade por trás, no AvisosService — uma chave nova aqui sem o envio
 * lá é um interruptor que não faz nada.
 */

export type ChaveDeAviso =
  | "notifyClientNewEvent"
  | "notifyClientEventChanged"
  | "notifyClientEventReminder"
  | "notifyClientUpdateProcess"
  | "notifyLawyerNewLead"
  | "notifyLawyerHandoff"
  | "notifyLawyerNewCustomer"
  | "notifyLawyerNewDocument"
  | "notifyLawyerNewMarkLead"
  | "notifyLawyerNewMarkCustomer"
  | "notifyLawyerNewEvent"
  | "notifyLawyerEventReminder"
  | "notifyLawyerUpdateProcess"

export interface Aviso {
  chave: ChaveDeAviso
  titulo: string
  descricao: string
}

export interface GrupoDeAvisos {
  titulo: string
  avisos: Aviso[]
}

export interface PublicoDeAvisos {
  id: "contato" | "equipe"
  titulo: string
  descricao: string
  grupos: GrupoDeAvisos[]
}

export const AVISOS: PublicoDeAvisos[] = [
  {
    id: "contato",
    titulo: "Para leads e clientes",
    descricao:
      "Enviados ao WhatsApp do contato, pelo número conectado do escritório. Aparecem na conversa como mensagem do assistente.",
    grupos: [
      {
        titulo: "Agenda",
        avisos: [
          {
            chave: "notifyClientNewEvent",
            titulo: "Compromisso agendado",
            descricao:
              "Confirma data e horário quando uma reunião, atendimento ou audiência é marcada com o contato.",
          },
          {
            chave: "notifyClientEventChanged",
            titulo: "Compromisso remarcado ou cancelado",
            descricao:
              "Avisa o contato quando o horário muda ou o compromisso é cancelado.",
          },
          {
            chave: "notifyClientEventReminder",
            titulo: "Lembrete de compromisso",
            descricao:
              "Envia os lembretes configurados no compromisso (por exemplo, 1 dia antes).",
          },
        ],
      },
      {
        titulo: "Processos",
        avisos: [
          {
            chave: "notifyClientUpdateProcess",
            titulo: "Movimentação no processo",
            descricao:
              "Avisa o cliente que houve movimentação, sem o teor do andamento. Se ele responder, o assistente consulta o processo.",
          },
        ],
      },
    ],
  },
  {
    id: "equipe",
    titulo: "Para a equipe",
    descricao:
      "Enviados ao telefone cadastrado no perfil do titular do escritório. O lembrete vai para quem criou o compromisso.",
    grupos: [
      {
        titulo: "Atendimento",
        avisos: [
          {
            chave: "notifyLawyerNewLead",
            titulo: "Novo lead",
            descricao:
              "Quando um número desconhecido escreve pela primeira vez.",
          },
          {
            chave: "notifyLawyerHandoff",
            titulo: "Pedido de atendimento humano",
            descricao:
              "Quando o assistente passa a conversa para alguém do escritório.",
          },
          {
            chave: "notifyLawyerNewDocument",
            titulo: "Arquivo recebido",
            descricao:
              "Quando um lead ou cliente envia documento, imagem ou vídeo pelo WhatsApp.",
          },
          {
            chave: "notifyLawyerNewCustomer",
            titulo: "Novo cliente",
            descricao:
              "Quando alguém da equipe cadastra um cliente ou converte um lead.",
          },
        ],
      },
      {
        titulo: "Feedbacks",
        avisos: [
          {
            chave: "notifyLawyerNewMarkLead",
            titulo: "Feedback de lead",
            descricao:
              "Quando o assistente registra um feedback dado por um lead na conversa.",
          },
          {
            chave: "notifyLawyerNewMarkCustomer",
            titulo: "Feedback de cliente",
            descricao:
              "Quando o assistente registra um feedback dado por um cliente na conversa.",
          },
        ],
      },
      {
        titulo: "Agenda",
        avisos: [
          {
            chave: "notifyLawyerNewEvent",
            titulo: "Novo compromisso",
            descricao:
              "Quando outra pessoa da equipe marca um compromisso na agenda.",
          },
          {
            chave: "notifyLawyerEventReminder",
            titulo: "Lembrete de compromisso",
            descricao:
              "Envia os lembretes do compromisso também para quem o criou.",
          },
        ],
      },
      {
        titulo: "Processos",
        avisos: [
          {
            chave: "notifyLawyerUpdateProcess",
            titulo: "Novos andamentos",
            descricao:
              "Quando o monitoramento encontra andamento novo em um processo.",
          },
        ],
      },
    ],
  },
]

export const CHAVES_DE_AVISO: ChaveDeAviso[] = AVISOS.flatMap((publico) =>
  publico.grupos.flatMap((grupo) => grupo.avisos.map((aviso) => aviso.chave))
)
