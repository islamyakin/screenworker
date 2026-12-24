const GLYPHS = {
  0: [7, 62, 65, 67, 69, 73, 81, 97, 65, 62],
  2: [7, 62, 65, 1, 2, 12, 16, 32, 64, 127],
  K: [7, 65, 66, 68, 72, 112, 72, 68, 66, 65],
  I: [7, 62, 8, 8, 8, 8, 8, 8, 8, 62],
  N: [7, 65, 97, 81, 73, 69, 67, 65, 65, 65],
  O: [7, 62, 65, 65, 65, 65, 65, 65, 65, 62],
  '/': [6, 3, 2, 2, 4, 4, 8, 8, 16, 48],
  B: [7, 126, 65, 65, 65, 126, 65, 65, 65, 126],
  A: [7, 28, 34, 65, 65, 65, 127, 65, 65, 65],
  R: [7, 126, 65, 65, 65, 126, 68, 66, 65, 65],
  D: [7, 124, 66, 65, 65, 65, 65, 65, 66, 124],
  U: [7, 65, 65, 65, 65, 65, 65, 65, 65, 62],
  E: [7, 127, 64, 64, 64, 126, 64, 64, 64, 127],
  T: [7, 127, 8, 8, 8, 8, 8, 8, 8, 8],
  M: [7, 65, 99, 85, 73, 65, 65, 65, 65, 65],
  ' ': [3, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
export const MOTIFS = {
  nobar: [0, 511, 257, 353, 369, 377, 369, 353, 257, 511, 40, 124, 0, 198, 297, 198, 0],
  duetTime: [0, 511, 257, 313, 381, 341, 381, 313, 257, 271, 267, 271, 511, 0, 214, 0, 0],
  duet: [0, 495, 297, 297, 495, 0, 198, 495, 511, 511, 254, 124, 56, 16, 257, 130, 68],
};

export function glyphCells(text) {
  const cells = [];
  let x0 = 0;
  [...text.toUpperCase()].forEach((ch, i, all) => {
    const [w, ...rows] = GLYPHS[ch] || GLYPHS[' '];
    rows.forEach((bits, y) => {
      for (let x = 0; x < w; x++) {
        if (bits & (1 << (w - 1 - x))) {
          cells.push([x0 + x, y]);
        }
      }
    });
    x0 += w + (i < all.length - 1 ? 1 : 0);
  });
  return { cells, w: x0, h: 9 };
}

export const pixelPath = (cells, fill) =>
  `<path fill="${fill}" d="${cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')}"/>`;

export function wordmark(text) {
  const { cells, w, h } = glyphCells(text);
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${pixelPath(cells, 'currentColor')}</svg>`;
}

export function motifSvg(rows, fg) {
  const cells = [];
  rows.forEach((bits, y) => {
    for (let x = 0; x < 9; x++) {
      if (bits & (1 << (8 - x))) {
        cells.push([x, y]);
      }
    }
  });
  return `<svg viewBox="0 0 9 ${rows.length}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${pixelPath(cells, fg)}</svg>`;
}
