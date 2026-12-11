// Node'da (Metro'siz) TypeScript skriptlarni ishga tushirish uchun:
//   node --import ./scripts/node-hooks.mjs scripts/sim-test.ts
// "@/..." aliasini src/ ga yo'naltiradi va .json importlarini oddiy ES modulga aylantiradi.
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = new URL('../src/', import.meta.url);
const EXTS = ['', '.ts', '.tsx', '.json', '/index.ts'];

function tryFile(base) {
  for (const ext of EXTS) {
    const p = fileURLToPath(base) + ext;
    if (existsSync(p) && !p.endsWith('\\') && !p.endsWith('/')) return pathToFileURL(p).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) {
      const url = tryFile(new URL(specifier.slice(2), SRC));
      if (url) return { url, shortCircuit: true };
    }
    if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
      const url = tryFile(new URL(specifier, context.parentURL));
      if (url) return { url, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.json')) {
      const json = readFileSync(fileURLToPath(url), 'utf8');
      return { format: 'module', source: `export default ${json};`, shortCircuit: true };
    }
    return next(url, context);
  },
});
