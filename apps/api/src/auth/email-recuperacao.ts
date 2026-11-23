import type { EmailTransacional } from '@/integrations/brevo/brevo.service';

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** E-mail com o código de recuperação de senha. */
export function emailDeRecuperacao(dados: {
  email: string;
  nome: string;
  codigo: string;
  validadeMinutos: number;
}): EmailTransacional {
  const primeiroNome = dados.nome.trim().split(/\s+/)[0] || 'olá';
  const nome = escaparHtml(primeiroNome);

  return {
    para: { email: dados.email, nome: dados.nome },
    assunto: `${dados.codigo} é o seu código de recuperação da CacIA`,
    texto:
      `Olá, ${primeiroNome}.\n\n` +
      `Seu código para redefinir a senha da CacIA é ${dados.codigo}.\n` +
      `Ele vale por ${dados.validadeMinutos} minutos e só pode ser usado uma vez.\n\n` +
      `Se não foi você quem pediu, ignore este e-mail: sua senha continua a mesma.`,
    html: `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:32px">
          <tr><td>
            <p style="margin:0 0 16px;font-size:16px">Olá, ${nome}.</p>
            <p style="margin:0 0 24px;font-size:16px">Use o código abaixo para redefinir a sua senha da CacIA:</p>
            <p style="margin:0 0 24px;font-size:32px;font-weight:bold;letter-spacing:8px;text-align:center">${dados.codigo}</p>
            <p style="margin:0 0 8px;font-size:14px;color:#52525b">O código vale por ${dados.validadeMinutos} minutos e só pode ser usado uma vez.</p>
            <p style="margin:0;font-size:14px;color:#52525b">Se não foi você quem pediu, ignore este e-mail: sua senha continua a mesma.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}
