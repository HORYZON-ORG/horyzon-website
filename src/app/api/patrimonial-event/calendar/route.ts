import { eventIcsContent, eventIcsFileName } from '@/lib/public-leads/patrimonial-event-calendar';
import { publishedEventSession } from '@/lib/public-leads/patrimonial-event-public-schedule';

export const dynamic = 'force-dynamic';
// Always the edition in force: a calendar file is never generated for a guessed date.
export async function GET() {
  const session = await publishedEventSession();
  if (session.status !== 'CONFIRMED' || !session.eventDate) {
    return new Response('La prossima data dell’evento non è ancora stata fissata. Riceverai un’email appena sarà disponibile.', {
      status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const edition = { startsAt: session.eventDate, endsAt: session.eventEndDate };
  return new Response(eventIcsContent(edition), { status: 200, headers: {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="' + eventIcsFileName(edition) + '"',
    'Cache-Control': 'public, max-age=300',
  } });
}
