# Testes

## Como rodar

```bash
npm test              # unitários (src/**/*.spec.ts), sem banco
npm run test:e2e      # ponta a ponta contra um MySQL real (banco de TESTE)
npm run test:cov      # unitários com cobertura
npm run typecheck     # checagem de tipos
```

Para os e2e:

1. `docker compose up -d` (o script `docker/mysql/init` cria o banco `odonto_test` na primeira inicialização).
2. Copie `test/test.env.example` para `.env.test` (na raiz do projeto).
3. `npm run test:e2e`.

Proteções: a suíte se recusa a rodar se `.env.test` não existir ou se `DB_DATABASE` não contiver "test" (os testes
apagam e recriam as tabelas).

## Cenários cobertos

### Unitários (27)
- **CNPJ** (19): numérico e alfanumérico, com/sem máscara, minúsculas; DV errado, DV com letra, tamanhos errados,
  sequências repetidas, caracteres inválidos, tipos não-texto; cálculo dos DVs nos exemplos oficiais
  (`00.000.000/0001-91`, `12.ABC.345/01DE-35`); formatação.
- **CompaniesService** (6): grava hash e não a senha; resposta sem segredos; CNPJ e e-mail duplicados; violação de
  índice único convertida em 409; erros inesperados não são escondidos.
- **Erros de validação** (2): caminhos com ponto; campo fora do contrato.

### E2E (20) — MySQL real
- Cadastro cria clínica + admin + vínculo; senha salva como Argon2id; resposta sem senha/hash.
- CNPJ alfanumérico em minúsculas é normalizado; telefone opcional.
- 4 CNPJs inválidos recusados (400) sem gravar nada.
- CNPJ duplicado com outra máscara (409) sem criar usuário; e-mail duplicado sem diferenciar maiúsculas (409) sem
  deixar clínica órfã (transação).
- 3 senhas fracas; campos obrigatórios e formatos; corpo vazio.
- **Campos fora do contrato** (`company_id`, `company.id`, `company.status`, `admin.role`, `admin.companyId`) → 400.
- JSON malformado → 400 no formato padrão; rota inexistente → 404 no formato padrão.
- **4 cadastros simultâneos com o mesmo CNPJ**: exatamente 1 criado, 3 recebem 409.
- Rate limit do cadastro → 429 no formato padrão.
- Health check com banco disponível.

## Últimos resultados

| Data | Ambiente | Unitários | E2E |
|---|---|---|---|
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (local, UTC) — ambiente de desenvolvimento | 27/27 | 20/20 |
| 2026-12-16 | Windows do solicitante, MySQL **8.4** via `compose.yaml` | 27/27 (conferido também na cópia do projeto) | todos aprovados (execução informada pelo solicitante) |

> A suíte e2e foi confirmada no MySQL 8.4 do `compose.yaml`, no computador do solicitante.
