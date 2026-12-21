# Etapa 1 — Levantamento e definição do escopo

Projeto: **Sistema Odontológico (TCC) — Backend**
Base do levantamento: front-end em `Projeto/odonto-frontend` (telas, dados fictícios em `src/data/`, regras em
`src/utils/reportAccess.js`, `src/utils/permissions.js` e `src/app/providers/DataProvider.jsx`) e a documentação
`odonto-frontend/docs/paginas-front-end.md`.
Referência de processo e arquitetura: `README_DESENVOLVIMENTO_BACKEND.md`.

> Status: **aprovado em 2026-12-16** com as recomendações de D1 a D15. Na aprovação, D5 foi substituída pelo
> **cadastro público de clínica com CNPJ** ([ADR-0005](decisions/0005-cadastro-publico-de-clinica.md)).

---

## 1. Objetivo do sistema

Plataforma web para clínicas odontológicas registrarem o atendimento dos seus pacientes:

- cadastro de pacientes com **anamnese**;
- **relatórios de atendimento** com odontograma (padrão FDI), avulsos ou agrupados em **procedimentos** com vários
  acompanhamentos;
- **contrato assinado pelo paciente** antes de cada relatório e no início de cada procedimento;
- **portal do paciente** para ler os relatórios compartilhados com ele;
- **administração** de usuários e consulta de metadados dos relatórios da clínica.

O backend substitui a camada demonstrativa do front-end (dados mockados + `localStorage`) por uma API REST com
autenticação JWT, MySQL e isolamento por clínica.

---

## 2. Empresas (tenants)

| Conceito no front | Conceito no backend |
|---|---|
| Organização / clínica (`organizationId`, ex.: `clinic-01` "Clínica Sorriso Central") | **Empresa (tenant)** — `company_id` |

- Várias clínicas usam o mesmo software (banco compartilhado, coluna `company_id` — padrão do guia, seção 7.1).
- Clínicas são criadas pela tela pública **Cadastre sua clínica** (CNPJ numérico ou alfanumérico + 1º administrador).

---

## 3. Usuários e perfis

| Perfil | Vínculo com empresa (hoje no front) | O que faz |
|---|---|---|
| **Administrador** (`admin`) | Exatamente 1 clínica | Administrador da clínica: **cadastra pacientes** antes da consulta e vê só nome, CPF mascarado e se têm acesso (D20); gerencia usuários da clínica (criar, editar, desativar, reativar — inclusive recepcionistas, D21); vê painel com contagens; vê **metadados** dos relatórios da clínica, **nunca o conteúdo clínico** nem anamneses. |
| **Recepcionista** (`receptionist`) | Exatamente 1 clínica | **D21.** Busca e cadastra pacientes (com a conta de acesso) e cria o acesso de quem não tem, com os mesmos dados mínimos do admin (D20); vê os **metadados** dos relatórios da clínica. Não gerencia usuários, não vê o painel, nem anamnese, conteúdo de relatório ou procedimentos. |
| **Dentista** (`dentist`) | Exatamente 1 clínica; tem CRO e especialidade | Busca os pacientes da clínica (cadastrados pela recepção, D20), registra anamnese da sua clínica, cria/edita relatórios, cria/gerencia procedimentos, envia o contrato padrão (PDF). |
| **Cliente** (`client`) | **Nenhuma clínica direta**: vinculado a um paciente | Lê os relatórios **compartilhados** com ele, de **todas** as clínicas que o atendem. |

Regras de conta já existentes no front:

- E-mail único em todo o sistema; login por e-mail + senha; conta **desativada** não entra e perde o acesso na hora.
- Senha: mínimo de 8 caracteres, com letras e números.
- Todos os perfis: editar nome e foto, trocar e-mail (exige a senha), trocar senha (exige a senha atual).
- O administrador não pode desativar a própria conta.
- O cadastro de paciente feito pelo dentista **não cria login**; contas de cliente são criadas pelo administrador.

---

## 4. Entidades e relacionamentos iniciais

```text
Company (clínica)
 ├── 1:N User (admin, dentist, receptionist) → company_id
 │         └── 1:1 DentistProfile (cro, specialty)
 ├── N:M Patient  ── via PatientCompany   → company_id   (paciente pode ser atendido por várias clínicas)
 │         └── 1:N Anamnesis (uma por clínica)          → company_id
 ├── 1:N Procedure                          → company_id, patient_id, dentist_id
 │         └── 1:N Report (opcional)
 ├── 1:N Report                             → company_id, patient_id, dentist_id, procedure_id?
 │         └── teeth (lista de dentes FDI)
 └── ContractTemplate (PDF)                 → company_id, dentist_id

User (client) ── 1:1 ── Patient   (sem company_id; escopo pelo paciente vinculado)
```

