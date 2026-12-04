// End-to-end CONTRACT simulation only: intercepts ALL outgoing HTTP requests.
// No HighLevel contacts, Supabase rows, messages, or actual bookings can be created.
import assert from 'node:assert/strict';
import { handlePublicLead } from '../src/lib/public-leads/handler.ts';
import { pilotForms } from '../src/content/patrimonial-funnels.ts';
import { PATRIMONIAL_V2 } from '../src/lib/public-leads/patrimonial-contract.ts';

const realFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('NO_EXTERNAL_REQUESTS'); };
const LOCATION = 'synthetic-horyzon-location';
const HIGHLEVEL = 'synthetic-highlevel-contact';
const CONTACT_ID = '123e4567-e89b-42d3-a456-426614174000';
const env = {
  NODE_ENV: 'test',
  HIGHLEVEL_PRIVATE_TOKEN: 'synthetic-highlevel-token',
  HIGHLEVEL_LOCATION_ID: LOCATION,
  SUPABASE_URL: 'https://pmkyeqrfkunypfkbjnyg.supabase.co',
  RESEND_API_KEY:'re_fixture_synthetic_no_real_send',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-secret',
  HORYZON_HUB_EVENT_INGRESS_ENABLED: 'true',
};
const mkLead = (change={}) => ({
  mode: 'patrimonial-event',
  sourcePath: pilotForms['patrimonial-event'].path,
  firstName: 'Persona',lastName:'Sintetica',
  email:'synthetic@example.invalid',phone:'333 555 2222',province:'Milano',
  profile:'Privato',message:'Interessato al webinar',consent:true,
  marketingConsent:false,website:'',
  utm:{utm_source:'fixture',utm_campaign:'preview'},
  qualification: {
    schemaVersion:1,audienceProfile:'Lavoratore dipendente',sceneId:'fermi',
    consultationRequested:true,
    instruments:[
      {instrumentId:'oro',knowledgeLevel:'Ne ho sentito parlare'},
      {instrumentId:'etf',knowledgeLevel:'So come funziona'},
    ],
  },
  ...change,
});
const request = (data,origin='https://horyzon.it') =>
  new Request('https://horyzon.it/api/public-leads',{
    method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(data),
  });
