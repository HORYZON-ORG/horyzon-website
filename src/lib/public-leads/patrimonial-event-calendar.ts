// Calendar details always come from the edition in force (the Hub's ACTIVE edition):
// no event date is hard-coded here.
export type EventWindow = { startsAt: string; endsAt?: string | null };
export const EVENT_TITLE = 'Quello che le banche non dicono · Horyzon';
export const EVENT_PAGE = 'https://horyzon.it/evento/quello-che-le-banche-non-dicono';
export const EVENT_ICS_URL = 'https://horyzon.it/api/patrimonial-event/calendar';

function window(edition: EventWindow) {
  const start = Date.parse(edition.startsAt);
  if (!Number.isFinite(start)) throw new Error('EVENT_CALENDAR_INVALID_DATE');
  const parsedEnd = Date.parse(edition.endsAt ?? '');
  const end = Number.isFinite(parsedEnd) && parsedEnd > start ? parsedEnd : start + 3600000;
  return { start: new Date(start), end: new Date(end) };
}
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const romeTime = (date: Date) => date.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });

export function eventDescription(edition: EventWindow) {
  const { start, end } = window(edition);
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  return 'Evento online gratuito dalle ' + romeTime(start) + ': ' + minutes + ' minuti di incontro, più eventuali domande dal vivo al termine. Le indicazioni per accedere saranno comunicate da Horyzon via email.';
}
export function eventGoogleCalendarUrl(edition: EventWindow) {
  const { start, end } = window(edition);
  const query = new URLSearchParams({
    action: 'TEMPLATE', text: EVENT_TITLE, dates: stamp(start) + '/' + stamp(end),
    details: eventDescription(edition) + '\n' + EVENT_PAGE, location: 'Online', ctz: 'Europe/Rome',
  });
  return 'https://calendar.google.com/calendar/render?' + query.toString();
}
export function eventIcsContent(edition: EventWindow, now: Date = new Date()) {
  const { start, end } = window(edition);
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\;');
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Horyzon Consulting//Eventi//IT',
    'CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT',
    'UID:quello-che-le-banche-non-dicono-' + stamp(start).slice(0, 8) + '@horyzon.it',
    'DTSTAMP:' + stamp(now),'DTSTART:' + stamp(start),'DTEND:' + stamp(end),
    'SUMMARY:'+esc(EVENT_TITLE),'DESCRIPTION:'+esc(eventDescription(edition)+'\n'+EVENT_PAGE),
    'LOCATION:Online','URL:'+EVENT_PAGE,
    'BEGIN:VALARM','TRIGGER:-PT30M','ACTION:DISPLAY',
    'DESCRIPTION:Tra 30 minuti inizia l’evento Horyzon','END:VALARM',
    'END:VEVENT','END:VCALENDAR','',
  ].join('\r\n');
}
export function eventIcsFileName(edition: EventWindow) {
  const { start } = window(edition);
  const day = start.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'long', year: 'numeric' });
  return 'horyzon-quello-che-le-banche-non-dicono-' + day.replace(/\s+/g, '-').toLowerCase() + '.ics';
}
