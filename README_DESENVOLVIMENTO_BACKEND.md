# Guia de Desenvolvimento do Backend

## 1. Objetivo

Este documento define as diretrizes obrigatórias para planejar,
desenvolver, documentar, testar e entregar o backend da aplicação.

O desenvolvimento deverá ocorrer de forma **incremental e controlada**.
Cada etapa deve ser concluída, apresentada e validada pelo solicitante
antes do início da etapa seguinte.

Este arquivo deve ser considerado a referência principal do processo de
desenvolvimento. Em caso de dúvida, não assumir decisões de negócio
importantes: registrar a dúvida e solicitar esclarecimento.

## 2. Regras obrigatórias de execução

1.  Dividir o trabalho nas etapas descritas neste documento.
2.  Executar somente uma etapa por vez.
3.  Antes de iniciar uma etapa, informar seu objetivo, escopo e
    entregáveis.
4.  Ao concluir uma etapa:
    -   apresentar o que foi implementado;
    -   listar arquivos criados ou alterados;
    -   informar comandos executados e resultados dos testes;
    -   atualizar a documentação pertinente;
    -   registrar pendências, riscos e decisões tomadas.
5.  **Parar ao final de cada etapa e solicitar confirmação explícita
    para avançar.**
6.  Não iniciar a etapa seguinte sem a confirmação do solicitante.
    Silêncio ou ausência de resposta não representa aprovação.
7.  Se uma etapa revelar uma decisão de negócio não especificada,
    interromper o ponto afetado e perguntar antes de adotar uma regra.
8.  Não implementar funcionalidades fora do escopo aprovado.
9.  Não afirmar que algo foi testado se o teste não foi executado.
10. Manter o projeto executável ao final de cada etapa, sempre que
    tecnicamente possível.

A confirmação deve ser solicitada com uma pergunta direta, por exemplo:

> Etapa concluída. Posso iniciar a próxima etapa?

Se houver correções solicitadas, permanecer na etapa atual até que elas
sejam concluídas e aprovadas.

## 3. Stack tecnológica obrigatória

  Camada                      Tecnologia
  --------------------------- -----------------------------------------
  Linguagem                   TypeScript
  Framework HTTP              NestJS
  ORM                         TypeORM
  Banco de dados              MySQL
  Infraestrutura local        Docker Compose
  Arquivo de infraestrutura   `compose.yaml` ou `docker-compose.yaml`
  Autenticação                JWT (Bearer Token)
  Validação                   class-validator e class-transformer
  Documentação de API         Swagger / OpenAPI
  Testes                      Jest e ferramentas de teste do NestJS

Utilizar versões estáveis e compatíveis entre si. Registrar as versões
efetivamente adotadas no projeto e evitar atualizações de dependências
sem necessidade.

## 4. Arquitetura e organização

Adotar uma arquitetura modular, seguindo os princípios do NestJS e
mantendo responsabilidades separadas.

Estrutura inicial sugerida:

``` text
src/
├── main.ts
├── app.module.ts
├── config/
│   ├── configuration.ts
│   └── validation.ts
├── common/
│   ├── decorators/
│   ├── filters/
│   ├── guards/
│   ├── interceptors/
│   ├── interfaces/
│   └── pipes/
├── database/
│   ├── database.module.ts
│   └── migrations/
├── modules/
│   ├── auth/
│   ├── users/
│   └── companies/
└── shared/
```

A estrutura poderá evoluir conforme as necessidades aprovadas, sem
concentrar regras de negócio em controllers.

### 4.1. Responsabilidades

-   **Controllers:** receber requisições HTTP, validar entradas por meio
    dos mecanismos definidos e retornar respostas.
-   **Services:** implementar regras de negócio.
-   **Entities:** representar as entidades persistidas.
-   **Repositories:** concentrar operações de persistência e consultas.
-   **DTOs:** definir os contratos de entrada e saída.
-   **Guards:** controlar autenticação e autorização.
-   **Interceptors:** implementar comportamentos transversais quando
    necessário.
-   **Migrations:** versionar alterações estruturais no banco.

## 5. Banco de dados e Docker Compose

O MySQL deverá executar em um container Docker Compose. Não considerar a
instalação local do MySQL como requisito para executar o projeto.

Criar um arquivo YAML de Compose na raiz do projeto, contendo, no
mínimo:

-   Serviço do MySQL.
-   Imagem com versão definida, evitando a tag `latest`.
-   Variáveis de ambiente para banco, usuário e senha.
-   Volume persistente para os dados.
-   Mapeamento de porta configurável.
-   Healthcheck para verificar a disponibilidade do banco.
-   Rede Docker apropriada.

