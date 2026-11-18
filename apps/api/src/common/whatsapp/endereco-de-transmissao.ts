/**
 * Endereços do WhatsApp que não são uma pessoa nem um grupo:
 *
 * - `status@broadcast`: os status (stories). O status de um contato chega como
 *   mensagem vinda deste endereço, e ENVIAR para ele publica no status do
 *   próprio número do escritório. Foi assim que a IA publicou status no número
 *   de um cliente ao "responder" o status de um contato.
 * - `<id>@broadcast`: listas de transmissão.
 * - `<id>@newsletter`: canais.
 *
 * Nada que venha desses endereços é conversa, e nada pode ser enviado para eles.
 */
export function ehEnderecoDeTransmissao(
  endereco: string | null | undefined,
): boolean {
  if (!endereco) return false;
  return /@(broadcast|newsletter)$/i.test(endereco.trim());
}
