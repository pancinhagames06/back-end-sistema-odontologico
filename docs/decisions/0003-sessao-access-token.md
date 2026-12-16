# 0003 — Sessão com access token (revisada na Etapa 5.1)

**Decisão original (Etapa 5).** JWT HS256 com validade de 8 h, sem refresh token. Claims mínimos (`sub`, `role`,
`cid`). Usuário e vínculo recarregados do banco a cada requisição.

**Revisão (Etapa 5.1, aprovada pelo usuário).** Access token de **15 min** com o claim `sid` (sessão), mais refresh
token rotativo em cookie httpOnly. Detalhes e motivos em **ADR-0010**.

**Implementação.** `@nestjs/jwt` 11.0.2, verificação restrita a HS256, guard global com `@Public()` explícito. Sem
Passport: um guard próprio é suficiente e evita duas dependências.

**Consequências.** O guard faz uma consulta a mais por requisição (sessão por chave primária) em troca de logout e
revogação imediatos.
