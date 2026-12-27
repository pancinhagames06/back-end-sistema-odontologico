# Módulo de usuários (administração da clínica)

Inclui as rotas da **recepção** para pacientes (D20/D21): `GET /admin/patients`, `POST /admin/patients` e
`POST /admin/patients/:id/access`, liberadas para **admin e recepcionista**.

Status: **Etapa 6.1 — aprovada** (2026-12-18). Tela do front: Admin › Usuários.

As rotas `/users` exigem perfil **admin**; as de `/admin/patients` aceitam **admin ou recepcionista** (D21). Os demais
perfis recebem 403 `FORBIDDEN_ROLE`.

## Rotas

| Rota | O que faz |
|---|---|
| `GET /api/v1/users?q=&role=&status=&page=&pageSize=` | Lista paginada, em ordem de nome |
| `GET /api/v1/users/:id` | Detalhe (dados de dentista ou de cliente) |
| `POST /api/v1/users` | Cria dentista, recepcionista, cliente ou admin na clínica do admin |
| `PATCH /api/v1/users/:id` | Edita admin, recepcionista ou dentista (só os campos enviados); cliente → 409 (D19) |
| `PATCH /api/v1/users/:id/status` | `{ "status": "active" \| "inactive" }` |
| `GET /api/v1/admin/patients?q=&access=with\|without&page=&pageSize=` | Pacientes da clínica com o mínimo: nome, CPF mascarado, se tem acesso (D20) |
| `GET /api/v1/users/:id/photo` | Foto do usuário (do escopo do admin; sem foto → 404 `PHOTO_NOT_FOUND`) |
| `POST /api/v1/admin/patients` | Cadastra paciente com acesso (mesmos campos do cliente, sem o cargo — fixado em cliente no servidor); resposta só com os dados mínimos |
| `POST /api/v1/admin/patients/:id/access` | Cria o acesso (login) de um paciente já cadastrado: `{ password, email? }` |

## Escopo (quem o admin vê)

`users` não tem `company_id` (o e-mail é o login, único no sistema). O admin vê:
- admins, recepcionistas e dentistas **vinculados à sua clínica** (`user_companies`);
- clientes com **cadastro de paciente na sua clínica** (`patient_accounts`), como em R20.

Qualquer outro usuário responde **404**, como registro de outra clínica. A clínica vem sempre do contexto
autenticado; `companyId` enviado no corpo ou na query é recusado ("Campo não permitido.").

## Regras

- **Criação** (R19). Senha inicial na política de sempre. Dentista exige CRO e especialidade. Cliente exige CPF
  (11 dígitos, com ou sem máscara); telefone e nascimento opcionais.
- **Cadastro de paciente pela recepção (D20).** É a criação de cliente acima: cria o cadastro do paciente na clínica e
  a conta de acesso dele, antes da consulta. O dentista não cadastra pacientes.
- **Lista da recepção** (`GET /admin/patients`): só nome, CPF mascarado (`***.456.789-**`), `hasAccess` e data do
  cadastro, para saber se o paciente já existe (minimização, LGPD). Busca por nome (sem acento) ou parte do CPF;
  filtro `access`. Nunca e-mail, telefone, nascimento, anamnese ou relatórios.
- **Criar acesso** (`POST /admin/patients/:id/access`): para paciente já cadastrado sem conta (ex.: cadastrado antes do
  D20). Usa nome, e-mail, CPF, telefone e nascimento do próprio cadastro; o admin define a senha inicial e, se o e-mail
  do cadastro já for usado por outra conta (409 `USER_EMAIL_TAKEN`), pode informar outro `email` de acesso. Mesmas
  regras da criação (D18): paciente que já tem conta → 409 `PATIENT_HAS_ACCOUNT`; outra clínica → 404.
