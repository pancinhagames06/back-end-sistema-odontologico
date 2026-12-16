# 0009 — Isolamento também no banco: chaves estrangeiras compostas

**Contexto.** O guia exige que relacionamentos respeitem o mesmo tenant. Filtrar na aplicação é necessário, mas um
único erro de código poderia ligar um relatório da clínica A a um paciente da clínica B.

**Decisão.** Toda relação entre dados de clínica usa FK composta que inclui `company_id`
(ex.: `reports (company_id, patient_id) → patients (company_id, id)`), com `UNIQUE (company_id, id)` nas tabelas
referenciadas. Profissionais são referenciados por `(user_id, company_id) → user_companies`. O relatório referencia o
procedimento por `(company_id, patient_id, procedure_id)`, garantindo mesmo paciente e mesma clínica.

**Consequências.** O banco recusa associações entre clínicas (testado: 11 cenários). As entidades TypeORM não declaram
relações (só colunas), porque o TypeORM lida mal com uma coluna `company_id` compartilhada por várias relações;
as FKs ficam só nas migrations, escritas à mão. `migration:generate` não deve ser usado sem revisão.
