# Multi-tenancy: isolamento por clínica

Status: **Etapa 2 — proposta para aprovação.** Implementação na Etapa 4. Já implementado: tabelas `companies` e
`user_companies` e a regra de que o cadastro de clínica define vínculo e cargo no servidor.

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
| `users` | O e-mail é único no sistema (login) e o cliente pode ser atendido por várias clínicas | Admin só vê usuários vinculados à sua clínica (via `user_companies` ou `patient_accounts`) |

**Portal do cliente (cross-tenant controlado, D2 — [ADR-0002](decisions/0002-portal-do-cliente.md)).**
O escopo do cliente não é uma clínica: é o conjunto de cadastros de paciente ligados à conta dele em
`patient_accounts`. Ele só lê relatórios **compartilhados** desses cadastros, de qualquer clínica. Não escreve nada
em dados clínicos. Essa é a única leitura entre clínicas do sistema, e é coberta por testes próprios.

## 3. Origem do contexto (Etapa 4/5)

1. O token JWT traz apenas `sub` (id do usuário), `role` e `cid` (clínica ativa do login), ver `authentication.md`.
2. A cada requisição, o servidor **confirma no banco** que o usuário está ativo e que o vínculo
   `user_companies (user_id, cid)` existe e a clínica está ativa. Token de vínculo removido ou clínica desativada → 401.
3. O contexto `{ userId, role, companyId }` fica num `AsyncLocalStorage` (escopo da requisição; nada global).
4. **`company_id` nunca é lido do corpo, da query ou de cabeçalhos.** O `ValidationPipe` com `forbidNonWhitelisted`
   recusa `company_id`/`companyId` em qualquer corpo (já testado no cadastro de clínica).

## 4. Aplicação do filtro

- `TenantScopedRepository<T>` (em `common/tenancy/`): toda consulta recebe `where company_id = contexto` de forma
  automática; `create` atribui o `company_id` do contexto; `update`/`delete` incluem `company_id` no `WHERE` e
  retornam 404 se não afetarem linha.
- Buscas por id de outra clínica retornam **404** (não 403), para não confirmar que o registro existe.
- Relacionamentos validados no mesmo tenant: relatório ↔ paciente, relatório ↔ procedimento, procedimento ↔
  paciente, dentista ↔ clínica. Chaves estrangeiras compostas `(company_id, id)` onde o MySQL permitir, para que o
  próprio banco impeça associação entre clínicas.
- Consultas administrativas cross-tenant: **não existem** nesta versão.

## 5. Testes obrigatórios (a cada módulo da Etapa 6)

Para cada recurso de clínica, testes e2e com duas clínicas (A e B):

- A não lista registros de B.
- A não consulta, não altera e não "exclui"/desativa registro de B por id (404).
- `company_id` no corpo é recusado (400) e não troca o tenant.
- Criação grava o `company_id` do contexto.
- Não é possível associar registro de A a registro de B (ex.: relatório de A em procedimento de B).
- Requisições simultâneas de A e B não misturam contexto.
- Portal do cliente: vê relatórios compartilhados dos seus cadastros em A e B; não vê não compartilhados nem de
  outros pacientes.
