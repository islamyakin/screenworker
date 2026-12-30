import { LAG_KINDS, TIERS } from '../config/media.js';
import { BACKGROUNDS, FILTERS, FRAMES, LAYOUTS } from '../config/studio.js';

const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

const SECRET_RE = /^[a-z0-9]{16,64}$/;

export const isSecret = (v) => typeof v === 'string' && SECRET_RE.test(v);

const allFinite = (o, keys) => keys.every((k) => Number.isFinite(o[k]));

export const isReceiverStats = (x) =>
  !!x &&
  has(LAG_KINDS, x.st) &&
  typeof x.why === 'string' &&
  allFinite(x, ['kbps', 'fps', 'h', 'loss', 'jit', 'rtt', 'dec']);

export const isSenderStats = (h) =>
  !!h && TIERS.includes(h.q) && allFinite(h, ['efps', 'enc', 'bwe', 'tfps']);

export const isBackground = (v) =>
  typeof v === 'string' && (has(BACKGROUNDS, v) || (v.length < 250e3 && IMG_RE.test(v)));

const cleanLevel = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);

export function cleanMix(o) {
  o = o && typeof o === 'object' ? o : {};
  return {
    film: cleanLevel(o.film),
    mic: cleanLevel(o.mic),
    partner: cleanLevel(o.partner),
    duck: o.duck !== false,
  };
}

const cleanText = (v) => (typeof v === 'string' ? v : '');

export function cleanDevices(o) {
  o = o && typeof o === 'object' ? o : {};
  return {
    audio: cleanText(o.audio),
    video: cleanText(o.video),
    speaker: cleanText(o.speaker),
  };
}

const isTime = (v) => Number.isFinite(v) && v >= 0 && v < 1e13;

const isFilm = (film) =>
  !!film &&
  typeof film.id === 'string' &&
  /^[a-z0-9]{6,20}$/.test(film.id) &&
  typeof film.title === 'string' &&
  isTime(film.at);

export function cleanPlan(o) {
  o = o && typeof o === 'object' ? o : {};
  const films = Array.isArray(o.films) ? o.films : [];
  const date = o.date && isTime(o.date.time) && isTime(o.date.at) ? o.date : { time: 0, at: 0 };
  return {
    films: films
      .filter(isFilm)
      .slice(0, 300)
      .map(({ id, title, seen, gone, at }) => ({
        id,
        title: title.slice(0, 80),
        seen: seen === true,
        gone: gone === true,
        at,
      })),
    date: { time: date.time, at: date.at },
  };
}

export function cleanBooth(o) {
  o = o && typeof o === 'object' ? o : {};
  return {
    layout: has(LAYOUTS, o.layout) ? o.layout : 'side',
    frame: has(FRAMES, o.frame) ? o.frame : 'sodium',
    filter: has(FILTERS, o.filter) ? o.filter : 'natural',
    caption: typeof o.caption === 'string' ? o.caption.slice(0, 44) : '',
    swapped: o.swapped === true,
  };
}
