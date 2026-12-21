# 0002 — Portal do cliente (leitura entre clínicas)

**Decisão.** O cliente lê relatórios **compartilhados** de todos os cadastros de paciente ligados à sua conta,
em qualquer clínica. O escopo é a lista de `patient_id` da conta (resolvida no servidor), não um `company_id`.
Somente leitura; nenhum dado de anamnese.

**Implementação (Etapa 6.6).** `src/modules/client-portal/`, consulta única em `ClientPortalService.visibleReports()`;
testes em `test/client-portal.e2e-spec.ts`. Ver `docs/modules/client-portal.md`.

**Controles.** Consulta única e centralizada no módulo `client-portal`; resposta igual (404) para "não existe",
"de outro paciente" e "não compartilhado"; testes de acesso cruzado específicos; leituras registradas em auditoria.
