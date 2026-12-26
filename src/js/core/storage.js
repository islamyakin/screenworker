const wrap = (area) => ({
  get(k, d) {
    try {
      return area().getItem(k) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      area().setItem(k, v);
    } catch {}
  },
});

export const store = wrap(() => localStorage);
export const tabStore = wrap(() => sessionStorage);