Exemplo conceitual de configuração:

``` yaml
services:
  mysql:
    image: mysql:8.4
    container_name: backend_mysql
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: ${MYSQL_DATABASE}
      MYSQL_USER: ${MYSQL_USER}
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
    ports:
      - "${MYSQL_PORT:-3306}:3306"
    volumes:
      - mysql_data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-u", "root", "-p${MYSQL_ROOT_PASSWORD}"]
      interval: 10s
      timeout: 5s
      retries: 10

volumes:
  mysql_data:
```

O exemplo deverá ser revisado e validado durante a etapa de
infraestrutura. Não versionar senhas reais.

### 5.1. Variáveis de ambiente

Criar um `.env.example` com todas as variáveis necessárias e valores
ilustrativos não sensíveis.

Exemplos de variáveis:

``` dotenv
NODE_ENV=development
PORT=3000

DB_HOST=localhost
DB_PORT=3306
DB_USERNAME=app_user
DB_PASSWORD=change_me
DB_DATABASE=app_db

MYSQL_ROOT_PASSWORD=change_me
MYSQL_DATABASE=app_db
MYSQL_USER=app_user
MYSQL_PASSWORD=change_me
MYSQL_PORT=3306

JWT_SECRET=change_me_with_a_long_random_secret
JWT_EXPIRES_IN=15m
```

O arquivo `.env` real deverá estar no `.gitignore`. Em ambiente Docker,
a aplicação deverá usar o nome do serviço do banco como host (por
exemplo, `mysql`), e não `localhost`.

### 5.2. TypeORM

-   Configurar a conexão por variáveis de ambiente.
-   Utilizar migrations para criar e alterar tabelas.
-   Manter `synchronize: false` fora de experimentos locais
    descartáveis; preferencialmente manter desativado em todos os
    ambientes.
-   Criar índices e constraints adequados.
-   Definir tipos, nulabilidade, relacionamentos e exclusão lógica de
    forma explícita quando aplicável.
-   Não alterar o schema de produção automaticamente na inicialização da
    aplicação.

## 6. Autenticação e autorização

Implementar autenticação baseada em token JWT.

### 6.1. Requisitos

-   Endpoint de login.
-   Validação de credenciais.
-   Armazenamento de senhas com hash seguro, utilizando Argon2 ou
    bcrypt.
-   Emissão de access token JWT.
-   Validação da assinatura, validade e claims do token.
-   Guard global ou por rota, conforme a política aprovada.
-   Rotas públicas identificadas explicitamente.
-   Estratégia de renovação de sessão somente se aprovada no escopo.
-   Respostas de erro que não revelem se um usuário ou senha existe.

O token deverá conter apenas claims necessários. Não incluir senha, hash
de senha ou dados sensíveis.

### 6.2. Autorização

Autenticação confirma a identidade; autorização determina o que essa
identidade pode fazer.

Implementar controles de acesso por perfil/permissão quando definidos
pelo negócio. Não considerar que um usuário autenticado tem acesso
irrestrito a todas as operações.

## 7. Multi-tenancy: isolamento por empresa

O sistema deverá separar os dados pelo **contexto da empresa (tenant)**.

### 7.1. Estratégia inicial

Adotar, como padrão inicial sujeito à confirmação na etapa de
arquitetura, o modelo:

**Um banco de dados compartilhado, com tabelas compartilhadas e coluna
`company_id` nas entidades pertencentes a uma empresa.**

Essa estratégia permite manter uma infraestrutura única e aplicar
isolamento lógico por empresa.

Se o domínio exigir banco ou schema separado por empresa, essa decisão
deverá ser discutida e aprovada antes da implementação.

### 7.2. Origem do contexto da empresa

O contexto da empresa deverá ser obtido a partir da identidade
autenticada e de uma associação válida entre usuário e empresa.

Fluxo esperado:

1.  O cliente envia o token JWT no header
    `Authorization: Bearer <token>`.
2.  A aplicação valida o token.
3.  A aplicação identifica o usuário autenticado.
4.  A aplicação resolve a empresa ativa autorizada para aquele usuário.
5.  O contexto validado fica disponível durante o processamento da
    requisição.
6.  Services e repositories utilizam esse contexto para limitar leituras
    e escritas.

**Não confiar em `company_id` enviado livremente pelo body, query string
ou header para definir o tenant.** Se houver suporte a seleção de
empresa, validar se o usuário possui vínculo e permissão para acessar a
empresa selecionada antes de estabelecer o contexto.

### 7.3. Regras de isolamento obrigatórias

