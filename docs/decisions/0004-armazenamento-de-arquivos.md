# 0004 — Arquivos (contrato padrão e foto)

**Decisão.** Contrato padrão continua **por dentista** (como no front): PDF até 10 MB. Arquivos gravados em disco
(`STORAGE_DIR`, volume Docker) atrás da interface `FileStorage`; banco guarda metadados (nome, tamanho, tipo,
chave, data). Foto de perfil no mesmo armazenamento, até 1 MB. Download só pelo dono (dentista) ou, no caso da
foto, por quem pode ver o usuário.

**Implementação (Etapa 6.5).** `FileStorage` (`src/common/storage/file-storage.ts`) grava em `STORAGE_DIR` (padrão
`./storage`, no `.gitignore`), com chaves geradas pelo servidor. Como o projeto roda só localmente (D16), a pasta fica
no computador, sem volume Docker. Upload com o multer que já vem no `@nestjs/platform-express` (tipos em
`@types/multer`, aprovado). A foto de perfil entra na etapa da conta.

**Consequências.** Sem custo de serviço externo; backup do volume entra no plano de implantação (Etapa 8). Troca
por S3 sem mudar regras de negócio.
