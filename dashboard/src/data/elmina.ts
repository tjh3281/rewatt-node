import { H, M, hash, rng } from './sim';

/**
 * City Management: the residence-safety view of a city's homes. Demo data only:
 * every home, reading and alert here is simulated, seeded so it stays the same between reloads.
 *
 * Privacy: management sees WHEN, WHERE (precinct and unit) and WHAT kind of alert. Photos, video
 * clips, faces and face-match results stay on the homeowner's phone and never appear here.
 */

/** A phase (or named neighbourhood) of a precinct; its code starts every unit number, e.g. V3-008. */
export interface Phase {
  name: string;
  code: string;
  /** Homes in this phase with a ReWatt node. */
  homes: number;
  note?: string;
}

export interface Precinct {
  id: string;
  name: string;
  type: string;
  /** Short line for the phases, e.g. "Phases 1–5". */
  phasesText: string;
  phases: Phase[];
  /** Homes with a ReWatt node (all phases). */
  homes: number;
  /** Gated and guarded: a guard house at the entrance. */
  gated?: boolean;
  /** Map position (OpenStreetMap) and preferred label side. */
  position: [number, number];
  side: 'left' | 'right' | 'below' | 'above';
}

/** The city shown on the management pages (a general name, not a real developer's township). */
export const ELMINA = { name: 'Harmony City', short: 'Harmony City', management: 'City Management' };

const numbered = (name: string, code: string, homes: number[], words = false): Phase[] =>
  homes.map((h, i) => ({ name: `${name} ${words ? WORDS[i] : i + 1}`, code: `${code}${i + 1}`, homes: h }));
const WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

/**
 * The completed residential precincts of the city (homes handed over and lived in). Home counts are the homes with a ReWatt node, not the size of each phase.
 */
export const PRECINCTS: Precinct[] = (
  [
    {
      id: 'valley',
      name: 'Valley Heights',
      type: 'Double-storey link homes',
      phasesText: 'Phases 1–5',
      phases: numbered('Valley Heights', 'V', [12, 10, 11, 9, 8]),
      position: [3.1704, 101.5033],
      side: 'left',
    },
    {
      id: 'green',
      name: 'Green Park',
      type: 'Double-storey link and superlink homes',
      phasesText: 'Phases 1–7 (One to Seven)',
      phases: numbered('Green Park', 'G', [9, 8, 8, 10, 9, 7, 6], true).map((p, i) => (i === 6 ? { ...p, note: 'Keys handed over in 2025' } : p)),
      position: [3.2075, 101.4975],
      side: 'right',
    },
    {
      id: 'ilham',
      name: 'Hillside Residence',
      type: 'Gated and guarded freehold strata terrace and twin homes',
      phasesText: 'Phases 1–3 · North and East',
      phases: numbered('Hillside Residence', 'HR', [14, 12, 10]),
      gated: true,
      position: [3.1872, 101.5262],
      side: 'right',
    },
    {
      id: 'gardens',
      name: 'The Gardens',
      type: 'Established landed homes, east side',
      phasesText: 'Rosewood · Tamarind · Kenanga · Ridgeview · Cove',
      phases: [
        { name: 'Rosewood', code: 'RS', homes: 8 },
        { name: 'Tamarind', code: 'TN', homes: 6 },
        { name: 'Kenanga', code: 'KN', homes: 7 },
        { name: 'Ridgeview', code: 'RG', homes: 5 },
        { name: 'Cove', code: 'CV', homes: 6 },
      ],
      position: [3.1912, 101.5182],
      side: 'left',
    },
  ] as Omit<Precinct, 'homes'>[]
).map((p) => ({ ...p, homes: p.phases.reduce((s, ph) => s + ph.homes, 0) }));

export const ELMINA_CENTER: [number, number] = [3.188, 101.511];
/** Where the big city name sits on the map (open ground between the precincts). */
export const ELMINA_LABEL_AT: [number, number] = [3.1835, 101.5055];

export const precinctById = (id: string | null | undefined) => PRECINCTS.find((p) => p.id === id);
export const TOTAL_HOMES = PRECINCTS.reduce((s, p) => s + p.homes, 0);

export const unitCode = (ph: Phase, n: number) => `${ph.code}-${String(n).padStart(3, '0')}`;

/** Every ReWatt home: unit, precinct and phase. */
export const UNITS = PRECINCTS.flatMap((p) => p.phases.flatMap((ph) => Array.from({ length: ph.homes }, (_, i) => ({ unit: unitCode(ph, i + 1), precinct: p, phase: ph }))));
const UNIT_INDEX = new Map(UNITS.map((u) => [u.unit, u]));
/** The phase a unit belongs to (for "Valley Heights 3", "Rosewood", …). */
export const phaseOf = (unit: string) => UNIT_INDEX.get(unit)?.phase;
/** Where a unit is, for alert lines: its phase, e.g. "Valley Heights 3", "Hillside Residence 2" or "Rosewood". */
export const placeOf = (unit: string) => UNIT_INDEX.get(unit)?.phase.name ?? '';

