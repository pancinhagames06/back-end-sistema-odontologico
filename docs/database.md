# Banco de dados

MySQL 8.4 (Docker), `utf8mb4` / `utf8mb4_0900_ai_ci`, fuso **UTC** (a API verifica ao iniciar).
Schema criado **somente por migrations** (`synchronize: false` em todos os ambientes).

## Tabelas existentes

### `companies` — clínicas (tenant)

| Coluna | Tipo | Regras |
|---|---|---|
| `id` | char(36) | PK, UUID gerado pela aplicação |
| `legal_name` | varchar(150) | razão social |
| `trade_name` | varchar(120) | nome fantasia (exibido no sistema) |
| `cnpj` | char(14) | **UNIQUE** `uq_companies_cnpj`; sem máscara, maiúsculas; `CHECK chk_companies_cnpj_shape` = `^[0-9A-Z]{12}[0-9]{2}$` |
| `email` | varchar(254) | e-mail de contato, minúsculas |
| `phone` | varchar(20) NULL | só dígitos (10 ou 11) |
| `status` | enum(`active`,`inactive`) | padrão `active` |
| `created_at` / `updated_at` | datetime(3) | preenchidos pelo MySQL |

O dígito verificador é validado na aplicação (`common/validators/cnpj.ts`); o `CHECK` garante o formato mesmo
para gravações fora da API.

### `users` — contas de acesso

| Coluna | Tipo | Regras |
|---|---|---|
| `id` | char(36) | PK |
| `name` | varchar(120) | |
| `email` | varchar(254) | **UNIQUE** `uq_users_email`, minúsculas |
| `password_hash` | varchar(255) | Argon2id; nunca selecionado por padrão |
| `role` | enum(`admin`,`dentist`,`client`) | |
| `status` | enum(`active`,`inactive`) | padrão `active` |
| `created_at` / `updated_at` | datetime(3) | |

### `user_companies` — vínculo usuário ↔ clínica

| Coluna | Tipo | Regras |
|---|---|---|
| `user_id` | char(36) | PK composta; FK → `users.id` (RESTRICT) |
| `company_id` | char(36) | PK composta; FK → `companies.id` (RESTRICT); índice `idx_user_companies_company` |
| `created_at` | datetime(3) | |

## Migrations

| Arquivo | Conteúdo |
|---|---|
| `1765890000000-CreateCompaniesAndUsers.ts` | `companies`, `users`, `user_companies` |

Comandos (leem o `.env`):

```bash
npm run migration:run      # aplica as pendentes
npm run migration:revert   # desfaz a última
npm run migration:show     # lista o estado
```

Testado: `run` → `revert` → `run` no MySQL 8.0.46 local; a suíte e2e recria o banco de teste e roda as migrations
a cada execução.

## Próximas tabelas

Ver `architecture.md`, seção 5. Cada uma será documentada aqui quando a migration for criada.