-   Toda entidade pertencente a uma empresa deve possuir `company_id`,
    salvo justificativa documentada.
-   Toda consulta de dados de tenant deve ser limitada pelo `company_id`
    do contexto autenticado.
-   Toda criação deve atribuir o `company_id` no servidor, a partir do
    contexto validado.
-   Toda atualização e exclusão deve verificar o tenant do registro.
-   Não permitir que um usuário consulte, altere ou exclua registros de
    outra empresa modificando IDs na requisição.
-   Relacionamentos entre registros devem respeitar o mesmo tenant,
    salvo exceção de negócio explicitamente aprovada.
-   Consultas administrativas com acesso cross-tenant devem ser
    excepcionais, autorizadas, auditáveis e documentadas.
-   Jobs, filas, tarefas agendadas e processos em segundo plano também
    devem receber e validar o contexto do tenant.
-   Não armazenar o tenant em variável global compartilhada entre
    requisições.

### 7.4. Implementação do contexto

Avaliar e implementar um mecanismo seguro para disponibilizar o contexto
da requisição, como um provider com escopo de requisição ou uma solução
de contexto assíncrono (por exemplo, `AsyncLocalStorage`).

A implementação deve evitar vazamento de contexto entre requisições
concorrentes.

Criar mecanismos reutilizáveis para aplicar o filtro de tenant nas
operações de persistência. Não depender apenas de filtros aplicados
manualmente em controllers.

### 7.5. Testes de isolamento

Criar testes que comprovem, no mínimo:

-   Usuário da empresa A não lista registros da empresa B.
-   Usuário da empresa A não consulta registro da empresa B por ID.
-   Usuário da empresa A não altera nem exclui registro da empresa B.
-   Tentativa de enviar outro `company_id` no body não permite trocar o
    tenant.
-   Criação de registro atribui a empresa correta.
-   Relações entre entidades não permitem associação indevida entre
    empresas.
-   Requisições simultâneas de empresas diferentes não misturam
    contextos.

O isolamento entre empresas é requisito crítico e deve ser testado em
cada módulo que manipule dados pertencentes a tenants.

## 8. Padrões de API

-   Utilizar prefixo de versão, por exemplo `/api/v1`.
-   Utilizar substantivos nos recursos e métodos HTTP adequados.
-   Padronizar respostas e erros.
-   Validar parâmetros, query strings e bodies com DTOs.
-   Configurar CORS de acordo com os ambientes autorizados.
-   Configurar limites de payload e rate limiting conforme necessidade.
-   Não retornar campos internos ou sensíveis das entidades.
-   Utilizar códigos HTTP coerentes.
-   Definir paginação, ordenação e filtros de forma consistente.

### 8.1. Documentação da API

Disponibilizar Swagger/OpenAPI em ambiente de desenvolvimento,
documentando:

-   Endpoints e métodos.
-   Parâmetros e DTOs.
-   Exemplos de requisição e resposta.
-   Códigos de erro.
-   Requisitos de autenticação.
-   Regras de autorização relevantes.

## 9. Segurança e qualidade

Aplicar, no mínimo:

-   Validação de entrada e sanitização apropriada.
-   Hash seguro de senhas.
-   Segredos somente em variáveis de ambiente ou gerenciador de
    segredos.
-   Proteção contra acesso cross-tenant.
-   Tratamento centralizado de exceções.
-   Logs sem senhas, tokens ou dados sensíveis.
-   Princípio do menor privilégio para usuários do banco.
-   Dependências atualizadas e auditadas.
-   Configuração segura para produção.
-   HTTPS em ambientes publicados.
-   Rate limiting em rotas sensíveis, especialmente login.
-   Política de CORS restritiva em produção.

Não implementar mecanismos de segurança apenas como documentação: eles
devem estar efetivamente configurados e testados.

## 10. Testes

Utilizar Jest e os recursos de teste do NestJS.

Manter, conforme aplicável:

-   Testes unitários para services e regras de negócio.
-   Testes de integração para repositories e persistência.
-   Testes end-to-end para endpoints.
-   Testes de autenticação e autorização.
-   Testes de isolamento multi-tenant.
-   Testes de migrations e inicialização da aplicação.

Cada etapa deverá informar quais testes foram executados e seus
resultados. Corrigir falhas antes de solicitar aprovação, ou registrar
claramente qualquer impedimento.

## 11. Documentação obrigatória do projeto

Manter a documentação atualizada durante todo o desenvolvimento.

Estrutura sugerida:

