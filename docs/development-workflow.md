# Fluxo de desenvolvimento

Segue `README_DESENVOLVIMENTO_BACKEND.md`: uma etapa por vez, com aprovação explícita entre etapas.

| Etapa | Situação |
|---|---|
| 1 — Escopo | ✅ aprovada (2026-12-16), com as recomendações D1–D15 |
| 2 — Arquitetura | ✅ aprovada (2026-12-16), com cadastro de clínica e NestJS 11 |
| 3 — Estrutura e infraestrutura | ✅ aprovada (2026-12-16) |
| 4 — Banco e multi-tenancy | ⏳ aguardando aprovação |
| 5 — Autenticação | Pendente |
| 6 — Módulos | Clínicas: cadastro público ✅ (antecipado a pedido) |
| 7 — Revisão | Pendente |
| 8 — Implantação | Pendente |

## Dependências

Só são instaladas dependências necessárias ao projeto, e **somente com permissão prévia do solicitante** (pedido
de 2026-12-16). Cada nova dependência é justificada aqui antes de entrar no `package.json`.

| Data | Pacote | Tipo | Motivo | Aprovação |
|---|---|---|---|---|
| 2026-12-16 | `eslint` 10.17.0, `typescript-eslint` 8.76.0 | dev | Lint exigido pelo guia (seção 14) | Aprovado pelo solicitante |

## Antes de pedir aprovação

Antes de pedir aprovação de qualquer etapa: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e` e `npm run build`
precisam passar, e os resultados vão para `testing.md`.
