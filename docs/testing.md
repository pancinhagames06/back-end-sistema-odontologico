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

Proteções: a suíte se recusa a rodar se `.env.test` não existir ou se `DB_DATABASE` não contiver "test" (os testes
apagam e recriam as tabelas).

## Cenários cobertos

### Unitários (34)
- **CNPJ** (19): numérico e alfanumérico, com/sem máscara, minúsculas; DV errado, DV com letra, tamanhos errados,
  sequências repetidas, caracteres inválidos, tipos não-texto; exemplos oficiais; formatação.
- **CompaniesService** (6): grava hash e não a senha; resposta sem segredos; duplicidades; índice único → 409.
- **Erros de validação** (2): caminhos com ponto; campo fora do contrato.
- **Contexto da requisição** (6): sem escopo não há contexto; imutável; definido uma única vez; cliente sem
  clínica; escopos paralelos não se misturam.
- **Filtro de erros** (1): erro de banco não vaza valores (CPF) nem na resposta nem no log.

### E2E (55) — MySQL real
- **Cadastro de clínica** (17) + **health/404** (2) + **rate limit** (1): ver ADR-0005.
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
- **Migrations** (3): schema completo; desfazer todas e refazer; `synchronize` desligado.

## Últimos resultados

| Data | Ambiente | Unitários | E2E |
|---|---|---|---|
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (local, UTC) — ambiente de desenvolvimento | 27/27 | 20/20 |
| 2026-12-16 | Windows do solicitante, MySQL **8.4** via `compose.yaml` (Etapa 3) | 27/27 | todos aprovados (informado pelo solicitante) |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 4 | 34/34 | 55/55 |

> A suíte e2e foi confirmada no MySQL 8.4 do `compose.yaml`, no computador do solicitante.
