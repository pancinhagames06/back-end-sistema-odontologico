# Banco de dados

MySQL 8.4 (Docker), `utf8mb4` / `utf8mb4_0900_ai_ci`, fuso **UTC** (a API verifica ao iniciar).
Schema criado **somente por migrations** (`synchronize: false` em todos os ambientes).

## Convenções

- Ids `char(36)` (UUID v4) gerados pela aplicação (`UuidEntity`); datas `datetime(3)` preenchidas pelo MySQL.
- Colunas `date` (ex.: `patients.birth_date`) chegam à aplicação como texto `YYYY-MM-DD` (`dateStrings: ['DATE']`),
  sem conversão de fuso. Sem isso, a data "voltava um dia" em computadores no fuso de São Paulo (Etapa 6.2).
- Toda tabela de dados de clínica tem `company_id NOT NULL` + FK para `companies`.
- **Relações usam chaves estrangeiras compostas que incluem `company_id`**: o banco recusa ligar um registro de uma
  clínica a um registro de outra, mesmo se a aplicação errar (ADR-0009).
- Profissionais são referenciados por `(user_id, company_id) → user_companies`: só quem tem vínculo com a clínica
  pode ser autor/responsável.
- Sem `ON DELETE CASCADE`: dados clínicos não são excluídos (ADR-0006). Todas as FKs são `RESTRICT`.
- As entidades TypeORM têm só colunas (sem decorators de relação). FKs, índices e `CHECK` vivem nas migrations.
  ⚠️ Não use `migration:generate` sem revisar: como as FKs não estão nas entidades, ele propõe apagá-las.
  Migrations são escritas à mão.

## Diagrama

```text
companies ─┬─< user_companies >── users ──< patient_accounts >─┐
           │        │  (user_id, company_id)                    │
           │        ├──< dentist_profiles                       │
           │        │                                           │
           └─< patients (company_id, id) ───────────────────────┘
                 ├──< anamneses (1:1)
                 ├──< procedures (company_id, patient_id, id)
                 └──< reports ──< report_teeth
                        └── procedure_id? → procedures (mesmo paciente e clínica)
           contract_templates (1 por dentista)      audit_logs (somente inserção)
```

## Tabelas

### `companies` — clínicas (tenant)
| Coluna | Tipo | Regras |
|---|---|---|
| `id` | char(36) | PK |
| `legal_name` / `trade_name` | varchar(150) / varchar(120) | razão social / nome fantasia |
| `cnpj` | char(14) | **UNIQUE**; `CHECK ^[0-9A-Z]{12}[0-9]{2}$` (numérico ou alfanumérico) |
| `email` / `phone` | varchar(254) / varchar(20) NULL | |
| `status` | enum(`active`,`inactive`) | clínica inativa corta o acesso da equipe |

### `users` — contas de acesso (sem `company_id`, ver `multi-tenancy.md`)
`id`, `name`, `email` (**UNIQUE**, minúsculas), `password_hash` (Argon2id, nunca selecionado por padrão),
`role` enum(`admin`,`dentist`,`client`), `status` enum(`active`,`inactive`).

### `user_companies` — vínculo usuário ↔ clínica
PK `(user_id, company_id)`; FKs para `users` e `companies`.

### `dentist_profiles`
PK `user_id`; `company_id`; `cro` varchar(30); `specialty` varchar(80).
FK `(user_id, company_id) → user_companies`.

### `patients` — cadastro do paciente **por clínica** (ADR-0001)
| Coluna | Tipo | Regras |
|---|---|---|
| `id`, `company_id` | char(36) | **UNIQUE (company_id, id)** (alvo das FKs compostas) |
| `name` | varchar(120) | índice `(company_id, name)` para busca |
| `email` | varchar(254) | |
| `cpf` | char(11) | só dígitos (`CHECK`); **UNIQUE (company_id, cpf)** — o mesmo CPF pode existir em outra clínica |
| `phone` / `birth_date` | varchar(20) NULL / date NULL | |
| `created_by` | char(36) NULL | FK `(created_by, company_id) → user_companies` |

### `patient_accounts` — conta do cliente ↔ cadastros
PK `(user_id, patient_id)`; **UNIQUE (patient_id)** (cada cadastro tem no máximo uma conta);
FK `user_id → users`; FK `(company_id, patient_id) → patients (company_id, id)`.

