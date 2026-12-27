import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Put, Req, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { UserRole } from '../users/entities/user.entity';
import { AccountService } from './account.service';
import {
  ChangeEmailDto,
  ChangePasswordDto,
  EmailResponseDto,
  PersonalDataResponseDto,
  PhotoUploadDto,
  ProfileResponseDto,
  UpdatePersonalDataDto,
  UpdateProfileDto,
} from './dto/account.dto';
import { PhotoUploadInterceptor, sendPhoto } from './photo-upload.interceptor';
import { ProfilePhotoService, type UploadedImage } from './profile-photo.service';

// Confirmação por senha: mesmo limite do login (evita adivinhar a senha por aqui).
const passwordThrottle = {
  limit: () => Number(process.env.LOGIN_THROTTLE_LIMIT ?? 5),
  ttl: () => Number(process.env.LOGIN_THROTTLE_TTL_MS ?? 60_000),
};

@ApiTags('Minha conta')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly photos: ProfilePhotoService,
  ) {}

  @Get('profile')
  @ApiOperation({ summary: 'Meu perfil', description: 'Qualquer perfil: nome, e-mail e quando a foto mudou.' })
  @ApiOkResponse({ type: ProfileResponseDto })
  getProfile(): Promise<ProfileResponseDto> {
    return this.account.getProfile();
  }

  @Patch('profile')
  @ApiOperation({
    summary: 'Alterar meu nome',
    description: 'Qualquer perfil. Para o paciente, o nome dos cadastros em todas as clínicas acompanha (D19).',
  })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  updateProfile(@Body() dto: UpdateProfileDto, @Req() req: Request): Promise<ProfileResponseDto> {
    return this.account.updateProfile(dto, req.ip ?? null);
  }

  @Patch('password')
  @Throttle({ default: passwordThrottle })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Trocar minha senha',
    description: 'Qualquer perfil. Exige a senha atual. As outras sessões são encerradas; esta continua.',
  })
  @ApiNoContentResponse({ description: 'Senha trocada.' })
  @ApiBadRequestResponse({ description: 'INVALID_PASSWORD (campo currentPassword) ou VALIDATION_ERROR' })
  async changePassword(@Body() dto: ChangePasswordDto, @Req() req: Request): Promise<void> {
    await this.account.changePassword(dto, req.ip ?? null);
  }

  @Put('photo')
  @UseInterceptors(PhotoUploadInterceptor)
  @ApiOperation({ summary: 'Enviar ou trocar minha foto', description: 'multipart/form-data, campo "file": JPG, PNG ou WebP até 5 MB.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: PhotoUploadDto })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiBadRequestResponse({ description: 'PHOTO_FILE_REQUIRED ou PHOTO_FILE_INVALID' })
  @ApiPayloadTooLargeResponse({ description: 'PHOTO_FILE_TOO_LARGE' })
  async uploadPhoto(@UploadedFile() file: UploadedImage | undefined, @Req() req: Request): Promise<ProfileResponseDto> {
    const { userId } = RequestContextStore.require();
    await this.photos.replace(userId, file, req.ip ?? null);
    return this.account.getProfile();
  }

  @Get('photo')
  @ApiOperation({ summary: 'Minha foto' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiNotFoundResponse({ description: 'PHOTO_NOT_FOUND' })
  async getPhoto(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { userId } = RequestContextStore.require();
    return sendPhoto(res, await this.photos.read(userId));
  }

  @Delete('photo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover minha foto' })
  @ApiNoContentResponse({ description: 'Removida (ou já não havia foto).' })
  async removePhoto(@Req() req: Request): Promise<void> {
    const { userId } = RequestContextStore.require();
    await this.photos.remove(userId, req.ip ?? null);
  }

  @Get('personal-data')
  @Roles(UserRole.Client)
  @ApiOperation({ summary: 'Meus dados pessoais (paciente)' })
  @ApiOkResponse({ type: PersonalDataResponseDto })
  @ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só o cliente.' })
  getPersonalData(): Promise<PersonalDataResponseDto> {
    return this.account.getPersonalData();
  }

  @Patch('personal-data')
  @Roles(UserRole.Client)
  @ApiOperation({
    summary: 'Alterar meus dados pessoais (paciente)',
    description:
      'Só o próprio paciente altera os dados pessoais (D19): nome, telefone e nascimento. O CPF é fixo; o e-mail muda ' +
      'por PATCH /me/email. Vale para a conta e para os cadastros de todas as clínicas que o atendem.',
  })
  @ApiOkResponse({ type: PersonalDataResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR (cpf ou email enviados: "Campo não permitido.").' })
  updatePersonalData(@Body() dto: UpdatePersonalDataDto, @Req() req: Request): Promise<PersonalDataResponseDto> {
    return this.account.updatePersonalData(dto, req.ip ?? null);
  }

  @Patch('email')
  @Throttle({ default: passwordThrottle })
  @ApiOperation({
    summary: 'Trocar meu e-mail de acesso',
    description: 'Qualquer perfil. Exige a senha atual. Para o paciente, o e-mail dos cadastros nas clínicas acompanha.',
  })
  @ApiOkResponse({ type: EmailResponseDto })
  @ApiBadRequestResponse({ description: 'INVALID_PASSWORD ou VALIDATION_ERROR' })
  @ApiConflictResponse({ description: 'USER_EMAIL_TAKEN' })
  changeEmail(@Body() dto: ChangeEmailDto, @Req() req: Request): Promise<EmailResponseDto> {
    return this.account.changeEmail(dto, req.ip ?? null);
  }
}
