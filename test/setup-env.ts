import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

// Testes e2e usam um banco separado (.env.test). Sem o arquivo, falha cedo e com mensagem clara.
const file = resolve(__dirname, '..', '.env.test');
if (!existsSync(file)) {
  throw new Error('Crie o arquivo .env.test (copie de test/test.env.example) apontando para um banco de TESTE.');
}
// parseEnv + atribuição explícita: o process.env do Jest é isolado do process.env real.
for (const [key, value] of Object.entries(parseEnv(readFileSync(file, 'utf8')))) {
  if (process.env[key] === undefined) process.env[key] = value;
}
process.env.ENV_FILE = '.env.test';
if (!/test/i.test(process.env.DB_DATABASE ?? '')) {
  // Proteção: os testes apagam as tabelas. Nunca rodar contra o banco de desenvolvimento.
  throw new Error(`DB_DATABASE="${process.env.DB_DATABASE}" não parece um banco de teste (o nome deve conter "test").`);
}
