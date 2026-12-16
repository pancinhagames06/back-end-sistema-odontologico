# 0001 — Paciente cadastrado por clínica

**Contexto.** No front, um paciente (CPF único no sistema) é compartilhado entre clínicas, com os mesmos dados
pessoais. Isso exigiria dados sem `company_id` e quebra o isolamento estrito do guia.

**Decisão.** `patients` tem `company_id`; o CPF é único **por clínica** (`UNIQUE (company_id, cpf)`). Uma segunda
clínica cadastra o paciente de novo. A conta do cliente (`users`, perfil `client`) se liga a 1..N cadastros por
`patient_accounts (user_id, patient_id, company_id)`. O administrador cria a conta do cliente **a partir de um
cadastro existente** da sua clínica; se o e-mail já tiver conta de cliente, o vínculo é acrescentado.

**Consequências.** Isolamento estrito e alinhado à LGPD (cada clínica controla o que coletou). Dados pessoais podem
divergir entre clínicas. O front precisa de ajuste na tela de usuários (escolher o paciente) na integração.
