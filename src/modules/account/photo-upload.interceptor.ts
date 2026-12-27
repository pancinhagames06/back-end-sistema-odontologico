import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  StreamableFile,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { ReadStream } from 'node:fs';
import { photoRequired, photoTooLarge } from './account.errors';
import { PHOTO_MAX_BYTES } from './profile-photo.service';

/** Recebe a imagem em memória; um arquivo só, no campo "file", até 5 MB. */
const MulterImage = FileInterceptor('file', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 0, parts: 1 } });

/** Troca os erros do multer (em inglês) pelas mensagens do projeto. */
@Injectable()
export class PhotoUploadInterceptor implements NestInterceptor {
  private readonly multer = new MulterImage();

  async intercept(context: ExecutionContext, next: CallHandler) {
    try {
      return await this.multer.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) throw photoTooLarge();
      if (error instanceof BadRequestException) throw photoRequired();
      throw error;
    }
  }
}

/** Resposta da imagem: tipo detectado no envio, sem adivinhação pelo navegador e sem cache compartilhado. */
export function sendPhoto(res: Response, photo: { mime: string; stream: ReadStream }): StreamableFile {
  res.set({
    'Content-Type': photo.mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=300',
    'Content-Security-Policy': "default-src 'none'",
  });
  return new StreamableFile(photo.stream);
}
