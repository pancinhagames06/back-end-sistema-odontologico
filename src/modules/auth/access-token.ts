import { UserRole } from '../users/entities/user.entity';

/**
 * Claims do access token (ADR-0003). Somente o necessário: nada de nome, e-mail, CPF ou senha.
 * - sub: id do usuário
 * - role: perfil no momento do login (conferido de novo no banco a cada requisição)
 * - cid: clínica ativa (admin/dentista); ausente para o cliente
 * - sid: sessão de login; sessão revogada (logout, troca de senha, roubo) derruba o token na hora
 */
export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  cid?: string;
  sid: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLES = new Set<string>(Object.values(UserRole));

/** Valida a forma do payload já verificado (assinatura e validade). null = token inválido. */
export function parseAccessToken(payload: unknown): AccessTokenClaims | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const { sub, role, cid, sid } = payload as Record<string, unknown>;
  if (typeof sub !== 'string' || !UUID.test(sub)) return null;
  if (typeof sid !== 'string' || !UUID.test(sid)) return null;
  if (typeof role !== 'string' || !ROLES.has(role)) return null;
  if (cid !== undefined && (typeof cid !== 'string' || !UUID.test(cid))) return null;
  const userRole = role as UserRole;
  // Cliente nunca tem clínica no token; equipe sempre tem.
  if ((userRole === UserRole.Client) !== (cid === undefined)) return null;
  return { sub, role: userRole, sid, ...(cid ? { cid } : {}) };
}

/** "8h" -> 28800. Formato já validado em validateEnv (número + s/m/h/d). */
export function durationToSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) throw new Error(`Duração inválida: ${value}`);
  const unit = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] as 's' | 'm' | 'h' | 'd'];
  return Number(match[1]) * unit;
}
