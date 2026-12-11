import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

await esbuild.build({
  entryPoints: [path.join(root, 'src', 'browser.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2022'],
  outfile: path.join(root, 'docs', 'agent-bundle.js'),
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

console.log('Built docs/agent-bundle.js cleanly');
