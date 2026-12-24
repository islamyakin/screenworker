export async function copyText(el, text, done) {
  el.dataset.label ||= el.textContent;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    prompt('Copy this', text);
    return;
  }
  el.textContent = done;
  clearTimeout(el.timer);
  el.timer = setTimeout(() => {
    el.textContent = el.dataset.label;
  }, 1500);
}
