import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      '**/dist/**/*',
      'apps/**/.next/**/*',
      'node_modules/**/*',
      '**/*.ts',
      '**/*.tsx',
      '**/*.js',
      '**/*.mjs',
    ],
  },
  {
    files: ['**/*.rules'],
    ...firebaseRulesPlugin.configs['flat/recommended'],
  },
];
