# Testes

## Como rodar

```bash
npm test              # unitários (src/**/*.spec.ts), sem banco
npm run test:e2e      # ponta a ponta contra um MySQL real (banco de TESTE)
npm run test:cov      # unitários com cobertura
npm run typecheck     # checagem de tipos
npm run lint          # ESLint (regras com verificação de tipos)
```

Para os e2e:

1. `docker compose up -d` (o script `docker/mysql/init` cria o banco `odonto_test` na primeira inicialização).
2. Copie `test/test.env.example` para `.env.test` (na raiz do projeto).
3. `npm run test:e2e`.

Os e2e não enviam e-mail: o `MailService` é trocado por uma captura em memória (`test/utils/mail-capture.ts`).

Proteções: a suíte se recusa a rodar se `.env.test` não existir ou se `DB_DATABASE` não contiver "test" (os testes
apagam e recriam as tabelas).

## Cenários cobertos

### Unitários (62)
- **CNPJ** (19): numérico e alfanumérico, com/sem máscara, minúsculas; DV errado, DV com letra, tamanhos errados,
  sequências repetidas, caracteres inválidos, tipos não-texto; exemplos oficiais; formatação.
- **CompaniesService** (6): grava hash e não a senha; resposta sem segredos; duplicidades; índice único → 409.
- **Erros de validação** (4): caminhos com ponto; campo fora do contrato; campo ausente mostra "Informe…" e não o
  limite de tamanho; sem regra prioritária vale o decorator de cima.
- **Data de nascimento** (3): só datas reais `YYYY-MM-DD`; entre 1900 e hoje; "hoje" no fuso de São Paulo.
- **Contexto da requisição** (6): sem escopo não há contexto; imutável; definido uma única vez; cliente sem
  clínica; escopos paralelos não se misturam.
- **Filtro de erros** (1): erro de banco não vaza valores (CPF) nem na resposta nem no log.
- **Claims do token e duração** (20): formas aceitas e recusadas (inclusive sem `sid` ou `sid` inválido); só claims
  conhecidos; `15m` → 900.
- **RolesGuard** (3): sem `@Roles` libera; perfil errado ou sem contexto → `FORBIDDEN_ROLE`.

### E2E (245) — MySQL real
- **Cadastro de clínica** (17) + **health/404** (2) + **limite do cadastro** (1): ver ADR-0005.
- **Isolamento por clínica** (32, `tenancy.e2e-spec.ts`):
  - leitura: A só vê A; B não existe para A (id, count, exists); condições "OU" presas à clínica; filtro com
    `company_id` de B recusado;
  - escrita: `company_id` vem do contexto; dado com `company_id` de B recusado; A não altera B (0 linhas);
    **id forjado de B no `save` recusado**; registro não muda de clínica;
  - sem contexto / contexto de cliente: nada roda;
  - **banco barra relações entre clínicas**: relatório com paciente/dentista/procedimento de B, relatório em
    procedimento de outro paciente, procedimento e anamnese para paciente de B, conta do cliente com cadastro de B,
    dentes FDI inválidos ou em relatório de B, contrato para dentista de B e duplicado, CPF duplicado na clínica,
    procedimento concluído sem data;
  - **concorrência**: 40 operações simultâneas de A e B;
  - **resolução do contexto**: vínculo correto; clínica sem vínculo, usuário desativado/inexistente, dentista sem
    clínica e clínica desativada → 401; cliente com cadastros em duas clínicas;
  - auditoria grava usuário e clínica do contexto.
- **Migrations** (3): schema completo (15 tabelas); desfazer todas e refazer; `synchronize` desligado.
- **Autenticação e autorização** (32, `auth.e2e-spec.ts`):
  - login: token + usuário; token de 15 min só com `sub/role/cid/sid/iat/exp`; e-mail sem diferenciar maiúsculas; **e-mail
    inexistente e senha errada com corpo idêntico**; conta desativada só informada com a senha certa; clínica
    desativada; cliente sem clínica; validação; auditoria;
  - token: ausente, 5 cabeçalhos malformados, outro segredo, expirado, `alg: none`, HS512, 5 claims inválidos (inclusive sem `sid`),
    clínica sem vínculo e `sid` de outro usuário (forjados com o segredo real);
  - acesso cortado na hora: usuário desativado, vínculo removido, perfil alterado depois do login;
  - rotas públicas sem token e ignorando token inválido;
  - perfis: rota só de admin, rota da equipe, 401 antes de 403;
  - **30 requisições HTTP simultâneas de duas clínicas**: cada uma vê só o seu contexto e os seus pacientes.
