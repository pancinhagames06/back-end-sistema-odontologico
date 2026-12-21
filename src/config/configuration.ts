/** Configuração tipada, montada a partir das variáveis de ambiente já validadas (ver validation.ts). */
export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
    /** Necessário no MySQL 8 sem TLS (caching_sha2_password). Use só em rede local/Docker. */
    allowPublicKeyRetrieval: boolean;
  };
  jwt: { secret: string; expiresIn: string };
  session: {
    refreshTtlDays: number;
    maxDays: number;
    reuseGraceSeconds: number;
    cookieSecure: boolean;
  };
  storageDir: string;
  frontendUrl: string;
  passwordResetTtlMinutes: number;
  mail: { host: string; port: number; secure: boolean; user?: string; password?: string; from: string };
  throttle: { ttlMs: number; limit: number };
}

export default (): AppConfig => ({
  nodeEnv: (process.env.NODE_ENV as AppConfig['nodeEnv']) ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USERNAME ?? '',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_DATABASE ?? '',
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? '',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
  },
  session: {
    refreshTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
    maxDays: Number(process.env.SESSION_MAX_DAYS ?? 30),
    reuseGraceSeconds: Number(process.env.REFRESH_REUSE_GRACE_SECONDS ?? 10),
    // Padrão: Secure em produção, desligado em desenvolvimento (http://localhost).
    cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
  },
  storageDir: process.env.STORAGE_DIR ?? './storage',
  frontendUrl: (process.env.FRONTEND_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
  passwordResetTtlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES ?? 30),
  mail: {
    host: process.env.MAIL_HOST ?? 'localhost',
    port: Number(process.env.MAIL_PORT ?? 1025),
    secure: process.env.MAIL_SECURE === 'true',
    user: process.env.MAIL_USER || undefined,
    password: process.env.MAIL_PASSWORD || undefined,
    from: process.env.MAIL_FROM ?? 'Sistema Odontológico <nao-responda@odonto.local>',
  },
  throttle: {
    ttlMs: Number(process.env.THROTTLE_TTL_MS ?? 60000),
    limit: Number(process.env.THROTTLE_LIMIT ?? 100),
  },
});
