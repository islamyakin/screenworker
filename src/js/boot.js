const root = document.documentElement;
const fonts = ['400 1em "Inter Tight"', '600 1em "Inter Tight"', '500 1em "JetBrains Mono"'];

root.classList.add('boot');
addEventListener('DOMContentLoaded', () => root.classList.remove('boot'));

try {
  if (localStorage.theme) {
    root.dataset.theme = localStorage.theme;
  }
  if (localStorage.motion !== '0' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.classList.add('motion-on');
  }
} catch {}

for (const font of fonts) {
  document.fonts.load(font).catch(() => {});
}
