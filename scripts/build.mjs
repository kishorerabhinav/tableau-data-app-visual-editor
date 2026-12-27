import * as esbuild from 'esbuild';
import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

const fixtureDir = resolve('fixtures/customer-analytics');

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out.push(...(e.isDirectory() ? await walk(p) : [p]));
  }
  return out.sort();
}

/** Bundles the sample workspace as `virtual:fixture` so it is loaded like any other project. */
const fixture = {
  name: 'fixture',
  setup(build) {
    build.onResolve({ filter: /^virtual:fixture$/ }, () => ({ path: 'fixture', namespace: 'fx' }));
    build.onLoad({ filter: /.*/, namespace: 'fx' }, async () => {
      const files = {};
      const paths = await walk(fixtureDir);
      for (const p of paths) files[relative(fixtureDir, p).split(sep).join('/')] = await readFile(p, 'utf8');
      return { contents: JSON.stringify(files), loader: 'json', watchFiles: paths };
    });
  },
};

const serve = process.argv.includes('--serve');
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('src/index.html', 'dist/index.html');

const options = {
  entryPoints: ['src/ui/main.tsx'],
  bundle: true,
  outfile: 'dist/app.js',
  format: 'esm',
  jsx: 'automatic',
  minify: !serve,
  sourcemap: true,
  plugins: [fixture],
  define: { 'process.env.NODE_ENV': JSON.stringify(serve ? 'development' : 'production') },
  logLevel: 'info',
};

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: 'dist', host: '127.0.0.1', port: 5173 });
  console.log(`Editor running at http://127.0.0.1:${port}`);
} else {
  await esbuild.build(options);
}
