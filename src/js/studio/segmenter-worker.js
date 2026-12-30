export function segmenterWorkerMain() {
  let seg = null;
  self.onmessage = async (event) => {
    const message = event.data;
    if (message.init) {
      try {
        const { FilesetResolver, ImageSegmenter } = await import(
          message.files + '/vision_bundle.mjs'
        );
        const files = await FilesetResolver.forVisionTasks(message.files, true);
        const make = (delegate) =>
          ImageSegmenter.createFromOptions(files, {
            baseOptions: { modelAssetPath: message.files + '/selfie_segmenter.tflite', delegate },
            canvas: new OffscreenCanvas(1, 1),
            runningMode: 'IMAGE',
            outputConfidenceMasks: true,
            outputCategoryMask: false,
          });
        seg = await make('GPU').catch(() => make('CPU'));
        self.postMessage({ ready: true });
      } catch (err) {
        self.postMessage({ failed: String(err) });
      }
      return;
    }
    let img = null;
    let box = null;
    try {
      seg.segment(message.bmp, (r) => {
        const masks = r.confidenceMasks;
        if (!masks || !masks.length) {
          return;
        }
        const mk = masks[masks.length - 1];
        const w = mk.width;
        const h = mk.height;
        const f = mk.getAsFloat32Array();
        img = new ImageData(w, h);
        const d = img.data;
        let x0 = w;
        let x1 = -1;
        let y0 = h;
        for (let i = 0; i < f.length; i++) {
          const t = Math.min(1, Math.max(0, (f[i] - 0.3) / 0.4));
          d[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
          if (f[i] > 0.5) {
            const x = i % w;
            const y = (i / w) | 0;
            if (x < x0) {
              x0 = x;
            }
            if (x > x1) {
              x1 = x;
            }
            if (y < y0) {
              y0 = y;
            }
          }
        }
        if (x1 - x0 >= w * 0.05) {
          box = { x0: x0 / w, x1: (x1 + 1) / w, y0: y0 / h };
        }
      });
    } catch {}
    message.bmp.close();
    const mask = img && box ? await createImageBitmap(img) : null;
    self.postMessage({ i: message.i, mask, box }, mask ? [mask] : []);
  };
}
