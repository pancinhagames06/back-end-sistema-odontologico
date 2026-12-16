# Autenticação e autorização

Status: **Etapa 5 aprovada; Etapa 5.1 (refresh token e recuperação de senha) implementada e testada** (aguardando aprovação).

## 1. Senhas

- Argon2id, memória 19 MiB, 2 iterações, paralelismo 1 (parâmetros mínimos da OWASP). O hash carrega sal e
  parâmetros (`PasswordHasher`).
- Política igual à do front: 8 a 128 caracteres, pelo menos uma letra e um número (`IsStrongPassword`).
- `password_hash` tem `select: false` na entidade e nunca aparece em respostas (testado).

## 2. Rotas

| Rota | Acesso | Resposta |
|---|---|---|
| `POST /api/v1/auth/login` | pública, **5 tentativas por minuto por IP** (`LOGIN_THROTTLE_*`) | 200 `{ accessToken, tokenType: 'Bearer', expiresIn, user }` + cookie de refresh |
| `POST /api/v1/auth/refresh` | pública (usa o cookie), 30 por minuto por IP | 200 igual ao login + cookie novo |
| `POST /api/v1/auth/logout` | pública (usa o cookie) | 204, encerra a sessão e apaga o cookie |
| `POST /api/v1/auth/logout-all` | qualquer perfil autenticado | 204, encerra todas as sessões do usuário |
| `GET /api/v1/auth/me` | qualquer perfil autenticado | 200 `user` (conferido no banco a cada chamada) |
| `POST /api/v1/auth/forgot-password` | pública, mesmo limite do login | 202, sempre a mesma mensagem; envia o e-mail em segundo plano |
| `POST /api/v1/auth/reset-password` | pública, mesmo limite do login | 200; `{ token, password }` |

`user` = `{ id, name, email, role, company: { id, tradeName, cnpj, cnpjFormatted } | null }` (`null` para cliente).

### Regras do login
1. E-mail comparado em minúsculas, sem espaços nas pontas.
2. A senha **sempre** é conferida: se o e-mail não existe, contra um hash fictício com os mesmos parâmetros (tempo
   de resposta igual, sem revelar quais e-mails existem).
3. E-mail inexistente **ou** senha errada → `401 INVALID_CREDENTIALS` "E-mail ou senha incorretos." (corpo idêntico,
   testado). Fica registrado em `audit_logs` (`auth.login_failed`, sem o e-mail).
4. Só com a senha certa: conta desativada → `403 ACCOUNT_INACTIVE`; sem clínica ativa vinculada (ex.: clínica
   desativada) → `403 ACCESS_UNAVAILABLE`.
5. Sucesso registrado em `audit_logs` (`auth.login`, com usuário, clínica e IP) e uma sessão criada (seção 3).

## 3. Sessão: access token + refresh token (ADR-0003 revisado, ADR-0010)

### Access token
- JWT **HS256** (`@nestjs/jwt` 11.0.2). A verificação aceita **somente** HS256: `alg: none` e outros algoritmos são
  recusados (testado).
- Segredo `JWT_SECRET` (mínimo 32 caracteres) e validade `JWT_EXPIRES_IN` (padrão **15 min**), validados ao iniciar.
- Claims: `sub` (usuário), `role`, `cid` (clínica; ausente para cliente), `sid` (sessão), `iat`, `exp`. **Nada mais**
  (testado).
- O front guarda o access token **só em memória** (não em `localStorage`).

### Refresh token
- Valor aleatório de 256 bits (não é JWT). O banco guarda só o SHA-256 (`auth_refresh_tokens.token_hash`).
- Vai no cookie `odonto_refresh`: `HttpOnly` (o JavaScript não lê), `SameSite=Strict` (outros sites não enviam),
  `Path=/api/v1/auth` (não vai nas demais rotas), `Secure` em produção (`COOKIE_SECURE`; `false` em produção impede
  a API de iniciar). Respostas com token têm `Cache-Control: no-store`.
- **Rotação**: cada `/auth/refresh` troca o token. O antigo fica marcado como rotacionado.
- **Detecção de roubo**: um token já rotacionado usado de novo depois de `REFRESH_REUSE_GRACE_SECONDS` (10 s) encerra a
  sessão inteira (`reuse_detected`, auditado em `auth.refresh_reuse`). Dentro desse intervalo (duas abas renovando
  juntas) a resposta é 401 `REFRESH_INVALID` sem derrubar nada; o front tenta de novo uma vez (o navegador já tem o
  cookie novo).
- **Validade**: deslizante de `REFRESH_TOKEN_TTL_DAYS` (7 dias sem uso = novo login), com teto absoluto
  `SESSION_MAX_DAYS` (30 dias desde o login). O cookie novo nunca passa do teto.
- No refresh, usuário, vínculo e clínica são conferidos de novo; se o acesso foi perdido, a sessão é encerrada
  (`access_lost`).
- Rotação com a linha travada (`SELECT … FOR UPDATE`): duas requisições com o mesmo token não geram dois tokens.

### Fluxo esperado no front (Etapa de integração)
1. Login → guarda `accessToken` em memória; o cookie fica com o navegador.
2. Ao abrir a página ou receber 401 `TOKEN_EXPIRED` → `POST /auth/refresh` com `credentials: 'include'`.
3. 401 `REFRESH_INVALID` → tentar mais uma vez; persistindo, ou `REFRESH_MISSING`/`REFRESH_EXPIRED` → tela de login.
4. Sair → `POST /auth/logout` com `credentials: 'include'`.

