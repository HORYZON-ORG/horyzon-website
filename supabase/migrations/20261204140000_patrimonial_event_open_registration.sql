-- «Quello che le banche non dicono»: registrations are always open.
--
-- * An ACTIVE future single-session edition exists -> the registration is CONFIRMED
--   immediately (confirmation email + day-before + 30-minute reminders).
-- * No edition is scheduled yet -> the registration is accepted as PENDING_EDITION
--   (waiting list) and receives a "you're registered, date coming" email.
-- * As soon as an edition becomes ACTIVE, every waiting registration is confirmed
--   automatically: "date fixed" email + the two reminders. No staff approval.
-- * Staff can resend the access link to a single person from the Hub
--   (patrimonial_event_manual_reminders, drained by the website reminder cron).
--
-- The edition date is no longer hard-coded anywhere in the database.

-- 1. The three October records were internal tests (owner confirmed 2026-12-04).
--    Cancel them so the next edition activation never emails them. Nothing is deleted.
WITH cancelled AS (
  UPDATE public.patrimonial_contact_event_registrations
     SET registration_status='CANCELLED'
   WHERE id IN ('fab39d71-727b-4599-a454-a4bab39629ca',
                'e50c4bc5-4e3c-472a-9a1c-f1b451804a3b',
                'c9cf281a-abf3-4f26-bd37-0cad7109c7b6')
     AND registration_status='PENDING_EDITION' AND edition_ref IS NULL
  RETURNING contact_id
)
INSERT INTO public.patrimonial_contact_history(contact_id,kind,summary)
SELECT contact_id,'event_registration_cancelled','Iscrizione di test di ottobre annullata (prova tecnica, nessuna email inviata)'
  FROM cancelled;

-- 2. Current bookable edition: ACTIVE, in the future, exactly one session.
CREATE OR REPLACE FUNCTION public.patrimonial_event_current_edition_key()
 RETURNS text LANGUAGE sql STABLE SET search_path TO 'pg_catalog' AS $fn$
  SELECT e.edition_key FROM public.patrimonial_event_editions e
   WHERE e.event_slug='quello-che-le-banche-non-dicono' AND e.status='ACTIVE'
     AND e.starts_at>now()
     AND jsonb_typeof(e.record->'sessions')='array'
     AND jsonb_array_length(e.record->'sessions')=1
   ORDER BY e.starts_at ASC, e.edition_key ASC LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION public.patrimonial_event_current_edition_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.patrimonial_event_current_edition_key() TO service_role;

-- 3. One open waiting-list registration per person.
CREATE UNIQUE INDEX IF NOT EXISTS patrimonial_event_one_waiting_contact
  ON public.patrimonial_contact_event_registrations(contact_id)
  WHERE registration_status='PENDING_EDITION' AND edition_ref IS NULL
    AND source_path='/evento/quello-che-le-banche-non-dicono';

-- 4. Transactional emails: CONFIRMATION (with date) and WAITLIST (date coming).
ALTER TABLE public.patrimonial_event_email_deliveries
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'CONFIRMATION';
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='patrimonial_event_email_deliveries_kind_check') THEN
    ALTER TABLE public.patrimonial_event_email_deliveries
      ADD CONSTRAINT patrimonial_event_email_deliveries_kind_check CHECK (kind IN ('CONFIRMATION','WAITLIST'));
  END IF;
END $do$;
ALTER TABLE public.patrimonial_event_email_deliveries DROP CONSTRAINT IF EXISTS patrimonial_event_email_deliveries_pkey;
ALTER TABLE public.patrimonial_event_email_deliveries ADD CONSTRAINT patrimonial_event_email_deliveries_pkey PRIMARY KEY (registration_id, kind);

CREATE OR REPLACE FUNCTION public.patrimonial_event_email_enqueue()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $fn$
BEGIN
  IF new.source_path<>'/evento/quello-che-le-banche-non-dicono' THEN RETURN new; END IF;
  IF new.registration_status='CONFIRMED' AND new.edition_ref IS NOT NULL THEN
    INSERT INTO public.patrimonial_event_email_deliveries(registration_id,kind)
      VALUES(new.id,'CONFIRMATION') ON CONFLICT DO NOTHING;
  ELSIF new.registration_status='PENDING_EDITION' AND new.edition_ref IS NULL THEN
    INSERT INTO public.patrimonial_event_email_deliveries(registration_id,kind)
      VALUES(new.id,'WAITLIST') ON CONFLICT DO NOTHING;
  END IF;
  RETURN new;
