import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

import * as esbuild from 'esbuild';

const args = new Set(process.argv.slice(2));

if (args.has('--tests') || args.has('--balance')) {
  rmSync('.test-out', { recursive: true, force: true });
  await esbuild.build({
    entryPoints: args.has('--balance') ? ['scripts/balance.ts'] : ['tests/*.test.ts'],
    outdir: '.test-out',
    bundle: true,
    platform: 'node',
    format: 'esm',
    outExtension: { '.js': '.mjs' },
    packages: 'external',
    logLevel: 'warning',
  });
  process.exit(0);
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', readFileSync('index.html', 'utf8'));
cpSync('public', 'dist', { recursive: true, force: true });

const options = {
  entryPoints: ['src/main.ts'],
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: true,
  minify: !args.has('--serve'),
  logLevel: 'info',
};

if (args.has('--serve')) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: 'dist', port: 5174 });
  console.log('Gatecrasher dev server: http://localhost:' + port + '/');
} else {
  await esbuild.build(options);
}