/**
 * fire: SGP41 fire alarm (siren + torch) · gas: caution band, no siren · intruder: unknown or masked
 * face, siren · no_face: person seen, face hidden · offline: the home's node stopped reporting.
 */
export type IncidentKind = 'fire' | 'gas' | 'intruder' | 'no_face' | 'offline';

export interface Incident {
  id: string;
  kind: IncidentKind;
  precinctId: string;
  unit: string;
  start: number;
  /** Alarm dismissed by the homeowner / reading back to normal / node back online. */
  end: number;
  voc?: number;
  nox?: number;
  /** Management acknowledged it (seeded for older alerts; tapped for recent ones). */
  ackAt?: number;
  /** Raised from the demo shortcut (F / I on the city pages). */
  injected?: boolean;
}

export const KIND_META: Record<IncidentKind, { label: string; short: string; icon: string; tone: 'danger' | 'warn' | 'neutral'; group: 'fire' | 'security' | 'system' }> = {
  fire: { label: 'Fire alarm', short: 'Fire', icon: 'local_fire_department', tone: 'danger', group: 'fire' },
  gas: { label: 'Smoke / gas caution', short: 'Caution', icon: 'air', tone: 'warn', group: 'fire' },
  intruder: { label: 'Intruder alarm', short: 'Intruder', icon: 'gpp_maybe', tone: 'danger', group: 'security' },
  no_face: { label: 'Person, face hidden', short: 'Face hidden', icon: 'person_alert', tone: 'warn', group: 'security' },
  offline: { label: 'Node offline', short: 'Offline', icon: 'wifi_off', tone: 'neutral', group: 'system' },
};

const SLOT = 3 * H;
const HISTORY = 7 * 24 * H;
/** Alerts newer than this wait for management to acknowledge them; older ones were acknowledged. */
export const ACK_WINDOW = 2 * H;

function makeIncident(seed: string, kind: IncidentKind, start: number, r: () => number): Incident {
  // Any home can raise an alert, so bigger precincts see more of them.
  let home = UNITS[Math.floor(r() * UNITS.length)];
  // Guards at the gate: half the intruders who would pick a gated precinct never get in.
  if ((kind === 'intruder' || kind === 'no_face') && home.precinct.gated && r() < 0.5) {
    const outside = UNITS.filter((u) => !u.precinct.gated);
    home = outside[Math.floor(r() * outside.length)];
  }
  const p = home.precinct;
  const unit = home.unit;
  const length =
    kind === 'fire' ? (2 + r() * 8) * M : kind === 'gas' ? (6 + r() * 25) * M : kind === 'intruder' ? (1 + r() * 4) * M : kind === 'no_face' ? (0.5 + r() * 2) * M : (12 + r() * 90) * M;
  const inc: Incident = { id: `${seed}`, kind, precinctId: p.id, unit, start, end: start + length };
  if (kind === 'fire') {
    inc.voc = 130 + Math.floor(r() * 160);
    inc.nox = 3 + Math.floor(r() * 6);
  } else if (kind === 'gas') {
    inc.voc = 120 + Math.floor(r() * 10);
    inc.nox = 1 + Math.floor(r() * 3);
  }
  // Management usually acknowledges within a few minutes.
  inc.ackAt = start + (0.5 + r() * 6) * M;
  return inc;
}

/** Nights (22:00–07:00 MYT) are when intruder alerts happen; cooking hours bring gas cautions. */
function hourMYT(t: number) {
  return (((t + 8 * H) % (24 * H)) + 24 * H) % (24 * H) / H;
}

/**
 * Every alert of the last 7 days up to [now], newest first. Each 3-hour slot always has one alert
 * (so there is always something recent), plus a few random extras.
 */
export function incidents(now: number): Incident[] {
  const out: Incident[] = [];
  const first = Math.floor((now - HISTORY) / SLOT) * SLOT;
  for (let slot = first; slot <= now; slot += SLOT) {
    const r = rng(`elmina|${slot}`);
    const night = (() => {
      const h = hourMYT(slot);
      return h >= 21 || h < 6;
    })();
    const cooking = (() => {
      const h = hourMYT(slot);
      return (h >= 9 && h < 12) || (h >= 15 && h < 21);
    })();
    const roll = r();
    const kind: IncidentKind = night
      ? roll < 0.45 ? 'no_face' : roll < 0.75 ? 'intruder' : roll < 0.9 ? 'offline' : 'gas'
      : cooking
        ? roll < 0.55 ? 'gas' : roll < 0.7 ? 'fire' : roll < 0.85 ? 'no_face' : 'offline'
        : roll < 0.4 ? 'no_face' : roll < 0.65 ? 'offline' : roll < 0.85 ? 'gas' : 'intruder';
    const start = slot + r() * (SLOT - 20 * M);
    if (start <= now) out.push(makeIncident(`e${slot}a`, kind, start, r));
    // A second alert in some slots.
    if (r() < 0.35) {
      const start2 = slot + r() * (SLOT - 10 * M);
      const k2: IncidentKind = r() < 0.5 ? 'no_face' : r() < 0.6 ? 'gas' : 'offline';
      if (start2 <= now) out.push(makeIncident(`e${slot}b`, k2, start2, r));
    }
  }
  return out
    .filter((i) => i.start >= now - HISTORY)
    .map((i) => (i.start > now - ACK_WINDOW ? { ...i, ackAt: undefined } : i))
    .sort((a, b) => b.start - a.start);
}