END $fn$;
DROP TRIGGER IF EXISTS trg_patrimonial_event_email_enqueue ON public.patrimonial_contact_event_registrations;
CREATE TRIGGER trg_patrimonial_event_email_enqueue
  AFTER INSERT OR UPDATE OF registration_status, edition_ref ON public.patrimonial_contact_event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.patrimonial_event_email_enqueue();

-- Same signature (website contract); returns kind and the edition dates.
CREATE OR REPLACE FUNCTION public.patrimonial_event_email_claim(p_registration_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $fn$
DECLARE chosen record; token uuid;
BEGIN
  SELECT d.registration_id, d.kind, c.email, c.full_name, e.starts_at, e.ends_at,
         EXISTS(SELECT 1 FROM public.patrimonial_event_email_deliveries w
                 WHERE w.registration_id=d.registration_id AND w.kind='WAITLIST' AND w.status='SENT') AS from_waitlist
    INTO chosen
    FROM public.patrimonial_event_email_deliveries d
    JOIN public.patrimonial_contact_event_registrations r ON r.id=d.registration_id
    JOIN public.patrimonial_contacts c ON c.id=r.contact_id
    LEFT JOIN public.patrimonial_event_editions e ON e.edition_key=r.edition_ref
   WHERE (p_registration_id IS NULL OR d.registration_id=p_registration_id)
     AND (d.status IN ('PENDING','FAILED') OR (d.status='SENDING' AND d.lease_until<now()))
     AND d.attempt_count<8 AND d.next_attempt_at<=now()
     AND c.email IS NOT NULL AND c.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     AND ((d.kind='CONFIRMATION' AND r.registration_status='CONFIRMED'
           AND e.status='ACTIVE' AND e.starts_at>now())
       OR (d.kind='WAITLIST' AND r.registration_status='PENDING_EDITION' AND r.edition_ref IS NULL))
   ORDER BY d.next_attempt_at, d.registration_id, d.kind
   LIMIT 1 FOR UPDATE OF d SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  token:=gen_random_uuid();
  UPDATE public.patrimonial_event_email_deliveries
     SET status='SENDING',attempt_count=attempt_count+1,lease_token=token,
         lease_until=now()+interval '2 minutes',updated_at=now()
   WHERE registration_id=chosen.registration_id AND kind=chosen.kind;
  RETURN jsonb_build_object('registrationId',chosen.registration_id,'kind',chosen.kind,
    'recipient',chosen.email,'firstName',split_part(chosen.full_name,' ',1),'leaseToken',token,
    'eventStartsAt',chosen.starts_at,'eventEndsAt',coalesce(chosen.ends_at,chosen.starts_at+interval '1 hour'),
    'fromWaitlist',chosen.from_waitlist);
END $fn$;
-- patrimonial_event_email_finish is unchanged: the lease token identifies the row.

-- 5. Registration: the database decides the edition; never a hard-coded date.
CREATE OR REPLACE FUNCTION architetti_private.ingest_event(p_event jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public' AS $function$
DECLARE
  identity_receipt jsonb;
  v_contact uuid;
  v_old public.patrimonial_contact_event_registrations;
  v_key text;
  v_hash text;
  v_inserted uuid;
  v_utm jsonb;
  v_qualification jsonb;
  v_live boolean;
  v_edition text;
  v_starts timestamptz;
BEGIN
  IF p_event IS NULL OR jsonb_typeof(p_event)<>'object' OR pg_column_size(p_event)>10000
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_event) AS keys(k) WHERE k NOT IN (
      'eventId','locationId','externalContactId','fullName','email','phone','source',
      'sourcePath','editionId','province','profile','message','utm','marketingConsent',
      'privacyVersion','consent','qualification'))
    OR coalesce(p_event->>'sourcePath','') NOT IN ('/benessere-patrimoniale/evento','/evento/quello-che-le-banche-non-dicono')
    OR p_event->'consent' IS DISTINCT FROM 'true'::jsonb
    OR jsonb_typeof(p_event->'marketingConsent') IS DISTINCT FROM 'boolean'
  THEN RAISE EXCEPTION 'EVENT_INGRESS_INVALID_INPUT'; END IF;
  v_key := p_event->>'eventId';
  IF v_key IS NULL OR v_key !~ '^[a-zA-Z0-9_.:-]{1,200}$'
    OR length(coalesce(p_event->>'province',''))>80
    OR length(coalesce(p_event->>'profile',''))>120
    OR length(coalesce(p_event->>'message',''))>1500
    OR length(coalesce(p_event->>'privacyVersion',''))>100
    OR (p_event->>'editionId' IS NOT NULL AND p_event->>'editionId' !~ '^[a-zA-Z0-9_-]{1,100}$')
  THEN RAISE EXCEPTION 'EVENT_INGRESS_INVALID_INPUT'; END IF;
  v_live := p_event->>'sourcePath' = '/evento/quello-che-le-banche-non-dicono';
  IF v_live THEN
    -- The website's edition hint is accepted only if it is the bookable edition;
    -- otherwise the database uses its own current edition, or the waiting list.
    v_edition := public.patrimonial_event_current_edition_key();
    SELECT starts_at INTO v_starts FROM public.patrimonial_event_editions WHERE edition_key=v_edition;
  ELSE
    v_edition := nullif(p_event->>'editionId','');
  END IF;
  v_utm := coalesce(p_event->'utm','{}'::jsonb);
  v_qualification := p_event->'qualification';
  IF jsonb_typeof(v_utm)<>'object' OR pg_column_size(v_utm)>1024
    OR EXISTS(SELECT 1 FROM jsonb_each(v_utm) AS kv WHERE
      kv.key NOT IN ('utm_source','utm_medium','utm_campaign','utm_content','utm_term')
      OR jsonb_typeof(kv.value)<>'string' OR length(kv.value #>> '{}')>100)
    OR (v_qualification IS NOT NULL AND
      (jsonb_typeof(v_qualification)<>'object' OR pg_column_size(v_qualification)>2500))
  THEN RAISE EXCEPTION 'EVENT_INGRESS_INVALID_INPUT'; END IF;

  identity_receipt := architetti_private.ingest(jsonb_build_object(
    'eventId',v_key,'locationId',p_event->>'locationId',
    'externalContactId',p_event->>'externalContactId',
    'fullName',p_event->>'fullName','email',p_event->>'email',
    'phone',p_event->>'phone','source',p_event->>'source'
  ));
  v_contact := (identity_receipt->>'contactId')::uuid;
  v_hash := md5(p_event::text);

  INSERT INTO public.patrimonial_contact_event_registrations (
    contact_id,location_ref,event_key,payload_hash,edition_ref,registration_status,
    province,profile,message,source_path,utm,marketing_consent,privacy_version,qualification
  ) VALUES (
    v_contact,p_event->>'locationId',v_key,v_hash,v_edition,
    CASE WHEN v_live AND v_edition IS NOT NULL THEN 'CONFIRMED'
         WHEN v_edition IS NULL THEN 'PENDING_EDITION' ELSE 'REQUESTED' END,
    nullif(p_event->>'province',''),nullif(p_event->>'profile',''),
    nullif(p_event->>'message',''),p_event->>'sourcePath',
    v_utm,(p_event->>'marketingConsent')::boolean,nullif(p_event->>'privacyVersion',''),v_qualification
  ) ON CONFLICT DO NOTHING RETURNING id INTO v_inserted;

  IF v_inserted IS NOT NULL THEN
    INSERT INTO public.patrimonial_contact_history(contact_id,kind,summary)
    VALUES(v_contact,'webinar_request_received',
      CASE WHEN v_live AND v_edition IS NOT NULL THEN
        'Iscrizione webinar confermata per '||to_char(v_starts AT TIME ZONE 'Europe/Rome','DD/MM/YYYY "alle" HH24:MI')
      WHEN v_live THEN 'Iscrizione webinar ricevuta: in attesa della prossima data (conferma automatica)'
      ELSE 'Richiesta evento ricevuta' END);
  END IF;

  SELECT * INTO v_old FROM public.patrimonial_contact_event_registrations
    WHERE location_ref=p_event->>'locationId' AND event_key=v_key;
  IF NOT FOUND AND v_live THEN
    -- Same person, new submission: return the registration already in force.
    SELECT * INTO v_old FROM public.patrimonial_contact_event_registrations
      WHERE contact_id=v_contact AND source_path='/evento/quello-che-le-banche-non-dicono'
        AND ((v_edition IS NOT NULL AND edition_ref=v_edition AND registration_status='CONFIRMED')
          OR (v_edition IS NULL AND edition_ref IS NULL AND registration_status='PENDING_EDITION'))
      ORDER BY registered_at ASC LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object('contactId',v_contact,'registrationId',v_old.id,'state',v_old.registration_status);
    END IF;
  END IF;
  IF v_old.id IS NULL THEN RAISE EXCEPTION 'EVENT_INGRESS_UNCONFIRMED'; END IF;
  IF v_old.contact_id<>v_contact OR v_old.payload_hash<>v_hash THEN
    RAISE EXCEPTION 'EVENT_INGRESS_IDEMPOTENCY_CONFLICT';
  END IF;
  RETURN jsonb_build_object('contactId',v_contact,'registrationId',v_old.id,'state',v_old.registration_status);
END $function$;

-- 6. A date becomes bookable -> the waiting list is confirmed automatically.
CREATE OR REPLACE FUNCTION public.patrimonial_event_promote_waitlist()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public' AS $fn$
DECLARE v_key text; v_starts timestamptz; r record;
BEGIN
  IF new.event_slug<>'quello-che-le-banche-non-dicono' OR new.status<>'ACTIVE' THEN RETURN new; END IF;
  -- Same lock as the public registration path: no request can slip between the two.
  PERFORM pg_advisory_xact_lock(741920,2);
  v_key := public.patrimonial_event_current_edition_key();
  IF v_key IS NULL THEN RETURN new; END IF;
  SELECT starts_at INTO v_starts FROM public.patrimonial_event_editions WHERE edition_key=v_key;
  FOR r IN
    SELECT er.id, er.contact_id FROM public.patrimonial_contact_event_registrations er
     WHERE er.registration_status='PENDING_EDITION' AND er.edition_ref IS NULL
       AND er.source_path='/evento/quello-che-le-banche-non-dicono'
     ORDER BY er.registered_at, er.id FOR UPDATE
  LOOP
    IF EXISTS(SELECT 1 FROM public.patrimonial_contact_event_registrations x
               WHERE x.contact_id=r.contact_id AND x.edition_ref=v_key AND x.registration_status='CONFIRMED') THEN
      UPDATE public.patrimonial_contact_event_registrations SET registration_status='CANCELLED' WHERE id=r.id;
      INSERT INTO public.patrimonial_contact_history(contact_id,kind,summary)
        VALUES(r.contact_id,'event_waitlist_closed','Lista d''attesa chiusa: già iscritto alla nuova data');
    ELSE
      UPDATE public.patrimonial_contact_event_registrations
         SET edition_ref=v_key, registration_status='CONFIRMED' WHERE id=r.id;
      INSERT INTO public.patrimonial_contact_history(contact_id,kind,summary)
        VALUES(r.contact_id,'event_waitlist_confirmed',
          'Data fissata: iscrizione confermata automaticamente per '
          ||to_char(v_starts AT TIME ZONE 'Europe/Rome','DD/MM/YYYY "alle" HH24:MI'));
    END IF;
  END LOOP;
  RETURN new;
END $fn$;
REVOKE ALL ON FUNCTION public.patrimonial_event_promote_waitlist() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_patrimonial_event_promote_waitlist ON public.patrimonial_event_editions;
CREATE TRIGGER trg_patrimonial_event_promote_waitlist
  AFTER INSERT OR UPDATE OF status, starts_at, record ON public.patrimonial_event_editions
  FOR EACH ROW WHEN (new.status='ACTIVE')
  EXECUTE FUNCTION public.patrimonial_event_promote_waitlist();

-- 7. Staff "resend the link now" requests from the Hub.
CREATE TABLE IF NOT EXISTS public.patrimonial_event_manual_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES public.patrimonial_contact_event_registrations(id) ON DELETE CASCADE,
  requested_by uuid NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','SENDING','FAILED','SENT','EXPIRED','CANCELLED')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  lease_token uuid NULL, lease_until timestamptz NULL,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz NULL, provider_message_id text NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patrimonial_event_manual_sent_consistent CHECK ((status='SENT') = (sent_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS patrimonial_event_manual_reminders_registration
  ON public.patrimonial_event_manual_reminders(registration_id, requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS patrimonial_event_manual_one_open
  ON public.patrimonial_event_manual_reminders(registration_id)
  WHERE status IN ('PENDING','SENDING','FAILED');
ALTER TABLE public.patrimonial_event_manual_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.patrimonial_event_manual_reminders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.patrimonial_event_manual_reminders TO service_role;

CREATE OR REPLACE FUNCTION public.patrimonial_event_manual_reminder_claim()
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $fn$
DECLARE chosen record; token uuid;
BEGIN
  -- A link requested hours ago is no longer what staff asked for.
  UPDATE public.patrimonial_event_manual_reminders
     SET status='EXPIRED',lease_token=NULL,lease_until=NULL,updated_at=now()
   WHERE status IN ('PENDING','FAILED') AND requested_at<now()-interval '2 hours';
  SELECT m.id, m.registration_id, c.email, c.full_name, e.starts_at,
         e.record->>'meetingUrl' AS meeting_url INTO chosen
    FROM public.patrimonial_event_manual_reminders m
    JOIN public.patrimonial_contact_event_registrations r ON r.id=m.registration_id
    JOIN public.patrimonial_contacts c ON c.id=r.contact_id
    JOIN public.patrimonial_event_editions e ON e.edition_key=r.edition_ref
   WHERE (m.status IN ('PENDING','FAILED') OR (m.status='SENDING' AND m.lease_until<now()))
     AND m.attempt_count<6 AND m.next_attempt_at<=now()
     AND r.registration_status='CONFIRMED'
     AND e.status='ACTIVE' AND coalesce(e.ends_at,e.starts_at+interval '1 hour')>now()
     AND e.record->>'linkStatus'='READY'
     AND e.record->>'meetingUrl' ~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}(:443)?([/?][^[:space:]<>]*)?$'
     AND c.email IS NOT NULL AND c.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
   ORDER BY m.requested_at, m.id
   LIMIT 1 FOR UPDATE OF m SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  token:=gen_random_uuid();
  UPDATE public.patrimonial_event_manual_reminders
     SET status='SENDING',attempt_count=attempt_count+1,lease_token=token,
         lease_until=now()+interval '2 minutes',updated_at=now()
   WHERE id=chosen.id;
  RETURN jsonb_build_object('id',chosen.id,'registrationId',chosen.registration_id,
    'recipient',chosen.email,'firstName',split_part(chosen.full_name,' ',1),
    'leaseToken',token,'eventStartsAt',chosen.starts_at,'joinUrl',chosen.meeting_url);
END $fn$;

CREATE OR REPLACE FUNCTION public.patrimonial_event_manual_reminder_finish(
  p_id uuid, p_lease_token uuid, p_success boolean, p_provider_message_id text DEFAULT NULL)
 RETURNS boolean LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $fn$
BEGIN
  UPDATE public.patrimonial_event_manual_reminders
     SET status=CASE WHEN p_success THEN 'SENT' ELSE 'FAILED' END,
         sent_at=CASE WHEN p_success THEN clock_timestamp() ELSE NULL END,
         next_attempt_at=CASE WHEN p_success THEN next_attempt_at
           ELSE now()+make_interval(secs=>least(900,30*(2^least(attempt_count,5))::integer)) END,
         provider_message_id=CASE WHEN p_success THEN left(p_provider_message_id,200) ELSE provider_message_id END,
         lease_until=NULL,lease_token=NULL,updated_at=now()
   WHERE id=p_id AND status='SENDING' AND lease_token=p_lease_token;
  RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.patrimonial_event_manual_reminder_claim() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.patrimonial_event_manual_reminder_finish(uuid,uuid,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.patrimonial_event_manual_reminder_claim() TO service_role;
GRANT EXECUTE ON FUNCTION public.patrimonial_event_manual_reminder_finish(uuid,uuid,boolean,text) TO service_role;
