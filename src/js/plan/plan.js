import { sendToPeer } from '../call/data-channel.js';
import { store } from '../core/storage.js';
import { cleanPlan } from '../core/validate.js';
import { paintPlan } from './plan-dialog.js';

const MAX_FILMS = 300;

function savedPlan() {
  try {
    return cleanPlan(JSON.parse(store.get('plan', '')));
  } catch {
    return cleanPlan(null);
  }
}

let plan = savedPlan();

export function mergePlans(mine, theirs) {
  const films = new Map(mine.films.map((film) => [film.id, film]));
  for (const film of theirs.films) {
    if (!films.has(film.id) || film.at > films.get(film.id).at) {
      films.set(film.id, film);
    }
  }
  const all = [...films.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    films: all.length > MAX_FILMS ? all.filter((film) => !film.gone) : all,
    date: theirs.date.at > mine.date.at ? theirs.date : mine.date,
  };
}

function keepPlan(changes) {
  plan = mergePlans(mergePlans(savedPlan(), plan), changes);
  store.set('plan', JSON.stringify(plan));
  paintPlan();
}

export const getPlan = () => plan;

export const sendPlan = () => sendToPeer({ plan });

export const takePlan = (theirs) => keepPlan(cleanPlan(theirs));

const nextTime = (before) => Math.max(Date.now(), before + 1);

function changePlan(changes) {
  keepPlan({ films: [], date: plan.date, ...changes });
  sendPlan();
}

export function addFilm(title) {
  const now = Date.now();
  const id = now.toString(36) + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
  changePlan({ films: [{ id, title, seen: false, gone: false, at: now }] });
}

export const editFilm = (film, edit) =>
  changePlan({ films: [{ ...film, ...edit, at: nextTime(film.at) }] });

export const setDate = (time) => changePlan({ date: { time, at: nextTime(plan.date.at) } });
