# Sistema Odontológico — Backend

API do TCC: NestJS 11 + TypeORM + MySQL 8.4 (Docker Compose), com isolamento por clínica.
Front-end: `../odonto-frontend`. Regras de trabalho: [`README_DESENVOLVIMENTO_BACKEND.md`](README_DESENVOLVIMENTO_BACKEND.md).

> **Situação:** Etapa 5 (autenticação) aguardando aprovação. Já funciona: cadastro de clínica com CNPJ, login JWT,
> `/auth/me`, isolamento por clínica e perfis. As rotas dos módulos de negócio vêm na Etapa 6.

## Pré-requisitos

- Node.js **22.12 ou superior** (`node -v`)
- Docker Desktop (com Docker Compose)

## Primeira execução

```bash
# 1. Dependências (versões fixadas)
npm install

# 2. Variáveis de ambiente — copie e troque as senhas (senhas com # $ ou espaço: entre aspas duplas)
cp .env.example .env                       # PowerShell: Copy-Item .env.example .env
cp test/test.env.example .env.test         # PowerShell: Copy-Item test/test.env.example .env.test
#    no .env.test, use a mesma DB_PASSWORD do .env (o banco de teste é odonto_test)

# 3. MySQL e Mailpit no Docker (cria também o banco de testes odonto_test)
docker compose up -d
docker compose ps               # aguarde o MySQL ficar "healthy"

# 4. Tabelas
npm run migration:run

# 5. Conferir
npm test                        # unitários
npm run test:e2e                # ponta a ponta (usa o banco odonto_test)

# 6. API
npm run start:dev
```

- API: http://localhost:3000/api/v1
- Saúde: http://localhost:3000/api/v1/health
- Documentação (Swagger): http://localhost:3000/docs
- E-mails de desenvolvimento (Mailpit): http://localhost:8025 — o "esqueci minha senha" chega aqui, nada sai para a internet

### Exemplo: cadastrar uma clínica

```bash
curl -X POST http://localhost:3000/api/v1/companies \
  -H "Content-Type: application/json" \
  -d '{"company":{"legalName":"Clínica Demo Ltda.","tradeName":"Clínica Demo","cnpj":"12.ABC.345/01DE-35","email":"contato@demo.test"},"admin":{"name":"Ana","email":"ana@demo.test","password":"senhaForte123"}}'
```

### Exemplo: entrar e usar o token

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ana@demo.test","password":"senhaForte123"}'
# copie o accessToken da resposta (vale 15 min)
curl http://localhost:3000/api/v1/auth/me -H "Authorization: Bearer <accessToken>"
```

O login também grava o cookie httpOnly `odonto_refresh`. Para renovar sem senha, guarde e reenvie o cookie:

```bash
curl -c cookies.txt -X POST http://localhost:3000/api/v1/auth/login -H "Content-Type: application/json" -d '{"email":"ana@demo.test","password":"senhaForte123"}'
curl -b cookies.txt -c cookies.txt -X POST http://localhost:3000/api/v1/auth/refresh   # novo accessToken
curl -b cookies.txt -X POST http://localhost:3000/api/v1/auth/logout                   # encerra a sessão
```

### Exemplo: recuperar a senha

```bash
curl -X POST http://localhost:3000/api/v1/auth/forgot-password -H "Content-Type: application/json" -d '{"email":"ana@demo.test"}'
# abra http://localhost:8025, copie o token do link e:
curl -X POST http://localhost:3000/api/v1/auth/reset-password -H "Content-Type: application/json" -d '{"token":"<token>","password":"novaSenha456"}'
```

No Swagger (`/docs`), clique em **Authorize** e cole o token para testar as rotas protegidas.

## Testes

```bash
npm test                         # unitários
npm run test:e2e                 # ponta a ponta (precisa do MySQL do compose e do .env.test)
```

O `.env.test` aponta para o banco `odonto_test`, que é **apagado e recriado** a cada execução. Sem esse arquivo, ou
se o nome do banco não tiver "test", a suíte se recusa a rodar (proteção para não apagar o banco de desenvolvimento).

Detalhes e últimos resultados em [`docs/testing.md`](docs/testing.md).

## Scripts

| Script | O que faz |
|---|---|
| `start:dev` | API com recarga automática |
| `build` / `start:prod` | Compila para `dist/` / roda a versão compilada |
| `typecheck` | Checagem de tipos |
| `lint` · `lint:fix` | ESLint |
| `migration:run` · `migration:revert` · `migration:show` | Migrations |
| `test` · `test:e2e` · `test:cov` | Testes |

## Problemas comuns

- **`Access denied for user 'odonto_app'`**: confira se `DB_PASSWORD` e `MYSQL_PASSWORD` são iguais e, se
  tiverem `#`, `$`, espaço ou aspas, coloque-as **entre aspas duplas** no `.env`. Sem aspas, o Node corta a senha no
  `#` e o Docker não. Se você trocou a senha **depois** de subir o MySQL pela primeira vez, o container continua com
  a senha antiga: rode `docker compose down -v` e `docker compose up -d` (apaga os dados locais do banco).
- **"O MySQL está com fuso diferente de UTC"**: a API se recusa a subir para não gravar datas erradas. Use o
  `compose.yaml` (já configura UTC) ou rode `SET GLOBAL time_zone = '+00:00';`.
- **`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`**: mantenha `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` no `.env` local (MySQL 8 sem TLS).
- **Porta 3306 ocupada** (MySQL instalado no Windows): troque `MYSQL_PORT` e `DB_PORT` no `.env` (ex.: 3307).
- **Script de inicialização do MySQL não roda** depois de editado: ele só executa quando o volume é criado.
  `docker compose down -v` apaga o volume (e os dados) e recria tudo.

## Documentação

| Documento | Conteúdo |
|---|---|
| [`docs/scope.md`](docs/scope.md) | Escopo aprovado (Etapa 1) |
| [`docs/architecture.md`](docs/architecture.md) | Módulos, camadas, versões, modelo de dados |
| [`docs/multi-tenancy.md`](docs/multi-tenancy.md) | Isolamento por clínica e exceções |
| [`docs/authentication.md`](docs/authentication.md) | Senhas, JWT, perfis |
| [`docs/api-conventions.md`](docs/api-conventions.md) | Rotas, erros, paginação |
| [`docs/database.md`](docs/database.md) | Tabelas e migrations |
| [`docs/modules/`](docs/modules/users.md) | Regras e rotas de cada módulo (Etapa 6): [usuários](docs/modules/users.md), [pacientes e anamnese](docs/modules/patients.md), [minha conta](docs/modules/account.md), [procedimentos](docs/modules/procedures.md), [relatórios](docs/modules/reports.md), [contrato padrão](docs/modules/contract-templates.md), [portal do cliente](docs/modules/client-portal.md), [painel do admin](docs/modules/admin-dashboard.md) |
| [`docs/testing.md`](docs/testing.md) | Como testar e o que está coberto |
| [`docs/development-workflow.md`](docs/development-workflow.md) | Situação de cada etapa |
| [`docs/decisions/`](docs/decisions/README.md) | Decisões (ADR) |
