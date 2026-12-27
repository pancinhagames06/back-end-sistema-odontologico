import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '../../users/entities/user.entity';

export class AuthCompanyDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Clínica Sorriso Central' }) tradeName: string;
  @ApiProperty({ example: '12ABC34501DE35' }) cnpj: string;
  @ApiProperty({ example: '12.ABC.345/01DE-35' }) cnpjFormatted: string;
}

export class AuthUserDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: UserRole }) role: UserRole;
  @ApiPropertyOptional({ type: AuthCompanyDto, nullable: true, description: 'Clínica ativa. null para o cliente.' })
  company: AuthCompanyDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Quando a foto mudou (null = sem foto). Use em GET /me/photo?v=<valor> para não pegar a antiga do cache.',
  })
  photoUpdatedAt: string | null;
}

export class LoginResponseDto {
  @ApiProperty({ description: 'JWT. Envie em Authorization: Bearer <token>.' }) accessToken: string;
  @ApiProperty({ example: 'Bearer' }) tokenType: 'Bearer';
  @ApiProperty({ example: 28800, description: 'Validade em segundos.' }) expiresIn: number;
  @ApiProperty({ type: AuthUserDto }) user: AuthUserDto;
}

export class MessageResponseDto {
  @ApiProperty() message: string;
}
