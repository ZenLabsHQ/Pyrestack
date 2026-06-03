// esbuild bundles the functions and resolves workspace packages directly from
// their TypeScript source, avoiding CJS/ESM conflicts with the adapter.
import { build, context } from 'esbuild';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const isWatch = process.argv.includes('--watch');

const config = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'lib/index.js',
  // firebase-admin and firebase-functions are provided by the Firebase runtime
  external: ['firebase-admin', 'firebase-functions', 'firebase-admin/*', 'firebase-functions/*'],
  // Resolve workspace packages directly from their TypeScript source
  alias: {
    '@vue-firebase-express/adapter-cloud-functions': resolve(
      __dirname,
      '../adapters/backend/cloud-functions/src/CloudFunctionsAdapter.ts'
    ),
    '@vue-firebase-express/shared': resolve(__dirname, '../shared/src/index.ts'),
  },
};

if (isWatch) {
  const ctx = await context(config);
  await ctx.watch();
  console.log('[functions] watching for changes…');
} else {
  await build(config);
  console.log('[functions] build complete → lib/index.js');
}
