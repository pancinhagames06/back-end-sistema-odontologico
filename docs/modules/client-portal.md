# Portal do cliente

Status: **Etapa 6.6 — implementado e testado** (aguardando aprovação). Telas do front: Início do cliente, Meus
relatórios, Leitura do relatório (cliente).

Todas as rotas exigem perfil **cliente**. Dentista e admin → 403.

## Rotas

| Rota | O que faz |
|---|---|
| `GET /api/v1/portal/reports?from=&to=&dentistId=&page=&pageSize=` | Meus relatórios compartilhados, mais recentes primeiro, **sem** o conteúdo |
| `GET /api/v1/portal/reports/:id` | Lê um relatório meu (conteúdo + observações); auditado |
| `GET /api/v1/portal/dentists` | Dentistas que compartilharam relatórios comigo (filtro) |

## Regras (R12, ADR-0002)

- **Alcance.** Os cadastros de paciente ligados à conta (`patient_accounts`), resolvidos no servidor **a cada
  requisição**; nunca um `company_id` nem um id enviado (`patientId`/`companyId` na query → 400 "Campo não
  permitido."). Desfazer o vínculo corta o acesso na hora. Conta sem cadastros → lista vazia.
- **Só compartilhados.** Apenas `sharedWithPatient = true`; o dentista compartilhar ou deixar de compartilhar vale na
  hora.
- **Entre clínicas.** O paciente atendido em duas clínicas vê os relatórios das duas, cada um com o nome da clínica e
  do dentista (com a especialidade naquela clínica). É a única leitura entre clínicas do sistema, centralizada em
  `ClientPortalService.visibleReports()`.
- **Resposta igual.** Não compartilhado, de outro paciente, inexistente ou id inválido → o mesmo 404 `NOT_FOUND`
  "Relatório não encontrado." (só `path` e `timestamp` mudam). Nada é auditado nesses casos.
- **Nunca anamnese** nem dados de outros pacientes.
- **Filtros** `from`/`to` em `YYYY-MM-DD`, no calendário de São Paulo; `dentistId`.
- **Auditoria:** `portal.report.read` a cada leitura do conteúdo, registrada **na clínica do relatório** (o dentista
  e a clínica conseguem saber que o paciente leu).

## Respostas

- Item: `{ id, title, category, clinic: {id, name}, dentist: {id, name, specialty}, procedure: {title, status}|null, teeth, createdAt, updatedAt }`.
- Detalhe: item + `assessment`, `observations`.

## Ajustes no front (etapa de integração)

- "Meus relatórios" passa a usar `GET /portal/reports` (filtros de período e dentista já existem na tela) e
  `GET /portal/dentists` para as opções do filtro.
- A leitura usa `GET /portal/reports/:id`; 404 mostra "Relatório indisponível", como hoje.
