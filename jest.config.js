/** Testes unitários: arquivos *.spec.ts dentro de src/. */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/../tsconfig.json', diagnostics: { ignoreCodes: [151002] } }] },
  collectCoverageFrom: ['**/*.ts', '!main.ts', '!database/migrations/**', '!database/data-source.ts'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
};
