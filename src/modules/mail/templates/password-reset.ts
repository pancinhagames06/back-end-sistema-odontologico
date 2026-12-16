import type { MailMessage } from '../mail.service';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** E-mail de redefinição de senha (texto + HTML simples). Não contém dados além do primeiro nome. */
export function passwordResetMail(to: string, name: string, link: string, ttlMinutes: number): MailMessage {
  const firstName = name.trim().split(/\s+/)[0] ?? '';
  const subject = 'Redefinição de senha — Sistema Odontológico';
  const text = [
    `Olá, ${firstName}.`,
    '',
    'Recebemos um pedido para redefinir a senha da sua conta. Para criar uma nova senha, acesse:',
    link,
    '',
    `O link vale por ${ttlMinutes} minutos e só pode ser usado uma vez.`,
    'Se você não fez este pedido, ignore este e-mail: sua senha continua a mesma.',
  ].join('\n');
  const html = `<!doctype html>
<html lang="pt-BR"><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;line-height:1.5">
  <p>Olá, ${escapeHtml(firstName)}.</p>
  <p>Recebemos um pedido para redefinir a senha da sua conta.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f766e;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none">Criar nova senha</a></p>
  <p style="font-size:13px;color:#6b7280">Ou copie este endereço no navegador:<br>${escapeHtml(link)}</p>
  <p style="font-size:13px;color:#6b7280">O link vale por ${ttlMinutes} minutos e só pode ser usado uma vez.
  Se você não fez este pedido, ignore este e-mail: sua senha continua a mesma.</p>
</body></html>`;
  return { to, subject, text, html };
}
