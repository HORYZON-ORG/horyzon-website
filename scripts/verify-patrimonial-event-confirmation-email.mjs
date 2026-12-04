import assert from 'node:assert/strict';
import {eventEmailReady,eventConfirmationContent,eventWaitlistContent,sendOneEventConfirmation} from '../src/lib/public-leads/patrimonial-event-confirmation-email.ts';
const reg='123e4567-e89b-42d3-a456-426614174000',lease='123e4567-e89b-42d3-a456-426614174001';
const env={RESEND_API_KEY:'re_synthetic_token_abcdefghijkl',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fake-service',ANNUNCI10X_EMAIL_FROM:'Horyzon <noreply@horyzon.it>',ANNUNCI10X_EMAIL_REPLY_TO:'info@horyzon.it'};
assert(eventEmailReady(env));
assert(!eventEmailReady({...env,RESEND_API_KEY:undefined}));
// Confirmation built from the edition dates in the claim, not hard-coded.
const before=new Date('2026-12-04T12:00:00Z');
const copy=eventConfirmationContent({firstName:'<Mario>',startsAt:'2026-12-09T20:00:00Z',endsAt:'2026-12-09T21:00:00Z',now:before});
assert.match(copy.text,/iscrizione.*CONFERMATA/i);
assert.match(copy.text,/MERCOLEDÌ 9 DICEMBRE 2026/i);
assert.match(copy.text,/ORE 21:00/);
assert.match(copy.text,/60 minuti di incontro, più eventuali domande/);
assert.match(copy.html,/HORYZON/);
assert.match(copy.html,/AGGIUNGI A GOOGLE CALENDAR/);
assert.match(copy.html,/APPLE \/ OUTLOOK/);
assert.match(copy.text,/martedì 8 dicembre alle 21:00/);
assert.match(copy.text,/mercoledì 9 dicembre alle 20:30/);
assert.match(copy.text,/calendar.google.com/);
assert.match(copy.text,/api\/patrimonial-event\/calendar/);
assert.doesNotMatch(copy.text,/posto non confermato|due serate|NON la prenotazione/);
assert(!copy.html.includes('<Mario>'));
assert.match(copy.subject,/^Iscrizione confermata · Quello che le banche non dicono · 9 dicembre ore 21:00$/);
// Another edition: every date in the email follows it.
const later=eventConfirmationContent({firstName:'Mario',startsAt:'2027-01-20T17:30:00Z',endsAt:'2027-01-20T19:00:00Z',now:before});
assert.match(later.subject,/20 gennaio ore 18:30/);
assert.match(later.text,/MERCOLEDÌ 20 GENNAIO 2027 · ORE 18:30/);
assert.match(later.text,/90 minuti di incontro/);
assert.match(later.text,/martedì 19 gennaio alle 18:30/);
assert.match(later.text,/mercoledì 20 gennaio alle 18:00/);
assert.doesNotMatch(later.text+later.html,/9 dicembre|dicembre/);
assert.match(later.html,/>20</);
// Registered a few hours before: only the reminders still ahead are promised.
const late=eventConfirmationContent({firstName:'Mario',startsAt:'2026-12-09T20:00:00Z',now:new Date('2026-12-09T12:00:00Z')});
assert.doesNotMatch(late.text,/8 dicembre/);
assert.match(late.text,/9 dicembre alle 20:30/);
// Waiting list, then date fixed.
const waiting=eventWaitlistContent({firstName:'Mario'});
assert.match(waiting.subject,/Sei iscritto/);
assert.match(waiting.text,/non è ancora stata fissata/);
assert.match(waiting.text,/confermata automaticamente/);
assert.doesNotMatch(waiting.text+waiting.html,/dicembre|ORE \d/);
const fixed=eventConfirmationContent({firstName:'Mario',startsAt:'2027-01-20T17:30:00Z',fromWaitlist:true,now:before});
assert.match(fixed.subject,/^Data fissata/);
assert.match(fixed.html,/DATA FISSATA/);
assert.match(fixed.text,/la data .* è stata fissata/);
const calls=[];let claimed=false;
const fetchImpl=async(url,init)=>{
 const u=new URL(url);const p=JSON.parse(init.body);calls.push({url:u.pathname,headers:init.headers,body:p});
 if(u.pathname.endsWith('/patrimonial_event_email_claim')){if(claimed)return Response.json(null);claimed=true;return Response.json({registrationId:reg,leaseToken:lease,firstName:'Mario',recipient:'test@example.invalid',kind:'CONFIRMATION',eventStartsAt:'2026-12-09T20:00:00Z',eventEndsAt:'2026-12-09T21:00:00Z',fromWaitlist:false});}
 if(u.pathname.endsWith('/patrimonial_event_email_finish'))return Response.json(true);
 if(u.pathname==='/emails')return Response.json({id:'synthetic-message'});
 throw Error('Unexpected '+u.pathname);
};
assert.equal(await sendOneEventConfirmation({registrationId:reg,env,fetchImpl,now:before}),'SENT');
assert.equal(await sendOneEventConfirmation({registrationId:reg,env,fetchImpl}),'NONE');
assert.equal(calls.filter(x=>x.url==='/emails').length,1);
assert.equal(calls.find(x=>x.url==='/emails').headers['Idempotency-Key'],'horyzon-event-ack-'+reg);
assert.equal(calls.find(x=>x.url.endsWith('_finish')).body.p_success,true);
assert.equal(await sendOneEventConfirmation({registrationId:reg,env:{...env,RESEND_API_KEY:undefined},fetchImpl}),'NOT_CONFIGURED');
assert.match(calls.find(x=>x.url==='/emails').body.subject,/9 dicembre ore 21:00/);
// Waiting-list claim: its own email and idempotency key.
const waitCalls=[];let waitClaimed=false;
const waitFetch=async(url,init)=>{
 const u=new URL(url);const p=JSON.parse(init.body);waitCalls.push({url:u.pathname,headers:init.headers,body:p});
 if(u.pathname.endsWith('/patrimonial_event_email_claim')){if(waitClaimed)return Response.json(null);waitClaimed=true;return Response.json({registrationId:reg,leaseToken:lease,firstName:'Mario',recipient:'test@example.invalid',kind:'WAITLIST',fromWaitlist:false});}
 if(u.pathname.endsWith('/patrimonial_event_email_finish'))return Response.json(true);
 if(u.pathname==='/emails')return Response.json({id:'synthetic-wait'});
 throw Error('Unexpected '+u.pathname);
};
assert.equal(await sendOneEventConfirmation({registrationId:reg,env,fetchImpl:waitFetch}),'SENT');
assert.equal(waitCalls.find(x=>x.url==='/emails').headers['Idempotency-Key'],'horyzon-event-waitlist-'+reg);
assert.match(waitCalls.find(x=>x.url==='/emails').body.subject,/Sei iscritto/);
// A claim without dates (database not migrated yet) is retried, never sent with a guessed date.
let incompleteClaimed=false;const incompleteSends=[];
const incomplete=async(url,init)=>{const u=new URL(url);
 if(u.pathname.endsWith('_claim')){if(incompleteClaimed)return Response.json(null);incompleteClaimed=true;return Response.json({registrationId:reg,leaseToken:lease,firstName:'M',recipient:'t@example.invalid'});}
 if(u.pathname.endsWith('_finish'))return Response.json(true);
 if(u.pathname==='/emails'){incompleteSends.push(1);return Response.json({id:'x'});}
 throw Error('Unexpected');};
assert.equal(await sendOneEventConfirmation({registrationId:reg,env,fetchImpl:incomplete}),'FAILED');
assert.equal(incompleteSends.length,0);
console.log('Event transactional emails: dynamic dates, waiting list, date fixed, copy, idempotency, retry boundaries, no-marketing PASS');
