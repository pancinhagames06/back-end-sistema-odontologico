import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { formatCnpj } from '../../../common/validators/cnpj';
import { User, UserRole } from '../../users/entities/user.entity';
import { Company, CompanyStatus } from '../entities/company.entity';

export class CompanyResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() legalName: string;
  @ApiProperty() tradeName: string;
  @ApiProperty({ example: '12ABC34501DE35', description: 'Sem máscara' }) cnpj: string;
  @ApiProperty({ example: '12.ABC.345/01DE-35' }) cnpjFormatted: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ nullable: true, example: '1133334444' }) phone: string | null;
  @ApiProperty({ enum: CompanyStatus }) status: CompanyStatus;
  @ApiProperty() createdAt: string;

  static from(company: Company): CompanyResponseDto {
    return {
      id: company.id,
      legalName: company.legalName,
      tradeName: company.tradeName,
      cnpj: company.cnpj,
      cnpjFormatted: formatCnpj(company.cnpj),
      email: company.email,
      phone: company.phone,
      status: company.status,
      createdAt: company.createdAt.toISOString(),
    };
  }
}

export class CompanyAdminResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: [UserRole.Admin] }) role: UserRole;

  static from(user: User): CompanyAdminResponseDto {
    return { id: user.id, name: user.name, email: user.email, role: user.role };
  }
}

export class CompanySignupResponseDto {
  @ApiProperty({ type: CompanyResponseDto }) company: CompanyResponseDto;
  @ApiProperty({ type: CompanyAdminResponseDto }) admin: CompanyAdminResponseDto;
}
