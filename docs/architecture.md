# Arquitetura

Status: **aprovada na Etapa 2.** Seções marcadas com ✅ já estão implementadas; o restante é o plano das próximas
etapas.

## 1. Visão geral

```text
odonto-frontend (React/Vite)  ──HTTP/JSON, Bearer JWT──▶  odonto-backend (NestJS)  ──TypeORM──▶  MySQL 8.4 (Docker)
                                                                  │
                                                                  └──▶ armazenamento de arquivos (volume Docker: PDFs, fotos)
```

- API REST versionada em `/api/v1`. Swagger em `/docs` (fora de produção).
- Monólito modular: um módulo NestJS por área de negócio, sem regra de negócio em controllers.
- Banco compartilhado entre clínicas, isolamento por `company_id` (ver `multi-tenancy.md`).

## 2. Stack e versões adotadas ✅

| Camada | Pacote | Versão |
|---|---|---|
| Runtime | Node.js | ≥ 22.12 (testado em 22.23) |
| Linguagem | TypeScript | 6.0.3 |
| HTTP | NestJS (`@nestjs/core`, `common`, `platform-express`) | 11.2.14 |
| Config | `@nestjs/config` | 4.0.4 |
| ORM | TypeORM / `@nestjs/typeorm` | 1.1.4 / 11.0.3 |
| Driver | mysql2 | 3.27.0 |
| Banco | MySQL (imagem Docker) | 8.4 (`mysql:8.4`) |
| Validação | class-validator / class-transformer | 0.15.1 / 0.5.1 |
| Documentação | `@nestjs/swagger` | 11.4.8 |
| Rate limit | `@nestjs/throttler` | 6.8.0 |
| Hash de senha | argon2 (Argon2id) | 0.45.3 |
| Testes | Jest / ts-jest / supertest | 30.5.2 / 29.4.15 / 7.3.2 |
| Lint | ESLint / typescript-eslint | 10.17.0 / 8.76.0 |
| JWT | `@nestjs/jwt` (jsonwebtoken 9.0.3) | 11.0.2 |

Por que NestJS 11 e não 12: ver [ADR-0007](decisions/0007-nestjs-11.md).

## 3. Estrutura de pastas

```text
src/
├── main.ts                      # bootstrap
├── app.module.ts                # módulos globais (config, throttler, banco)
├── app.setup.ts                 # prefixo, pipes, filtro, CORS, Swagger — usado também pelos testes e2e
├── config/
│   ├── configuration.ts         # configuração tipada
│   └── validation.ts            # validação das variáveis de ambiente (falha na inicialização)
├── common/
│   ├── decorators/              # ✅ @Public(), @Roles(), @CurrentContext()
│   ├── filters/                 # AppException, filtro global de erros, fábrica de erros de validação
│   ├── guards/                  # ✅ JwtAuthGuard e RolesGuard (globais)
│   ├── interfaces/              # ApiErrorBody
│   ├── security/                # PasswordHasher (Argon2id)
│   ├── database/                # ✅ colunas padrão (UuidEntity, CreatedAtColumn, UpdatedAtColumn)
│   ├── tenancy/                 # ✅ contexto da requisição, resolver, repositórios com escopo de clínica
│   └── validators/              # CNPJ, senha (e CPF na Etapa 6)
├── database/
│   ├── database.module.ts
│   ├── data-source.ts           # usado pela CLI de migrations
│   ├── typeorm.options.ts       # opções únicas (synchronize: false)
│   ├── database-timezone.check.ts
│   └── migrations/
└── modules/
    ├── health/                  # ✅ GET /health
    ├── companies/               # ✅ cadastro de clínica (CNPJ) + 1º administrador
    ├── users/                   # ✅ entidades (User, UserCompany, DentistProfile) + repositório; rotas na Etapa 6
    ├── auth/                    # ✅ login, /me, esqueci a senha, token
    ├── account/                 # Etapa 6: perfil próprio, e-mail, senha, foto
    ├── patients/                # ✅ entidades + repositórios (paciente, anamnese, conta); rotas na Etapa 6
    ├── procedures/              # ✅ entidade + repositório; rotas na Etapa 6
    ├── reports/                 # ✅ entidades + repositórios (relatório, dentes); rotas na Etapa 6
    ├── contract-templates/      # ✅ entidade + repositório; upload na Etapa 6
    ├── client-portal/           # Etapa 6: leitura do paciente
    ├── admin/                   # Etapa 6: painel e metadados de relatórios
    └── audit/                   # ✅ AuditService (gravação); uso nas rotas na Etapa 6
```

