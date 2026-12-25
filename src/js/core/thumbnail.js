export function thumbnail(img) {
  if (!img.naturalWidth) {
    return '';
  }
  const scale = Math.min(1, (2 * Math.max(img.offsetWidth, 200)) / img.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}
