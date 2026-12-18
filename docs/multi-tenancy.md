# Multi-tenancy: isolamento por clínica

Status: **Etapa 4 — implementado e testado** (aguardando aprovação). A ligação com o login (JWT → contexto) é feita
na Etapa 5: o guard de autenticação chamará `TenantContextResolver.resolve()` e `RequestContextStore.set()`.

## 1. Modelo

- **Tenant = clínica** (`companies`).
- Banco e tabelas compartilhados; toda tabela de dados de clínica tem `company_id` (`char(36)`, `NOT NULL`,
  chave estrangeira para `companies.id`, indexada).
- **Paciente é cadastrado por clínica** (decisão D1-A, [ADR-0001](decisions/0001-paciente-por-clinica.md)).
  Se o mesmo paciente for atendido em duas clínicas, existem dois cadastros independentes, cada um com sua
  anamnese. Uma clínica nunca lê o cadastro da outra.

## 2. Exceções documentadas

| Tabela | Por que não tem `company_id` | Como é protegida |
|---|---|---|
| `companies` | É o próprio tenant | Leitura só da clínica do contexto; criação apenas pelo cadastro público |
| `users` | O e-mail é único no sistema (login) e o cliente pode ser atendido por várias clínicas | Admin só vê usuários vinculados à sua clínica (via `user_companies` ou `patient_accounts`), na consulta `UsersService.scopedQuery`; fora disso, 404 (testado em `users.e2e-spec.ts`). Dados pessoais de cliente não são alterados por nenhum admin (D19); status de conta usada por duas clínicas também não |
| `auth_sessions`, `auth_refresh_tokens`, `password_reset_tokens` | Pertencem ao usuário (login, sessão, senha), antes de existir contexto de clínica | Acessadas só pelo módulo de autenticação, sempre por hash do token ou id da sessão do próprio token; a sessão guarda a clínica do login e o guard confere que é a mesma do token |

**Portal do cliente (cross-tenant controlado, D2 — [ADR-0002](decisions/0002-portal-do-cliente.md)).**
O escopo do cliente não é uma clínica: é o conjunto de cadastros de paciente ligados à conta dele em
`patient_accounts`. Ele só lê relatórios **compartilhados** desses cadastros, de qualquer clínica. Não escreve nada
em dados clínicos. Essa é a única leitura entre clínicas do sistema, e é coberta por testes próprios.

**Dados pessoais pelo próprio paciente (D19, `/me/personal-data` e `/me/email`).** O paciente atualiza nome, telefone,
nascimento e e-mail nos cadastros de paciente **ligados à conta dele** em `patient_accounts`, em qualquer clínica. O
alcance vem sempre do usuário do token (nunca de um id enviado), toca só os campos pessoais (nunca anamnese ou dados
clínicos) e é a única escrita entre clínicas do sistema (testado em `account.e2e-spec.ts`).

## 3. Origem do contexto (Etapa 4/5)

1. O token JWT traz apenas `sub` (id do usuário), `role` e `cid` (clínica ativa do login), ver `authentication.md`.
2. A cada requisição, o servidor **confirma no banco** que o usuário está ativo e que o vínculo
   `user_companies (user_id, cid)` existe e a clínica está ativa. Token de vínculo removido ou clínica desativada → 401.
3. O contexto `{ userId, role, companyId }` fica num `AsyncLocalStorage` (escopo da requisição; nada global).
4. **`company_id` nunca é lido do corpo, da query ou de cabeçalhos.** O `ValidationPipe` com `forbidNonWhitelisted`
   recusa `company_id`/`companyId` em qualquer corpo (já testado no cadastro de clínica).

## 4. Aplicação do filtro ✅

Peças (em `src/common/tenancy/`):

