# Módulo de pacientes e anamnese (dentista)

Status: **Etapa 6.2 — implementado e testado** (aguardando aprovação). Telas do front: Pacientes, Adicionar
paciente, Dados do cliente, Anamnese.

Todas as rotas exigem perfil **dentista** (`@Roles(UserRole.Dentist)`). Admin e cliente recebem 403
`FORBIDDEN_ROLE` — nunca veem anamnese (R4).

## Rotas

| Rota | O que faz |
|---|---|
| `GET /api/v1/patients?q=&page=&pageSize=` | Busca na clínica, em ordem de nome |
| `GET /api/v1/patients/:id` | Dados do paciente (sem a anamnese) + `hasAnamnesis` |
| `GET /api/v1/patients/:id/anamnesis` | Anamnese da clínica (leitura auditada) |
| `PUT /api/v1/patients/:id/anamnesis` | Registra ou atualiza (substitui) a anamnese da clínica |

**O dentista não cadastra pacientes (D20)**: a recepção/admin cadastra antes da consulta (`POST /users` com cargo
cliente; ver `modules/users.md`), e o dentista busca o paciente e registra a anamnese. Não há exclusão: prontuário
não se exclui (D11). **O dentista não edita os dados pessoais (D19)**: só o próprio
paciente altera, pela conta dele (`modules/account.md`); as alterações aparecem aqui para todos os dentistas da clínica.

## Escopo (R1, R2, D1)

Tudo passa pelos repositórios com escopo de clínica: qualquer dentista da clínica vê todos os pacientes dela;
paciente de outra clínica responde **404**. O paciente nasce na clínica de quem o cadastra (a recepção, D20);
`companyId` no corpo é recusado ("Campo não permitido.").

## Regras

- **CPF** (D1, D17): 11 dígitos; único **na clínica**; o mesmo CPF em outra clínica é permitido (cadastro por
  clínica). As regras de cadastro estão em `modules/users.md` (D18, D20).
- **Dados pessoais** (só leitura para o dentista): nome, e-mail, CPF, telefone e nascimento (`YYYY-MM-DD`, sem
  conversão de fuso).
- **Busca** `q`: nome ou e-mail sem diferenciar maiúsculas e acentos; parte do CPF só quando o texto tem apenas
  dígitos e pontuação (igual a `searchPatients` do front). `%` e `_` são texto.
- **Anamnese** (R4, R5): uma por paciente na clínica. Mesma forma do registro do front:
  `medicalTreatment {active, details}`, `medications {uses, details}`, `allergies {has, details}`, listas
  `conditions`/`symptoms` com as opções do front, `pregnancy`, `smoking`, campos opcionais.
  - Perguntas críticas (tratamento, medicamentos, alergias, gestação, tabagismo) **não têm padrão**: ausentes → 400.
  - "Sim" exige detalhes; com "Não" os detalhes enviados são descartados.
  - Opção fora da lista, repetida, texto acima do limite (queixa 500, detalhes 1000, outras condições 300,
    cirurgias 500, observações 1000) ou campo desconhecido → 400 com o caminho, ex.: `medications.details`.
  - Ainda não registrada (todo paciente cadastrado pela recepção começa assim) → 404 `ANAMNESIS_NOT_FOUND`; o
    dentista registra na primeira consulta.
  - Atualizar mantém o autor (`filledBy`) e a data de registro, como no front; quem alterou fica na auditoria.
  - Dois registros simultâneos: a linha do paciente é travada, os dois respondem 200 e fica uma anamnese.
- **Auditoria** (D10): `anamnesis.create`, `anamnesis.update` e **cada leitura** `anamnesis.read`
  (quem, quando, qual paciente; nunca o conteúdo).

## Respostas

- Paciente: `{ id, name, email, cpf, phone, birthDate, hasAnamnesis, createdAt, updatedAt }`; lista com `meta`.
- Anamnese: os campos acima + `id`, `patientId`, `filledBy: { id, name } | null`, `createdAt` (registro),
  `updatedAt` (última alteração).

## Ajustes no front (etapa de integração)

- A anamnese vai com as perguntas Sim/Não como booleanos (`buildAnamnesis` do front já monta quase esta forma).
- A tela "Adicionar paciente" do dentista foi removida (D20).
- A busca passa a ir à API (paginada).
- "Dados do cliente" busca a anamnese em `GET /patients/:id/anamnesis` (tratar 404 `ANAMNESIS_NOT_FOUND` como
  "ainda não registrada").
