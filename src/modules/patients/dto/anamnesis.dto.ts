import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { trim } from '../../../common/dto/transforms';
import { Brushing, Flossing, LastDentalVisit, Pregnancy, Smoking } from '../entities/anamnesis.entity';

/** Opções iguais às do front (src/data/anamnesis.js). O sistema não interpreta nem classifica risco. */
export const CONDITIONS = [
  'diabetes', 'hypertension', 'heart', 'rheumatic', 'bleeding', 'kidney',
  'liver', 'respiratory', 'thyroid', 'epilepsy', 'osteoporosis',
] as const;
export const SYMPTOMS = ['gumBleeding', 'sensitivity', 'bruxism', 'jawPain', 'dryMouth'] as const;

/** Texto opcional: espaços nas pontas removidos; vazio vira null. */
const optionalText = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
};
/** Escolha opcional: '' ou null = sem resposta. */
const optionalChoice = ({ value }: { value: unknown }) => (value === '' ? null : value);
const isPresent = (_: object, value: unknown) => value !== null && value !== undefined;

/**
 * Perguntas "Sim/Não + detalhes" (R5): a resposta é obrigatória (sem padrão "Não") e "Sim" exige detalhes.
 * Com "Não", os detalhes enviados são descartados pelo service.
 */
const DETAILS_MAX = 1000;
const detailsWhen = (flag: string) => (o: Record<string, unknown>) => o[flag] === true;

export class MedicalTreatmentDto {
  @ApiProperty()
  @IsDefined({ message: 'Informe se o paciente está em tratamento médico.' })
  @IsBoolean({ message: 'Informe se o paciente está em tratamento médico.' })
  active: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Obrigatório quando active = true.' })
  @ValidateIf(detailsWhen('active'))
  @Transform(trim)
  @IsString({ message: 'Descreva o tratamento médico.' })
  @IsNotEmpty({ message: 'Descreva o tratamento médico.' })
  @MaxLength(DETAILS_MAX, { message: `Use no máximo ${DETAILS_MAX} caracteres.` })
  details?: string | null;
}

export class MedicationsDto {
  @ApiProperty()
  @IsDefined({ message: 'Informe se o paciente usa medicamentos.' })
  @IsBoolean({ message: 'Informe se o paciente usa medicamentos.' })
  uses: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Obrigatório quando uses = true.' })
  @ValidateIf(detailsWhen('uses'))
  @Transform(trim)
  @IsString({ message: 'Liste os medicamentos em uso.' })
  @IsNotEmpty({ message: 'Liste os medicamentos em uso.' })
  @MaxLength(DETAILS_MAX, { message: `Use no máximo ${DETAILS_MAX} caracteres.` })
  details?: string | null;
}

export class AllergiesDto {
  @ApiProperty()
  @IsDefined({ message: 'Informe se o paciente tem alergias.' })
  @IsBoolean({ message: 'Informe se o paciente tem alergias.' })
  has: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Obrigatório quando has = true.' })
  @ValidateIf(detailsWhen('has'))
  @Transform(trim)
  @IsString({ message: 'Descreva as alergias.' })
  @IsNotEmpty({ message: 'Descreva as alergias.' })
  @MaxLength(DETAILS_MAX, { message: `Use no máximo ${DETAILS_MAX} caracteres.` })
  details?: string | null;
}

/** Anamnese da clínica (R4, R5). Mesma forma do registro do front. */
export class AnamnesisInputDto {
  @ApiProperty({ maxLength: 500, example: 'Sensibilidade ao tomar bebidas geladas.' })
  @Transform(trim)
  @IsString({ message: 'Informe a queixa principal ou o motivo da consulta.' })
  @IsNotEmpty({ message: 'Informe a queixa principal ou o motivo da consulta.' })
  @MaxLength(500, { message: 'Use no máximo 500 caracteres.' })
  chiefComplaint: string;

  @ApiProperty({ type: MedicalTreatmentDto })
  @IsDefined({ message: 'Informe se o paciente está em tratamento médico.' })
  @ValidateNested()
  @Type(() => MedicalTreatmentDto)
  medicalTreatment: MedicalTreatmentDto;

  @ApiProperty({ enum: CONDITIONS, isArray: true })
  @IsArray({ message: 'Lista de condições inválida.' })
  @ArrayMaxSize(CONDITIONS.length, { message: 'Lista de condições inválida.' })
  @ArrayUnique({ message: 'Condição repetida.' })
  @IsIn(CONDITIONS, { each: true, message: 'Condição de saúde inválida.' })
  conditions: string[] = [];

