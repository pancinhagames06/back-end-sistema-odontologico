# Testes

## Como rodar

```bash
npm test              # unitários (src/**/*.spec.ts), sem banco
npm run test:e2e      # ponta a ponta contra um MySQL real (banco de TESTE)
npm run test:cov      # unitários com cobertura
npm run typecheck     # checagem de tipos
npm run lint          # ESLint (regras com verificação de tipos)
```

Para os e2e:

1. `docker compose up -d` (o script `docker/mysql/init` cria o banco `odonto_test` na primeira inicialização).
2. Copie `test/test.env.example` para `.env.test` (na raiz do projeto).
3. `npm run test:e2e`.

Os e2e não enviam e-mail: o `MailService` é trocado por uma captura em memória (`test/utils/mail-capture.ts`).

Proteções: a suíte se recusa a rodar se `.env.test` não existir ou se `DB_DATABASE` não contiver "test" (os testes
apagam e recriam as tabelas).

## Cenários cobertos

### Unitários (57)
- **CNPJ** (19): numérico e alfanumérico, com/sem máscara, minúsculas; DV errado, DV com letra, tamanhos errados,
  sequências repetidas, caracteres inválidos, tipos não-texto; exemplos oficiais; formatação.
- **CompaniesService** (6): grava hash e não a senha; resposta sem segredos; duplicidades; índice único → 409.
- **Erros de validação** (2): caminhos com ponto; campo fora do contrato.
- **Contexto da requisição** (6): sem escopo não há contexto; imutável; definido uma única vez; cliente sem
  clínica; escopos paralelos não se misturam.
- **Filtro de erros** (1): erro de banco não vaza valores (CPF) nem na resposta nem no log.
- **Claims do token e duração** (20): formas aceitas e recusadas (inclusive sem `sid` ou `sid` inválido); só claims
  conhecidos; `15m` → 900.
- **RolesGuard** (3): sem `@Roles` libera; perfil errado ou sem contexto → `FORBIDDEN_ROLE`.

### E2E (137) — MySQL real
- **Cadastro de clínica** (17) + **health/404** (2) + **limite do cadastro** (1): ver ADR-0005.
- **Isolamento por clínica** (32, `tenancy.e2e-spec.ts`):
  - leitura: A só vê A; B não existe para A (id, count, exists); condições "OU" presas à clínica; filtro com
    `company_id` de B recusado;
  - escrita: `company_id` vem do contexto; dado com `company_id` de B recusado; A não altera B (0 linhas);
    **id forjado de B no `save` recusado**; registro não muda de clínica;
  - sem contexto / contexto de cliente: nada roda;
  - **banco barra relações entre clínicas**: relatório com paciente/dentista/procedimento de B, relatório em
    procedimento de outro paciente, procedimento e anamnese para paciente de B, conta do cliente com cadastro de B,
    dentes FDI inválidos ou em relatório de B, contrato para dentista de B e duplicado, CPF duplicado na clínica,
    procedimento concluído sem data;
  - **concorrência**: 40 operações simultâneas de A e B;
  - **resolução do contexto**: vínculo correto; clínica sem vínculo, usuário desativado/inexistente, dentista sem
    clínica e clínica desativada → 401; cliente com cadastros em duas clínicas;
  - auditoria grava usuário e clínica do contexto.
- **Migrations** (3): schema completo (15 tabelas); desfazer todas e refazer; `synchronize` desligado.
- **Autenticação e autorização** (32, `auth.e2e-spec.ts`):
  - login: token + usuário; token de 15 min só com `sub/role/cid/sid/iat/exp`; e-mail sem diferenciar maiúsculas; **e-mail
    inexistente e senha errada com corpo idêntico**; conta desativada só informada com a senha certa; clínica
    desativada; cliente sem clínica; validação; auditoria;
  - token: ausente, 5 cabeçalhos malformados, outro segredo, expirado, `alg: none`, HS512, 5 claims inválidos (inclusive sem `sid`),
    clínica sem vínculo e `sid` de outro usuário (forjados com o segredo real);
  - acesso cortado na hora: usuário desativado, vínculo removido, perfil alterado depois do login;
  - rotas públicas sem token e ignorando token inválido;
  - perfis: rota só de admin, rota da equipe, 401 antes de 403;
  - **30 requisições HTTP simultâneas de duas clínicas**: cada uma vê só o seu contexto e os seus pacientes.
