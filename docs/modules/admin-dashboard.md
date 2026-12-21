# Painel do admin

Status: **Etapa 6.7 — implementado e testado** (aguardando aprovação). Tela do front: Painel administrativo
(início do admin).

A rota exige perfil **admin**. Dentista, recepcionista (D21) e cliente → 403.

## Rota

| Rota | O que faz |
|---|---|
| `GET /api/v1/admin/dashboard` | Números da clínica do admin, em uma chamada |

Os "relatórios recentes" da tela vêm da rota que já existe: `GET /api/v1/admin/reports?pageSize=5` (só metadados).

## Resposta

```json
{
  "clinic": { "id": "…", "tradeName": "Clínica A", "cnpjFormatted": "00.000.000/0001-91" },
  "accounts": {
    "admins": { "active": 1, "inactive": 0 },
    "dentists": { "active": 2, "inactive": 1 },
    "receptionists": { "active": 0, "inactive": 0 },
    "clients": { "active": 1, "inactive": 0 },
    "active": 4
  },
  "patients": { "total": 2, "withAccess": 1, "withoutAccess": 1, "withoutAnamnesis": 2 },
  "procedures": { "inProgress": 0, "completed": 0 },
  "reports": { "total": 0, "shared": 0, "last30Days": 0 }
}
```

## Regras

- **Só a clínica do contexto.** Todas as contagens filtram pelo `company_id` do token; nada vem do cliente.
- **Só números (R13).** Nenhum nome, CPF, e-mail ou conteúdo clínico — o teste confere que nenhum aparece.
- **Contas.** Admin, dentista e recepcionista contam pelo vínculo com a clínica (`user_companies`); cliente conta se tiver ao menos
  um cadastro de paciente com acesso **nesta** clínica (`patient_accounts`). Uma conta de cliente usada em duas
  clínicas aparece uma vez em cada.
- **Pacientes sem acesso / sem anamnese.** Ajudam a recepção (D20): quem ainda precisa de conta, e quem o dentista
  ainda não atendeu pela primeira vez.
- **Últimos 30 dias.** Contados a partir do momento da requisição (30 × 24 h), não pelo calendário.

## Testes

`test/admin-dashboard.e2e-spec.ts` (5): acesso por perfil; números da clínica vazia; isolamento entre clínicas em
procedimentos e relatórios, compartilhados, 30 dias e anamnese; cliente desativado; nenhum dado pessoal na resposta.