``` text
docs/
├── architecture.md
├── development-workflow.md
├── database.md
├── authentication.md
├── multi-tenancy.md
├── api-conventions.md
├── testing.md
├── deployment.md
└── decisions/
    └── README.md

README.md
README_DESENVOLVIMENTO_BACKEND.md
.env.example
compose.yaml
```

### Conteúdo mínimo

-   `README.md`: visão geral, pré-requisitos, instalação e execução.
-   `architecture.md`: módulos, camadas e decisões arquiteturais.
-   `database.md`: entidades, relacionamentos, migrations e índices.
-   `authentication.md`: login, token, claims, expiração e autorização.
-   `multi-tenancy.md`: resolução do tenant, regras de isolamento e
    exceções.
-   `api-conventions.md`: padrões dos endpoints e respostas.
-   `testing.md`: como executar testes e quais cenários são cobertos.
-   `deployment.md`: configuração e orientações de implantação.
-   `decisions/`: decisões técnicas relevantes e suas justificativas.

Documentação deve refletir o comportamento real do código. Atualizá-la
sempre que uma decisão ou implementação mudar.

## 12. Etapas de desenvolvimento e pontos de aprovação

### Etapa 1 --- Levantamento e definição do escopo

**Objetivo:** entender o domínio do sistema antes de implementar.

Atividades: - Levantar objetivos e funcionalidades. - Identificar
usuários, empresas e perfis. - Identificar entidades e relacionamentos
iniciais. - Definir regras de negócio conhecidas. - Identificar
requisitos funcionais e não funcionais. - Esclarecer como usuários se
relacionam com empresas e se podem pertencer a mais de uma empresa. -
Identificar requisitos de auditoria e operações administrativas.

Entregáveis: - Documento de escopo. - Lista de módulos e
funcionalidades. - Lista de dúvidas e decisões pendentes.

**Ponto de aprovação:** solicitar confirmação do escopo antes de iniciar
a arquitetura.

### Etapa 2 --- Arquitetura e decisões técnicas

**Objetivo:** definir a organização interna e as decisões estruturais.

Atividades: - Definir módulos NestJS. - Definir entidades iniciais e
relacionamentos. - Definir estratégia multi-tenant. - Definir fluxo de
autenticação e autorização. - Definir padrão de erros e respostas. -
Definir convenções de código e API.

Entregáveis: - `docs/architecture.md`. - `docs/multi-tenancy.md`. -
`docs/authentication.md`. - Registro das decisões arquiteturais.

**Ponto de aprovação:** apresentar a arquitetura e solicitar confirmação
antes de implementar a base do projeto.

### Etapa 3 --- Estrutura inicial e infraestrutura

**Objetivo:** criar o projeto e preparar a execução local.

Atividades: - Criar projeto NestJS. - Configurar TypeScript e scripts. -
Configurar Docker Compose e MySQL. - Criar `.env.example` e
`.gitignore`. - Configurar TypeORM. - Configurar migrations. -
Configurar validação de ambiente. - Criar health check da aplicação e
verificar disponibilidade do banco.

Entregáveis: - Projeto inicial executável. - MySQL funcionando via
Docker Compose. - Conexão com o banco validada. - Instruções de execução
no `README.md`.

**Ponto de aprovação:** demonstrar a inicialização e solicitar
confirmação.

### Etapa 4 --- Base de dados e multi-tenancy

**Objetivo:** implementar a estrutura de persistência e o isolamento por
empresa.

Atividades: - Criar entidades e migrations aprovadas. - Criar entidades
de empresa e usuário conforme o domínio definido. - Implementar
resolução do contexto da empresa. - Implementar mecanismos reutilizáveis
de escopo por tenant. - Garantir atribuição de `company_id` no
servidor. - Criar testes de isolamento e acesso cruzado.

Entregáveis: - Migrations. - Entidades e repositories. - Mecanismo de
contexto de empresa. - `docs/database.md` e atualização de
`docs/multi-tenancy.md`. - Testes de isolamento.

**Ponto de aprovação:** apresentar os testes de isolamento e solicitar
confirmação.

### Etapa 5 --- Autenticação e autorização

**Objetivo:** implementar o acesso seguro à API.

Atividades: - Implementar armazenamento seguro de senhas. - Criar
endpoint de login. - Implementar emissão e validação JWT. - Configurar
guards e rotas públicas. - Integrar autenticação à resolução do contexto
da empresa. - Implementar autorização conforme perfis e permissões
aprovados. - Testar tokens inválidos, expirados e acessos não
autorizados.

Entregáveis: - Módulo de autenticação. - Endpoints documentados. -
Testes de autenticação e autorização. - `docs/authentication.md`
atualizado.

**Ponto de aprovação:** demonstrar o fluxo de autenticação e solicitar
confirmação.

