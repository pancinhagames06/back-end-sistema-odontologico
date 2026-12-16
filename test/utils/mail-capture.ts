import type { MailMessage } from '../../src/modules/mail/mail.service';

/** Substitui o MailService nos testes: guarda os e-mails em memória em vez de enviar. */
export class MailCapture {
  readonly sent: MailMessage[] = [];
  /** Quando definido, o próximo envio falha (simula SMTP fora do ar). */
  failNext: Error | null = null;

  send(message: MailMessage): Promise<void> {
    if (this.failNext) {
      const error = this.failNext;
      this.failNext = null;
      return Promise.reject(error);
    }
    this.sent.push(message);
    return Promise.resolve();
  }

  clear(): void {
    this.sent.length = 0;
    this.failNext = null;
  }

  onModuleDestroy(): void {}
}