| Entidade | Campos principais (do front) | Observações |
|---|---|---|
| **Company** | name | Tenant. |
| **User** | name, email, password_hash, role, status (`active`/`inactive`), photo, company_id (admin/dentista) | Cliente não tem company_id (ver D1/D2). |
| **DentistProfile** | cro, specialty | Exibido no relatório ("Profissional responsável"). |
| **Patient** | name, email, cpf (11 dígitos), phone?, birth_date? | CPF hoje é **único no sistema todo**. |
| **PatientCompany** | patient_id, company_id | Define quais clínicas atendem o paciente (escopo do dentista). |
| **Anamnesis** | queixa principal; tratamento médico (sim/não + detalhes); condições (lista fixa + outras); medicamentos; alergias; gestação (`yes/no/na`); tabagismo (`no/former/yes`); cirurgias; última consulta; escovação; fio dental; sintomas (lista fixa); observações; filled_at, filled_by, updated_at | **Uma por paciente por clínica.** Dado de saúde (sensível — LGPD). |
| **Procedure** | title (≤120), description (≤3000), status (`in_progress`/`completed`), completed_at, contract_signed_at, contract_template_name | Contrato assinado **na criação**. |
| **Report** | title (≤120), category, assessment (≤5000), observations, teeth (FDI), shared_with_patient, procedure_id?, contract_signed_at, contract_template_name, created_at, updated_at | Todo relatório exige contrato assinado. |
| **ContractTemplate** | file (PDF ≤10 MB), file_name, size, uploaded_at | Hoje **por dentista**, guardado no navegador (ver D6). |

---

## 5. Regras de negócio conhecidas (extraídas do front)

### 5.1 Pacientes e anamnese
- R1. Dentista só vê pacientes vinculados à **sua** clínica.
- R2. Paciente cadastrado pela recepção/admin nasce vinculado à clínica do admin (servidor define a clínica). O dentista
  não cadastra pacientes (D20).
- R3. CPF duplicado: se o paciente já é da clínica → "Já existe um paciente com este CPF na sua clínica."; se é de
  outra clínica → mensagem genérica, **sem revelar** o paciente.
- R4. Anamnese é por clínica: cada clínica registra e vê **apenas a sua**. Admin e cliente não acessam anamnese.
- R5. Perguntas críticas da anamnese (tratamento, medicamentos, alergias, gestação, tabagismo) não têm resposta padrão;
  "Sim" exige detalhes. Data de nascimento não futura nem anterior a 1900.

### 5.2 Relatórios
- R6. Dentista lê relatórios da **sua** clínica, de pacientes do seu escopo (qualquer dentista da clínica).
- R7. Só o **dentista responsável** (autor) edita e altera o compartilhamento.
- R8. Paciente, dentista, clínica, data de criação e assinatura do contrato **nunca vêm do cliente HTTP**.
- R9. Criação exige **confirmação de contrato assinado** (`contractSigned = true`); a edição preserva a assinatura.
- R10. Relatório pode ser **consulta avulsa** (sem procedimento) ou pertencer a um procedimento **em andamento** do
  mesmo paciente e da mesma clínica. Na edição, pode trocar/remover o procedimento (o vínculo atual continua válido
  mesmo se o procedimento estiver concluído).
- R11. Dentes: lista de identificadores FDI válidos (11–18, 21–28, 31–38, 41–48).
- R12. Cliente só vê relatórios do **próprio paciente** e **compartilhados**; resposta igual para "não existe",
  "de outro paciente" e "não compartilhado".
- R13. Admin vê apenas **metadados** (título, paciente, dentista, data, categoria, dentes, compartilhamento,
  procedimento, data da assinatura), nunca `assessment`/`observations`.

### 5.3 Procedimentos
- R14. Criação exige nome e **contrato assinado**; nasce `in_progress`, vinculado ao dentista e clínica do usuário.
- R15. Qualquer dentista da clínica vê o procedimento e adiciona relatórios enquanto estiver `in_progress`.
- R16. Só o dentista responsável edita nome/descrição, conclui e reabre.
- R17. Procedimento concluído não aceita novos relatórios.

