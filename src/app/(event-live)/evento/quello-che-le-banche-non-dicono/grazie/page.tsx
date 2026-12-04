import { pageMetadata } from '@/content/seo';
import Link from 'next/link';
import { eventDateLabels } from '@/content/patrimonial-event-session';
import { eventGoogleCalendarUrl, EVENT_ICS_URL } from '@/lib/public-leads/patrimonial-event-calendar';
import { publishedEventSession } from '@/lib/public-leads/patrimonial-event-public-schedule';
export const metadata = pageMetadata({
  path:'/evento/quello-che-le-banche-non-dicono/grazie',
  title:'Iscrizione registrata · Quello che le banche non dicono',
  description:'La tua iscrizione all’incontro online Quello che le banche non dicono è registrata.',
  noindex:true,
});
export const dynamic = 'force-dynamic';
// The date shown is the edition in force; "?attesa=1" means no date was fixed at sign-up.
export default async function Thanks({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const waiting = (await searchParams).attesa === '1';
  const session = waiting ? null : await publishedEventSession();
  const date = session ? eventDateLabels(session) : null;
  const scheduled = Boolean(date?.scheduled && session);
  return <main style={{padding:'clamp(4rem, 8vw, 8rem) 2rem',maxWidth:760,margin:'auto'}}>
    <p style={{fontWeight:700,letterSpacing:'.12em'}}>HORYZON · BENESSERE PATRIMONIALE</p>
    {scheduled && date && session ? <>
      <h1>La tua iscrizione è confermata!</h1>
      <p>Ti aspettiamo a «Quello che le banche non dicono» <strong>{date.fullDate.toLowerCase()}, dalle {date.time} (ora italiana)</strong>.</p>
      <p>L’incontro è online, gratuito, prevede {date.durationMinutes} minuti di contenuti, più eventuali domande al termine. Riceverai un’email di conferma e due promemoria: il giorno prima e 30 minuti prima, con il link per collegarti.</p>
      <p>Aggiungi l’appuntamento al calendario:</p>
      <p style={{display:'flex',flexWrap:'wrap',gap:16}}>
        <a href={eventGoogleCalendarUrl({ startsAt: session.eventDate, endsAt: session.eventEndDate })} target="_blank" rel="noopener noreferrer">Google Calendar ↗</a>
        <a href={EVENT_ICS_URL}>Apple, Outlook o altro calendario (.ics) ↓</a>
      </p>
    </> : <>
      <h1>Sei iscritto!</h1>
      <p>La data del prossimo incontro «Quello che le banche non dicono» non è ancora stata fissata. <strong>Appena verrà decisa riceverai un’email con giorno e orario</strong>: la tua iscrizione sarà confermata automaticamente, non devi fare nulla.</p>
      <p>Poi riceverai due promemoria: il giorno prima e 30 minuti prima dell’inizio, con il link per collegarti. L’incontro è online e gratuito.</p>
    </>}
    <p>Se non ricevi la nostra email, controlla anche lo spam o scrivi a <a href="mailto:info@horyzon.it">info@horyzon.it</a>.</p>
    <Link href="/evento/quello-che-le-banche-non-dicono">Torna alla pagina dell’evento</Link>
  </main>;
}
