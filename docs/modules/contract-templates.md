# Módulo de contrato padrão (dentista)

Status: **Etapa 6.5 — implementado e testado** (aguardando aprovação). Tela do front: Configurações › Contrato padrão.

Cada dentista tem **o seu** PDF (ADR-0004). Todas as rotas são do **próprio** dentista (o alcance vem do token): o
colega da mesma clínica não vê nem baixa. Admin e cliente → 403.

## Rotas

| Rota | O que faz |
|---|---|
| `GET /api/v1/me/contract-template` | Metadados `{ template: { fileName, sizeBytes, mimeType, uploadedAt } \| null }` |
| `PUT /api/v1/me/contract-template` | Envia ou substitui (multipart/form-data, campo `file`) |
| `GET /api/v1/me/contract-template/file` | Baixa o PDF |
| `DELETE /api/v1/me/contract-template` | Remove (204) |

## Regras (R18)

- **Só PDF, até 10 MB.** O conteúdo precisa começar com `%PDF-` (não basta o tipo declarado pelo navegador). Mensagens
  iguais às do front: sem arquivo ou campo errado → 400 `CONTRACT_FILE_REQUIRED` "Escolha um arquivo PDF."; não-PDF →
  400 `CONTRACT_FILE_INVALID` "Envie o contrato em formato PDF."; vazio → 400 "O arquivo está vazio."; acima de 10 MB →
  413 `CONTRACT_FILE_TOO_LARGE` "O PDF deve ter no máximo 10 MB.". Exatamente 10 MB é aceito.
- **Armazenamento.** O arquivo vai para a pasta `STORAGE_DIR` (padrão `./storage`, fora do git), com nome gerado pelo
  servidor (`contracts/<uuid>.pdf`); o banco guarda só os metadados. A chave interna nunca sai na API. O nome original
  é limpo (sem pastas nem caracteres de controle, termina em `.pdf`, acentos preservados).
- **Substituir.** Grava o novo, aponta o banco para ele e só então apaga o antigo; se o banco falhar, o arquivo novo é
  apagado (nada fica órfão).
- **Assinaturas já registradas não mudam.** Procedimentos e relatórios guardam o **nome** do PDF vigente no momento da
  assinatura; trocar ou remover o contrato não altera esses registros (testado).
- **Download** com `Content-Type: application/pdf`, `Content-Disposition: attachment` (nome em UTF-8),
  `X-Content-Type-Options: nosniff` e `Cache-Control: private, no-store`.
- **Auditoria:** `contract_template.upload`, `contract_template.replace`, `contract_template.remove`.

## Ajustes no front (etapa de integração)

- Hoje o PDF fica no IndexedDB do navegador (`contractStore.js`); passa a usar estas rotas (enviar com `FormData`,
  campo `file`; baixar com `GET …/file`).
