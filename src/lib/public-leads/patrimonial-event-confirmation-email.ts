// This module is imported only by server-side routes and the protected lead handler.
import { eventGoogleCalendarUrl, EVENT_ICS_URL, EVENT_PAGE } from './patrimonial-event-calendar.ts';

/** Transactional emails per Horyzon event registration (confirmation or waiting list). Never marketing. */
type Claim = { registrationId: string; recipient: string; firstName: string; leaseToken: string };
type Receipt = { registrationId: string; contactId: string; state: string };
type Config = Readonly<Record<string,string|undefined>>;
const uuid = (v: unknown): v is string => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
export function eventEmailReady(env: Config=process.env) {
  const from=(env.PATRIMONIAL_EVENT_EMAIL_FROM ?? env.ANNUNCI10X_EMAIL_FROM ?? 'Horyzon <noreply@horyzon.it>').trim();
  const replyTo=(env.PATRIMONIAL_EVENT_EMAIL_REPLY_TO ?? env.ANNUNCI10X_EMAIL_REPLY_TO ?? 'info@horyzon.it').trim();
  return Boolean(env.RESEND_API_KEY?.startsWith('re_') && /^([^<]*<)?[^\s@<>]+@horyzon\.it>?$/i.test(from) && /^[^\s@]+@horyzon\.it$/i.test(replyTo));
}
function settings(env: Config) {
  const endpoint=env.SUPABASE_URL?.trim(), key=env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if(!endpoint||!key||!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(endpoint)) throw new Error('EVENT_EMAIL_STORE_NOT_CONFIGURED');
  return {root:endpoint.replace(/\/$/,''),key};
}
async function rpc<T>(name: string, payload: Record<string,unknown>, env:Config, fetchImpl:typeof fetch):Promise<T> {
  const c=settings(env);
  const r=await fetchImpl(c.root+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+c.key,'Content-Type':'application/json'},
    body:JSON.stringify(payload),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
  });
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw new Error('EVENT_EMAIL_STORE_RPC_FAILED');}
  return (await r.json()) as T;
}

/** Table-layout HTML email, with inline styles supported by common mail clients. */
export function renderEventEmailFrame(input: {
  preheader: string; eyebrow: string; headline: string; bodyHtml: string;
}) {
  return [
    '<!DOCTYPE html><html lang="it"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<style>@media only screen and (max-width:640px){.email-shell{width:100%!important}.email-pad{padding-left:24px!important;padding-right:24px!important}.email-heading{font-size:32px!important;line-height:39px!important}.email-button{display:block!important;width:auto!important}}</style></head>',
    '<body style="margin:0;padding:0;background:#F4F1E9;color:#0B222A;font-family:Arial,Helvetica,sans-serif">',
    '<div style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all">' + escapeHtml(input.preheader) + '</div>',
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#F4F1E9"><tr><td align="center" style="padding:28px 12px 32px">',
    '<table role="presentation" class="email-shell" cellpadding="0" cellspacing="0" border="0" width="620" style="width:620px;max-width:620px;background:#FFFFFF;border-collapse:separate">',
    '<tr><td class="email-pad" style="background:#0B222A;padding:34px 44px 38px;color:#FFFFFF">',
    '<p style="margin:0;color:#FFFFFF;font-size:24px;font-weight:800;letter-spacing:2.8px">HOR<span style="color:#CCEB59">Y</span>ZON<span style="font-size:10px;letter-spacing:2px;font-weight:700;color:#D5DCCC;padding-left:10px">CONSULTING</span></p>',
    '<p style="margin:8px 0 39px;font-size:10px;font-weight:700;color:#CCD7CC;letter-spacing:2.5px">BENESSERE PATRIMONIALE</p>',
    '<p style="margin:0 0 19px;border:1px solid #CCEB59;padding:8px 12px;color:#CCEB59;font-size:11px;font-weight:800;letter-spacing:1.5px;display:inline-block">' + escapeHtml(input.eyebrow) + '</p>',
    '<h1 class="email-heading" style="font-size:43px;line-height:49px;letter-spacing:-1.4px;margin:0;color:#FFFFFF;font-weight:800">' + escapeHtml(input.headline) + '</h1>',
    '<p style="font-size:16px;line-height:25px;color:#C7D3CF;margin:20px 0 0">QUELLO CHE LE BANCHE <strong style="color:#CCEB59">NON</strong> DICONO</p>',
    '</td></tr><tr><td style="height:7px;background:#CCEB59;font-size:0;line-height:0">&nbsp;</td></tr>',
    '<tr><td class="email-pad" style="padding:39px 44px 12px;background:#FFFFFF">' + input.bodyHtml + '</td></tr>',
    '<tr><td class="email-pad" style="padding:18px 44px 31px;background:#FFFFFF"><p style="color:#64727A;font-size:12px;line-height:19px;margin:0">Questa comunicazione riguarda esclusivamente la tua partecipazione all’evento e non costituisce iscrizione a newsletter o messaggi commerciali.</p></td></tr>',
    '<tr><td class="email-pad" style="padding:25px 44px 27px;background:#0B222A">',
    '<p style="margin:0 0 9px;font-size:13px;font-weight:800;color:#FFFFFF;letter-spacing:1px">HORYZON CONSULTING</p>',
    '<p style="margin:0 0 10px;font-size:12px;line-height:19px;color:#B8C4C1">Benessere Patrimoniale · FELICITÀ S.r.l.<br>Viale Papiniano 28, 20123 Milano</p>',
    '<p style="margin:0;font-size:12px;line-height:20px;color:#CCEB59"><a href="mailto:info@horyzon.it" style="color:#CCEB59;text-decoration:underline">info@horyzon.it</a> &nbsp; · &nbsp; <a href="https://horyzon.it/privacy-policy" style="color:#CCEB59;text-decoration:underline">Privacy</a></p>',
    '</td></tr></table></td></tr></table></body></html>',
  ].join('');
}

