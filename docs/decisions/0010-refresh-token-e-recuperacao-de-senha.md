# 0010 — Refresh token em cookie httpOnly e recuperação de senha por e-mail

**Contexto.** Com só o access token de 8 h (ADR-0003), roubar o token dava 8 h de acesso, o logout não invalidava
nada e quem esquecesse a senha dependia de outra pessoa. O usuário pediu as duas melhorias com a opção recomendada.

**Decisão.**
- Access token de 15 min, guardado só em memória pelo front, com o claim `sid`; o guard confere a sessão a cada
  requisição.
- Refresh token opaco (256 bits, só o SHA-256 no banco) no cookie `odonto_refresh`: `HttpOnly`, `SameSite=Strict`,
  `Path=/api/v1/auth`, `Secure` em produção. Rotação a cada uso, com detecção de reutilização (encerra a sessão) e
  tolerância de 10 s para abas simultâneas. Validade deslizante de 7 dias, teto de 30 dias.
- Cookie em vez de `localStorage`: um XSS no front não consegue ler o refresh token. `SameSite=Strict` mais CORS com
  origens explícitas (`credentials: true`) bloqueiam o uso por outros sites (CSRF).
- Recuperação de senha: link de uso único, 30 min, resposta 202 idêntica e processamento depois da resposta; 3
  pedidos por conta por hora; redefinir encerra todas as sessões.
- E-mail por SMTP com `nodemailer`; Mailpit no `compose.yaml` para desenvolvimento.

**Alternativas descartadas.** Refresh token em `localStorage` (exposto a XSS); access token longo com lista de
revogação (mesma consulta por requisição, sem a rotação); serviço de e-mail por API HTTP (prende a um fornecedor;
SMTP funciona com qualquer um).

**Dependências novas (aprovadas: "instalar o que for necessário").** `nodemailer` 10.6.7, `cookie-parser` 1.4.7,
`@types/nodemailer` 8.0.2, `@types/cookie-parser` 1.4.10; imagem `axllent/mailpit:v1.21.8` no compose.

**Consequências.** Três tabelas novas (`auth_sessions`, `auth_refresh_tokens`, `password_reset_tokens`). Front e API
precisam estar no mesmo site (ex.: `localhost` com portas diferentes, ou subdomínios do mesmo domínio em produção)
para o cookie `SameSite=Strict` ser enviado. A tela `/redefinir-senha` e a renovação automática no front ficam para
a etapa de integração (o front ainda usa dados de exemplo).
