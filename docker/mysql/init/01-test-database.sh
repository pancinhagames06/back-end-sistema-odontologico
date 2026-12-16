#!/bin/bash
# Banco separado para os testes e2e, com os mesmos privilégios do usuário da aplicação.
set -euo pipefail
mysql -uroot -p"${MYSQL_ROOT_PASSWORD}" <<SQL
CREATE DATABASE IF NOT EXISTS \`odonto_test\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON \`odonto_test\`.* TO '${MYSQL_USER}'@'%';
FLUSH PRIVILEGES;
SQL
