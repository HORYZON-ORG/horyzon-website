import assert from 'node:assert/strict';
import {eventReminderContent,sendOneEventReminder,drainEventReminders} from '../src/lib/public-leads/patrimonial-event-reminder-email.ts';
import {eventIcsContent,eventGoogleCalendarUrl,eventIcsFileName} from '../src/lib/public-leads/patrimonial-event-calendar.ts';

const edition={startsAt:'2026-12-09T20:00:00Z',endsAt:'2026-12-09T21:00:00Z'};
const ics=eventIcsContent(edition);
for(const fragment of ['BEGIN:VCALENDAR','BEGIN:VEVENT','DTSTART:20261209T200000Z','DTEND:20261209T210000Z','TRIGGER:-PT30M','END:VCALENDAR']) assert(ics.includes(fragment));
assert(ics.includes('\r\n'));
assert.equal(eventIcsFileName(edition),'horyzon-quello-che-le-banche-non-dicono-9-dicembre-2026.ics');
assert.match(eventIcsContent({startsAt:'2027-01-20T17:30:00Z',endsAt:'2027-01-20T19:00:00Z'}),/DTSTART:20270120T173000Z\r\nDTEND:20270120T190000Z/);
const google=new URL(eventGoogleCalendarUrl(edition));
assert.equal(google.hostname,'calendar.google.com');
assert.equal(google.searchParams.get('dates'),'20261209T200000Z/20261209T210000Z');
for(const kind of ['DAY_BEFORE','HALF_HOUR']){
  const content=eventReminderContent(kind,'<Mario>','https://meet.example.org/event/abc','2026-12-09T20:00:00Z');
  assert(!content.html.includes('<Mario>'));
  assert.match(content.text,/9 dicembre 2026/);
  assert.match(content.text,/https:\/\/meet.example.org\/event\/abc/);
  assert.match(content.html,/COLLEGATI ALL.EVENTO/);
  assert.match(content.subject,kind==='DAY_BEFORE'?/Domani alle 21:00/:/Tra 30 minuti/);
}
const env={RESEND_API_KEY:'re_synthetic_token_abcdefghijkl',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',
  ANNUNCI10X_EMAIL_FROM:'Horyzon <noreply@horyzon.it>',ANNUNCI10X_EMAIL_REPLY_TO:'info@horyzon.it'};
const reg='123e4567-e89b-42d3-a456-426614174000',lease='123e4567-e89b-42d3-a456-426614174001';
const manualId='123e4567-e89b-42d3-a456-426614174002';
const sends=[],api=[],pending=['DAY_BEFORE','HALF_HOUR'],manual=[manualId];
const fetchImpl=async(url,options)=>{
 const u=new URL(url),body=JSON.parse(options.body);
 if(u.pathname.endsWith('/patrimonial_event_reminder_claim')){
   const kind=pending.shift();
   return Response.json(kind?{registrationId:reg,kind,leaseToken:lease,firstName:'Mario',recipient:'test@example.invalid',
      sendAt:kind==='DAY_BEFORE'?'2026-12-08T20:00:00Z':'2026-12-09T19:30:00Z',
      eventStartsAt:'2026-12-09T20:00:00Z',joinUrl:'https://meet.example.org/event/abc'}:null);
 }
 if(u.pathname.endsWith('/patrimonial_event_manual_reminder_claim')){
   const id=manual.shift();
   return Response.json(id?{id,registrationId:reg,leaseToken:lease,firstName:'Mario',recipient:'test@example.invalid',
      eventStartsAt:'2026-12-09T20:00:00Z',joinUrl:'https://meet.example.org/event/abc'}:null);
 }
 if(u.pathname.endsWith('/patrimonial_event_manual_reminder_finish')){api.push(body);return Response.json(true);}
 if(u.pathname.endsWith('/patrimonial_event_reminder_finish')){api.push(body);return Response.json(true);}
 if(u.pathname==='/emails'){sends.push({body,headers:options.headers});return Response.json({id:'resend-fixture-'+sends.length});}
 throw Error('Unexpected path '+u.pathname);
};
assert.deepEqual(await drainEventReminders({limit:3,env,fetchImpl}),{status:'PROCESSED',sent:3,failed:0});
assert.equal(sends.length,3);
// Staff "resend link" from the Hub: same link, own subject and idempotency key.
assert.equal(sends[2].headers['Idempotency-Key'],'horyzon-event-manual-'+manualId);
assert.match(sends[2].body.subject,/Il tuo link/);
assert.match(sends[2].body.html,/https:\/\/meet.example.org\/event\/abc/);
assert.equal(api[2].p_id,manualId);
assert.equal(sends[0].body.scheduled_at,undefined);
assert.match(sends[0].body.html,/https:\/\/meet.example.org\/event\/abc/);
assert.equal(sends[1].body.scheduled_at,undefined);
assert.equal(sends[0].headers['Idempotency-Key'],'horyzon-event-day_before-'+reg);
assert.equal(sends[1].headers['Idempotency-Key'],'horyzon-event-half_hour-'+reg);
assert(api.every(x=>x.p_success===true));
assert.equal(await sendOneEventReminder({env:{...env,RESEND_API_KEY:undefined},fetchImpl}),'NOT_CONFIGURED');
console.log('Event webinar calendar + just-in-time linked reminder + staff resend delivery/idempotency PASS');
