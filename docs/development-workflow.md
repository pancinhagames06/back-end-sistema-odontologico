# Fluxo de desenvolvimento

Segue `README_DESENVOLVIMENTO_BACKEND.md`: uma etapa por vez, com aprovação explícita entre etapas.

| Etapa | Situação |
|---|---|
| 1 — Escopo | ✅ aprovada (2026-12-16), com as recomendações D1–D15 |
| 2 — Arquitetura | ✅ aprovada (2026-12-16), com cadastro de clínica e NestJS 11 |
| 3 — Estrutura e infraestrutura | ✅ aprovada (2026-12-16) |
| 4 — Banco e multi-tenancy | ✅ aprovada (2026-12-16) |
| 5 — Autenticação | ✅ aprovada (2026-12-16) |
| 5.1 — Refresh token e recuperação de senha | ✅ aprovada (2026-12-16) |
| 6 — Módulos | Clínicas: cadastro público ✅ (antecipado a pedido) · 6.1 Usuários ✅ aprovada (2026-12-18) · 6.2 Pacientes e anamnese ✅ aprovada (2026-12-18) · 6.3 Procedimentos ✅ aprovada (2026-12-19) · 6.4 Relatórios ✅ aprovada (2026-12-19) · 6.5 Contrato padrão ✅ aprovada (2026-12-21) · 6.6 Portal do cliente ✅ aprovada (2026-12-21) · 6.7 Painel do admin ✅ aprovada (2026-12-21) · Recepcionista (D21) ✅ aprovada (2026-12-21) · 6.8 Conta: nome, senha e foto ⏳ aguardando aprovação |
| 7 — Revisão | Pendente |
| 8 — Execução local e demonstração (D16: sem produção) | Pendente |

## Dependências

Só são instaladas dependências necessárias ao projeto, e **somente com permissão prévia do solicitante** (pedido
de 2026-12-16). Cada nova dependência é justificada aqui antes de entrar no `package.json`.

| Data | Pacote | Tipo | Motivo | Aprovação |
|---|---|---|---|---|
| 2026-12-16 | `eslint` 10.17.0, `typescript-eslint` 8.76.0 | dev | Lint exigido pelo guia (seção 14) | Aprovado pelo solicitante |
| 2026-12-16 | `@nestjs/jwt` 11.0.2 | produção | Emitir e validar o JWT (guia, seção 6). Sem Passport, para instalar menos | Aprovado pelo solicitante |
| 2026-12-16 | `cookie-parser` 1.4.7 (+ `@types/cookie-parser` 1.4.10, dev) | produção | Ler o cookie httpOnly do refresh token (ADR-0010) | Aprovado ("instalar o que for necessário") |
| 2026-12-16 | `nodemailer` 10.6.7 (+ `@types/nodemailer` 8.0.2, dev) | produção | Enviar o e-mail de redefinição de senha por SMTP (ADR-0010) | Aprovado ("instalar o que for necessário") |
| 2026-12-16 | imagem `axllent/mailpit:v1.21.8` | só desenvolvimento (compose) | Caixa de e-mail local para ver os e-mails sem enviar nada para fora | Aprovado ("instalar o que for necessário") |
| 2026-12-19 | `@types/multer` 2.3.0 | desenvolvimento | Tipos do upload de PDF do contrato padrão (o multer já vem no `@nestjs/platform-express`) | Aprovado pelo solicitante |

## Antes de pedir aprovação

Antes de pedir aprovação de qualquer etapa: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` e `npm run build`
precisam passar, e os resultados vão para `testing.md`.
