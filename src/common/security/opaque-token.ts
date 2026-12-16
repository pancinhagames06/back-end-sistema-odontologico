import { createHash, randomBytes } from 'node:crypto';

/** Token aleatório de 256 bits, seguro para URL e cookie. Vai só para o cliente; o banco guarda o hash. */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 em hex (64 caracteres). Suficiente para tokens aleatórios de alta entropia (não são senhas). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Forma esperada do token (43 caracteres base64url). Evita consultar o banco com lixo. */
export function looksLikeOpaqueToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}
