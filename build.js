'use strict';
const fs = require('fs');
const path = require('path');
const { minify } = require('html-minifier-terser');

const SRC = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'dist');
const read = (file) => fs.readFileSync(path.join(SRC, file), 'utf8');
const FILES = ['sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'];

function inline(html) {
  return html
    .replace(/<link rel="stylesheet" href="([\w.]+)">/g, (_, f) => `<style>${read(f)}</style>`)
    .replace(/<script src="([\w.]+)"><\/script>/g, (_, f) => `<script>${read(f)}</script>`);
}

const page = (file) => minify(inline(read(file)), {
  collapseWhitespace: true,
  removeComments: true,
  minifyCSS: true,
  minifyJS: { compress: { passes: 2 } },
  useShortDoctype: true,
});

async function build() {
  return { host: await page('index.html'), view: await page('view.html'), duet: await page('duet.html') };
}

if (require.main === module) {
  build().then(({ host, view, duet }) => {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'index.html'), host);
    fs.writeFileSync(path.join(OUT, 'view.html'), view);
    fs.writeFileSync(path.join(OUT, 'duet.html'), duet);
    for (const f of ['_headers', ...FILES]) fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));
    console.log(`dist/index.html ${host.length} B, dist/view.html ${view.length} B, dist/duet.html ${duet.length} B`);
  });
}

module.exports = { build, SRC, FILES };
