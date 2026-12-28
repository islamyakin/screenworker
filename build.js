'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { minify } = require('html-minifier-terser');

const SRC = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'dist');
const FILES = [
  'sw.js',
  'manifest.webmanifest',
  'favicon.svg',
  'favicon-32.png',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable.png',
  'apple-touch-icon.png',
  'noise/worklet.js',
  'noise/rnnoise.wasm',
  'noise/rnnoise_simd.wasm',
  'noise/LICENSE.txt',
];

const read = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');

async function bundle(entry) {
  const result = await esbuild.build({
    entryPoints: [path.join(SRC, entry)],
    bundle: true,
    minify: true,
    write: false,
    charset: 'utf8',
    format: entry.endsWith('.js') ? 'iife' : undefined,
    target: entry.endsWith('.js') ? 'es2020' : undefined,
  });
  return result.outputFiles[0].text.trim();
}

const includeViews = (html) =>
  html.replace(/<!-- include ([\w-]+) -->/g, (_, name) => includeViews(read(`views/${name}.html`)));

async function build() {
  const [styles, boot, scripts] = await Promise.all([
    bundle('styles/main.css'),
    bundle('js/boot.js'),
    bundle('js/main.js'),
  ]);
  const html = includeViews(read('index.html'))
    .replace('<!-- styles -->', () => `<style>${styles}</style>`)
    .replace('<!-- boot -->', () => `<script>${boot}</script>`)
    .replace('<!-- scripts -->', () => `<script>${scripts}</script>`);
  return minify(html, { collapseWhitespace: true, removeComments: true, useShortDoctype: true });
}

async function writeDist() {
  const html = await build();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'noise'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  for (const file of ['_headers', ...FILES]) {
    fs.copyFileSync(path.join(SRC, file), path.join(OUT, file));
  }
  console.log(`dist/index.html ${html.length} B`);
}

if (require.main === module) {
  writeDist();
}

module.exports = { build, SRC, FILES };
