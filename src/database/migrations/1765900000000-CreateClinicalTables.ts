import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tabelas clínicas, todas com company_id.
 *
 * Isolamento no próprio banco: as relações usam chaves estrangeiras COMPOSTAS que incluem company_id
 * (ex.: reports (company_id, patient_id) -> patients (company_id, id)). Assim o MySQL recusa associar um
 * registro de uma clínica a um registro de outra, mesmo que um erro na aplicação tente.
 * Profissionais são referenciados por (user_id, company_id) -> user_companies: só quem é da clínica.
 */
export class CreateClinicalTables1765900000000 implements MigrationInterface {
  name = 'CreateClinicalTables1765900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const q = (sql: string) => queryRunner.query(sql);
    const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';
    const TIMESTAMPS = `
      \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updated_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)`;

    // Perfil profissional do dentista (CRO, especialidade), dentro da clínica do vínculo.
    await q(`
      CREATE TABLE \`dentist_profiles\` (
        \`user_id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`cro\` varchar(30) NOT NULL,
        \`specialty\` varchar(80) NOT NULL,
        ${TIMESTAMPS},
        PRIMARY KEY (\`user_id\`),
        KEY \`idx_dentist_profiles_company\` (\`company_id\`),
        CONSTRAINT \`fk_dentist_profiles_membership\` FOREIGN KEY (\`user_id\`, \`company_id\`)
          REFERENCES \`user_companies\` (\`user_id\`, \`company_id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_dentist_profiles_company\` FOREIGN KEY (\`company_id\`) REFERENCES \`companies\` (\`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Paciente: cadastro POR CLÍNICA (ADR-0001). CPF único dentro da clínica.
    await q(`
      CREATE TABLE \`patients\` (
        \`id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`name\` varchar(120) NOT NULL,
        \`email\` varchar(254) NOT NULL,
        \`cpf\` char(11) NOT NULL,
        \`phone\` varchar(20) NULL,
        \`birth_date\` date NULL,
        \`created_by\` char(36) NULL,
        ${TIMESTAMPS},
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_patients_company_id\` (\`company_id\`, \`id\`),
        UNIQUE KEY \`uq_patients_company_cpf\` (\`company_id\`, \`cpf\`),
        KEY \`idx_patients_company_name\` (\`company_id\`, \`name\`),
        CONSTRAINT \`chk_patients_cpf_shape\` CHECK (REGEXP_LIKE(\`cpf\`, '^[0-9]{11}$')),
        CONSTRAINT \`fk_patients_company\` FOREIGN KEY (\`company_id\`) REFERENCES \`companies\` (\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_patients_created_by\` FOREIGN KEY (\`created_by\`, \`company_id\`)
          REFERENCES \`user_companies\` (\`user_id\`, \`company_id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Conta do cliente ↔ cadastros de paciente (1 conta, N clínicas). Cada cadastro tem no máximo 1 conta.
    await q(`
      CREATE TABLE \`patient_accounts\` (
        \`user_id\` char(36) NOT NULL,
        \`patient_id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`user_id\`, \`patient_id\`),
        UNIQUE KEY \`uq_patient_accounts_patient\` (\`patient_id\`),
        KEY \`idx_patient_accounts_company\` (\`company_id\`),
        CONSTRAINT \`fk_patient_accounts_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_patient_accounts_patient\` FOREIGN KEY (\`company_id\`, \`patient_id\`)
          REFERENCES \`patients\` (\`company_id\`, \`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Anamnese: uma por cadastro de paciente (o cadastro já é da clínica).
    // Perguntas críticas sem valor padrão: NOT NULL obriga resposta explícita.
    await q(`
      CREATE TABLE \`anamneses\` (
        \`id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`patient_id\` char(36) NOT NULL,
        \`chief_complaint\` text NOT NULL,
        \`medical_treatment\` tinyint(1) NOT NULL,
        \`medical_treatment_details\` text NULL,
        \`conditions\` json NOT NULL,
        \`other_conditions\` varchar(500) NULL,
        \`uses_medications\` tinyint(1) NOT NULL,
        \`medications_details\` text NULL,
        \`has_allergies\` tinyint(1) NOT NULL,
        \`allergies_details\` text NULL,
        \`pregnancy\` enum('yes','no','na') NOT NULL,
        \`smoking\` enum('no','former','yes') NOT NULL,
        \`surgeries\` text NULL,
        \`last_dental_visit\` enum('lt6','6to12','gt12','never') NULL,
        \`brushing\` enum('lt1','1','2','3plus') NULL,
        \`flossing\` enum('daily','sometimes','rarely') NULL,
        \`symptoms\` json NOT NULL,
        \`notes\` text NULL,
        \`filled_by\` char(36) NULL,
        ${TIMESTAMPS},
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_anamneses_patient\` (\`patient_id\`),
        KEY \`idx_anamneses_company\` (\`company_id\`),
        CONSTRAINT \`chk_anamneses_conditions_array\` CHECK (JSON_TYPE(\`conditions\`) = 'ARRAY'),
        CONSTRAINT \`chk_anamneses_symptoms_array\` CHECK (JSON_TYPE(\`symptoms\`) = 'ARRAY'),
        CONSTRAINT \`fk_anamneses_patient\` FOREIGN KEY (\`company_id\`, \`patient_id\`)
          REFERENCES \`patients\` (\`company_id\`, \`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_anamneses_filled_by\` FOREIGN KEY (\`filled_by\`, \`company_id\`)
          REFERENCES \`user_companies\` (\`user_id\`, \`company_id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Procedimento: contrato assinado NA CRIAÇÃO (contract_signed_at obrigatório).
    await q(`
      CREATE TABLE \`procedures\` (
        \`id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`patient_id\` char(36) NOT NULL,
        \`dentist_id\` char(36) NOT NULL,
        \`title\` varchar(120) NOT NULL,
        \`description\` text NULL,
        \`status\` enum('in_progress','completed') NOT NULL DEFAULT 'in_progress',
        \`completed_at\` datetime(3) NULL,
        \`contract_signed_at\` datetime(3) NOT NULL,
        \`contract_template_name\` varchar(255) NULL,
        ${TIMESTAMPS},
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_procedures_company_id\` (\`company_id\`, \`id\`),
        UNIQUE KEY \`uq_procedures_company_patient_id\` (\`company_id\`, \`patient_id\`, \`id\`),
        KEY \`idx_procedures_company_status\` (\`company_id\`, \`status\`, \`created_at\`),
        CONSTRAINT \`chk_procedures_completed_at\` CHECK ((\`status\` = 'completed') = (\`completed_at\` IS NOT NULL)),
        CONSTRAINT \`fk_procedures_patient\` FOREIGN KEY (\`company_id\`, \`patient_id\`)
          REFERENCES \`patients\` (\`company_id\`, \`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_procedures_dentist\` FOREIGN KEY (\`dentist_id\`, \`company_id\`)
          REFERENCES \`user_companies\` (\`user_id\`, \`company_id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Relatório: contrato assinado obrigatório; procedimento opcional, mas se houver, precisa ser do MESMO
    // paciente e da MESMA clínica (FK composta para procedures (company_id, patient_id, id)).
    await q(`
      CREATE TABLE \`reports\` (
        \`id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`patient_id\` char(36) NOT NULL,
        \`dentist_id\` char(36) NOT NULL,
        \`procedure_id\` char(36) NULL,
        \`title\` varchar(120) NOT NULL,
        \`category\` varchar(40) NOT NULL,
        \`assessment\` text NOT NULL,
        \`observations\` text NULL,
        \`shared_with_patient\` tinyint(1) NOT NULL DEFAULT 0,
        \`contract_signed_at\` datetime(3) NOT NULL,
        \`contract_template_name\` varchar(255) NULL,
        ${TIMESTAMPS},
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_reports_company_id\` (\`company_id\`, \`id\`),
        KEY \`idx_reports_company_patient_created\` (\`company_id\`, \`patient_id\`, \`created_at\`),
        KEY \`idx_reports_company_created\` (\`company_id\`, \`created_at\`),
        KEY \`idx_reports_patient_shared\` (\`patient_id\`, \`shared_with_patient\`, \`created_at\`),
        CONSTRAINT \`fk_reports_patient\` FOREIGN KEY (\`company_id\`, \`patient_id\`)
          REFERENCES \`patients\` (\`company_id\`, \`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_reports_dentist\` FOREIGN KEY (\`dentist_id\`, \`company_id\`)
          REFERENCES \`user_companies\` (\`user_id\`, \`company_id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_reports_procedure\` FOREIGN KEY (\`company_id\`, \`patient_id\`, \`procedure_id\`)
          REFERENCES \`procedures\` (\`company_id\`, \`patient_id\`, \`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Dentes do relatório (notação FDI, dentes permanentes 11–48).
    await q(`
      CREATE TABLE \`report_teeth\` (
        \`report_id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`tooth\` char(2) NOT NULL,
        PRIMARY KEY (\`report_id\`, \`tooth\`),
        KEY \`idx_report_teeth_company\` (\`company_id\`),
        CONSTRAINT \`chk_report_teeth_fdi\` CHECK (REGEXP_LIKE(\`tooth\`, '^[1-4][1-8]$')),
        CONSTRAINT \`fk_report_teeth_report\` FOREIGN KEY (\`company_id\`, \`report_id\`)
          REFERENCES \`reports\` (\`company_id\`, \`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Contrato padrão (PDF) por dentista: só metadados; o arquivo fica no armazenamento (ADR-0004).
    await q(`
      CREATE TABLE \`contract_templates\` (
        \`id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`dentist_id\` char(36) NOT NULL,
        \`file_name\` varchar(255) NOT NULL,
        \`mime_type\` varchar(100) NOT NULL,
        \`size_bytes\` int unsigned NOT NULL,
        \`storage_key\` varchar(255) NOT NULL,
        ${TIMESTAMPS},
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_contract_templates_dentist\` (\`dentist_id\`),
        UNIQUE KEY \`uq_contract_templates_storage_key\` (\`storage_key\`),
        KEY \`idx_contract_templates_company\` (\`company_id\`),
        CONSTRAINT \`chk_contract_templates_size\` CHECK (\`size_bytes\` BETWEEN 1 AND 10485760),
        CONSTRAINT \`chk_contract_templates_pdf\` CHECK (\`mime_type\` = 'application/pdf'),
        CONSTRAINT \`fk_contract_templates_dentist\` FOREIGN KEY (\`dentist_id\`, \`company_id\`)
          REFERENCES \`user_companies\` (\`user_id\`, \`company_id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Auditoria (ADR-0006): quem fez o quê em qual registro. NUNCA conteúdo clínico.
    // company_id NULL só para ações sem clínica (ex.: login do cliente).
    await q(`
      CREATE TABLE \`audit_logs\` (
        \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
        \`company_id\` char(36) NULL,
        \`user_id\` char(36) NULL,
        \`action\` varchar(40) NOT NULL,
        \`entity_type\` varchar(40) NOT NULL,
        \`entity_id\` varchar(36) NULL,
        \`ip\` varchar(45) NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`idx_audit_logs_company_created\` (\`company_id\`, \`created_at\`),
        KEY \`idx_audit_logs_entity\` (\`entity_type\`, \`entity_id\`),
        CONSTRAINT \`fk_audit_logs_company\` FOREIGN KEY (\`company_id\`) REFERENCES \`companies\` (\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_audit_logs_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'audit_logs',
      'contract_templates',
      'report_teeth',
      'reports',
      'procedures',
      'anamneses',
      'patient_accounts',
      'patients',
      'dentist_profiles',
    ]) {
      await queryRunner.query(`DROP TABLE \`${table}\``);
    }
  }
}