| Peça | O que faz |
|---|---|
| `RequestContextStore` | Contexto por requisição em `AsyncLocalStorage` (nada global). Imutável; definido **uma vez** por requisição. |
| `RequestContextMiddleware` | Abre um escopo vazio para **cada** requisição HTTP (todas as rotas). |
| `TenantContextResolver` | Monta o contexto a partir do id do usuário, consultando o banco (usuário ativo, vínculo, clínica ativa). Falha → 401 `SESSION_INVALID`. |
| `TenantScopedRepository` / `TenantScopedIdRepository` | Base dos repositórios de dados de clínica. |

Regras do repositório com escopo:
- **Leituras** (`find`, `findOne`, `findById`, `count`, `exists`): o `company_id` do contexto entra em **cada**
  condição, inclusive em listas "OU". Filtro com `company_id` de outra clínica → `TenantViolationError`.
- **Criação** (`create`): `company_id` vem do contexto; valor diferente no dado → `TenantViolationError`.
- **Gravação** (`save`): recusa entidade de outra clínica e, se já existe registro com a mesma chave primária,
  confere no banco que ele é da mesma clínica (impede sobrescrever registro de outra clínica forjando o id).
- **Atualização** (`update`, `updateById`): `WHERE` sempre com `company_id`; devolve linhas afetadas (0 = não existe
  para esta clínica → o service responde 404). Patch com `company_id` → `TenantViolationError`.
- **Sem contexto** ou contexto sem clínica (cliente) → `MissingRequestContextError`. Nada roda "sem filtro".
- `TenantViolationError` e `MissingRequestContextError` viram **500** (erro de programação), com mensagem genérica.

Repositórios concretos: `PatientsRepository`, `AnamnesesRepository`, `PatientAccountsRepository`,
`ProceduresRepository`, `ReportsRepository`, `ReportTeethRepository`, `ContractTemplatesRepository`,
`DentistProfilesRepository`.

Uso típico (Etapa 6):

```ts
const patient = await this.patients.findById(id);   // de outra clínica => null
if (!patient) throw notFound();                     // 404, não 403
await this.reports.save(this.reports.create({ patientId: patient.id, ... }));  // company_id do contexto
```

Além disso:
- Buscas por id de outra clínica retornam **404** (não 403), para não confirmar que o registro existe.
- Relacionamentos no mesmo tenant garantidos **pelo banco** com chaves estrangeiras compostas (ver `database.md`):
  relatório ↔ paciente, relatório ↔ procedimento (mesmo paciente), procedimento ↔ paciente, anamnese ↔ paciente,
  conta do cliente ↔ cadastro, dentes ↔ relatório, e qualquer profissional ↔ clínica (via `user_companies`).
- Consultas administrativas cross-tenant: **não existem** nesta versão.

## 5. Testes

Já cobertos (`test/tenancy.e2e-spec.ts`, MySQL real, duas clínicas com o mesmo CPF de paciente):
A não lista, não consulta por id, não altera e não sobrescreve (id forjado) registros de B; filtros e dados com
`company_id` de B são recusados; registro não muda de clínica; nada roda sem contexto; 11 tentativas de relação entre
clínicas barradas pelo banco; 40 operações simultâneas de A e B sem mistura de contexto; resolução do contexto (vínculo,
usuário/clínica desativados, clínica pedida sem vínculo, cliente com cadastros em várias clínicas).

Obrigatórios a cada módulo da Etapa 6 (pela API HTTP):

Para cada recurso de clínica, testes e2e com duas clínicas (A e B):

- A não lista registros de B.
- A não consulta, não altera e não "exclui"/desativa registro de B por id (404).
- `company_id` no corpo é recusado (400) e não troca o tenant.
- Criação grava o `company_id` do contexto.
- Não é possível associar registro de A a registro de B (ex.: relatório de A em procedimento de B).
- Requisições simultâneas de A e B não misturam contexto.
- Portal do cliente: vê relatórios compartilhados dos seus cadastros em A e B; não vê não compartilhados nem de
  outros pacientes.
