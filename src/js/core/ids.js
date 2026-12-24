export const ROOM_RE = /^[a-z0-9-]{4,40}$/;

export function randomText(n, abc = 'abcdefghjkmnpqrstuvwxyz23456789') {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => abc[x % abc.length]).join('');
}

export const newRoomId = () => randomText(3) + '-' + randomText(4);

export function parseCode(input) {
  let v = input.trim();
  try {
    const q = new URL(v).searchParams;
    v = q.get('d') || q.get('r') || v;
  } catch {}
  return v.toLowerCase();
}