### Etapa 6 --- Desenvolvimento dos módulos de negócio

**Objetivo:** implementar as funcionalidades do sistema em módulos
pequenos.

Para cada módulo: - Confirmar requisitos e regras de negócio. - Criar ou
ajustar entidades e migrations, se necessário. - Criar DTOs,
controllers, services e repositories. - Aplicar autenticação,
autorização e escopo de tenant. - Criar testes unitários, de integração
e end-to-end pertinentes. - Atualizar Swagger e documentação. -
Apresentar a entrega e solicitar aprovação.

**Regra:** cada módulo ou conjunto pequeno de funcionalidades deve ter
seu próprio ponto de aprovação. Não desenvolver todos os módulos de uma
só vez sem validação intermediária.

### Etapa 7 --- Revisão, testes e segurança

**Objetivo:** verificar a qualidade e a consistência do backend.

Atividades: - Executar a suíte de testes. - Revisar isolamento entre
empresas em todos os módulos. - Revisar autenticação e autorização. -
Verificar validações, erros e logs. - Verificar migrations em ambiente
limpo. - Revisar variáveis e segredos. - Verificar dependências e
configurações de produção. - Corrigir problemas encontrados.

Entregáveis: - Relatório de testes. - Lista de correções. - Checklist de
segurança. - Documentação revisada.

**Ponto de aprovação:** apresentar os resultados e solicitar
confirmação.

### Etapa 8 --- Preparação para implantação e entrega

**Objetivo:** deixar o projeto documentado e pronto para ser implantado
no ambiente definido.

Atividades: - Revisar Docker Compose e configuração por ambiente. -
Documentar build e inicialização. - Documentar execução de migrations. -
Documentar backup e restauração do banco. - Revisar health checks e
logs. - Consolidar instruções de implantação. - Apresentar limitações e
pendências conhecidas.

Entregáveis: - `docs/deployment.md`. - `README.md` completo. - Checklist
de entrega. - Relatório final.

**Ponto de aprovação:** solicitar aceite final do projeto.

## 13. Critérios gerais de aceite

O backend será considerado pronto somente quando:

-   O projeto puder ser iniciado seguindo a documentação.
-   O MySQL executar em container Docker Compose.
-   A aplicação conectar ao banco usando configuração externa.
-   As migrations criarem a estrutura necessária.
-   A autenticação JWT estiver funcional.
-   As rotas protegidas exigirem autenticação.
-   O contexto da empresa for resolvido e validado no servidor.
-   Consultas e alterações respeitarem o tenant autenticado.
-   Os testes de acesso cruzado entre empresas forem aprovados.
-   Os endpoints estiverem documentados.
-   Os testes previstos forem executados e seus resultados registrados.
-   Não houver segredos reais versionados.
-   As decisões técnicas e pendências estiverem documentadas.

## 14. Convenções de desenvolvimento

-   Preferir nomes claros e consistentes em inglês no código, salvo
    convenção de domínio aprovada.
-   Manter controllers pequenos.
-   Não colocar regras de negócio em entities ou controllers sem
    justificativa.
-   Evitar duplicação de regras de autorização e isolamento.
-   Usar migrations versionadas.
-   Não desabilitar testes para fazer uma etapa passar.
-   Não ignorar erros de TypeScript, lint ou build.
-   Não introduzir dependências sem justificar sua necessidade.
-   Registrar decisões que afetem arquitetura, segurança, dados ou
    contratos de API.
-   Preservar compatibilidade dos contratos existentes ou documentar
    mudanças incompatíveis.

## 15. Formato obrigatório de encerramento de cada etapa

Ao final de cada etapa, apresentar:

1.  **Etapa:** nome e objetivo.
2.  **Implementado:** resumo objetivo.
3.  **Arquivos:** arquivos criados ou alterados.
4.  **Validações:** comandos executados e resultados reais.
5.  **Documentação:** documentos criados ou atualizados.
6.  **Pendências e riscos:** itens não resolvidos.
7.  **Próxima etapa:** breve descrição, sem iniciá-la.

Finalizar solicitando confirmação explícita para continuar.

------------------------------------------------------------------------

## 16. Instrução final

Siga este documento como regra de trabalho durante todo o
desenvolvimento.

**Não avance automaticamente entre etapas.** A conclusão de uma etapa
não autoriza o início da próxima. Sempre apresente os resultados e
aguarde a confirmação explícita do solicitante.

Priorize segurança, isolamento multi-tenant, clareza arquitetural,
testes e documentação. Em caso de conflito entre velocidade e segurança
ou integridade dos dados, priorize segurança e integridade.