## 4. Camadas

| Camada | Responsabilidade | Exemplo implementado |
|---|---|---|
| Controller | Rota HTTP, DTO de entrada, documentação Swagger, código HTTP | `CompaniesController` |
| DTO | Contrato de entrada (validação + normalização) e de saída (sem campos internos) | `CreateCompanyDto`, `CompanyResponseDto` |
| Service | Regras de negócio, orquestração, mapeamento de erros | `CompaniesService.signup` |
| Repository | Consultas e transações; na Etapa 4 aplica o escopo de clínica automaticamente | `CompaniesRepository` |
| Entity | Mapeamento da tabela (sem regra de negócio) | `Company`, `User`, `UserCompany` |
| Migration | Mudanças de schema versionadas; `synchronize` sempre desligado | `CreateCompaniesAndUsers` |

## 5. Modelo de dados ✅

Todas as tabelas abaixo existem (Etapa 4). Detalhes em `database.md`.

| Tabela | `company_id` | Observação |
|---|---|---|
| `companies` ✅ | — (é o tenant) | CNPJ único, numérico ou alfanumérico |
| `users` ✅ | — | E-mail único global; cliente não tem clínica |
| `user_companies` ✅ | sim | Vínculo admin/dentista ↔ clínica (D13) |
| `dentist_profiles` ✅ | sim | CRO, especialidade |
| `patients` ✅ | sim | **Cadastro por clínica** (D1-A); CPF único **por clínica** |
| `patient_accounts` ✅ | sim | Liga a conta do cliente a 1..N cadastros de paciente (D3/D4) |
| `anamneses` ✅ | sim | Uma por paciente (o paciente já é da clínica) |
| `procedures` ✅ | sim | Status, assinatura do contrato na criação |
| `reports` ✅ | sim | `procedure_id` opcional, assinatura do contrato, dentes |
| `report_teeth` ✅ | sim | Dentes FDI do relatório |
| `contract_templates` ✅ | sim | Metadados do PDF por dentista (D6); arquivo no volume |
| `audit_logs` ✅ | sim (NULL em ações sem clínica) | Escritas e leituras de dados de saúde (D10) |

Sem exclusão física de dados clínicos (D11): relatórios, procedimentos, pacientes e anamneses não têm `DELETE`.
Usuários são desativados (`status = inactive`).

## 6. Fluxo de uma requisição autenticada ✅

1. `ThrottlerGuard` (global) limita requisições por IP.
2. `JwtAuthGuard` (global) valida o token; rotas `@Public()` passam sem token.
3. O `RequestContextMiddleware` (antes dos guards) abre um escopo `AsyncLocalStorage` por requisição; o
   `JwtAuthGuard` resolve a clínica a partir de `user_companies` (nunca do corpo, da query ou de cabeçalho) e grava o
   contexto nesse escopo.
4. `RolesGuard` confere o perfil exigido pela rota.
5. `ValidationPipe` global: `whitelist` + `forbidNonWhitelisted` + `transform` (campos fora do contrato → 400).
6. Service aplica a regra de negócio; repositórios com escopo de clínica filtram por `company_id` automaticamente.
7. `HttpExceptionFilter` padroniza qualquer erro (ver `api-conventions.md`).

## 7. Arquivos (contrato padrão e fotos)

Interface `FileStorage` (`put`, `get`, `delete`) com implementação em disco (`STORAGE_DIR`, montado como volume
Docker). O banco guarda só metadados e a chave do arquivo. Trocável por S3 sem mudar os services (ADR-0004).
Fotos de perfil: mesmo armazenamento, limite de 1 MB, JPEG/PNG/WebP (D7).

## 8. Configuração

Todas as variáveis estão em `.env.example` e são validadas ao iniciar (`config/validation.ts`). Faltou ou é
inválida → a aplicação não sobe e mostra só o nome da variável (nunca o valor). A API também se recusa a subir se o
MySQL não estiver em UTC (`database-timezone.check.ts`).

## 9. Decisões

Registradas em [`decisions/`](decisions/README.md).
