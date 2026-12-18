# Módulo de conta (`/me`)

Status: **implementado e testado junto da Etapa 6.2** (aguardando aprovação). Tela do front: Configurações.

Rotas do **próprio usuário**: o alcance vem sempre do token; nenhum id é aceito no corpo ("Campo não permitido.").

## Rotas

| Rota | Quem | O que faz |
|---|---|---|
| `GET /api/v1/me/personal-data` | cliente | Nome, e-mail, CPF, telefone, nascimento e quantas clínicas o atendem |
| `PATCH /api/v1/me/personal-data` | cliente | Altera nome, telefone e nascimento (só os campos enviados) |
| `PATCH /api/v1/me/email` | qualquer perfil | Troca o e-mail de acesso, confirmando a senha |

## Regras (D19)

- **Só o paciente altera os próprios dados pessoais.** Dentista e admin não editam (ver `modules/patients.md` e
  `modules/users.md`).
- **CPF fixo**: `cpf` no corpo → 400 "Campo não permitido.". O e-mail muda só por `/me/email`.
- **Vale para todas as clínicas**: a alteração vai para a conta e para todos os cadastros de paciente ligados a ela
  (`patient_accounts`), então os dentistas de cada clínica passam a ver os dados novos. É a única escrita entre
  clínicas do sistema e toca só campos pessoais (exceção registrada em `multi-tenancy.md`).
- Telefone (10–11 dígitos, salvo só com números) e nascimento (data real, 1900 até hoje em São Paulo) com `""`/`null`
  apagam. Sem mudança real → 200 sem auditoria.
- **Leitura**: nome e e-mail da conta; CPF, telefone e nascimento do cadastro mais recente (antes da primeira edição
  pelo paciente, os cadastros das clínicas podem diferir).
- **Troca de e-mail**: exige a senha atual (errada → 400 `INVALID_PASSWORD`, não 401, para o front não encerrar a
  sessão); e-mail igual ao atual → 400; em uso → 409 `USER_EMAIL_TAKEN` no campo `newEmail`; limite de tentativas igual
  ao do login. A sessão continua; o login passa a ser com o e-mail novo. Para o paciente, o e-mail dos cadastros
  acompanha.
- **Auditoria**: `account.personal_data_update` e `account.email_change` (quem e quando; nunca os valores).

## Ainda não implementado (etapa da conta)

Troca de senha, nome e foto de dentista/admin pela tela Configurações.

## Ajustes no front (etapa de integração)

- Configurações › **Dados pessoais** (só cliente, já feito com dados de exemplo) passa a usar `GET`/`PATCH
  /me/personal-data`; o nome do cliente no Perfil também deve ir para `PATCH /me/personal-data`.
- Configurações › **Alterar e-mail** passa a usar `PATCH /me/email` (`{ newEmail, password }`).
