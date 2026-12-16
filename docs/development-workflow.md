# Fluxo de desenvolvimento

Segue `README_DESENVOLVIMENTO_BACKEND.md`: uma etapa por vez, com aprovação explícita entre etapas.

| Etapa | Situação |
|---|---|
| 1 — Escopo | ✅ aprovada (2026-12-16), com as recomendações D1–D15 |
| 2 — Arquitetura | ✅ aprovada (2026-12-16), com cadastro de clínica e NestJS 11 |
| 3 — Estrutura e infraestrutura | ⏳ aguardando aprovação — MySQL 8.4 via Compose, migrations e testes e2e confirmados no computador do solicitante |
| 4 — Banco e multi-tenancy | Pendente (tabelas de clínica e usuário já criadas) |
| 5 — Autenticação | Pendente |
| 6 — Módulos | Clínicas: cadastro público ✅ (antecipado a pedido) |
| 7 — Revisão | Pendente |
| 8 — Implantação | Pendente |

## Dependências

Só são instaladas dependências necessárias ao projeto, e **somente com permissão prévia do solicitante** (pedido
de 2026-12-16). Cada nova dependência é justificada aqui antes de entrar no `package.json`.

## Antes de pedir aprovação

Antes de pedir aprovação de qualquer etapa: `npm run typecheck`, `npm test`, `npm run test:e2e` e `npm run build`
precisam passar, e os resultados vão para `testing.md`.