- **Conta de cliente (D3/D4, D18).** O vínculo é pelo CPF do cadastro de paciente nesta clínica:
  - CPF já cadastrado pelo dentista e sem conta → a conta nova é ligada a esse cadastro (o cadastro não muda);
  - CPF já cadastrado e com conta → 409 `PATIENT_HAS_ACCOUNT`;
  - CPF novo → o cadastro do paciente é criado junto (como o front faz hoje);
  - e-mail de um cliente que já tem conta em outra clínica **e** com o mesmo CPF → a conta existente é ligada ao
    cadastro desta clínica (`linkedExistingAccount: true`); a senha enviada é ignorada e o cliente continua com a dele;
  - e-mail de outra pessoa (CPF diferente, ou alguém da equipe) → 409 `USER_EMAIL_TAKEN`, sem dizer por quê.
- **Edição de admin e dentista.** O cargo não muda; senha só pelo próprio usuário. CRO e especialidade só para
  dentista (em outro cargo → 400 "Campo não se aplica a este cargo."); `cpf`/`phone` não existem mais nesta rota.
- **Cliente não é editado pelo admin (D19).** `PATCH /users/:id` de um cliente → 409 `CLIENT_DATA_SELF_ONLY` "Os
  dados pessoais do cliente só podem ser alterados pelo próprio paciente, na conta dele." O paciente altera nome,
  telefone e nascimento em `/me/personal-data` e o e-mail em `/me/email` (ver `modules/account.md`); o CPF é fixo.
  Paciente sem conta: o admin cria a conta (D18) e o próprio paciente corrige.
- **Conta de cliente compartilhada** com outra clínica (`client.accountShared: true`): o status da conta não pode ser
  mudado por um admin (409 `CLIENT_ACCOUNT_SHARED`), porque afetaria a outra clínica. O admin fica sabendo só que a
  conta é compartilhada, nunca qual é a outra clínica.
- **Desativar.** Não existe exclusão (D11). O admin não desativa a si mesmo (409 `CANNOT_DEACTIVATE_SELF`).
  Desativar encerra todas as sessões na hora (access e refresh). Repetir o status atual devolve 200 sem auditar.
- **Busca** `q`: nome ou e-mail, sem diferenciar maiúsculas nem acentos (collation `utf8mb4_0900_ai_ci`);
  `%` e `_` são tratados como texto.
- **Auditoria:** `user.create`, `user.link_account`, `user.update` (admin e dentista), `user.deactivate`, `user.activate` (com o admin,
  a clínica e o IP; sem dados pessoais).

## Respostas

- Lista: `{ data: [{ id, name, email, role, status, createdAt }], meta: { page, pageSize, total, totalPages } }`.
- Detalhe: o mesmo + `updatedAt`, `dentist: { cro, specialty } | null`, `client: { patientId, cpf, phone, accountShared } | null`.
- Criação: `{ user: <detalhe>, linkedExistingAccount }`.

Nenhuma resposta tem senha ou hash (testado).

## Ajustes no front (etapa de integração)

- A lista passa a vir paginada da API (hoje filtra tudo no navegador).
- O modal de edição (só admin e dentista) deve usar o `GET /users/:id` para preencher CRO e especialidade.
- Cliente não tem "Editar" (já feito no front: mostra "Dados alterados pelo paciente").
- Mostrar o aviso quando `accountShared` for `true` (status bloqueado).
- Mensagem da criação quando `linkedExistingAccount` for `true`: "O paciente já tinha conta; ela foi ligada a esta
  clínica e ele continua usando a senha dele."

## Recepcionista (D21)

- Cargo `receptionist`, ligado a **uma** clínica pelo `user_companies`, como admin e dentista. Migration
  `1765920000000-AddReceptionistRole` (só acrescenta o valor ao enum de `users.role`; desfazer recusa se houver
  recepcionistas).
- Criada, editada (nome e e-mail; CRO/especialidade → 400) e desativada **só pelo admin** em `/users`.
- Usa `GET/POST /admin/patients`, `POST /admin/patients/:id/access` e `GET /admin/reports`. A auditoria registra a
  recepcionista como autora (`user.create`, `user.link_account`).
- `POST /admin/patients` fixa o cargo em cliente no servidor: mesmo enviando `role`, nunca cria equipe. CPF com conta
  em outra clínica → a conta é só ligada (D18), sem trocar a senha.
- Sem acesso (403): `/users`, `/admin/dashboard`, `/patients` (e anamnese), `/procedures`, `/reports`,
  `/me/contract-template`, `/me/personal-data`, `/portal`.
