# Autenticação e autorização

Status: **Etapa 2 — proposta para aprovação.** Implementação na Etapa 5. Já implementado: hash Argon2id
(`PasswordHasher`), política de senha (`IsStrongPassword`), decorator `@Public()` e rate limit global.

## 1. Senhas ✅

- Argon2id, memória 19 MiB, 2 iterações, paralelismo 1 (parâmetros mínimos da OWASP). O hash carrega sal e
  parâmetros.
- Política igual à do front: 8 a 128 caracteres, pelo menos uma letra e um número.
- `password_hash` tem `select: false` na entidade e nunca aparece em DTOs de resposta (testado).

## 2. Login (Etapa 5)

`POST /api/v1/auth/login` (público) — `{ email, password }`.

- E-mail comparado em minúsculas.
- Erro **único** para e-mail inexistente e senha errada: `401 INVALID_CREDENTIALS` "E-mail ou senha incorretos."
  Para não revelar quais e-mails existem, o hash é verificado mesmo quando o usuário não existe (tempo constante).
- Conta desativada: `403 ACCOUNT_INACTIVE` "Esta conta está desativada. Procure o administrador da sua clínica."
  (mensagem que o front já usa; só é mostrada depois de a senha conferir).
- Rate limit: 5 tentativas por minuto por IP + e-mail.
- Resposta: `{ accessToken, tokenType: 'Bearer', expiresIn, user: { id, name, email, role, company } }`.

## 3. Token (D9 — só access token)

- JWT HS256, segredo em `JWT_SECRET` (mínimo 32 caracteres, validado ao iniciar).
- Validade `JWT_EXPIRES_IN` (padrão `8h`, um turno de atendimento). Sem refresh token nesta versão.
- Claims: `sub` (id do usuário), `role`, `cid` (clínica ativa; ausente para cliente), `iat`, `exp`.
  Nada de nome, e-mail, CPF ou senha no token.
- A cada requisição: assinatura e expiração validadas; usuário recarregado do banco (desativado → 401 na hora,
  como no front); vínculo com a clínica conferido.
- Logout: o front descarta o token. (Sem lista de revogação nesta versão; desativar o usuário corta o acesso.)

## 4. Autorização por perfil

| Perfil | Pode | Não pode |
|---|---|---|
| `admin` | Usuários da sua clínica; painel; metadados de relatórios | Ler conteúdo clínico, anamnese; editar relatórios |
| `dentist` | Pacientes, anamnese, relatórios e procedimentos da sua clínica; seu contrato padrão | Administrar usuários |
| `client` | Ler relatórios compartilhados dos seus cadastros de paciente; sua conta | Qualquer escrita em dados clínicos |

Regras por registro (além do perfil):
- Editar relatório / mudar compartilhamento: só o **autor**.
- Editar, concluir e reabrir procedimento: só o **responsável**.
- Admin não desativa a própria conta.

Implementação: `JwtAuthGuard` global (tudo protegido por padrão; `@Public()` explícito), `RolesGuard` com
`@Roles(...)`, e checagens de autoria nos services.

## 5. Rotas públicas

| Rota | Proteção |
|---|---|
| `GET /api/v1/health` ✅ | Sem limite |
| `POST /api/v1/companies` ✅ | 5 por IP a cada 10 min (configurável) |
| `POST /api/v1/auth/login` | 5 por minuto |
| `POST /api/v1/auth/forgot-password` | Resposta genérica, sem envio de e-mail (D8) |

## 6. Testes (Etapa 5)

Token ausente, malformado, com assinatura errada, expirado; usuário desativado depois do login; vínculo removido;
perfil errado (403); rota pública acessível sem token; login com e-mail inexistente e com senha errada dando a
mesma resposta; rate limit do login.