### 5.4 Contrato padrão
- R18. Dentista envia um PDF (≤10 MB, só PDF), pode baixar, substituir e remover. Assinaturas já registradas não mudam.

### 5.5 Usuários (administrador)
- R19. Admin cria usuários na **própria** clínica: dentista (CRO e especialidade obrigatórios), cliente (CPF único,
  telefone opcional) ou outro admin.
- R20. Admin vê/edita usuários da sua clínica e **clientes cujo paciente é vinculado** à sua clínica.
- R21. Filtros: nome/e-mail, cargo e status. Painel: contagens de dentistas, pacientes, relatórios e contas ativas;
  5 relatórios mais recentes.

---

## 6. Requisitos funcionais por módulo (proposta de API)

| Módulo | Funcionalidades | Telas que consomem |
|---|---|---|
| **auth** | login, "quem sou eu" (`/me`), logout (descartar token no cliente) | Login, todas |
| **account** (perfil próprio) | editar nome/foto, trocar e-mail, trocar senha | Configurações |
| **companies** | dados da clínica atual (nome) | Painel admin, cabeçalhos |
| **users** (admin) | listar com filtros, criar, editar, ativar/desativar | Admin › Usuários |
| **patients** | buscar (nome/e-mail/CPF), criar (com anamnese), detalhar | Pacientes, Dados do cliente |
| **anamneses** | obter/criar/atualizar a da clínica atual | Anamnese, Dados do cliente |
| **reports** | listar por paciente; criar; detalhar; editar; compartilhar/descompartilhar | Relatórios do cliente, Novo/Editar/Leitura |
| **procedures** | listar (filtros), criar, detalhar com relatórios, editar, concluir/reabrir | Procedimentos |
| **contract-templates** | enviar, baixar, remover o PDF do dentista | Configurações, formulários |
| **client-portal** | resumo, lista de relatórios compartilhados (filtros por data e dentista), detalhe | Área do cliente |
| **admin-reports** | listar metadados com filtros (paciente, dentista, datas, compartilhamento), detalhe sem conteúdo clínico, painel | Admin › Relatórios, Painel |
| **health** | verificação da aplicação e do banco | Infraestrutura |

---

## 7. Requisitos não funcionais

- Stack obrigatória do guia: TypeScript, NestJS, TypeORM, MySQL em Docker Compose, JWT, class-validator, Swagger, Jest.
- API versionada (`/api/v1`), erros padronizados, sem campos sensíveis nas respostas (nunca `password_hash`).
- Isolamento por clínica testado em todos os módulos (guia, seção 7.5).
- Senhas com Argon2 ou bcrypt; rate limiting no login; CORS restrito ao front.
- **LGPD**: anamnese e relatórios são dados de saúde (dados pessoais sensíveis). Menor exposição possível; logs sem
  conteúdo clínico; acesso restrito por perfil.
- Upload de arquivos (PDF do contrato, foto de perfil) com validação de tipo e tamanho.
- Mensagens de erro em português, compatíveis com as que o front já exibe.

---

## 8. Auditoria e operações administrativas

- Hoje o front não registra auditoria.
- Operações administrativas existentes: criar/editar/ativar/desativar usuários da clínica.
- **Não existe exclusão** de pacientes, relatórios ou procedimentos no front (só desativação de usuários).
- Ver dúvida D10.

---

## 9. Fora do escopo (proposta)

- ~~Envio real de e-mail~~ — implementado na Etapa 5.1 (ADR-0010), a pedido do solicitante.
- Assinatura digital do contrato ou anexo do documento assinado digitalizado (o front usa só a confirmação).
- Agenda, financeiro, faturamento.
- Adaptar o front para consumir a API — ver D12.

---

## 10. Dúvidas e decisões pendentes

Cada item traz a minha recomendação. Nada será assumido sem a sua resposta.

