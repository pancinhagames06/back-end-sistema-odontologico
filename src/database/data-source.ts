import 'reflect-metadata';
import { DataSource } from 'typeorm';
import configuration from '../config/configuration';
import { validateEnv } from '../config/validation';
import { buildTypeOrmOptions } from './typeorm.options';
import { loadEnvFile } from './load-env';

// Usado pela CLI do TypeORM (npm run migration:run etc.). Lê o .env da raiz.
loadEnvFile();
validateEnv(process.env);

export default new DataSource(buildTypeOrmOptions(configuration().database));