const events = new Map();
const calls=[];
const fetchImpl = async (url,init) => {
  const parsed = new URL(url);
  const body = JSON.parse(init.body||'{}');
  calls.push({pathname:parsed.pathname,body});
  if (parsed.hostname === 'services.leadconnectorhq.com') {
    if (parsed.pathname === '/contacts/upsert') {
      assert.equal(body.email,'synthetic@example.invalid');
      return Response.json({contact:{id:HIGHLEVEL}});
    }
    if (parsed.pathname.endsWith('/tags') || parsed.pathname.endsWith('/notes'))
      return Response.json({});
    throw new Error('Unexpected HighLevel operation '+parsed.pathname);
  }
  if (parsed.pathname === '/rest/v1/patrimonial_event_editions')
    return Response.json([{edition_key:'qclbnd_20261209_2100',status:'ACTIVE',starts_at:'2026-12-09T20:00:00+00:00',record:{sessions:[{startsAt:'2026-12-09T20:00:00+00:00',endsAt:'2026-12-09T21:00:00+00:00'}]}}]);
  if (parsed.pathname === '/rest/v1/rpc/patrimonial_event_email_claim') return Response.json(null);
  if (parsed.hostname === 'pmkyeqrfkunypfkbjnyg.supabase.co' &&
      parsed.pathname === '/rest/v1/rpc/architetti_event_ingest') {
    const lead = body.p_event;
    assert.equal(lead.locationId,LOCATION);
    assert.equal(lead.externalContactId,HIGHLEVEL);
    assert.equal(lead.sourcePath,'/evento/quello-che-le-banche-non-dicono');
    if (lead.email !== 'waiting@example.invalid') assert.equal(lead.editionId,'qclbnd_20261209_2100');
    if (lead.qualification) {
      assert.equal(typeof lead.qualification.consultationRequested,'boolean');
      assert.equal(lead.qualification.instruments.length,2);
    }
    assert.equal(lead.marketingConsent,false);
    assert.equal(lead.email,'synthetic@example.invalid');
    assert.match(lead.eventId,/^webinar:[a-f0-9]{56}$/);
    if (!events.has(lead.eventId)) events.set(lead.eventId,crypto.randomUUID());
    return Response.json({
      contactId:CONTACT_ID,
      registrationId:events.get(lead.eventId),
      state:'CONFIRMED',
    });
  }
  throw new Error('Unexpected external destination '+parsed.origin+parsed.pathname);
};
const now=()=>new Date('2026-10-21T18:00:00Z');
const options={env,now,fetchImpl};
let result=await handlePublicLead(request(mkLead()),options);
assert.equal(result.status,200,'event lead accepted only by injected synthetic transport');
assert.equal(calls.length,6);
assert.equal(events.size,1);
assert(calls.findIndex(x=>x.pathname==='/rest/v1/rpc/architetti_event_ingest') < calls.findIndex(x=>x.pathname.endsWith('/tags')),'Hub confirmation must precede optional CRM metadata');
const firstKey=[...events.keys()][0];
const firstRegistration=[...events.values()][0];
result=await handlePublicLead(request(mkLead()),options);
assert.equal(result.status,200);
assert.equal(calls.length,12);
assert.equal(events.size,1,'retries are idempotent');
assert.equal(events.get(firstKey),firstRegistration);
result=await handlePublicLead(request(mkLead({
  qualification:{...mkLead().qualification, consultationRequested:false},
})),options);
assert.equal(result.status,200);
assert.equal(events.size,2,'changed evidence is distinct, contact UUID stays stable');
for (const [invalid, expectedStatus] of [
  [mkLead({qualification:{...mkLead().qualification,consultationRequested:'true'}}), 400],
  [mkLead({qualification:{...mkLead().qualification,instruments:[
    {instrumentId:'oro',knowledgeLevel:'Ce l’ho già'},
    {instrumentId:'oro',knowledgeLevel:'Ce l’ho già'},
  ]}}), 400],
  // The v2 transport is deliberately OFF; gate checks precede v2 validation.
  [{...mkLead(),contractVersion:PATRIMONIAL_V2}, 503],
]) {
  const previousCalls=calls.length;
  assert.equal((await handlePublicLead(request(invalid),options)).status,expectedStatus);
  assert.equal(calls.length,previousCalls,'invalid/disabled data must not reach CRM');
}
const countBefore=calls.length;
const close = await handlePublicLead(request(mkLead()),{
  env:{...env,NODE_ENV:'production',PATRIMONIAL_EVENT_SIGNUP_ENABLED:'false'},
  now,fetchImpl,
});
assert.equal(close.status,503);
assert.equal(calls.length,countBefore,'closed signup cannot perform CRM or Hub writes');
const failBridge = await handlePublicLead(request(mkLead()),{
  ...options,fetchImpl:async(url,init)=>{
    if(new URL(url).hostname==='pmkyeqrfkunypfkbjnyg.supabase.co')return Response.json({message:'stubbed failure'},{status:500});
    return fetchImpl(url,init);
  },
});
assert.equal(failBridge.status,502,'never report Hub receipt if it failed');
assert.equal(events.size,2);
const minimal=mkLead({province:'',profile:'',message:'',utm:{},qualification:undefined});
result=await handlePublicLead(request(minimal),options);
assert.equal(result.status,200,'only four personal fields and privacy must suffice');
assert.equal(events.size,3,'new minimal signup is confirmed');
// No date fixed yet: registration is still accepted (waiting list), no edition hint is sent,
// and the form is told to show the "we'll email you the date" thank-you page.
const waitingPayloads=[];
const waiting=await handlePublicLead(request(mkLead({email:'waiting@example.invalid'})),{
  ...options,fetchImpl:async(url,init)=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/rest/v1/patrimonial_event_editions')return Response.json([]);
    if(parsed.pathname==='/contacts/upsert')return Response.json({contact:{id:HIGHLEVEL}});
    if(parsed.pathname==='/rest/v1/rpc/architetti_event_ingest'){
      const lead=JSON.parse(init.body).p_event;waitingPayloads.push(lead);
      return Response.json({contactId:CONTACT_ID,registrationId:crypto.randomUUID(),state:'PENDING_EDITION'});
    }
    return fetchImpl(url,init);
  },
});
assert.equal(waiting.status,200);
const waitingBody=await waiting.json();
assert.equal(waitingBody.ok,true);
assert.equal(waitingBody.waitlist,true);
assert.match(waitingBody.message,/appena verrà fissata la data/);
assert.equal(waitingPayloads.length,1);
assert.equal('editionId' in waitingPayloads[0],false);
assert.equal(realFetch !== globalThis.fetch,true);
console.log('Synthetic Event → HighLevel → Hub: waiting list without date, idempotency, qualification, gating and failure semantics PASS');
