import { Injectable, type OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';

/**
 * Hash de senha com Argon2id (recomendação OWASP). O hash inclui sal e parâmetros,
 * então trocar os parâmetros no futuro não invalida senhas já salvas.
 */
@Injectable()
export class PasswordHasher implements OnModuleInit {
  /** Hash de uma senha aleatória, com os mesmos parâmetros: usado quando o e-mail não existe (tempo constante). */
  private dummyHash: string;

  async onModuleInit(): Promise<void> {
    this.dummyHash = await this.hash(randomBytes(32).toString('hex'));
  }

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

  /**
   * Confere a senha. Sem hash (usuário inexistente), confere contra o hash fictício e devolve false:
   * a resposta leva o mesmo tempo, sem revelar se o e-mail existe.
   */
  async verifyOrDummy(hash: string | null | undefined, plain: string): Promise<boolean> {
    if (!hash) {
      await this.verify(this.dummyHash, plain);
      return false;
    }
    return this.verify(hash, plain);
  }

  async verify(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }
}
