import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ContractTemplateDto {
  @ApiProperty({ example: 'contrato-padrao.pdf' }) fileName: string;
  @ApiProperty({ example: 245760 }) sizeBytes: number;
  @ApiProperty({ example: 'application/pdf' }) mimeType: string;
  @ApiProperty({ description: 'Quando este PDF foi enviado.' }) uploadedAt: string;
}

export class ContractTemplateResponseDto {
  @ApiPropertyOptional({ type: ContractTemplateDto, nullable: true, description: 'null = nenhum contrato enviado.' })
  template: ContractTemplateDto | null;
}

/** Só para o Swagger mostrar o campo de arquivo. */
export class ContractUploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'PDF de até 10 MB.' }) file: unknown;
}