| # | Dúvida | Por que importa | Recomendação |
|---|---|---|---|
| **D1** [APROVADA] | **Paciente compartilhado entre clínicas.** No front, o mesmo paciente (CPF único) é atendido por mais de uma clínica e tem nome/e-mail/telefone **compartilhados**. Isso é uma exceção à regra "toda entidade tem `company_id`". | Define o modelo de dados central e o isolamento. | **(A) Cadastro por clínica:** cada clínica tem o seu registro de paciente (`company_id`), com o CPF único **por clínica**; a conta do cliente se liga a 1..N registros. Isolamento estrito, alinhado ao guia e à LGPD (cada clínica controla os dados que coletou). *(B) Paciente global + tabela de vínculo:* fiel ao front, mas os dados pessoais ficam compartilhados entre clínicas e exigem exceção documentada. |
| **D2** [APROVADA] | **Cliente é "cross-tenant"**: vê relatórios de todas as clínicas que o atendem. | O guia pede que acesso cross-tenant seja excepcional e documentado. | Aceitar como exceção: o escopo do cliente é **o(s) próprio(s) paciente(s)**, não a empresa; só leitura de relatórios compartilhados. Documentar em `multi-tenancy.md` e testar. |
| **D3** [APROVADA] | **Como o paciente ganha login?** Hoje o dentista cadastra o paciente sem login, e o admin, ao criar um cliente, cria **outro** paciente (e bloqueia CPF já existente). Não há como dar acesso a um paciente já cadastrado. | Sem isso, o portal do cliente não se conecta aos relatórios reais. | Admin cria a conta de cliente **a partir de um paciente existente da clínica** (ou o sistema liga pelo CPF). Exige ajuste no front depois. |
| **D4** [APROVADA] | **Paciente em uma 2ª clínica.** Não há fluxo para uma clínica atender um paciente já cadastrado em outra (o CPF é recusado com mensagem genérica). | Afeta D1 e R3. | Com a opção A de D1, a 2ª clínica simplesmente cadastra o paciente de novo, e a conta do cliente passa a ver os dois cadastros. |
| **D5** [SUBSTITUÍDA] | **Quem cria as clínicas?** Não havia tela nem perfil "super-admin". | Necessário para o primeiro uso. | ~~Seed/script de linha de comando~~ → **Decisão final:** tela pública "Cadastre sua clínica" (CNPJ numérico ou alfanumérico) que cria a clínica e o 1º administrador ([ADR-0005](decisions/0005-cadastro-publico-de-clinica.md)). |
| **D6** [APROVADA] | **Contrato padrão: por dentista ou por clínica? Onde guardar o PDF?** | Modelo e infraestrutura de arquivos. | Manter **por dentista** (como no front). Guardar em **disco num volume Docker**, atrás de uma interface de armazenamento (trocável por S3 depois); metadados no MySQL. |
| **D7** [APROVADA] | **Foto de perfil**: o front envia a imagem já reduzida (256×256) como texto base64. | Armazenamento e limite de payload. | Mesmo armazenamento de arquivos do D6, com limite de 1 MB; ou manter base64 no banco (mais simples, aceitável para 256×256). |
| **D8** [APROVADA] | **"Esqueci minha senha"**: implementar de verdade? | Exige envio de e-mail (SMTP) e tokens de redefinição. | Fora do escopo nesta versão: endpoint registra a solicitação e responde genericamente (como o front faz). Implementar depois, se for exigido no TCC. **Revista na Etapa 5.1: recuperação por e-mail implementada (ADR-0010).** |
| **D9** [APROVADA] | **Sessão**: só access token ou também refresh token? | O guia só permite renovação se aprovada. | Só **access token** (ex.: 8 horas, um turno de atendimento). Sem refresh token nesta versão. **Revista na Etapa 5.1: access 15 min + refresh token em cookie (ADR-0010).** |
| **D10** [APROVADA] | **Auditoria**: registrar quem leu/alterou dados de saúde? | LGPD e rastreabilidade; aumenta escopo. | Tabela `audit_logs` para **todas as escritas** e para **leituras de anamnese e relatório** (quem, quando, qual registro, sem o conteúdo). |
| **D11** [APROVADA] | **Exclusão de dados**: alguma entidade pode ser excluída? | Prontuário odontológico tem guarda obrigatória por anos. | **Sem exclusão** de pacientes, anamneses, relatórios e procedimentos; usuários só desativados. Exclusão lógica (`deleted_at`) apenas onde for aprovada. |
| **D12** [APROVADA] | **Integração com o front**: depois do backend pronto, adapto o `odonto-frontend` para consumir a API (substituindo os mocks)? | Define se a integração entra no escopo. | Sim, como etapa própria depois da Etapa 6, com aprovação separada. |
| **D13** | **Usuário em mais de uma clínica?** O front assume 1 clínica por admin/dentista. | Afeta o JWT e a resolução do tenant. | Nesta versão, **1 clínica por usuário** (admin/dentista), mas com tabela de vínculo usuário↔clínica para permitir várias no futuro sem mudar o contrato da API. |
| **D14** | **Categoria do relatório**: hoje é fixa ("Atendimento" ou "Acompanhamento", definida pelo sistema). | Simples de manter. | Manter definida pelo servidor. |
| **D15** | **Paginação**: o front lista tudo de uma vez. | Convenção de API. | Paginação padrão (`page`, `pageSize`, máx. 100) em todas as listas. Ajusto o front quando houver integração. |
| **D16** [DEFINIDA PELO SOLICITANTE, 2026-12-16] | **Finalidade do projeto** | É um TCC: não vai para produção. | Segue o mesmo processo por etapas. Boas práticas de segurança já implementadas ficam (fazem parte do que o TCC demonstra), mas não se adiciona infraestrutura só de produção (TLS, deploy em nuvem, monitoramento, backups, SMTP real). A Etapa 8 vira "execução local e demonstração". |
| **D17** [APROVADA, 2026-12-18] | **Validação do CPF** | O front aceita qualquer CPF com 11 dígitos e usa dados fictícios (ex.: `00000000000`). | Validar só a forma (11 dígitos), igual ao front. Validar dígitos verificadores recusaria os dados de exemplo. |
| **D18** [APROVADA, 2026-12-18] | **Conta de cliente criada pelo admin** (detalha D3/D4) | O front cria um paciente novo a cada cliente. | Ligar pelo CPF do cadastro da clínica; criar o cadastro se não existir; reaproveitar a conta de outra clínica só se e-mail **e** CPF baterem; conta compartilhada não tem nome, e-mail e status alterados por admin. Ver `modules/users.md`. |
| **D19** [DEFINIDA PELO SOLICITANTE, 2026-12-18] | **Quem altera os dados pessoais do paciente** | Só o próprio paciente, pela conta dele. | Dentista e admin não editam. O paciente altera nome, telefone, nascimento e e-mail (este com senha); o **CPF é fixo**. A alteração vale para a conta e para os cadastros de todas as clínicas que o atendem. Paciente sem conta: o admin cria a conta (D18) e o paciente corrige. Ver `modules/account.md`. |
| **D20** [DEFINIDA PELO SOLICITANTE, 2026-12-18] | **Quem cadastra o paciente** | A recepção (admin) cadastra antes da consulta; o dentista só busca o paciente e registra a anamnese, depois segue o fluxo dos relatórios. | O dentista deixa de cadastrar (rota e tela removidas). O cadastro da recepção cria o paciente e a conta de acesso (dados pessoais + senha inicial). A recepção vê só nome, CPF mascarado e se o paciente tem acesso; pode criar o acesso de quem ainda não tem. A anamnese não é mais preenchida no cadastro. |
| **D21** [DEFINIDA PELO SOLICITANTE, 2026-12-21] | **Cargo de recepcionista** | Separar a recepção do administrador da clínica. Sem administrador geral do site por enquanto; clínica nova continua entrando na hora. | Cargo `receptionist` ligado a 1 clínica, criado/desativado só pelo admin. Recepção e admin: `GET/POST /admin/patients`, `POST /admin/patients/:id/access`, `GET /admin/reports` (metadados). Só admin: `/users`, `/admin/dashboard`. O admin continua podendo criar outros admins. Ver `modules/users.md`. |

---

## 11. Riscos identificados

- **Ambiente de execução:** este espaço de trabalho não tem acesso à internet para instalar pacotes nem baixar a imagem do
  MySQL. Para as Etapas 3 em diante, os comandos (`npm install`, `docker compose up`, testes) precisarão ser
  executados **no seu computador**, ou o acesso à rede para instalação de pacotes precisa ser liberado nas
  configurações. Não vou declarar nada como testado sem execução real (guia, regra 9).
- D1 é a decisão mais estrutural: mudar depois implica refazer migrations e regras de isolamento.
- Dados de saúde exigem cuidado com logs, respostas e testes (nunca usar dados reais).

---

## 12. Próxima etapa (não iniciada)

**Etapa 2 — Arquitetura e decisões técnicas:** módulos NestJS, entidades e relacionamentos finais, estratégia
multi-tenant (conforme D1/D2), fluxo de autenticação e autorização, padrão de erros e convenções de API. Entregáveis:
`docs/architecture.md`, `docs/multi-tenancy.md`, `docs/authentication.md` e registros em `docs/decisions/`.
