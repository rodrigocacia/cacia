"use client"

import { useState } from "react"
import clsx from "clsx"

/**
 * Foto do perfil do WhatsApp do contato, com as iniciais como reserva.
 *
 * O link é do próprio WhatsApp e expira em alguns dias; se não carregar, as
 * iniciais aparecem no lugar até a API buscar um link novo.
 */
export function FotoDoContato({
  nome,
  foto,
  className = "h-9 w-9",
}: {
  nome: string
  foto?: string | null
  className?: string
}) {
  const [falhou, setFalhou] = useState(false)

  if (foto && !falhou) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- link do WhatsApp, temporário e fora do otimizador do Next
      <img
        src={foto}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFalhou(true)}
        className={clsx("shrink-0 rounded-full object-cover", className)}
      />
    )
  }

  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("")

  return (
    <span
      className={clsx(
        "flex shrink-0 items-center justify-center rounded-full bg-nevoa text-xs font-semibold text-turquesa-profundo",
        className
      )}
    >
      {iniciais || "?"}
    </span>
  )
}