- **Sessões / refresh token** (14, `sessions.e2e-spec.ts`): atributos do cookie (`HttpOnly`, `SameSite=Strict`,
  `Path`, validade, sem `Secure` fora de produção, `no-store`); refresh fora do corpo; só o hash no banco; rotação na
  mesma sessão; sem cookie / cookie lixo (cookie apagado); **token antigo dentro da tolerância não derruba a sessão;
  fora dela derruba tudo e audita**; refresh vencido; teto absoluto (access token também morre); cookie novo nunca
  passa do teto; usuário ou clínica desativados encerram a sessão; logout mata o access token na hora e é
  idempotente, sem afetar outro aparelho; logout-all só do próprio usuário; CORS com credenciais só para a origem
  configurada.
- **Recuperação de senha** (10, `password-reset.e2e-spec.ts`): e-mail com link do front e validade; só o hash no
  banco; **mesma resposta para e-mail existente, inexistente e conta desativada** (só a ativa recebe); falha de SMTP
  invisível; fluxo completo (senha nova vale, antiga não, sessões caem, auditoria); uso único; link vencido; pedido
  novo invalida o anterior; limite de 3 por hora; senha fraca e token malformado sem gastar o link; conta desativada
  depois do pedido.
- **Limite do login** (1): 429 depois do limite.
- **Usuários / admin** (23, `users.e2e-spec.ts`): só admin (401/403); lista só da clínica, nas duas clínicas, em
  ordem de nome; busca sem acento e maiúsculas, `%` e `_` como texto, cargo, status; paginação e query inválida;
  `companyId` na query ou no corpo recusado; detalhe de outra clínica / inexistente / id inválido → 404; criação de
  dentista (vínculo, perfil, login, auditoria), admin e cliente; validação por cargo; e-mail duplicado (também em 5
  criações simultâneas: 1×201, 4×409); cliente ligado a paciente já cadastrado, paciente com conta (409), conta de
  outra clínica ligada só com e-mail **e** CPF iguais (senha ignorada), transação desfeita no erro; edição parcial,
  campo de outro cargo ou removido (`cpf`/`phone`), e-mail em uso, cargo imutável, **admin não edita cliente (D19,
  409, nada muda, sem auditoria)**, edição em outra clínica → 404; desativar corta access e
  refresh na hora e bloqueia login, reativar devolve, auditoria; admin não se desativa; status repetido; status
  inválido.
- **Pacientes e anamnese** (15, `patients.e2e-spec.ts`): só dentista (admin e cliente 403); busca só da clínica, nas
  duas clínicas, por nome sem acento, e-mail e CPF com/sem pontuação, `%` como texto; marcação de quem tem anamnese;
  paginação; **dentista não cadastra (rota inexistente, D20)**; paciente cadastrado pelo admin aparece para o dentista
  sem anamnese e com o nascimento sem deslocamento de fuso, e o dentista registra a anamnese; paciente de outra clínica
  404; anamnese não registrada; leitura com autor e auditada a cada vez; primeiro registro e atualização (autor e data
  mantidos); outra clínica não grava; dois primeiros registros simultâneos (2×200, uma anamnese); validação da anamnese
  (perguntas críticas sem padrão, "Sim" exige detalhes, "Não" descarta, opções fora da lista, repetidas, textos longos,
  campos desconhecidos).
- **Pacientes da recepção** (8, `admin-patients.e2e-spec.ts`): CPF mascarado; só admin; lista só da clínica com
  **apenas** nome, CPF mascarado e acesso (sem CPF inteiro, e-mail, telefone, nascimento ou anamnese); busca por nome e
  CPF, filtro de acesso, paginação; outra clínica não aparece nem recebe acesso; criar acesso com os dados do cadastro
  (o paciente entra e vê os próprios dados); paciente com acesso 409; senha fraca 400; e-mail do cadastro em uso 409 e
  outro e-mail de acesso funciona.
