import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageMetaDto } from '../../../common/dto/pagination.dto';
import { UserRole, UserStatus } from '../entities/user.entity';

export class UserSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: UserRole }) role: UserRole;
  @ApiProperty({ enum: UserStatus }) status: UserStatus;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Quando a foto mudou; null = sem foto (GET /users/:id/photo).' })
  photoUpdatedAt: string | null;
  @ApiProperty() createdAt: string;
}

export class DentistDataDto {
  @ApiProperty() cro: string;
  @ApiProperty() specialty: string;
}

export class ClientDataDto {
  @ApiProperty({ format: 'uuid', description: 'Cadastro do paciente NESTA clínica.' }) patientId: string;
  @ApiProperty({ example: '12345678909', description: 'Sem máscara' }) cpf: string;
  @ApiPropertyOptional({ nullable: true }) phone: string | null;
  @ApiProperty({
    description:
      'A conta também é usada por outra clínica que atende este paciente. Nome, e-mail e status da conta ' +
      'não podem ser alterados por aqui.',
  })
  accountShared: boolean;
}

export class UserDetailDto extends UserSummaryDto {
  @ApiProperty() updatedAt: string;
  @ApiPropertyOptional({ type: DentistDataDto, nullable: true }) dentist: DentistDataDto | null;
  @ApiPropertyOptional({ type: ClientDataDto, nullable: true }) client: ClientDataDto | null;
}

export class CreateUserResponseDto {
  @ApiProperty({ type: UserDetailDto }) user: UserDetailDto;
  @ApiProperty({
    description:
      'true quando o cliente já tinha conta (de outra clínica) e ela foi apenas ligada ao cadastro desta ' +
      'clínica. A senha enviada foi ignorada; o cliente continua com a dele.',
  })
  linkedExistingAccount: boolean;
}

export class UserListResponseDto {
  @ApiProperty({ type: [UserSummaryDto] }) data: UserSummaryDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
