# 0005 — Cadastro público de clínica

**Contexto.** A Etapa 1 recomendava criar clínicas por script (D5). Na aprovação, foi pedida uma **tela de
cadastro de clínica** com CNPJ.

**Decisão.** Rota pública `POST /api/v1/companies` e tela `/cadastro-clinica` (link no login). Em uma transação,
cria a clínica (razão social, nome fantasia, CNPJ, e-mail, telefone opcional) e o **primeiro administrador**
(nome, e-mail de login, senha). Cargo, status e vínculo são definidos pelo servidor. Não devolve token: o admin
entra pelo login. CNPJ único no sistema; e-mail do admin único no sistema.

**Riscos e controles.** Qualquer pessoa pode criar uma clínica: limite de 5 cadastros por IP a cada 10 minutos;
validação completa do CNPJ; nenhuma consulta pública de CNPJ/e-mail além da resposta 409 do próprio cadastro.
Não há verificação de que quem cadastra representa a empresa do CNPJ (sem consulta à Receita nem confirmação de
e-mail). Se isso for necessário, fica para uma etapa futura (ex.: confirmação por e-mail ou aprovação manual).

**Endereço** da clínica não foi incluído (não é usado em nenhuma tela). Pode ser acrescentado depois.
