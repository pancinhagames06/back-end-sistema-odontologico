# Convenções da API

## 1. Endereços

- Prefixo `/api/v1`. Recursos no plural, em inglês: `/companies`, `/patients`, `/reports`.
- Ações que não são CRUD usam sub-recurso: `POST /procedures/:id/complete`, `PATCH /reports/:id/sharing`.
- Ids são UUID v4 (`char(36)`).
- JSON em `camelCase`; banco em `snake_case`.

## 2. Métodos e códigos

| Situação | Código |
|---|---|
| Leitura | 200 |
| Criação | 201 (corpo com o recurso criado) |
| Atualização | 200 (recurso atualizado) |
| Sem corpo | 204 |
| Validação | 400 `VALIDATION_ERROR` |
| Sem token / token inválido | 401 |
| Perfil sem permissão | 403 |
| Não existe **ou é de outra clínica** | 404 |
| Duplicidade (CNPJ, e-mail, CPF na clínica) | 409 |
| Corpo grande demais | 413 |
| Limite de requisições | 429 |
| Erro inesperado | 500 (mensagem genérica; detalhe só no log) |

## 3. Formato de erro ✅

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Alguns campos precisam de atenção.",
  "fields": { "company.cnpj": "CNPJ inválido. Confira os números e os dígitos verificadores." },
  "path": "/api/v1/companies",
  "timestamp": "2026-12-16T13:42:22.828Z"
}
```

- `code` é estável (o front decide por ele); `message` é em português, pronta para exibir.
- `fields` usa o caminho do campo com ponto (`admin.email`), uma mensagem por campo. Campo fora do contrato:
  "Campo não permitido."
- Códigos de negócio já existentes: `COMPANY_CNPJ_TAKEN`, `USER_EMAIL_TAKEN`.

## 4. Entrada

- `ValidationPipe` global com `whitelist`, `forbidNonWhitelisted`, `transform` e `stopAtFirstError`.
- Normalização no DTO: textos com `trim`; e-mails em minúsculas; CNPJ sem máscara e em maiúsculas; telefone só
  dígitos.
- JSON limitado a 100 KB. Uploads (PDF, foto) usarão `multipart/form-data` com limite próprio.

## 5. Listas (a partir da Etapa 6)

`GET /recurso?page=1&pageSize=20&sort=createdAt:desc&...filtros`

```json
{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "total": 57, "totalPages": 3 } }
```

`pageSize` máximo 100. Filtros com nomes explícitos (`dentistId`, `from`, `to`, `shared`, `status`, `q`).

## 6. Datas

- Gravadas em UTC; respostas em ISO 8601 (`2026-12-16T13:42:22.828Z`).
- Campos só de data (nascimento) como `YYYY-MM-DD`.

## 7. Segurança transversal ✅

- CORS restrito às origens de `CORS_ORIGINS`.
- `x-powered-by` desligado.
- Rate limit global (`THROTTLE_LIMIT` por `THROTTLE_TTL_MS`) e limites próprios em rotas sensíveis.
- Respostas nunca incluem `password_hash`, tokens ou campos internos.
