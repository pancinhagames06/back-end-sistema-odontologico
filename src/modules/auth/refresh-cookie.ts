import type { CookieOptions, Request, Response } from 'express';
import { API_PREFIX } from '../../app.setup';

export const REFRESH_COOKIE = 'odonto_refresh';

/**
 * Cookie do refresh token:
 * - httpOnly: o JavaScript da página não lê (protege contra XSS);
 * - SameSite=Strict: não é enviado por outros sites (protege contra CSRF);
 * - Path=/api/v1/auth: só vai nas rotas de autenticação, não em toda requisição;
 * - Secure em produção (só HTTPS).
 */
function options(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'strict', path: `/${API_PREFIX}/auth` };
}

export function setRefreshCookie(res: Response, token: string, expiresAt: Date, secure: boolean): void {
  res.cookie(REFRESH_COOKIE, token, { ...options(secure), expires: expiresAt });
}

export function clearRefreshCookie(res: Response, secure: boolean): void {
  res.clearCookie(REFRESH_COOKIE, options(secure));
}

export function readRefreshCookie(req: Request): unknown {
  return (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
}
