# Módulo de relatórios

Status: **Etapa 6.4 — implementado e testado** (aguardando aprovação). Telas do front: Relatórios do cliente, Novo
relatório, Leitura do relatório, Editar relatório (dentista) e Admin › Relatórios. O portal do cliente (R12) fica na
etapa do portal.

## Rotas

| Rota | Quem | O que faz |
|---|---|---|
| `GET /api/v1/reports?q=&patientId=&procedureId=&page=&pageSize=` | dentista | Relatórios da clínica, mais recentes primeiro, **sem** o conteúdo |
| `POST /api/v1/reports` | dentista | Cria |
| `GET /api/v1/reports/:id` | dentista | Lê (conteúdo + observações); cada leitura é auditada |
| `PATCH /api/v1/reports/:id` | dentista autor | Edita e/ou muda o compartilhamento |
| `GET /api/v1/admin/reports?patientId=&dentistId=&from=&to=&shared=yes\|no&page=&pageSize=` | admin | **Só metadados** (R13) |

## Regras

- **Criação (R8–R11).** `patientId` (paciente da clínica; senão 400 "Paciente não encontrado na sua clínica."),
  `title` (até 120) e `assessment` (conteúdo, até 5000) obrigatórios; `observations` opcional; `teeth` lista FDI (R11:
  11–18, 21–28, 31–38, 41–48, sem repetição), devolvida na ordem do odontograma; `sharedWithPatient` (padrão `false`);
  `procedureId` opcional (`""`/`null` = consulta avulsa); `contractSigned` exatamente `true` (R9), senão 400 "Confirme
  que o contrato foi assinado pelo paciente para continuar.".
  **Vêm do servidor**, nunca do corpo (R8): clínica, autor (o dentista logado), datas, categoria (D14: "Acompanhamento"
  com procedimento, "Atendimento" sem), data da assinatura (o momento da criação) e o nome do PDF (contrato padrão do
  autor naquele momento). Esses campos no corpo → 400 "Campo não permitido.".
- **Procedimento (R10, R17).** Só um procedimento **em andamento** do **mesmo paciente** e da clínica; concluído, de
  outro paciente, de outra clínica ou inexistente → 400 "Escolha um procedimento em andamento deste paciente." Na
  edição, o vínculo atual continua válido mesmo concluído; trocar exige um em andamento; `null` volta a avulso. A
  categoria acompanha o vínculo.
- **Leitura (R6, D10).** Qualquer dentista da clínica lê; outra clínica → 404. O detalhe (conteúdo clínico) registra
  `report.read` a cada leitura. A lista não traz conteúdo nem observações. Busca `q` no título ou no nome do paciente.
- **Edição (R7, R9).** Só o autor; outro dentista → 403 `REPORT_NOT_AUTHOR` "Somente o dentista responsável pode
  alterar este relatório.". Só os campos enviados mudam; `observations: ""` apaga; paciente, autor, categoria, datas e
  assinatura não entram. Sem mudança real, nada é gravado nem auditado.
- **Compartilhamento.** `sharedWithPatient` no mesmo PATCH, só o autor; auditado como `report.share` /
  `report.unshare`. O portal (próxima etapa) só mostra ao paciente os compartilhados.
- **Admin (R13).** Só metadados: título, categoria, paciente, autor, procedimento, dentes, compartilhamento, data da
  assinatura e datas. Nunca `assessment`/`observations` (testado procurando o texto na resposta). Filtros `from`/`to`
  em `YYYY-MM-DD`, no calendário de São Paulo (23:30 de 31/12 em São Paulo conta como 31/12).
- **Auditoria:** `report.create`, `report.read`, `report.update`, `report.share`, `report.unshare`.

## Respostas

- Metadados (admin): `{ id, title, category, patient, dentist, procedure: {id,title,status}|null, teeth, sharedWithPatient, contractSignedAt, createdAt, updatedAt }`.
- Item (dentista): metadados + `isAuthor`.
- Detalhe (dentista): item + `assessment`, `observations`, `contract: { signedAt, templateName }`.

## Ajustes no front (etapa de integração)

- Nomes dos campos: o front usa `content` e `selectedTeeth`; a API usa `assessment` e `teeth`.
- O front envia `contractTemplateName`: a API usa o contrato do autor guardado no servidor (parar de enviar).
- O botão de compartilhar usa `PATCH /reports/:id` com `{ sharedWithPatient }`.
- Admin › Relatórios: o filtro "Organização" some (o admin só tem uma clínica).
