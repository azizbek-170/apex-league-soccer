// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // O'yin ekrani ataylab mutable ref'lar bilan ishlaydi ('use no memo' bilan compiler o'chirilgan)
    files: ['src/app/match.tsx', 'src/game/**', 'src/game3d/**'],
    rules: {
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
    },
  },
]);
