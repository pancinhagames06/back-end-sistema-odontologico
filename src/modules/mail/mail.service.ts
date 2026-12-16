import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { AppConfig } from '../../config/configuration';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Envio de e-mail por SMTP (nodemailer). Em desenvolvimento aponta para o Mailpit do compose.yaml
 * (nada sai para a internet; os e-mails aparecem em http://localhost:8025). Em produção, um SMTP real.
 * Logs nunca incluem o destinatário nem o conteúdo.
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<AppConfig, true>) {
    const mail = config.get('mail', { infer: true });
    this.from = mail.from;
    this.transporter = createTransport({
      host: mail.host,
      port: mail.port,
      secure: mail.secure, // true = TLS direto (porta 465); false = STARTTLS quando o servidor oferecer
      auth: mail.user ? { user: mail.user, pass: mail.password ?? '' } : undefined,
      connectionTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transporter.sendMail({ from: this.from, ...message });
    this.logger.log(`E-mail enviado: "${message.subject}"`);
  }

  onModuleDestroy(): void {
    this.transporter.close();
  }
}