### `anamneses` — uma por cadastro (UNIQUE `patient_id`)
Perguntas críticas `NOT NULL` (resposta explícita obrigatória): `chief_complaint`, `medical_treatment`,
`uses_medications`, `has_allergies`, `pregnancy` enum(`yes`,`no`,`na`), `smoking` enum(`no`,`former`,`yes`).
Opcionais: detalhes de cada resposta, `other_conditions`, `surgeries`, `last_dental_visit`
enum(`lt6`,`6to12`,`gt12`,`never`), `brushing` enum(`lt1`,`1`,`2`,`3plus`), `flossing`
enum(`daily`,`sometimes`,`rarely`), `notes`. `conditions` e `symptoms` são JSON com `CHECK` de array.
FKs `(company_id, patient_id) → patients`, `(filled_by, company_id) → user_companies`.

### `procedures`
`patient_id`, `dentist_id`, `title` varchar(120), `description` text NULL, `status` enum(`in_progress`,`completed`),
`completed_at` NULL, **`contract_signed_at` NOT NULL** (assinado na criação), `contract_template_name` NULL.
`CHECK`: concluído ⇔ `completed_at` preenchido. UNIQUE `(company_id, id)` e `(company_id, patient_id, id)`.
FKs `(company_id, patient_id) → patients`, `(dentist_id, company_id) → user_companies`.

### `reports`
`patient_id`, `dentist_id`, `procedure_id` NULL (NULL = consulta avulsa), `title` varchar(120), `category`
varchar(40), `assessment` text, `observations` text NULL, `shared_with_patient` bool,
**`contract_signed_at` NOT NULL**, `contract_template_name` NULL.
FKs `(company_id, patient_id) → patients`, `(dentist_id, company_id) → user_companies` e
**`(company_id, patient_id, procedure_id) → procedures (company_id, patient_id, id)`**: o procedimento precisa ser do
mesmo paciente e da mesma clínica. Índices: `(company_id, patient_id, created_at)`, `(company_id, created_at)`,
`(patient_id, shared_with_patient, created_at)` (portal do cliente).

### `report_teeth`
PK `(report_id, tooth)`; `CHECK tooth ^[1-4][1-8]$` (FDI permanentes 11–48);
FK `(company_id, report_id) → reports (company_id, id)`.

### `contract_templates` — metadados do PDF (o arquivo fica no armazenamento)
UNIQUE `dentist_id` (um por dentista) e `storage_key`; `mime_type = 'application/pdf'` e
`size_bytes` 1…10 485 760 (`CHECK`); FK `(dentist_id, company_id) → user_companies`.

### `audit_logs` — somente inserção
`id` bigint, `company_id` NULL, `user_id` NULL, `action`, `entity_type`, `entity_id`, `ip`, `created_at`.
Índices `(company_id, created_at)` e `(entity_type, entity_id)`. **Nunca** guarda conteúdo clínico.

### Tabelas de autenticação (Etapa 5.1, ADR-0010)
Sem `company_id` obrigatório, como `users`: pertencem ao usuário, não à clínica.

- **`auth_sessions`** — uma por login: `user_id` FK, `company_id` NULL FK (clínica do login; NULL para cliente),
  `created_at`, `last_used_at`, `absolute_expires_at` (teto), `revoked_at`, `revoked_reason` (`logout`,
  `logout_all`, `password_reset`, `reuse_detected`, `expired`, `access_lost`), `ip`, `user_agent`.
  Índice `(user_id, revoked_at)`.
- **`auth_refresh_tokens`** — um por rotação: `session_id` FK, `token_hash` char(64) UNIQUE (SHA-256; o token em si
  nunca é gravado), `created_at`, `expires_at`, `rotated_at`.
- **`password_reset_tokens`** — `user_id` FK, `token_hash` char(64) UNIQUE, `created_at`, `expires_at`, `used_at`,
  `ip`. Índice `(user_id, created_at)` (limite de 3 por hora).

## Migrations

| Arquivo | Conteúdo |
|---|---|
| `1765890000000-CreateCompaniesAndUsers.ts` | `companies`, `users`, `user_companies` |
| `1765900000000-CreateClinicalTables.ts` | as 9 tabelas clínicas acima |
| `1765910000000-CreateAuthSessions.ts` | as 3 tabelas de autenticação |

```bash
npm run migration:run      # aplica as pendentes
npm run migration:revert   # desfaz a última
npm run migration:show     # lista o estado
```

Testado automaticamente (`test/migrations.e2e-spec.ts`): banco vazio → todas as migrations → schema completo; desfazer
todas → banco vazio; refazer → schema completo. A comparação entidade × banco (`migration:generate --dryrun`) não
acusa diferença de colunas; só as FKs/índices/`CHECK` que existem apenas na migration, por decisão.
