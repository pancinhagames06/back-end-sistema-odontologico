# 0003 — Sessão com access token apenas

**Decisão.** JWT HS256 com validade de 8 h (`JWT_EXPIRES_IN`), sem refresh token. Claims mínimos (`sub`, `role`,
`cid`). Usuário e vínculo recarregados do banco a cada requisição, então desativar a conta corta o acesso na hora.

**Consequências.** Mais simples e suficiente para o TCC. Para sessões longas ou revogação imediata do token, criar
refresh token com rotação numa etapa futura aprovada.
