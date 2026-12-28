import { $ } from '../core/dom.js';
import { FILM_LENGTH_MS, paintCalendar } from './calendar.js';
import { addFilm, editFilm, getPlan, setDate } from './plan.js';

const showTime = (time) =>
  new Date(time).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

const inputValue = (time) =>
  time ? new Date(time - new Date(time).getTimezoneOffset() * 60e3).toISOString().slice(0, 16) : '';

function filmRow(film) {
  const row = document.createElement('li');
  const label = document.createElement('label');
  const seen = document.createElement('input');
  const title = document.createElement('span');
  const remove = document.createElement('button');
  seen.type = 'checkbox';
  seen.id = 'film-' + film.id;
  seen.checked = film.seen;
  seen.onchange = () => editFilm(film, { seen: seen.checked });
  title.textContent = film.title;
  label.append(seen, title);
  remove.type = 'button';
  remove.className = 'btn sm';
  remove.textContent = 'Remove';
  remove.setAttribute('aria-label', 'Remove ' + film.title);
  remove.onclick = () => {
    editFilm(film, { gone: true });
    $('planIn').focus();
  };
  row.append(label, remove);
  return row;
}

export function paintPlan() {
  const { films, date } = getPlan();
  const listed = films.filter((film) => !film.gone);
  const isAhead = date.time > Date.now() - FILM_LENGTH_MS;
  const focused = document.activeElement.id;
  $('planList').replaceChildren(...listed.map(filmRow));
  if (focused.startsWith('film-') && $(focused)) {
    $(focused).focus();
  }
  $('planEmpty').hidden = listed.length > 0;
  if (focused !== 'planDate') {
    $('planDate').value = isAhead ? inputValue(date.time) : '';
  }
  paintCalendar(isAhead ? date.time : 0);
  $('homePlan').textContent = isAhead
    ? `Next movie ${showTime(date.time)}`
    : 'Movie list and next date';
}

export function initPlan() {
  const dialog = $('plan');
  for (const button of document.querySelectorAll('.planbtn')) {
    button.onclick = () => {
      paintPlan();
      dialog.showModal();
    };
  }
  $('planX').onclick = () => dialog.close();
  dialog.onclick = (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  };
  $('planForm').onsubmit = (event) => {
    event.preventDefault();
    const title = $('planIn').value.trim();
    if (title) {
      addFilm(title);
      $('planIn').value = '';
    }
  };
  $('planDate').onchange = () => setDate(new Date($('planDate').value).getTime() || 0);
  $('planDate').onblur = paintPlan;
  paintPlan();
}
