import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

/**
 * Hash de senha com Argon2id (recomendação OWASP). O hash inclui sal e parâmetros,
 * então trocar os parâmetros no futuro não invalida senhas já salvas.
 */
@Injectable()
export class PasswordHasher {
  private static readonly OPTIONS = {
    type: argon2.argon2id,
    memoryCost: 19456, // 19 MiB
    timeCost: 2,
    parallelism: 1,
    raw: false,
  } as const;

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, PasswordHasher.OPTIONS);
  }

  async verify(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }
}
