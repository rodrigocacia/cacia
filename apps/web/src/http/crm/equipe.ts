import { getCookie } from "cookies-next"

import { apiCrm } from "../api-crm"

export type PapelNoEscritorio = "ADMIN" | "USER"

/** Como `GET /offices/current/members` devolve: o usuário achatado, com o papel. */
export interface Membro {
  id: string
  name: string
  email: string
  avatar: string | null
  role: PapelNoEscritorio
  memberSince: string
  /** O dono não pode ser removido nem deixar de ser administrador */
  isOwner: boolean
}

/**
 * Membros do escritório — quem pode ser responsável por um lead.
 *
 * A API amarra o responsável a um membro pela chave estrangeira composta com
 * o escritório: oferecer aqui alguém de fora resultaria num 404 depois de a
 * pessoa já ter escolhido.
 */
export function listarMembros(): Promise<Membro[]> {
  return apiCrm.get("offices/current/members").json<Membro[]>()
}

export interface AgendaDoEscritorio {
  id: string
  title: string
  status: boolean
}

export function listarAgendas(): Promise<AgendaDoEscritorio[]> {
  return apiCrm.get("calendars").json<AgendaDoEscritorio[]>()
}

/** Só funciona para quem já tem conta: a API procura o usuário pelo e-mail. */
export function adicionarMembro(dados: {
  email: string
  role: PapelNoEscritorio
}): Promise<unknown> {
  return apiCrm.post("offices/current/members", { json: dados }).json()
}

export function alterarPapel(
  userId: string,
  role: PapelNoEscritorio
): Promise<unknown> {
  return apiCrm
    .patch(`offices/current/members/${userId}`, { json: { role } })
    .json()
}

export async function removerMembro(userId: string): Promise<void> {
  await apiCrm.delete(`offices/current/members/${userId}`)
}

interface Perfil {
  id: string
  offices: Array<{ id: string; role: PapelNoEscritorio }>
}

export interface EuNoEscritorio {
  userId: string
  administrador: boolean
}

/**
 * Quem sou eu no escritório aberto.
 *
 * Só para a tela se adiantar — quem decide é a API, que recusa a alteração
 * de qualquer forma. O escritório aberto é o do cookie, o mesmo que vai no
 * cabeçalho `x-office-id` de toda requisição.
 */
export async function euNoEscritorio(): Promise<EuNoEscritorio> {
  const perfil = await apiCrm.get("users/me").json<Perfil>()
  const aberto = getCookie("office_id") as string | undefined

  return {
    userId: perfil.id,
    administrador: perfil.offices.some(
      (o) => o.id === aberto && o.role === "ADMIN"
    ),
  }
}

export async function souAdministrador(): Promise<boolean> {
  return (await euNoEscritorio()).administrador
}
