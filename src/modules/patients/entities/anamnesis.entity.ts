import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

export enum Pregnancy {
  Yes = 'yes',
  No = 'no',
  NotApplicable = 'na',
}
export enum Smoking {
  No = 'no',
  Former = 'former',
  Yes = 'yes',
}
export enum LastDentalVisit {
  LessThan6Months = 'lt6',
  From6To12Months = '6to12',
  MoreThan12Months = 'gt12',
  Never = 'never',
}
export enum Brushing {
  LessThanOnce = 'lt1',
  Once = '1',
  Twice = '2',
  ThreeOrMore = '3plus',
}
export enum Flossing {
  Daily = 'daily',
  Sometimes = 'sometimes',
  Rarely = 'rarely',
}

/** Anamnese (dado de saúde, LGPD). Uma por cadastro de paciente. Nunca visível a admin nem ao cliente. */
@Entity({ name: 'anamneses' })
export class Anamnesis extends UuidEntity implements TenantOwned {
  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @Column({ name: 'patient_id', type: 'char', length: 36 })
  patientId: string;

  @Column({ name: 'chief_complaint', type: 'text' })
  chiefComplaint: string;

  @Column({ name: 'medical_treatment', type: 'boolean' })
  medicalTreatment: boolean;

  @Column({ name: 'medical_treatment_details', type: 'text', nullable: true })
  medicalTreatmentDetails: string | null;

  @Column({ type: 'json' })
  conditions: string[];

  @Column({ name: 'other_conditions', type: 'varchar', length: 500, nullable: true })
  otherConditions: string | null;

  @Column({ name: 'uses_medications', type: 'boolean' })
  usesMedications: boolean;

  @Column({ name: 'medications_details', type: 'text', nullable: true })
  medicationsDetails: string | null;

  @Column({ name: 'has_allergies', type: 'boolean' })
  hasAllergies: boolean;

  @Column({ name: 'allergies_details', type: 'text', nullable: true })
  allergiesDetails: string | null;

  @Column({ type: 'enum', enum: Pregnancy })
  pregnancy: Pregnancy;

  @Column({ type: 'enum', enum: Smoking })
  smoking: Smoking;

  @Column({ type: 'text', nullable: true })
  surgeries: string | null;

  @Column({ name: 'last_dental_visit', type: 'enum', enum: LastDentalVisit, nullable: true })
  lastDentalVisit: LastDentalVisit | null;

  @Column({ type: 'enum', enum: Brushing, nullable: true })
  brushing: Brushing | null;

  @Column({ type: 'enum', enum: Flossing, nullable: true })
  flossing: Flossing | null;

  @Column({ type: 'json' })
  symptoms: string[];

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'filled_by', type: 'char', length: 36, nullable: true })
  filledBy: string | null;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
