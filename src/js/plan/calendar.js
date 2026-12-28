import { $ } from '../core/dom.js';

export const FILM_LENGTH_MS = 3 * 3600e3;

const EVENT_TITLE = 'Movie night on Kino';

const stamp = (time) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');

function calendarFile(time) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kino//Movie night//EN',
    'BEGIN:VEVENT',
    `UID:movie-${time}@kino`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(time)}`,
    `DTEND:${stamp(time + FILM_LENGTH_MS)}`,
    `SUMMARY:${EVENT_TITLE}`,
    `DESCRIPTION:${location.origin}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${EVENT_TITLE}`,
    'TRIGGER:-PT30M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.join('\r\n'));
}

function googleLink(time) {
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: EVENT_TITLE,
    dates: `${stamp(time)}/${stamp(time + FILM_LENGTH_MS)}`,
    details: location.origin,
  });
  return 'https://calendar.google.com/calendar/render?' + query;
}

export function paintCalendar(time) {
  $('planCalendar').hidden = !time;
  if (time) {
    $('calGoogle').href = googleLink(time);
    $('calFile').href = calendarFile(time);
  }
}
