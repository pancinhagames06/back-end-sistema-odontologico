# Registro de decisões (ADR)

| # | Decisão | Status |
|---|---|---|
| [0001](0001-paciente-por-clinica.md) | Paciente cadastrado por clínica; conta do cliente liga vários cadastros | Aprovada (D1-A, D3, D4) |
| [0002](0002-portal-do-cliente.md) | Portal do cliente é a única leitura entre clínicas | Aprovada (D2) |
| [0003](0003-sessao-access-token.md) | Access token JWT (8 h na Etapa 5; 15 min + refresh desde a 5.1) | Aprovada (D9), revisada |
| [0004](0004-armazenamento-de-arquivos.md) | Contrato padrão por dentista; arquivos em volume Docker atrás de interface | Aprovada (D6, D7) |
| [0005](0005-cadastro-publico-de-clinica.md) | Cadastro público de clínica com CNPJ + 1º administrador | Aprovada (substitui D5) |
| [0006](0006-sem-exclusao-e-auditoria.md) | Sem exclusão de dados clínicos; auditoria de escritas e leituras sensíveis | Aprovada (D10, D11) |
| [0007](0007-nestjs-11.md) | NestJS 11 em vez de 12 | Aprovada |
| [0008](0008-cnpj-alfanumerico.md) | Suporte ao CNPJ alfanumérico | Aprovada |
| [0009](0009-fks-compostas-por-clinica.md) | Isolamento também no banco com FKs compostas | Aprovada (Etapa 4) |
| [0010](0010-refresh-token-e-recuperacao-de-senha.md) | Refresh token em cookie httpOnly e recuperação de senha por e-mail | Proposta (Etapa 5.1, substitui D8) |

Outras decisões aprovadas na Etapa 1, sem ADR próprio: D8 (recuperação de senha sem e-mail — substituída pela ADR-0010), D12 (integração do
front como etapa própria), D13 (1 clínica por usuário, com tabela de vínculo), D14 (categoria do relatório definida
pelo servidor), D15 (paginação padrão).
