'use client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { eventSessionSnapshot, eventSession, eventDateLabels, type EventSession } from '@/content/patrimonial-event-session';

const initialSession = eventSessionSnapshot(null);
const Session = createContext(initialSession);
const EventDate = createContext(eventDateLabels(eventSession));
/** Labels of the edition in force ("9 dicembre", "21:00"), or "Prossima data in arrivo". */
export function useEventDate() { return useContext(EventDate); }
export function EventSessionProvider({ children, session = eventSession }: { children: ReactNode; session?: EventSession }) {
  const [snapshot, setSnapshot] = useState(() => eventSessionSnapshot(null, session));
  useEffect(() => {
    const update = () => setSnapshot(eventSessionSnapshot(Date.now(), session));
    const frame = requestAnimationFrame(update);
    const timer = setInterval(update, 1000);
    return () => { cancelAnimationFrame(frame); clearInterval(timer); };
  }, [session]);
  const date = useMemo(() => eventDateLabels(session), [session]);
  return <EventDate.Provider value={date}><Session.Provider value={snapshot}>{children}</Session.Provider></EventDate.Provider>;
}
type SessionName = 'eventLabel' | 'seatsTotal' | 'seatsTaken' | 'seatsLeft' | 'cd.d' | 'cd.h' | 'cd.m' | 'cd.s';
export function EventSessionValue({ name }: { name: SessionName }) {
  const snapshot = useContext(Session);
  const value = name.startsWith('cd.') ? snapshot.cd[name.slice(3) as keyof typeof snapshot.cd] : snapshot[name as Exclude<SessionName, `cd.${string}`>];
  return <span data-bind={name} data-demo={snapshot.demo}>{value}</span>;
}
