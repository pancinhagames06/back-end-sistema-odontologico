import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { sendPhoto } from '../account/photo-upload.interceptor';
import { ProfilePhotoService } from '../account/profile-photo.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto, UpdateUserStatusDto } from './dto/user-input.dto';
import { CreateUserResponseDto, UserDetailDto, UserListResponseDto } from './dto/user-response.dto';
import { UserRole } from './entities/user.entity';
import { UsersService } from './users.service';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Usuários (admin)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só administrador.' })
@Roles(UserRole.Admin)
@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly photos: ProfilePhotoService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Listar usuários da clínica',
    description: 'Admins e dentistas da clínica e clientes com cadastro de paciente nela. Ordem: nome.',
  })
  @ApiOkResponse({ type: UserListResponseDto })
  list(@Query() query: ListUsersQueryDto): Promise<UserListResponseDto> {
    return this.users.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe do usuário' })
  @ApiOkResponse({ type: UserDetailDto })
  @ApiNotFoundResponse({ description: 'Inexistente ou de outra clínica.' })
  get(@Param('id', uuid) id: string): Promise<UserDetailDto> {
    return this.users.get(id);
  }

  @Get(':id/photo')
  @ApiOperation({ summary: 'Foto do usuário', description: 'Só de usuários da clínica do admin (mesmo escopo do detalhe).' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiNotFoundResponse({ description: 'Inexistente, de outra clínica ou sem foto (PHOTO_NOT_FOUND).' })
  async photo(@Param('id', uuid) id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    await this.users.get(id); // 404 fora do escopo
    return sendPhoto(res, await this.photos.read(id));
  }

  @Post()
  @ApiOperation({
    summary: 'Criar usuário',
    description:
      'Dentista (CRO e especialidade), cliente (CPF; telefone opcional) ou administrador, sempre na clínica do ' +
      'administrador. Cliente: se o CPF já tem cadastro de paciente na clínica, a conta é ligada a ele; se o ' +
      'e-mail já é de um cliente de outra clínica com o mesmo CPF, a conta existente é ligada.',
  })
  @ApiCreatedResponse({ type: CreateUserResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  @ApiConflictResponse({ description: 'USER_EMAIL_TAKEN ou PATIENT_HAS_ACCOUNT' })
  create(@Body() dto: CreateUserDto, @Req() req: Request): Promise<CreateUserResponseDto> {
    return this.users.create(dto, req.ip ?? null);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Editar usuário',
    description:
      'Admin ou dentista: só os campos enviados mudam; o cargo não muda; senha só pelo próprio usuário. ' +
      'Cliente: 409 CLIENT_DATA_SELF_ONLY (só o paciente altera os próprios dados, D19).',
  })
  @ApiOkResponse({ type: UserDetailDto })
  @ApiConflictResponse({ description: 'USER_EMAIL_TAKEN ou CLIENT_DATA_SELF_ONLY' })
  update(@Param('id', uuid) id: string, @Body() dto: UpdateUserDto, @Req() req: Request): Promise<UserDetailDto> {
    return this.users.update(id, dto, req.ip ?? null);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Desativar ou reativar',
    description: 'Desativar encerra todas as sessões do usuário na hora. Não há exclusão (D11).',
  })
  @ApiOkResponse({ type: UserDetailDto })
  @ApiConflictResponse({ description: 'CANNOT_DEACTIVATE_SELF ou CLIENT_ACCOUNT_SHARED' })
  setStatus(@Param('id', uuid) id: string, @Body() dto: UpdateUserStatusDto, @Req() req: Request): Promise<UserDetailDto> {
    return this.users.setStatus(id, dto.status, req.ip ?? null);
  }
}
