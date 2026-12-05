const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const ROOT = '/root/nova';
const SRC = '/root/nova/radix-src';
const OUT = path.join(ROOT, 'web');

(async () => {
  console.log('== bundling React + Radix Themes as classic script (no ESM) ==');
  const js = await esbuild.build({
    entryPoints: [path.join(SRC, 'app.jsx')],
    bundle: true,
    write: false,
    outdir: OUT,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome100','safari15','firefox100'],
    loader: { '.js': 'jsx' },
    define: { 'process.env.NODE_ENV': '"production"' },
    absWorkingDir: SRC,
  });
  const jsFile = js.outputFiles.find(f => f.path.endsWith('.js'));
  fs.writeFileSync(path.join(OUT, 'radix-app.js'), jsFile.contents);
  console.log('  radix-app.js', (jsFile.contents.length/1024).toFixed(0) + ' KB');
  const cssFile = js.outputFiles.find(f => f.path.endsWith('.css'));
  if (cssFile) {
    fs.writeFileSync(path.join(OUT, 'radix-theme.css'), cssFile.contents);
    console.log('  radix-theme.css', (cssFile.contents.length/1024).toFixed(0) + ' KB');
  }
  console.log('== bundle done ==');
})().catch(e => { console.error(e); process.exit(1); });
