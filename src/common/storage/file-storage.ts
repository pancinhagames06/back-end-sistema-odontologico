import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve, sep } from 'node:path';
import type { AppConfig } from '../../config/configuration';

/**
 * Armazenamento de arquivos (ADR-0004). Hoje: disco local em STORAGE_DIR. As chaves são geradas aqui (UUID), nunca
 * vêm do usuário, então não há como escapar da pasta. Trocar por S3 seria outra implementação desta mesma classe.
 */
export type StorageFolder = 'contracts' | 'photos';
export type StorageExtension = 'pdf' | 'jpg' | 'png' | 'webp';

@Injectable()
export class FileStorage implements OnModuleInit {
  private readonly logger = new Logger(FileStorage.name);
  private readonly root: string;

  constructor(config: ConfigService<AppConfig, true>) {
    const dir = config.get('storageDir', { infer: true });
    this.root = isAbsolute(dir) ? dir : resolve(process.cwd(), dir);
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.root, { recursive: true });
  }

  /** Grava e devolve a chave gerada (ex.: "contracts/3f1c….pdf", "photos/9a2b….webp"). */
  async save(folder: StorageFolder, extension: StorageExtension, data: Buffer): Promise<string> {
    const key = `${folder}/${randomUUID()}.${extension}`;
    const path = this.pathOf(key);
    await mkdir(join(this.root, folder), { recursive: true });
    await writeFile(path, data, { flag: 'wx' });
    return key;
  }

  read(key: string): ReadStream {
    return createReadStream(this.pathOf(key));
  }

  /** Apaga sem falhar se o arquivo já não existir (limpeza depois de trocar ou remover). */
  async remove(key: string): Promise<void> {
    try {
      await rm(this.pathOf(key), { force: true });
    } catch (error) {
      this.logger.warn(`Não foi possível apagar um arquivo antigo: ${(error as Error).message}`);
    }
  }

  private pathOf(key: string): string {
    if (!/^[a-z]+\/[0-9a-f-]{36}\.[a-z]+$/.test(key)) throw new Error('Chave de arquivo inválida.');
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) throw new Error('Chave de arquivo inválida.');
    return path;
  }
}
