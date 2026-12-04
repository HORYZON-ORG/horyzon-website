// The event date comes only from the Hub's verified ACTIVE edition. Without one,
// the page shows "next date coming": registrations stay open and join the waiting
// list, confirmed automatically by email as soon as a date is fixed.
export type EventSession = {
  status: 'PLACEHOLDER' | 'CONFIRMED'; eventDate: string; eventEndDate?: string; eventLabel: string; editionKey?: string;
  seatsTotal: number; seatsTaken: number;
};
export const eventSession: EventSession = {
  status: 'PLACEHOLDER',
  eventDate: '',
  eventLabel: 'Prossima data in arrivo · iscriviti e ti avvisiamo via email appena viene fissata',
  seatsTotal: 0,
  seatsTaken: 0,
};

const romeParts = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString('it-IT', { timeZone: 'Europe/Rome', ...options });
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Human labels for one edition; `scheduled` is false when no date is fixed yet. */
export function eventDateLabels(session: Pick<EventSession, 'status' | 'eventDate' | 'eventEndDate'>) {
  const start = Date.parse(session.eventDate);
  if (session.status !== 'CONFIRMED' || !Number.isFinite(start)) {
    return { scheduled: false as const, shortDate: 'Prossima data in arrivo', fullDate: 'Prossima data in arrivo', time: '', weekday: '', dayNumber: '', monthYear: '', durationMinutes: 60 };
  }
  const end = Date.parse(session.eventEndDate ?? '');
  const durationMinutes = Number.isFinite(end) && end > start ? Math.round((end - start) / 60000) : 60;
  return {
    scheduled: true as const,
    shortDate: romeParts(session.eventDate, { day: 'numeric', month: 'long' }),
    fullDate: capital(romeParts(session.eventDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
    time: romeParts(session.eventDate, { hour: '2-digit', minute: '2-digit' }),
    weekday: capital(romeParts(session.eventDate, { weekday: 'long' })),
    dayNumber: romeParts(session.eventDate, { day: '2-digit' }),
    monthYear: romeParts(session.eventDate, { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase(),
    durationMinutes,
  };
}

export function eventSessionSnapshot(now: number | null, session: EventSession = eventSession) {
  const total = Math.max(0, session.seatsTotal);
  const taken = Math.min(Math.max(0, session.seatsTaken), total);
  const event = Date.parse(session.eventDate);
  const scheduled = session.status === 'CONFIRMED' && Number.isFinite(event);
  const diff = now === null || !scheduled ? null : Math.max(0, event - now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    demo: session.status === 'PLACEHOLDER', eventLabel: session.eventLabel,
    seatsTotal: total, seatsTaken: taken, seatsLeft: total - taken,
    cd: diff === null ? { d: '—', h: '—', m: '—', s: '—' } : {
      d: pad(Math.floor(diff / 86400000)), h: pad(Math.floor(diff / 3600000) % 24),
      m: pad(Math.floor(diff / 60000) % 60), s: pad(Math.floor(diff / 1000) % 60),
    },
  };
}
