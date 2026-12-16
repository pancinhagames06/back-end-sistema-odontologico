# 0008 — CNPJ numérico e alfanumérico

**Contexto.** Desde julho de 2026 a Receita Federal emite CNPJ alfanumérico (IN RFB 2.229/2024): 12 posições com
números e letras maiúsculas + 2 dígitos verificadores numéricos. Os CNPJs antigos continuam válidos.

**Decisão.** Aceitar os dois formatos. Guardar sem máscara, em maiúsculas, em `char(14)` (nunca número).
DV por módulo 11 com pesos 2–9, usando o valor de cada caractere = código ASCII − 48 (regra oficial; para CNPJ só
numérico dá o mesmo resultado do cálculo antigo). Sequências de um só caractere são recusadas. A mesma regra está
no front (`src/utils/cnpj.js`) e no back (`src/common/validators/cnpj.ts`), com os exemplos oficiais nos testes.