type ConfirmationInput = {
  firstName: string; startsAt: string; endsAt?: string | null;
  /** True when the person joined the waiting list and the date has just been fixed. */
  fromWaitlist?: boolean; now?: Date;
};
const greetingFor = (firstName: string) => {
  const first = firstName.replace(/[\r\n<>]/g, ' ').trim().slice(0, 80);
  return first ? 'Ciao ' + first + ',' : 'Ciao,';
};
const rome = (date: Date, options: Intl.DateTimeFormatOptions) =>
  date.toLocaleString('it-IT', { timeZone: 'Europe/Rome', ...options });
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Dates of the edition in force, computed from the database claim (never hard-coded). */
export function eventEmailDates(input: { startsAt: string; endsAt?: string | null; now?: Date }) {
  const start = new Date(input.startsAt);
  if (!Number.isFinite(start.getTime())) throw new Error('EVENT_EMAIL_INVALID_DATE');
  const parsedEnd = Date.parse(input.endsAt ?? '');
  const minutes = Number.isFinite(parsedEnd) && parsedEnd > start.getTime() ? Math.round((parsedEnd - start.getTime()) / 60000) : 60;
  const now = (input.now ?? new Date()).getTime() + 60000;
  const dayBefore = new Date(start.getTime() - 86400000);
  const halfHour = new Date(start.getTime() - 1800000);
  const reminderLine = (date: Date) => rome(date, { weekday: 'long', day: 'numeric', month: 'long' }) + ' alle ' + rome(date, { hour: '2-digit', minute: '2-digit' });
  return {
    shortDate: rome(start, { day: 'numeric', month: 'long' }),
    fullDate: capital(rome(start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
    weekday: rome(start, { weekday: 'long' }).toUpperCase(),
    dayNumber: rome(start, { day: '2-digit' }),
    monthYear: rome(start, { month: 'short', year: 'numeric' }).replace('.', '').toUpperCase(),
    time: rome(start, { hour: '2-digit', minute: '2-digit' }),
    minutes,
    reminders: [
      ...(dayBefore.getTime() > now ? [{ when: reminderLine(dayBefore), short: rome(dayBefore, { day: '2-digit', month: 'long' }) + ' · ' + rome(dayBefore, { hour: '2-digit', minute: '2-digit' }), label: 'Promemoria del giorno prima' }] : []),
      ...(halfHour.getTime() > now ? [{ when: reminderLine(halfHour), short: rome(halfHour, { day: '2-digit', month: 'long' }) + ' · ' + rome(halfHour, { hour: '2-digit', minute: '2-digit' }), label: 'Mancano 30 minuti, con il link' }] : []),
    ],
  };
}

/** Confirmation with the date: sent right after registration, or when a waiting-list date is fixed. */
export function eventConfirmationContent(input: ConfirmationInput) {
  const greeting = greetingFor(input.firstName);
  const d = eventEmailDates(input);
  const edition = { startsAt: input.startsAt, endsAt: input.endsAt };
  const google = eventGoogleCalendarUrl(edition);
  const fromWaitlist = input.fromWaitlist === true;
  const subject = (fromWaitlist ? 'Data fissata' : 'Iscrizione confermata') + ' · Quello che le banche non dicono · ' + d.shortDate + ' ore ' + d.time;
  const reminderText = d.reminders.length === 2
    ? 'Riceverai un promemoria ' + d.reminders[0].when + ' e un altro ' + d.reminders[1].when + ' (ora italiana), con il link per collegarti.'
    : d.reminders.length === 1
      ? 'Riceverai un promemoria ' + d.reminders[0].when + ' (ora italiana), con il link per collegarti.'
      : 'Le indicazioni per collegarti ti arriveranno via email prima dell’inizio.';
  const intro = fromWaitlist
    ? 'Come promesso, ti avvisiamo: la data di «Quello che le banche non dicono» è stata fissata e la tua iscrizione è confermata.'
    : 'La tua iscrizione a «Quello che le banche non dicono» è confermata.';
  const text = [
    greeting,
    intro,
    d.fullDate.toUpperCase() + ' · ORE ' + d.time + ' (ora italiana).',
    'Evento online e gratuito. Durata: ' + d.minutes + ' minuti di incontro, più eventuali domande al termine.',
    'Aggiungi l’evento al calendario:',
    'Google Calendar: ' + google,
    'Apple / Outlook / altri: ' + EVENT_ICS_URL,
    reminderText,
    'Per informazioni, rispondi a questo messaggio o scrivi a info@horyzon.it.',
    'Questa email è solo organizzativa, non commerciale.',
    'Horyzon Benessere Patrimoniale',
    EVENT_PAGE,
  ].join('\n\n');
  const html = renderEventEmailFrame({
    preheader: (fromWaitlist ? 'Data fissata: ' : 'Iscrizione confermata. ') + 'ti aspettiamo il ' + d.shortDate + ' alle ore ' + d.time + ', online e gratuitamente.',
    eyebrow: fromWaitlist ? '✓ DATA FISSATA' : '✓ ISCRIZIONE CONFERMATA',
    headline: 'Ci vediamo il ' + d.shortDate + '.',
    bodyHtml: [
      '<p style="font-size:18px;font-weight:700;line-height:27px;color:#0B222A;margin:0 0 13px">' + escapeHtml(greeting) + '</p>',
      '<p style="font-size:16px;line-height:26px;margin:0 0 27px;color:#3A4C52">' + (fromWaitlist
        ? 'Come promesso, ti avvisiamo: la data è stata fissata e la tua iscrizione è <strong style="color:#0B222A">confermata</strong>. Ti aspettiamo all’incontro online <strong>Quello che le banche non dicono</strong>.'
        : 'La tua iscrizione è <strong style="color:#0B222A">confermata</strong>. Ti aspettiamo all’incontro online <strong>Quello che le banche non dicono</strong>.') + '</p>',
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#F5F3EB;border:1px solid #E4E5D7;margin:0 0 27px"><tr><td style="padding:25px 24px 24px">',
      '<p style="font-size:11px;letter-spacing:2px;color:#64794A;font-weight:800;margin:0 0 13px">IL TUO APPUNTAMENTO</p>',
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>',
      '<td width="28%" valign="middle" style="border-right:1px solid #D8DFCA;padding:0 18px 0 0"><span style="display:block;font-size:51px;line-height:52px;font-weight:800;letter-spacing:-2px;color:#0B222A">' + escapeHtml(d.dayNumber) + '</span><span style="display:block;font-size:12px;font-weight:800;letter-spacing:1.7px;color:#4C6165">' + escapeHtml(d.monthYear) + '</span></td>',
      '<td valign="middle" style="padding:0 0 0 21px"><span style="display:block;font-size:13px;font-weight:700;color:#596A6E">' + escapeHtml(d.weekday) + ' · ONLINE</span><span style="display:block;font-size:29px;font-weight:800;color:#0B222A;line-height:39px">ORE ' + escapeHtml(d.time) + '</span><span style="font-size:12px;color:#526368">Orario italiano</span></td>',
      '</tr></table><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:21px;border-top:1px solid #D8DFCA"><tr><td style="padding-top:16px"><span style="font-size:13px;line-height:21px;color:#0B222A"><strong>' + d.minutes + ' minuti di incontro</strong> + eventuali domande al termine</span></td></tr></table>',
      '</td></tr></table>',
      '<p style="font-size:17px;font-weight:800;color:#0B222A;margin:0 0 11px">Mettilo subito in calendario.</p>',
      '<p style="font-size:14px;color:#59696D;line-height:22px;margin:0 0 19px">Basta un clic per non perdere l’appuntamento.</p>',
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td style="padding-bottom:11px">',
      '<a class="email-button" href="' + escapeHtml(google) + '" style="display:block;background:#CCEB59;color:#0B222A;padding:17px 21px;text-align:center;text-decoration:none;font-size:15px;font-weight:800">AGGIUNGI A GOOGLE CALENDAR &nbsp; ›</a>',
      '</td></tr><tr><td><a class="email-button" href="' + escapeHtml(EVENT_ICS_URL) + '" style="display:block;border:1px solid #A2B08A;color:#0B222A;padding:15px 21px;text-align:center;text-decoration:none;font-size:14px;font-weight:700">APPLE / OUTLOOK / ALTRI CALENDARI &nbsp; ›</a></td></tr></table>',
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:30px;border-top:1px solid #E4E8DF"><tr><td style="padding-top:23px">',
      '<p style="font-size:16px;font-weight:800;margin:0 0 12px;color:#0B222A">Ti ricorderemo noi l’evento.</p>',
      ...d.reminders.map(r => '<p style="font-size:14px;line-height:24px;color:#40545A;margin:0 0 5px"><strong>' + escapeHtml(r.short) + '</strong> — ' + escapeHtml(r.label) + '</p>'),
      '<p style="font-size:13px;line-height:22px;margin:12px 0 0;color:#627278">Il link per collegarti alla diretta arriverà con i promemoria. Per domande, rispondi a questo messaggio.</p>',
      '</td></tr></table>',
    ].join(''),
  });
  return { subject, text, html };
}

/** Registered while no date is fixed: the person is confirmed automatically later. */
export function eventWaitlistContent(input: { firstName: string }) {
  const greeting = greetingFor(input.firstName);
  const subject = 'Sei iscritto · Quello che le banche non dicono · ti avvisiamo appena fissata la data';
  const text = [
    greeting,
    'La tua iscrizione a «Quello che le banche non dicono» è registrata.',
    'La data del prossimo incontro non è ancora stata fissata. Appena verrà decisa riceverai un’email con giorno e orario: la tua iscrizione sarà confermata automaticamente, non devi fare nulla.',
    'Poi riceverai un promemoria il giorno prima e uno 30 minuti prima dell’inizio, con il link per collegarti.',
    'Evento online e gratuito.',
    'Per informazioni, rispondi a questo messaggio o scrivi a info@horyzon.it.',
    'Questa email è solo organizzativa, non commerciale.',
    'Horyzon Benessere Patrimoniale',
    EVENT_PAGE,
  ].join('\n\n');
  const html = renderEventEmailFrame({
    preheader: 'Sei iscritto. Ti scriviamo appena viene fissata la data del prossimo incontro.',
    eyebrow: '✓ SEI ISCRITTO',
    headline: 'Ti avvisiamo noi.',
    bodyHtml: [
      '<p style="font-size:18px;font-weight:700;line-height:27px;color:#0B222A;margin:0 0 13px">' + escapeHtml(greeting) + '</p>',
      '<p style="font-size:16px;line-height:26px;margin:0 0 22px;color:#3A4C52">La tua iscrizione all’incontro online <strong>Quello che le banche non dicono</strong> è <strong style="color:#0B222A">registrata</strong>.</p>',
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#F5F3EB;border:1px solid #E4E5D7;margin:0 0 27px"><tr><td style="padding:22px 24px">',
      '<p style="font-size:11px;letter-spacing:2px;color:#64794A;font-weight:800;margin:0 0 10px">PROSSIMA DATA</p>',
      '<p style="font-size:24px;font-weight:800;color:#0B222A;margin:0 0 10px">In arrivo</p>',
      '<p style="font-size:14px;line-height:22px;margin:0;color:#40545A">Appena la data viene decisa ti mandiamo un’email con giorno e orario. La tua iscrizione si conferma da sola: <strong>non devi fare nulla</strong>.</p>',
      '</td></tr></table>',
      '<p style="font-size:16px;font-weight:800;margin:0 0 12px;color:#0B222A">Poi ci pensiamo noi.</p>',
      '<p style="font-size:14px;line-height:24px;color:#40545A;margin:0 0 5px"><strong>Il giorno prima</strong> — Promemoria dell’incontro</p>',
      '<p style="font-size:14px;line-height:24px;color:#40545A;margin:0 0 17px"><strong>30 minuti prima</strong> — Il link per collegarti</p>',
      '<p style="font-size:13px;line-height:22px;margin:0;color:#627278">Evento online e gratuito. Per domande, rispondi a questo messaggio.</p>',
    ].join(''),
  });
  return { subject, text, html };
}

type ConfirmationClaim = Claim & { kind?: unknown; eventStartsAt?: unknown; eventEndsAt?: unknown; fromWaitlist?: unknown };
export function contentForClaim(claim: ConfirmationClaim, now: Date = new Date()) {
  if (claim.kind === 'WAITLIST') return eventWaitlistContent({ firstName: claim.firstName });
  if (claim.kind !== 'CONFIRMATION' || typeof claim.eventStartsAt !== 'string' || !Number.isFinite(Date.parse(claim.eventStartsAt)))
    throw new Error('EVENT_EMAIL_CLAIM_INCOMPLETE');
  return eventConfirmationContent({
    firstName: claim.firstName, startsAt: claim.eventStartsAt,
    endsAt: typeof claim.eventEndsAt === 'string' ? claim.eventEndsAt : null,
    fromWaitlist: claim.fromWaitlist === true, now,
  });
}

export async function sendOneEventConfirmation(input:{registrationId?:string|null;env?:Config;fetchImpl?:typeof fetch;now?:Date}):Promise<'SENT'|'FAILED'|'NONE'|'NOT_CONFIGURED'>{
 const env=input.env??process.env;
 if(!eventEmailReady(env)) return 'NOT_CONFIGURED';
 const fetchImpl=input.fetchImpl??fetch;
 let claim:ConfirmationClaim|null;
 try{
   claim=await rpc<ConfirmationClaim|null>('patrimonial_event_email_claim',{p_registration_id:input.registrationId??null},env,fetchImpl);
 }catch{return 'FAILED';}
 if(!claim)return 'NONE';
 if(!uuid(claim.registrationId)||!uuid(claim.leaseToken)||typeof claim.recipient!=='string'||claim.recipient.length>254||!claim.recipient.includes('@'))return 'FAILED';
 let success=false,providerId:string|null=null;
 try{
   const content=contentForClaim(claim,input.now);
   const from=env.PATRIMONIAL_EVENT_EMAIL_FROM??env.ANNUNCI10X_EMAIL_FROM??'Horyzon <noreply@horyzon.it>';
   const replyTo=env.PATRIMONIAL_EVENT_EMAIL_REPLY_TO??env.ANNUNCI10X_EMAIL_REPLY_TO??'info@horyzon.it';
   // The confirmation keeps its historical key; the waiting-list email has its own.
   const idempotency=(claim.kind==='WAITLIST'?'horyzon-event-waitlist-':'horyzon-event-ack-')+claim.registrationId;
   const r=await fetchImpl('https://api.resend.com/emails',{
     method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':idempotency},
     body:JSON.stringify({from,to:[claim.recipient],reply_to:replyTo,...content}),
     redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),
   });
   if(r.ok){const json=await r.json() as {id?:unknown};providerId=typeof json.id==='string'?json.id:null;success=Boolean(providerId);}
   else await r.body?.cancel().catch(()=>{});
 }catch{ /* Keep event registration; delivery is retryable. */ }
 try{await rpc<boolean>('patrimonial_event_email_finish',{
   p_registration_id:claim.registrationId,p_lease_token:claim.leaseToken,
   p_success:success,p_provider_message_id:providerId
 },env,fetchImpl);}catch{return 'FAILED';}
 return success?'SENT':'FAILED';
}
export async function drainEventConfirmationQueue(input:{limit?:number;env?:Config;fetchImpl?:typeof fetch}={}){
 const limit=Math.max(1,Math.min(15,input.limit??10));let sent=0,failed=0;
 if(!eventEmailReady(input.env??process.env))return {status:'NOT_CONFIGURED',sent,failed};
 for(let i=0;i<limit;i++){
  const result=await sendOneEventConfirmation({env:input.env,fetchImpl:input.fetchImpl});
  if(result==='NONE')break;
  if(result==='SENT')sent++;else {failed++;if(result==='NOT_CONFIGURED')break;}
 }
 return {status:'PROCESSED',sent,failed};
}
