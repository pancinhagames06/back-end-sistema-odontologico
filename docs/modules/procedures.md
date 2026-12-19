# Módulo de procedimentos (dentista)

Status: **Etapa 6.3 — aprovada** (2026-12-19). Telas do front: Procedimentos, Novo
procedimento, Detalhes do procedimento (e o cartão Procedimentos em Dados do cliente).

Todas as rotas exigem perfil **dentista**. Admin e cliente recebem 403 `FORBIDDEN_ROLE`.

## Rotas

| Rota | O que faz |
|---|---|
| `GET /api/v1/procedures?q=&status=&patientId=&mine=true&page=&pageSize=` | Procedimentos da clínica |
| `POST /api/v1/procedures` | Cria (`{ patientId, title, description?, contractSigned: true }`) |
| `GET /api/v1/procedures/:id` | Detalhe |
| `PATCH /api/v1/procedures/:id` | Edita nome e descrição (só o responsável) |
| `PATCH /api/v1/procedures/:id/status` | `{ "status": "completed" }` conclui; `"in_progress"` reabre (só o responsável) |

## Regras

- **Criação (R14, R8).** Nome obrigatório (até 120) e `contractSigned` exatamente `true`; senão 400 com
  "Confirme que o contrato foi assinado pelo paciente para continuar." (mesma mensagem do front). O paciente precisa
  ser da clínica (senão 400 "Paciente não encontrado na sua clínica.", sem revelar nada). Nasce `in_progress`.
  **Vêm do servidor**, nunca do corpo: clínica, dentista responsável (o dentista logado), data da assinatura (o momento
  da criação) e o nome do PDF do contrato, que é o do **contrato padrão do próprio dentista** naquele momento (ou nulo
  se ele não enviou). Esses campos no corpo → 400 "Campo não permitido.".
- **Leitura (R15).** Qualquer dentista da clínica vê todos os procedimentos dela; de outra clínica → 404. Ordem: em
  andamento primeiro, depois os mais recentes (como o front). Busca `q` no nome do procedimento ou do paciente, sem
  diferenciar maiúsculas e acentos. Cada item traz paciente, dentista responsável, `isResponsible` e `reportCount`.
- **Edição, conclusão e reabertura (R16).** Só o dentista responsável; outro dentista da clínica → 403
  `PROCEDURE_NOT_RESPONSIBLE` "Somente o dentista responsável pode alterar este procedimento.". Edição muda só nome e
  descrição (`""` apaga a descrição); paciente, dentista, status e assinatura não entram por aqui.
- **Concluído não aceita relatórios (R17).** `acceptsReports` = em andamento. A regra é aplicada na criação de
  relatório (Etapa 6.4, testado em `reports.e2e-spec.ts`). Concluir grava `completedAt`; reabrir apaga. Repetir o status atual não muda nada.
- **Auditoria:** `procedure.create`, `procedure.update`, `procedure.complete`, `procedure.reopen` (sem conteúdo).

## Respostas

- Item: `{ id, title, status, patient: {id, name}, dentist: {id, name}, isResponsible, reportCount, createdAt, completedAt }`.
- Detalhe: o item + `description`, `contract: { signedAt, templateName }`, `acceptsReports`, `updatedAt`.

## Pontos de atenção

- Se o dentista responsável for desativado, ninguém mais edita, conclui ou reabre o procedimento (os outros dentistas
  continuam vendo). Para o TCC isso basta; transferir a responsabilidade seria uma regra nova.

## Ajustes no front (etapa de integração)

- O front envia hoje `contractTemplateName`; a API ignora esse dado e usa o contrato do dentista guardado no servidor
  (o front deve parar de enviá-lo, ou recebe 400 "Campo não permitido.").
- Lista e filtros passam a vir da API (paginada); o botão *Editar/Concluir/Reabrir* aparece conforme `isResponsible`.
