# 0002 — Portal do cliente (leitura entre clínicas)

**Decisão.** O cliente lê relatórios **compartilhados** de todos os cadastros de paciente ligados à sua conta,
em qualquer clínica. O escopo é a lista de `patient_id` da conta (resolvida no servidor), não um `company_id`.
Somente leitura; nenhum dado de anamnese.

**Controles.** Consulta única e centralizada no módulo `client-portal`; resposta igual (404) para "não existe",
"de outro paciente" e "não compartilhado"; testes de acesso cruzado específicos; leituras registradas em auditoria.
