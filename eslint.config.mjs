import js from '@eslint/js';
import globals from 'globals';

const style = {
  curly: ['error', 'all'],
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-var': 'error',
  'one-var': ['error', 'never'],
  'prefer-const': 'error',
};

export default [
  { ignores: ['dist/', '.wrangler/', 'node_modules/', 'src/noise/'] },
  js.configs.recommended,
  { rules: style },
  {
    files: ['src/js/**/*.js'],
    languageOptions: { sourceType: 'module', globals: globals.browser },
    rules: { 'max-lines': ['error', { max: 300, skipBlankLines: true }] },
  },
  {
    files: ['src/js/call/voice-meter.js'],
    languageOptions: { globals: globals.audioWorklet },
  },
  {
    files: ['src/sw.js'],
    languageOptions: { sourceType: 'script', globals: globals.serviceworker },
  },
  {
    files: ['build.js', 'server.js', 'signaling.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  {
    files: ['worker.js'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.serviceworker, WebSocketPair: 'readonly' },
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node, ...globals.browser, kino: 'readonly' },
    },
  },
];