- **Procedimentos** (15, `procedures.e2e-spec.ts`): só dentista; criação em andamento com dentista, clínica e assinatura
  definidos pelo servidor e auditada; sem contrato confirmado (ausente, `false`, `"true"`, `1`) 400 sem criar; nome
  obrigatório; dados de controle forjados recusados; paciente de outra clínica 400 sem revelar; nome do PDF vem do
  contrato padrão do próprio dentista; todos os dentistas da clínica veem, em andamento primeiro e mais recentes antes,
  outra clínica não vê; busca por procedimento e paciente, status, paciente, só os meus, paginação, query inválida;
  contagem de relatórios; 404; edição pelo responsável (`""` apaga, sem mudança não audita); outro dentista 403 e outra
  clínica 404 sem mudar nada; campos de controle recusados na edição; concluir e reabrir com data, idempotente e
  auditado, status inválido 400; assinatura preservada.
- **Relatórios** (17, `reports.e2e-spec.ts`): acesso por perfil (dentista nas rotas do dentista, admin na de
  metadados); criação avulsa com autor, clínica, datas, categoria e assinatura do servidor, dentes FDI ordenados e
  auditoria; em procedimento em andamento (categoria "Acompanhamento"); procedimento concluído, de outro paciente, de
  outra clínica ou inexistente 400 sem criar; contrato obrigatório; título e conteúdo obrigatórios; dentes fora do FDI ou
  repetidos; campos de controle forjados; paciente de outra clínica; nome do PDF do contrato do autor; leitura por
  qualquer dentista da clínica, auditada a cada vez, outra clínica 404; lista sem conteúdo clínico, ordem, filtros e
  busca; contagem no procedimento; edição parcial com assinatura e datas preservadas e sem auditoria quando nada muda;
  compartilhar/descompartilhar auditados; outro dentista 403 e outra clínica 404; vínculo atual válido mesmo concluído,
  troca exige em andamento, remover vira avulso; campos de controle na edição; **admin só com metadados** (nenhum
  texto do conteúdo ou das observações na resposta); filtros do admin com período no calendário de São Paulo.
- **Contrato padrão** (9, `contract-templates.e2e-spec.ts`): limpeza do nome do arquivo (pastas, extensão); só
  dentista; sem contrato (null, 404); envio grava fora do banco com chave gerada, metadados, auditoria, a chave não
  sai na API e o download devolve o mesmo PDF com os cabeçalhos certos (nome com acento); cada dentista só vê o seu;
  substituir apaga o antigo e **não muda assinaturas já registradas**; remover apaga arquivo e registro; não-PDF,
  vazio, sem arquivo e campo errado recusados sem deixar arquivo; acima de 10 MB 413, exatamente 10 MB aceito. Usa a
  pasta `STORAGE_DIR` do `.env.test` (`./storage-test`, apagada a cada execução).
- **Portal do cliente** (8, `client-portal.e2e-spec.ts`): só cliente; lista os compartilhados dos cadastros da conta
  **nas duas clínicas**, mais recentes primeiro, com clínica, dentista e especialidade, sem conteúdo e sem relatório
  privado ou de outro paciente; detalhe com conteúdo e auditoria na clínica do relatório; **não compartilhado, de outro
  paciente e inexistente devolvem a mesma resposta** (sem auditar); compartilhar/descompartilhar vale na hora; o
  alcance é recalculado a cada requisição (vínculo removido corta o acesso; conta sem cadastros → vazio); filtros de
  dentista e período; `patientId`/`companyId` na query recusados; dentistas do filtro.
- **Painel do admin** (5, `admin-dashboard.e2e-spec.ts`): só admin; contas por cargo e status, pacientes com/sem
  acesso e sem anamnese; procedimentos e relatórios (compartilhados, últimos 30 dias) **só da própria clínica**;
  cliente desativado conta como inativo; nenhum nome, CPF, e-mail ou id de paciente na resposta.
