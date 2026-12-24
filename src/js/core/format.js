export const formatKbps = (k) =>
  k >= 1000 ? (k / 1000).toFixed(1) + ' Mbps' : Math.round(k) + ' kbps';

export const formatStamp = (d) =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} · ${d.toTimeString().slice(0, 5)}`;

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const formatDuration = (ms) => {
  const t = Math.floor(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = String(Math.floor(t / 60) % 60).padStart(2, '0');
  const x = String(t % 60).padStart(2, '0');
  return (h ? h + ':' : '') + m + ':' + x;
};
