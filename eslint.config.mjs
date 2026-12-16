// @ts-check
import tseslint from 'typescript-eslint';

// Regras com verificação de tipos (pegam promises esquecidas, any perigoso etc.).
export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'eslint.config.mjs', 'jest.config.js'] },
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // consistent-type-imports fica DESLIGADA de propósito: com emitDecoratorMetadata, trocar um import usado na
      // injeção de dependências do Nest por "import type" quebra a aplicação em tempo de execução.
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    // Testes: asserções sobre corpos JSON (any) são esperadas.
    files: ['test/**/*.ts', 'src/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
);