| Situação no refresh | Resposta |
|---|---|
| Sem cookie | 401 `REFRESH_MISSING` "Sessão não encontrada. Entre novamente." |
| Token desconhecido, rotacionado, sessão encerrada, acesso perdido | 401 `REFRESH_INVALID` "Sessão inválida. Entre novamente." |
| Token ou sessão vencidos | 401 `REFRESH_EXPIRED` "Sua sessão expirou. Entre novamente." |

Em todo erro de refresh o cookie é apagado.

## 4. Validação a cada requisição (`JwtAuthGuard`, global)

1. Rotas sem `@Public()` exigem `Authorization: Bearer <jwt>`.
2. Assinatura, algoritmo e validade conferidos; depois a forma dos claims (`sub` e `sid` UUID, perfil conhecido;
   equipe com `cid`, cliente sem).
3. A sessão `sid` precisa estar ativa (não encerrada, dentro do teto absoluto, do mesmo usuário e clínica do token).
4. `TenantContextResolver` consulta o banco: usuário ativo, vínculo com a clínica do token e clínica ativa.
5. Perfil do banco precisa ser o mesmo do token.
6. O contexto (`userId`, `role`, `companyId`, `patientIds`, `sessionId`) é gravado no `AsyncLocalStorage` da requisição.

Consequência: logout, "sair de todos", redefinição de senha, desativar o usuário, remover o vínculo, desativar a
clínica ou mudar o perfil **cortam o acesso na próxima requisição**, mesmo com access token ainda válido (testado).

| Situação | Resposta |
|---|---|
| Sem token / cabeçalho malformado | 401 `TOKEN_MISSING` "Faça login para continuar." |
| Assinatura, algoritmo ou claims inválidos | 401 `TOKEN_INVALID` "Sessão inválida. Entre novamente." |
| Token expirado | 401 `TOKEN_EXPIRED` "Sua sessão expirou. Entre novamente." |
| Sessão encerrada ou usuário/vínculo/clínica/perfil não confere mais | 401 `SESSION_INVALID` "Sua sessão não é mais válida. Entre novamente." |
| Perfil sem permissão para a rota | 403 `FORBIDDEN_ROLE` "Você não tem permissão para esta ação." |

Toda resposta 401 inclui `WWW-Authenticate: Bearer`.

## 5. Autorização por perfil (`RolesGuard`, global)

`@Roles(UserRole.Admin)` no handler ou no controller; sem `@Roles`, qualquer perfil autenticado passa. Ordem dos
guards globais: limite de requisições → autenticação → perfil (sem token, a resposta é 401, não 403).

| Perfil | Pode | Não pode |
|---|---|---|
| `admin` | Usuários da sua clínica; painel; metadados de relatórios | Ler conteúdo clínico, anamnese; editar relatórios |
| `dentist` | Pacientes, anamnese, relatórios e procedimentos da sua clínica; seu contrato padrão | Administrar usuários |
| `client` | Ler relatórios compartilhados dos seus cadastros de paciente; sua conta | Qualquer escrita em dados clínicos |

Regras por registro (autor do relatório, responsável pelo procedimento, admin não desativa a si mesmo) ficam nos
services da Etapa 6.

No handler, `@CurrentContext()` entrega o contexto autenticado.

## 6. Rotas públicas

| Rota | Proteção |
|---|---|
| `GET /api/v1/health` | sem limite |
| `POST /api/v1/companies` | 5 por IP a cada 10 min |
| `POST /api/v1/auth/login` | 5 por IP por minuto |
| `POST /api/v1/auth/refresh` | 30 por IP por minuto (6× o do login) |
| `POST /api/v1/auth/logout` | limite geral |
| `POST /api/v1/auth/forgot-password` | 5 por IP por minuto + 3 e-mails por conta por hora |
| `POST /api/v1/auth/reset-password` | 5 por IP por minuto |

Rotas públicas ignoram um token inválido enviado (não dão 401).

## 7. Recuperação de senha por e-mail (ADR-0010)

1. `POST /auth/forgot-password { email }` responde **202 na hora, sempre com a mesma mensagem**. O pedido é processado
   depois da resposta, então nem o corpo nem o tempo revelam se o e-mail existe. Falha no SMTP só vai para o log.
2. Só conta **ativa** recebe. No máximo 3 links por conta por hora. Um pedido novo invalida os links anteriores.
3. Token aleatório de 256 bits; o banco guarda só o SHA-256 (`password_reset_tokens`). Vale
   `PASSWORD_RESET_TTL_MINUTES` (30) e **uma vez**.
4. Link: `${FRONTEND_URL}/redefinir-senha?token=…`. E-mail em pt-BR (texto + HTML), sem dados além do primeiro nome.
5. `POST /auth/reset-password { token, password }`: senha na mesma política do cadastro; token inválido, usado ou
   vencido (ou conta desativada) → 400 `RESET_TOKEN_INVALID` "Este link de redefinição é inválido ou expirou. Peça um
   novo." Sucesso grava o hash novo, invalida todos os links pendentes, **encerra todas as sessões**
   (`password_reset`) e audita `auth.password_reset`.
6. Envio por SMTP (`nodemailer`, `MailService`). Em desenvolvimento, o **Mailpit** do `compose.yaml` recebe tudo
   (nada sai para a internet): caixa em http://localhost:8025. Nos testes, o envio é trocado por uma captura em memória.

Logs nunca têm e-mail do destinatário, token ou senha (conferido no log da API durante o teste manual).

## 8. Testes

`test/auth.e2e-spec.ts` (32), `test/sessions.e2e-spec.ts` (14), `test/password-reset.e2e-spec.ts` (10) e
`test/auth-throttle.e2e-spec.ts` (1), mais unitários de claims, duração e perfis. Ver `testing.md`.