- **Sessões / refresh token** (14, `sessions.e2e-spec.ts`): atributos do cookie (`HttpOnly`, `SameSite=Strict`,
  `Path`, validade, sem `Secure` fora de produção, `no-store`); refresh fora do corpo; só o hash no banco; rotação na
  mesma sessão; sem cookie / cookie lixo (cookie apagado); **token antigo dentro da tolerância não derruba a sessão;
  fora dela derruba tudo e audita**; refresh vencido; teto absoluto (access token também morre); cookie novo nunca
  passa do teto; usuário ou clínica desativados encerram a sessão; logout mata o access token na hora e é
  idempotente, sem afetar outro aparelho; logout-all só do próprio usuário; CORS com credenciais só para a origem
  configurada.
- **Recuperação de senha** (10, `password-reset.e2e-spec.ts`): e-mail com link do front e validade; só o hash no
  banco; **mesma resposta para e-mail existente, inexistente e conta desativada** (só a ativa recebe); falha de SMTP
  invisível; fluxo completo (senha nova vale, antiga não, sessões caem, auditoria); uso único; link vencido; pedido
  novo invalida o anterior; limite de 3 por hora; senha fraca e token malformado sem gastar o link; conta desativada
  depois do pedido.
- **Limite do login** (1): 429 depois do limite.
- **Usuários / admin** (25, `users.e2e-spec.ts`): só admin (401/403); lista só da clínica, nas duas clínicas, em
  ordem de nome; busca sem acento e maiúsculas, `%` e `_` como texto, cargo, status; paginação e query inválida;
  `companyId` na query ou no corpo recusado; detalhe de outra clínica / inexistente / id inválido → 404; criação de
  dentista (vínculo, perfil, login, auditoria), admin e cliente; validação por cargo; e-mail duplicado (também em 5
  criações simultâneas: 1×201, 4×409); cliente ligado a paciente já cadastrado, paciente com conta (409), conta de
  outra clínica ligada só com e-mail **e** CPF iguais (senha ignorada), transação desfeita no erro; edição parcial,
  campo de outro cargo, e-mail em uso, cargo imutável, cliente com nome/e-mail sincronizados no cadastro, CPF em uso,
  conta compartilhada bloqueada sem tocar a outra clínica, edição em outra clínica → 404; desativar corta access e
  refresh na hora e bloqueia login, reativar devolve, auditoria; admin não se desativa; status repetido; status
  inválido.

### Verificação manual com SMTP de verdade
API compilada (`node dist/main.js`) apontando para um servidor SMTP local mínimo: cadastro → login (cookie
`HttpOnly`, `Path=/api/v1/auth`) → refresh 200 → esqueci a senha 202 → e-mail entregue (remetente, assunto em UTF-8,
partes texto e HTML, link `/redefinir-senha`) → logout 204 → `/auth/me` com o token antigo 401. O log da API não
continha a senha nem o e-mail. O Mailpit em si não pôde ser baixado no ambiente de desenvolvimento (Docker Hub
bloqueado): conferir no computador do solicitante.

## Últimos resultados

| Data | Ambiente | Unitários | E2E |
|---|---|---|---|
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (local, UTC) — ambiente de desenvolvimento | 27/27 | 20/20 |
| 2026-12-16 | Windows do solicitante, MySQL **8.4** via `compose.yaml` (Etapa 3) | 27/27 | todos aprovados (informado pelo solicitante) |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 4 | 34/34 | 55/55 |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 5 | 55/55 | 87/87 |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 5.1 | 57/57 | 112/112 |
| 2026-12-16 | Windows do solicitante, MySQL 8.4 — Etapa 5.1 | — | 112/112 (informado pelo solicitante) |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 6.1 | 57/57 | 137/137 |

> A suíte e2e foi confirmada no MySQL 8.4 do `compose.yaml`, no computador do solicitante.
