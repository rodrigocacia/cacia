import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface EmailTransacional {
  para: { email: string; nome?: string };
  assunto: string;
  html: string;
  texto: string;
}

/**
 * Brevo — e-mail transacional (recuperação de senha e afins).
 *
 * O remetente precisa estar validado no painel da Brevo; endereço não
 * validado faz a API recusar o envio.
 */
@Injectable()
export class BrevoService {
  private readonly logger = new Logger(BrevoService.name);
  private readonly apiKey: string;
  private readonly remetente: { email: string; name: string };

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('BREVO_API_KEY') ?? '';
    this.remetente = {
      email: this.config.get<string>('EMAIL_FROM_ADDRESS') ?? '',
      name: this.config.get<string>('EMAIL_FROM_NAME') ?? 'CacIA',
    };

    if (!this.estaConfigurado()) {
      this.logger.warn(
        'BREVO_API_KEY ou EMAIL_FROM_ADDRESS ausente — e-mails não serão enviados',
      );
    }
  }

  estaConfigurado(): boolean {
    return this.apiKey !== '' && this.remetente.email !== '';
  }

  async enviar(email: EmailTransacional): Promise<void> {
    if (!this.estaConfigurado()) {
      throw new Error('Brevo não está configurada');
    }

    const resposta = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': this.apiKey },
      body: JSON.stringify({
        sender: this.remetente,
        to: [{ email: email.para.email, name: email.para.nome }],
        subject: email.assunto,
        htmlContent: email.html,
        textContent: email.texto,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!resposta.ok) {
      const detalhe = await resposta.text().catch(() => '');
      throw new Error(`Brevo -> ${resposta.status} ${detalhe}`);
    }
  }
}
