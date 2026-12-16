import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Carrega um arquivo .env (nativo do Node 20.12+), sem sobrescrever variáveis já definidas no ambiente. */
export function loadEnvFile(file = process.env.ENV_FILE ?? '.env'): void {
  const path = resolve(process.cwd(), file);
  if (existsSync(path)) process.loadEnvFile(path);
}
