import { Injectable, Logger } from '@nestjs/common';
import type { ReadStream } from 'node:fs';
import { DataSource } from 'typeorm';
import { FileStorage, type StorageExtension } from '../../common/storage/file-storage';
import { AuditService } from '../audit/audit.service';
import { User } from '../users/entities/user.entity';
import { photoInvalid, photoNotFound, photoRequired, photoTooLarge } from './account.errors';

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export interface UploadedImage {
  size: number;
  buffer: Buffer;
}

type ImageType = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; extension: StorageExtension };

/** O tipo vem do conteúdo (assinatura do arquivo), não do nome nem do tipo declarado pelo navegador. */
export function detectImage(data: Buffer): ImageType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return { mime: 'image/jpeg', extension: 'jpg' };
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') {
    return { mime: 'image/webp', extension: 'webp' };
  }
  return null;
}

/** Foto de perfil de qualquer usuário. Gravar/remover só a própria (o id vem do token, no controller da conta). */
@Injectable()
export class ProfilePhotoService {
  private readonly logger = new Logger(ProfilePhotoService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
  ) {}

  async replace(userId: string, file: UploadedImage | undefined, ip: string | null): Promise<Date> {
    if (!file || file.size === 0) throw photoRequired();
    if (file.size > PHOTO_MAX_BYTES) throw photoTooLarge();
    const type = detectImage(file.buffer);
    if (!type) throw photoInvalid();

    const previous = await this.current(userId);
    const photoKey = await this.storage.save('photos', type.extension, file.buffer);
    const photoUpdatedAt = new Date();
    try {
      await this.dataSource.getRepository(User).update({ id: userId }, { photoKey, photoMime: type.mime, photoUpdatedAt });
    } catch (error) {
      await this.storage.remove(photoKey); // não deixa arquivo órfão
      throw error;
    }
    if (previous?.photoKey) await this.storage.remove(previous.photoKey);
    await this.audit.record({ action: 'account.photo_update', entityType: 'user', entityId: userId, ip });
    this.logger.log(`Foto de perfil atualizada: ${userId}`);
    return photoUpdatedAt;
  }

  async remove(userId: string, ip: string | null): Promise<void> {
    const previous = await this.current(userId);
    if (!previous?.photoKey) return; // sem foto: nada a fazer (idempotente)
    await this.dataSource.getRepository(User).update({ id: userId }, { photoKey: null, photoMime: null, photoUpdatedAt: null });
    await this.storage.remove(previous.photoKey);
    await this.audit.record({ action: 'account.photo_remove', entityType: 'user', entityId: userId, ip });
  }

  async read(userId: string): Promise<{ mime: string; stream: ReadStream }> {
    const user = await this.current(userId);
    if (!user?.photoKey || !user.photoMime) throw photoNotFound();
    return { mime: user.photoMime, stream: this.storage.read(user.photoKey) };
  }

  private current(userId: string): Promise<Pick<User, 'photoKey' | 'photoMime'> | null> {
    return this.dataSource
      .getRepository(User)
      .findOne({ where: { id: userId }, select: { id: true, photoKey: true, photoMime: true } });
  }
}
