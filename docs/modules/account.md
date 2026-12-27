# Módulo de conta (`/me`)

Status: dados pessoais e e-mail **aprovados** (2026-12-18, Etapa 6.2); perfil, senha e foto **Etapa 6.8 — implementado e
testado** (aguardando aprovação). Tela do front: Configurações.

Rotas do **próprio usuário**: o alcance vem sempre do token; nenhum id é aceito no corpo ("Campo não permitido.").

## Rotas

| Rota | Quem | O que faz |
|---|---|---|
| `GET /api/v1/me/personal-data` | cliente | Nome, e-mail, CPF, telefone, nascimento e quantas clínicas o atendem |
| `PATCH /api/v1/me/personal-data` | cliente | Altera nome, telefone e nascimento (só os campos enviados) |
| `PATCH /api/v1/me/email` | qualquer perfil | Troca o e-mail de acesso, confirmando a senha |
| `GET /api/v1/me/profile` | qualquer perfil | Nome, e-mail e `photoUpdatedAt` |
| `PATCH /api/v1/me/profile` | qualquer perfil | Troca o próprio nome `{ name }` |
| `PATCH /api/v1/me/password` | qualquer perfil | Troca a senha `{ currentPassword, newPassword }` → 204 |
| `PUT /api/v1/me/photo` | qualquer perfil | Envia/troca a foto (multipart, campo `file`) |
| `GET /api/v1/me/photo` | qualquer perfil | A própria foto (imagem) |
| `DELETE /api/v1/me/photo` | qualquer perfil | Remove a foto → 204 |
| `GET /api/v1/users/:id/photo` | admin | Foto de um usuário da clínica (mesmo escopo do detalhe) |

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

## Perfil, senha e foto (Etapa 6.8)

- **Nome.** Qualquer perfil troca o próprio. Para o paciente, vai também para os cadastros de todas as clínicas (mesma
  regra de D19, pelo mesmo código de `/me/personal-data`). Sem mudança real → sem auditoria (`account.profile_update`).
- **Senha.** Exige a atual: errada → 400 `INVALID_PASSWORD` no campo `currentPassword` (não 401, para o front não
  encerrar a sessão). Nova senha com as regras do cadastro (8+ caracteres, letras e números) e diferente da atual.
  Limite de tentativas igual ao do login. **As outras sessões do usuário caem** (motivo `password_change`); a sessão de
  quem trocou continua. A senha nunca vai para log nem auditoria (`account.password_change`).
- **Foto.** JPG, PNG ou WebP de até 5 MB (a regra da tela; o front já reduz para 256×256). O tipo vem da **assinatura
  do arquivo**, não do nome nem do tipo declarado (um SVG ou HTML disfarçado de PNG é recusado). O arquivo fica no
  armazenamento (`STORAGE_DIR/photos/<uuid>.<ext>`, ADR-0004), com chave gerada pelo servidor que nunca sai na API.
  Trocar apaga a antiga; remover apaga o arquivo; remover sem foto → 204. Resposta da imagem com `nosniff`, CSP
  `default-src 'none'` e cache só privado. Auditoria: `account.photo_update`, `account.photo_remove`.
- **Quem vê a foto.** A própria pessoa (`/me/photo`) e o admin da clínica para a equipe e os clientes do seu escopo
  (`/users/:id/photo`). `photoUpdatedAt` vem em `/auth/me`, `/me/profile` e na lista de usuários; o front usa
  `?v=<photoUpdatedAt>` para não mostrar a foto antiga do cache.
- **Limite conhecido.** A imagem não é reprocessada no servidor (precisaria de uma biblioteca de imagem, não
  instalada): é guardada como chegou, depois de conferida a assinatura e o tamanho.
- **Migration** `1765930000000-AddUserPhoto`: colunas `photo_key`, `photo_mime`, `photo_updated_at` em `users`.

## Ajustes no front (etapa de integração)

- Configurações › **Perfil**: nome em `PATCH /me/profile`; foto em `PUT`/`DELETE /me/photo` (enviar o arquivo já
  reduzido, não o data URL); avatar por `GET /me/photo?v=<photoUpdatedAt>`. **Alterar senha** em `PATCH /me/password`.

- Configurações › **Dados pessoais** (só cliente, já feito com dados de exemplo) passa a usar `GET`/`PATCH
  /me/personal-data`; o nome do cliente no Perfil também deve ir para `PATCH /me/personal-data`.
- Configurações › **Alterar e-mail** passa a usar `PATCH /me/email` (`{ newEmail, password }`).
