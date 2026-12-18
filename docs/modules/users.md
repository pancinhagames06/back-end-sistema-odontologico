# Módulo de usuários (administração da clínica)

Status: **Etapa 6.1 — implementado e testado** (aguardando aprovação). Tela do front: Admin › Usuários.

Todas as rotas exigem perfil **admin** (`@Roles(UserRole.Admin)`). Dentista e cliente recebem 403 `FORBIDDEN_ROLE`.

## Rotas

| Rota | O que faz |
|---|---|
| `GET /api/v1/users?q=&role=&status=&page=&pageSize=` | Lista paginada, em ordem de nome |
| `GET /api/v1/users/:id` | Detalhe (dados de dentista ou de cliente) |
| `POST /api/v1/users` | Cria dentista, cliente ou admin na clínica do admin |
| `PATCH /api/v1/users/:id` | Edita só os campos enviados |
| `PATCH /api/v1/users/:id/status` | `{ "status": "active" \| "inactive" }` |

## Escopo (quem o admin vê)

`users` não tem `company_id` (o e-mail é o login, único no sistema). O admin vê:
- admins e dentistas **vinculados à sua clínica** (`user_companies`);
- clientes com **cadastro de paciente na sua clínica** (`patient_accounts`), como em R20.

Qualquer outro usuário responde **404**, como registro de outra clínica. A clínica vem sempre do contexto
autenticado; `companyId` enviado no corpo ou na query é recusado ("Campo não permitido.").

## Regras

- **Criação** (R19). Senha inicial na política de sempre. Dentista exige CRO e especialidade. Cliente exige CPF
  (11 dígitos, com ou sem máscara); telefone opcional.
- **Conta de cliente (D3/D4, D18).** O vínculo é pelo CPF do cadastro de paciente nesta clínica:
  - CPF já cadastrado pelo dentista e sem conta → a conta nova é ligada a esse cadastro (o cadastro não muda);
  - CPF já cadastrado e com conta → 409 `PATIENT_HAS_ACCOUNT`;
  - CPF novo → o cadastro do paciente é criado junto (como o front faz hoje);
  - e-mail de um cliente que já tem conta em outra clínica **e** com o mesmo CPF → a conta existente é ligada ao
    cadastro desta clínica (`linkedExistingAccount: true`); a senha enviada é ignorada e o cliente continua com a dele;
  - e-mail de outra pessoa (CPF diferente, ou alguém da equipe) → 409 `USER_EMAIL_TAKEN`, sem dizer por quê.
- **Edição.** O cargo não muda; senha só pelo próprio usuário (módulo de conta). Campo de outro cargo (ex.: CPF em
  dentista) → 400. Cliente: nome e e-mail mudam na conta e no cadastro desta clínica; CPF e telefone, só no cadastro
  desta clínica.
- **Conta de cliente compartilhada** com outra clínica (`client.accountShared: true`): nome, e-mail e status da conta
  não podem ser mudados por um admin (409 `CLIENT_ACCOUNT_SHARED`), porque afetariam a outra clínica. O telefone e o
  CPF do cadastro desta clínica continuam editáveis. O admin fica sabendo só que a conta é compartilhada, nunca qual
  é a outra clínica.
- **Desativar.** Não existe exclusão (D11). O admin não desativa a si mesmo (409 `CANNOT_DEACTIVATE_SELF`).
  Desativar encerra todas as sessões na hora (access e refresh). Repetir o status atual devolve 200 sem auditar.
- **Busca** `q`: nome ou e-mail, sem diferenciar maiúsculas nem acentos (collation `utf8mb4_0900_ai_ci`);
  `%` e `_` são tratados como texto.
- **Auditoria:** `user.create`, `user.link_account`, `user.update`, `user.deactivate`, `user.activate` (com o admin,
  a clínica e o IP; sem dados pessoais).

## Respostas

- Lista: `{ data: [{ id, name, email, role, status, createdAt }], meta: { page, pageSize, total, totalPages } }`.
- Detalhe: o mesmo + `updatedAt`, `dentist: { cro, specialty } | null`, `client: { patientId, cpf, phone, accountShared } | null`.
- Criação: `{ user: <detalhe>, linkedExistingAccount }`.

Nenhuma resposta tem senha ou hash (testado).

## Ajustes no front (etapa de integração)

- A lista passa a vir paginada da API (hoje filtra tudo no navegador).
- O modal de edição deve usar o `GET /users/:id` para preencher CPF, telefone, CRO e especialidade.
- Mostrar o aviso quando `accountShared` for `true` (campos de nome e e-mail bloqueados).
- Mensagem da criação quando `linkedExistingAccount` for `true`: "O paciente já tinha conta; ela foi ligada a esta
  clínica e ele continua usando a senha dele."