  @ApiPropertyOptional({ nullable: true, maxLength: 300 })
  @Transform(optionalText)
  @ValidateIf(isPresent)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(300, { message: 'Use no máximo 300 caracteres.' })
  otherConditions?: string | null;

  @ApiProperty({ type: MedicationsDto })
  @IsDefined({ message: 'Informe se o paciente usa medicamentos.' })
  @ValidateNested()
  @Type(() => MedicationsDto)
  medications: MedicationsDto;

  @ApiProperty({ type: AllergiesDto })
  @IsDefined({ message: 'Informe se o paciente tem alergias.' })
  @ValidateNested()
  @Type(() => AllergiesDto)
  allergies: AllergiesDto;

  @ApiProperty({ enum: Pregnancy })
  @IsIn(Object.values(Pregnancy), { message: 'Informe se o paciente está gestante ou lactante.' })
  pregnancy: Pregnancy;

  @ApiProperty({ enum: Smoking })
  @IsIn(Object.values(Smoking), { message: 'Informe o hábito de fumar.' })
  smoking: Smoking;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @Transform(optionalText)
  @ValidateIf(isPresent)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(500, { message: 'Use no máximo 500 caracteres.' })
  surgeries?: string | null;

  @ApiPropertyOptional({ enum: LastDentalVisit, nullable: true })
  @Transform(optionalChoice)
  @ValidateIf(isPresent)
  @IsIn(Object.values(LastDentalVisit), { message: 'Opção inválida.' })
  lastDentalVisit?: LastDentalVisit | null;

  @ApiPropertyOptional({ enum: Brushing, nullable: true })
  @Transform(optionalChoice)
  @ValidateIf(isPresent)
  @IsIn(Object.values(Brushing), { message: 'Opção inválida.' })
  brushing?: Brushing | null;

  @ApiPropertyOptional({ enum: Flossing, nullable: true })
  @Transform(optionalChoice)
  @ValidateIf(isPresent)
  @IsIn(Object.values(Flossing), { message: 'Opção inválida.' })
  flossing?: Flossing | null;

  @ApiProperty({ enum: SYMPTOMS, isArray: true })
  @IsArray({ message: 'Lista de sintomas inválida.' })
  @ArrayMaxSize(SYMPTOMS.length, { message: 'Lista de sintomas inválida.' })
  @ArrayUnique({ message: 'Sintoma repetido.' })
  @IsIn(SYMPTOMS, { each: true, message: 'Sintoma inválido.' })
  symptoms: string[] = [];

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Transform(optionalText)
  @ValidateIf(isPresent)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(1000, { message: 'Use no máximo 1000 caracteres.' })
  notes?: string | null;
}

class PersonRefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

class MedicalTreatmentOut {
  @ApiProperty() active: boolean;
  @ApiPropertyOptional({ nullable: true }) details: string | null;
}
class MedicationsOut {
  @ApiProperty() uses: boolean;
  @ApiPropertyOptional({ nullable: true }) details: string | null;
}
class AllergiesOut {
  @ApiProperty() has: boolean;
  @ApiPropertyOptional({ nullable: true }) details: string | null;
}

export class AnamnesisResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) patientId: string;
  @ApiProperty() chiefComplaint: string;
  @ApiProperty({ type: MedicalTreatmentOut }) medicalTreatment: MedicalTreatmentOut;
  @ApiProperty({ enum: CONDITIONS, isArray: true }) conditions: string[];
  @ApiPropertyOptional({ nullable: true }) otherConditions: string | null;
  @ApiProperty({ type: MedicationsOut }) medications: MedicationsOut;
  @ApiProperty({ type: AllergiesOut }) allergies: AllergiesOut;
  @ApiProperty({ enum: Pregnancy }) pregnancy: Pregnancy;
  @ApiProperty({ enum: Smoking }) smoking: Smoking;
  @ApiPropertyOptional({ nullable: true }) surgeries: string | null;
  @ApiPropertyOptional({ enum: LastDentalVisit, nullable: true }) lastDentalVisit: LastDentalVisit | null;
  @ApiPropertyOptional({ enum: Brushing, nullable: true }) brushing: Brushing | null;
  @ApiPropertyOptional({ enum: Flossing, nullable: true }) flossing: Flossing | null;
  @ApiProperty({ enum: SYMPTOMS, isArray: true }) symptoms: string[];
  @ApiPropertyOptional({ nullable: true }) notes: string | null;
  @ApiPropertyOptional({ type: PersonRefDto, nullable: true, description: 'Dentista que registrou a anamnese.' })
  filledBy: PersonRefDto | null;
  @ApiProperty({ description: 'Quando foi registrada.' }) createdAt: string;
  @ApiProperty({ description: 'Última alteração.' }) updatedAt: string;
}
