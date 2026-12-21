import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  PayloadTooLargeException,
  Put,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { fileRequired, fileTooLarge } from './contract-templates.errors';
import { CONTRACT_MAX_BYTES, ContractTemplatesService, type UploadedPdf } from './contract-templates.service';
import { ContractTemplateResponseDto, ContractUploadDto } from './dto/contract-template.dto';

/** Recebe o arquivo em memória; um arquivo só, no campo "file", até 10 MB. */
const MulterPdf = FileInterceptor('file', { limits: { fileSize: CONTRACT_MAX_BYTES, files: 1, fields: 0, parts: 1 } });

/** Troca os erros do multer (em inglês) pelas mensagens do projeto. */
@Injectable()
class PdfUploadInterceptor implements NestInterceptor {
  private readonly multer = new MulterPdf();

  async intercept(context: ExecutionContext, next: CallHandler) {
    try {
      return await this.multer.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) throw fileTooLarge();
      if (error instanceof BadRequestException) throw fileRequired(); // campo errado, mais de um arquivo etc.
      throw error;
    }
  }
}

@ApiTags('Contrato padrão (dentista)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só dentista.' })
@Roles(UserRole.Dentist)
@Controller('me/contract-template')
export class ContractTemplatesController {
  constructor(private readonly templates: ContractTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'Meu contrato padrão', description: 'Metadados do PDF; template = null se nenhum foi enviado.' })
  @ApiOkResponse({ type: ContractTemplateResponseDto })
  get(): Promise<ContractTemplateResponseDto> {
    return this.templates.get();
  }

  @Put()
  @UseInterceptors(PdfUploadInterceptor)
  @ApiOperation({
    summary: 'Enviar ou substituir o contrato padrão',
    description: 'multipart/form-data, campo "file": PDF de até 10 MB (R18). Assinaturas já registradas não mudam.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ContractUploadDto })
  @ApiOkResponse({ type: ContractTemplateResponseDto })
  @ApiBadRequestResponse({ description: 'CONTRACT_FILE_REQUIRED ou CONTRACT_FILE_INVALID' })
  @ApiPayloadTooLargeResponse({ description: 'CONTRACT_FILE_TOO_LARGE' })
  upload(@UploadedFile() file: UploadedPdf | undefined, @Req() req: Request): Promise<ContractTemplateResponseDto> {
    return this.templates.upload(file, req.ip ?? null);
  }

  @Get('file')
  @ApiOperation({ summary: 'Baixar o contrato padrão', description: 'Só o próprio dentista.' })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'O PDF.' })
  @ApiNotFoundResponse({ description: 'CONTRACT_TEMPLATE_NOT_FOUND' })
  async download(@Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { template, stream } = await this.templates.download();
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(template.sizeBytes),
      'Content-Disposition': `attachment; filename="contrato.pdf"; filename*=UTF-8''${encodeURIComponent(template.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(stream);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover o contrato padrão', description: 'Assinaturas já registradas continuam como estão.' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'CONTRACT_TEMPLATE_NOT_FOUND' })
  remove(@Req() req: Request): Promise<void> {
    return this.templates.remove(req.ip ?? null);
  }
}

