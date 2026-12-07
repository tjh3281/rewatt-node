import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { facultyLive, type FacultyLive } from './metrics';
import { episodeKey, type Overrides } from './sim';
import type { Episode, FacultyDef, Settings } from './types';
import { demoIncident, incidents, type Incident } from './elmina';

export const DEFAULT_SETTINGS: Settings = {
  graceMin: 10,
  radarClearSec: 30,
  nodeOfflineMin: 5,
  precoolLeadMin: 15,
  confidenceFloor: 0.35,
  tariff: 0.509,
};

/** Thresholds that live in the ReWatt app itself (shown read-only). */
export const APP_RULES = {
  autoOffEmptySec: 3,
  autoOffCountdownSec: 3,
  lightsOnEv: 2,
  fireVoc: 130,
  fireNox: 5,
  cautionVoc: 120,
  cautionNox: 3,
  fireHits: 2,
};

/**
 * Who is signed in: the campus facility admin (public space), a home owner (private space), or the
 * residence management of the City of Elmina (fire and security of every home, no camera media).
 */
export type AccountId = 'campus' | 'home' | 'elmina';

export const ACCOUNTS: Record<AccountId, { name: string; place: string; initials: string; start: string; logo?: string }> = {
  campus: { name: 'Facility Admin', place: 'Universiti Malaya', initials: 'FA', start: '/', logo: '/um-crest.png' },
  home: { name: 'Home Owner', place: 'My Home', initials: 'HO', start: '/home' },
  elmina: { name: 'Elmina Management', place: 'City of Elmina · Sime Darby Property', initials: 'EM', start: '/elmina', logo: '/sdp-logo.png' },
};

/** The account every visit opens as. */
export const DEFAULT_ACCOUNT: AccountId = 'campus';

interface Store {
  account: AccountId;
  setAccount: (a: AccountId) => void;
  /** Elmina: alerts management has acknowledged (id → when). */
  acks: Record<string, number>;
  acknowledge: (id: string) => void;
  /** Elmina: owner calls and messages, newest first (per unit, tied to the alert when there is one). */
  contacts: ContactLog[];
  logContact: (c: Omit<ContactLog, 'at'>) => void;
  /** Elmina: the Contact owner panel, open for this unit. */
  contactFor: { unit: string; precinctId: string; incidentId?: string } | null;
  openContact: (c: { unit: string; precinctId: string; incidentId?: string } | null) => void;
  /** Elmina: alerts raised with the demo shortcut. */
  injected: Incident[];
  inject: (kind: 'fire' | 'intruder') => void;
  now: number;
  settings: Settings;
  setSettings: (s: Settings) => void;
  overrides: Overrides;
  switchOff: (facId: string, ep: Episode) => void;
  alarm: AlarmState | null;
  setAlarm: (a: AlarmState | null) => void;
}

export interface ContactLog {
  at: number;
  unit: string;
  incidentId?: string;
  who: 'owner' | 'alternate';
  how: 'call' | 'message';
  /** Call answered / message delivered; false = no answer. */
  reached: boolean;
  /** Call length (ms). */
  lengthMs?: number;
}

export interface AlarmState {
  kind: 'fire' | 'intruder';
  roomCode: string;
  facultyName: string;
  startedAt: number;
  detail: string;
}

const Ctx = createContext<Store | null>(null);

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private window: settings just don't persist */
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(() => Date.now());
  const [settings, setSettingsState] = useState<Settings>(() => load('rw.settings', DEFAULT_SETTINGS));
  const [overrides, setOverrides] = useState<Overrides>(() => load<Overrides>('rw.overrides', {}));
  const [alarm, setAlarm] = useState<AlarmState | null>(null);
  // Every visit opens as the Universiti Malaya facility admin; switching accounts lasts until the page is reloaded.
  const [account, setAccount] = useState<AccountId>(DEFAULT_ACCOUNT);
  const [acks, setAcks] = useState<Record<string, number>>(() => load<Record<string, number>>('rw.elmina.acks', {}));
  const acknowledge = useCallback((id: string) => {
    setAcks((prev) => {
      const next = { ...prev, [id]: Date.now() };
      save('rw.elmina.acks', next);
      return next;
    });
  }, []);
  const [contacts, setContacts] = useState<ContactLog[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('rw.elmina.contacts') || '[]') as ContactLog[];
    } catch {
      return [];
    }
  });
  const logContact = useCallback((c: Omit<ContactLog, 'at'>) => {
    setContacts((prev) => {
      const next = [{ ...c, at: Date.now() }, ...prev].slice(0, 200);
      save('rw.elmina.contacts', next);
      return next;
    });
  }, []);
  const [contactFor, openContact] = useState<Store['contactFor']>(null);
  // Demo alerts are kept for the session only (a reload starts clean).
  const [injected, setInjected] = useState<Incident[]>([]);
  const inject = useCallback((kind: 'fire' | 'intruder') => setInjected((prev) => [demoIncident(kind, Date.now()), ...prev]), []);

  // Ticks on each new wall-clock second.
  useEffect(() => {
    let timer: number;
    const tick = () => {
      setNow(Date.now());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => window.clearTimeout(timer);
  }, []);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    save('rw.settings', s);
  }, []);

  const switchOff = useCallback((facId: string, ep: Episode) => {
    setOverrides((prev) => {
      const next = { ...prev, [episodeKey(facId, ep)]: Date.now() };
      save('rw.overrides', next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ account, setAccount, acks, acknowledge, contacts, logContact, contactFor, openContact, injected, inject, now, settings, setSettings, overrides, switchOff, alarm, setAlarm }),
    [account, setAccount, acks, acknowledge, contacts, logContact, contactFor, injected, inject, now, settings, setSettings, overrides, switchOff, alarm],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/** Elmina alerts (demo ones first), with management's acknowledgements applied; newest first. */
export function useElminaIncidents(): Incident[] {
  const { now, acks, injected } = useStore();
  const minute = Math.floor(now / 60_000);
  // The seeded history only changes once a minute; demo alerts and acks apply straight away.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const base = useMemo(() => incidents(now), [minute]);
  return useMemo(
    () =>
      [...injected.filter((i) => i.start <= now), ...base]
        .map((i) => (acks[i.id] ? { ...i, ackAt: acks[i.id] } : i))
        .sort((a, b) => b.start - a.start),
    [base, injected, acks, now],
  );
}

/** Live view of a faculty, recomputed every second. */
export function useFacultyLive(fac: FacultyDef): FacultyLive {
  const { now, settings, overrides } = useStore();
  return useMemo(() => facultyLive(fac, now, settings, overrides), [fac, now, settings, overrides]);
}