/** Still ringing / still in caution / still offline at [now]. */
export const isActive = (i: Incident, now: number) => i.start <= now && now < i.end;

/** One home's live state, seeded per unit with a slow drift. */
export interface HomeLive {
  unit: string;
  precinctId: string;
  /** Phase name, e.g. "Valley Heights 3" or "Rosewood". */
  phase: string;
  online: boolean;
  armed: boolean;
  voc: number;
  nox: number;
  /** Alert going on in this home right now, if any. */
  active?: Incident;
}

export function homesLive(p: Precinct, now: number, active: Incident[]): HomeLive[] {
  const night = (() => {
    const h = hourMYT(now);
    return h >= 22 || h < 7;
  })();
  const minute = Math.floor(now / M);
  return UNITS.filter((u) => u.precinct.id === p.id).map(({ unit, phase }) => {
    const r = rng(`home|${unit}`);
    // Normal indoor air sits around VOC 100 or lower; keep the everyday drift well under caution (120).
    const base = 18 + Math.floor(r() * 62);
    const drift = Math.round(12 * Math.sin(minute / 7 + (hash(unit) % 100)));
    const onAlert = active.find((a) => a.unit === unit);
    // A node that is reporting an alert is online; an offline alert means it is not.
    const online = onAlert ? onAlert.kind !== 'offline' : r() > 0.03;
    // Away families arm in the day too; nearly everyone arms at night. The face check only runs
    // when the home is armed, so a home with an intruder / face-hidden alert is armed.
    const security = onAlert?.kind === 'intruder' || onAlert?.kind === 'no_face';
    const armed = security || (night ? r() < 0.86 : r() < 0.34);
    return {
      unit,
      precinctId: p.id,
      phase: phase.name,
      online,
      armed,
      voc: onAlert?.voc ?? Math.max(5, base + drift),
      nox: onAlert?.nox ?? (r() < 0.9 ? 1 : 2),
      active: onAlert,
    };
  });
}

/** Precinct status for the map pin: an alarm beats a caution beats all clear. */
export type PrecinctLevel = 'alarm' | 'caution' | 'clear';

export function precinctLevel(p: Precinct, active: Incident[]): PrecinctLevel {
  const here = active.filter((a) => a.precinctId === p.id);
  if (here.some((a) => a.kind === 'fire' || a.kind === 'intruder')) return 'alarm';
  if (here.some((a) => a.kind === 'gas' || a.kind === 'no_face')) return 'caution';
  return 'clear';
}

/** The registered homeowner of a unit (from the residents' directory), with a second contact. */
export interface Owner {
  name: string;
  phone: string;
  /** Family member or neighbour to call when the owner does not answer. */
  alternate: { name: string; relation: string; phone: string };
}

const GIVEN = ['Aisyah', 'Farid', 'Mei Ling', 'Rajesh', 'Nurul', 'Kelvin', 'Hafiz', 'Priya', 'Siti', 'Daniel', 'Wei Jie', 'Azlan', 'Kavitha', 'Jason', 'Liyana', 'Arjun', 'Hui Min', 'Iskandar'];
const FAMILY = ['Rahman', 'Tan', 'Lim', 'Kumar', 'Ismail', 'Wong', 'Hassan', 'Nair', 'Abdullah', 'Lee', 'Chong', 'Yusof', 'Pillai', 'Ng', 'Ahmad', 'Raj', 'Teo', 'Zainal'];
const RELATION = ['Spouse', 'Son', 'Daughter', 'Brother', 'Sister', 'Neighbour'];

function phoneNo(r: () => number): string {
  const d = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join('');
  return `+60 1${Math.floor(r() * 9) + 1}-${d(3)} ${d(4)}`;
}

export function ownerOf(unit: string): Owner {
  const r = rng(`owner|${unit}`);
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
  const family = pick(FAMILY);
  const name = `${pick(GIVEN)} ${family}`;
  const phone = phoneNo(r);
  const relation = pick(RELATION);
  const alt = relation === 'Neighbour' ? `${pick(GIVEN)} ${pick(FAMILY)}` : `${pick(GIVEN)} ${family}`;
  return { name, phone, alternate: { name: alt, relation, phone: phoneNo(r) } };
}

/** A demo alert raised now (F = fire, I = intruder), in a home of Valley Heights 3. */
export function demoIncident(kind: 'fire' | 'intruder', now: number): Incident {
  const p = PRECINCTS[0];
  return {
    id: `demo-${kind}-${now}`,
    kind,
    precinctId: p.id,
    unit: unitCode(p.phases[2], 6),
    start: now,
    end: now + 10 * M,
    voc: kind === 'fire' ? 214 : undefined,
    nox: kind === 'fire' ? 7 : undefined,
    injected: true,
  };
}
