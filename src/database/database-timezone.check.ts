import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * As datas são gravadas pelo MySQL (CURRENT_TIMESTAMP) e lidas como UTC (timezone: 'Z').
 * Se o servidor MySQL não estiver em UTC, todas as datas ficariam deslocadas em silêncio.
 * Por isso a aplicação se recusa a subir nesse caso (o compose.yaml já configura UTC).
 */
@Injectable()
export class DatabaseTimezoneCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger(DatabaseTimezoneCheck.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    const rows: Array<{ offset_seconds: number | string | null }> = await this.dataSource.query(
      'SELECT TIME_TO_SEC(TIMEDIFF(NOW(), UTC_TIMESTAMP())) AS offset_seconds',
    );
    const offset = Number(rows[0]?.offset_seconds ?? 0);
    if (offset !== 0) {
      const message =
        `O MySQL está com fuso diferente de UTC (diferença de ${offset / 3600} h). ` +
        "Configure --default-time-zone=+00:00 (já feito no compose.yaml) ou SET GLOBAL time_zone = '+00:00'.";
      this.logger.error(message);
      throw new Error(message);
    }
  }
}
