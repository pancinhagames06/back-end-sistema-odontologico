# 0006 — Sem exclusão de dados clínicos; auditoria

**Decisão.** Não há `DELETE` para pacientes, anamneses, relatórios e procedimentos (prontuário tem guarda
obrigatória). Usuários e clínicas são desativados (`status`). Tabela `audit_logs` (com `company_id`) registra todas
as escritas e as leituras de anamnese e de relatório: quem, quando, ação, tipo e id do registro, IP. **Nunca** o
conteúdo clínico.