- **Recepcionista** (10, `receptionist.e2e-spec.ts`, D21): o admin cria a recepcionista (cargo e clínica no login);
  CRO não vale para ela; desativada não entra e o token antigo cai; busca pacientes só com os dados mínimos; cadastra
  paciente com acesso e o cargo fica sempre cliente (mesmo enviando outro), com auditoria no nome dela; validação e
  CPF/e-mail repetidos; CPF com conta em outra clínica liga a conta sem trocar a senha; cria acesso; vê metadados de
  relatórios sem o conteúdo; 403 em usuários, painel, pacientes do dentista, anamnese, procedimentos, relatórios do
  dentista, contrato, portal e dados pessoais; dentista e cliente sem acesso às rotas da recepção; o painel conta
  recepcionistas.
- **Perfil, senha e foto** (12, `account-profile.e2e-spec.ts`, Etapa 6.8): troca de nome por qualquer perfil (auditada
  só quando muda) e, para o paciente, nos cadastros das duas clínicas; validação e campos extras recusados; troca de
  senha (antiga para de entrar, outras sessões caem, a atual continua, senha fora da auditoria); senha atual errada 400
  no campo certo; nova senha fraca/igual recusada; foto PNG/JPG/WebP lida com o tipo detectado e `nosniff`, no
  `/auth/me` e na lista do admin, trocar apaga a antiga; sem arquivo, campo errado, falso PNG, vazio e acima de 5 MB
  recusados sem deixar arquivo; remover (idempotente); admin vê foto da própria clínica e não de outra.
- **Minha conta** (11, `account.e2e-spec.ts`): dados pessoais só do cliente (dentista e admin 403); leitura com
  quantidade de clínicas; o paciente altera nome, telefone e nascimento e **os cadastros das duas clínicas** recebem
  (o dentista da outra clínica já vê); `""`/`null` apagam; sem mudança não audita; **CPF e e-mail recusados**; validação;
  ids no corpo recusados; outros pacientes intactos; troca de e-mail com senha (login novo vale, antigo não, cadastros
  acompanham, sessão continua), senha errada 400, e-mail em uso 409, igual ao atual 400, dentista também troca.

### Verificação manual com SMTP de verdade
API compilada (`node dist/main.js`) apontando para um servidor SMTP local mínimo: cadastro → login (cookie
`HttpOnly`, `Path=/api/v1/auth`) → refresh 200 → esqueci a senha 202 → e-mail entregue (remetente, assunto em UTF-8,
partes texto e HTML, link `/redefinir-senha`) → logout 204 → `/auth/me` com o token antigo 401. O log da API não
continha a senha nem o e-mail. O Mailpit em si não pôde ser baixado no ambiente de desenvolvimento (Docker Hub
bloqueado): conferir no computador do solicitante.

## Últimos resultados

| Data | Ambiente | Unitários | E2E |
|---|---|---|---|
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (local, UTC) — ambiente de desenvolvimento | 27/27 | 20/20 |
| 2026-12-16 | Windows do solicitante, MySQL **8.4** via `compose.yaml` (Etapa 3) | 27/27 | todos aprovados (informado pelo solicitante) |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 4 | 34/34 | 55/55 |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 5 | 55/55 | 87/87 |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 5.1 | 57/57 | 112/112 |
| 2026-12-16 | Windows do solicitante, MySQL 8.4 — Etapa 5.1 | — | 112/112 (informado pelo solicitante) |
| 2026-12-16 | Node 22.23, MySQL 8.0.46 (UTC) — Etapa 6.1 | 57/57 | 137/137 |
| 2026-12-18 | Node 22.23, MySQL 8.0.46 (UTC), processo no fuso de São Paulo — Etapa 6.2 + D19 + D20 | 62/62 | 169/169 |
| 2026-12-18 | idem — Etapa 6.3 | 62/62 | 184/184 |
| 2026-12-19 | idem — Etapa 6.4 | 62/62 | 201/201 |
| 2026-12-19 | idem — Etapa 6.5 | 62/62 | 210/210 |
| 2026-12-21 | idem — Etapa 6.6 | 62/62 | 218/218 |
| 2026-12-21 | idem — Etapa 6.7 | 62/62 | 223/223 |
| 2026-12-21 | idem — Etapa 6.7 + recepcionista (D21) | 62/62 | 233/233 |
| 2026-12-21 | idem — Etapa 6.8 | 62/62 | 245/245 |

> A suíte e2e foi confirmada no MySQL 8.4 do `compose.yaml`, no computador do solicitante.
