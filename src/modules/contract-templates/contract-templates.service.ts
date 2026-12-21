import { Injectable, Logger } from '@nestjs/common';
import type { ReadStream } from 'node:fs';
import { FileStorage } from '../../common/storage/file-storage';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { AuditService } from '../audit/audit.service';
import { fileEmpty, fileNotPdf, fileRequired, fileTooLarge, templateNotFound } from './contract-templates.errors';
import { ContractTemplatesRepository } from './contract-templates.repository';
import type { ContractTemplateResponseDto } from './dto/contract-template.dto';
import type { ContractTemplate } from './entities/contract-template.entity';

export const CONTRACT_MAX_BYTES = 10 * 1024 * 1024;

export interface UploadedPdf {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Contrato padrão do dentista (R18, ADR-0004): um PDF por dentista, que ele envia, baixa, substitui e remove.
 * O nome do PDF vigente é copiado para procedimentos e relatórios no momento da assinatura, então trocar ou remover
 * o contrato não muda as assinaturas já registradas.
 */
@Injectable()
export class ContractTemplatesService {
  private readonly logger = new Logger(ContractTemplatesService.name);

  constructor(
    private readonly templates: ContractTemplatesRepository,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<ContractTemplateResponseDto> {
    const template = await this.current();
    return { template: template ? toDto(template) : null };
  }

  /** Envia ou substitui. O arquivo novo é gravado antes; o antigo só é apagado depois que o banco aponta para o novo. */
  async upload(file: UploadedPdf | undefined, ip: string | null): Promise<ContractTemplateResponseDto> {
    const { userId } = RequestContextStore.require();
    if (!file) throw fileRequired();
    if (file.size === 0) throw fileEmpty();
    if (file.size > CONTRACT_MAX_BYTES) throw fileTooLarge();
    // Não basta o tipo declarado pelo navegador: o conteúdo precisa começar como um PDF.
    if (!file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw fileNotPdf();

    const fileName = safeFileName(file.originalname);
    const storageKey = await this.storage.save('contracts', 'pdf', file.buffer);
    const previous = await this.current();
    try {
      if (previous) {
        await this.templates.updateById(previous.id, { fileName, mimeType: 'application/pdf', sizeBytes: file.size, storageKey });
      } else {
        await this.templates.save(
          this.templates.create({ dentistId: userId, fileName, mimeType: 'application/pdf', sizeBytes: file.size, storageKey }),
        );
      }
    } catch (error) {
      await this.storage.remove(storageKey); // não deixa arquivo órfão
      throw error;
    }
    if (previous) await this.storage.remove(previous.storageKey);

    await this.audit.record({
      action: previous ? 'contract_template.replace' : 'contract_template.upload',
      entityType: 'contract_template',
      entityId: previous?.id ?? (await this.current())!.id,
      ip,
    });
    this.logger.log(`Contrato padrão ${previous ? 'substituído' : 'enviado'} pelo dentista ${userId}`);
    return this.get();
  }

  /** Só o próprio dentista baixa o seu contrato. */
  async download(): Promise<{ template: ContractTemplate; stream: ReadStream }> {
    const template = await this.current();
    if (!template) throw templateNotFound();
    return { template, stream: this.storage.read(template.storageKey) };
  }

  async remove(ip: string | null): Promise<void> {
    const template = await this.current();
    if (!template) throw templateNotFound();
    await this.templates.deleteById(template.id);
    await this.storage.remove(template.storageKey);
    await this.audit.record({ action: 'contract_template.remove', entityType: 'contract_template', entityId: template.id, ip });
  }

  private current(): Promise<ContractTemplate | null> {
    const { userId } = RequestContextStore.require();
    return this.templates.findOne({ dentistId: userId });
  }
}

function toDto(t: ContractTemplate) {
  return { fileName: t.fileName, sizeBytes: t.sizeBytes, mimeType: t.mimeType, uploadedAt: t.updatedAt.toISOString() };
}

/** Só o nome (sem pastas), sem caracteres de controle, até 255; sem nome → "contrato.pdf". */
export function safeFileName(original: string | undefined): string {
  // multer entrega o nome em latin1; converte para UTF-8 para manter acentos ("contrato-básico.pdf").
  const decoded = Buffer.from(original ?? '', 'latin1').toString('utf8');
  const base = decoded.split(/[\\/]/).pop() ?? '';
   
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim();
  const name = clean === '' ? 'contrato.pdf' : clean;
  const withExt = /\.pdf$/i.test(name) ? name : `${name}.pdf`;
  return withExt.length > 255 ? `${withExt.slice(0, 251)}.pdf` : withExt;
}
