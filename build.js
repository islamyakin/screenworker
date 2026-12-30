'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');
const { minify } = require('html-minifier-terser');

const SRC = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'dist');
const MEDIAPIPE = path.dirname(require.resolve('@mediapipe/tasks-vision'));
const OWN_FILES = [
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
  'scene/selfie_segmenter.tflite',
];
const MEDIAPIPE_FILES = {
  'scene/vision_bundle.mjs': 'vision_bundle.mjs',
  'scene/vision_wasm_module_internal.js': 'wasm/vision_wasm_module_internal.js',
  'scene/vision_wasm_module_internal.wasm': 'wasm/vision_wasm_module_internal.wasm',
  'scene/LICENSE.txt': 'LICENSE',
};
const FILES = new Map([
  ...OWN_FILES.map((file) => [file, path.join(SRC, file)]),
  ...Object.entries(MEDIAPIPE_FILES).map(([file, from]) => [file, path.join(MEDIAPIPE, from)]),
]);
const SIGNAL_HOSTS = 'wss://kino.kimlanisa.com wss://gr.antosan.com';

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

function contentPolicy(html) {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'`,
  );
  return [
    "default-src 'none'",
    `script-src 'self' blob: 'wasm-unsafe-eval' ${hashes.join(' ')}`,
    "worker-src 'self' blob:",
    `connect-src 'self' ${SIGNAL_HOSTS}`,
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    'frame-src https://www.youtube.com',
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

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
  const page = await minify(html, {
    collapseWhitespace: true,
    removeComments: true,
    useShortDoctype: true,
  });
  return page.replace('CONTENT_POLICY', () => contentPolicy(page));
}

async function writeDist() {
  const html = await build();
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const folder of ['noise', 'scene']) {
    fs.mkdirSync(path.join(OUT, folder), { recursive: true });
  }
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  fs.copyFileSync(path.join(SRC, '_headers'), path.join(OUT, '_headers'));
  for (const [file, from] of FILES) {
    fs.copyFileSync(from, path.join(OUT, file));
  }
  console.log(`dist/index.html ${html.length} B`);
}

if (require.main === module) {
  writeDist();
}

module.exports = { build, FILES };
