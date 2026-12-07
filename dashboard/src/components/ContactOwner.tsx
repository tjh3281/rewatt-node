import { useEffect, useState, type MouseEvent } from 'react';
import { useElminaIncidents, useStore, type ContactLog } from '../data/store';
import { KIND_META, isActive, ownerOf, phaseOf, precinctById, type Incident } from '../data/elmina';
import { clock, duration } from '../lib/format';
import { Drawer, Icon, Pill } from './ui';

type Who = 'owner' | 'alternate';
type CallState = { who: Who; phase: 'ringing' | 'connected'; since: number } | null;

const RING_MS = 3_000;

/** Pre-written message for the alert (editable before sending). */
function template(i: Incident | undefined, unit: string, precinct: string): string {
  const where = `your home (${unit}, ${precinct})`;
  const at = i ? ` at ${clock(i.start)}` : '';
  switch (i?.kind) {
    case 'fire':
      return `Elmina Management: the fire alarm went off at ${where}${at}. Our team is on the way. Please call us back or reply to let us know you are safe.`;
    case 'gas':
      return `Elmina Management: the smoke / gas sensor at ${where} read above normal${at}. Please check the kitchen and let us know if you need help.`;
    case 'intruder':
      return `Elmina Management: the intruder alarm went off at ${where}${at}. Our guards are checking the unit. Please call us back as soon as you can.`;
    case 'no_face':
      return `Elmina Management: someone with their face hidden was seen at ${where}${at}. Please check your ReWatt app and let us know if you recognise them.`;
    case 'offline':
      return `Elmina Management: the ReWatt node at ${where} stopped reporting${at}. Please check that the phone is plugged in and on Wi-Fi.`;
    default:
      return `Elmina Management: hello, this is the management office about ${where}. Please call us back when you can.`;
  }
}

/**
 * Contact owner: the unit's homeowner (and a second contact) with Call and Message, the alert it is
 * about, and every call / message already made for this unit. Opened from any alert, the alarm
 * banner, the precinct card on the map, or a home tile.
 */
export function ContactOwnerPanel() {
  const { contactFor, openContact } = useStore();
  if (!contactFor) return null;
  // Keyed per unit so the call and the message start fresh for each home.
  return <Panel key={`${contactFor.unit}|${contactFor.incidentId ?? ''}`} onClose={() => openContact(null)} {...contactFor} />;
}

function Panel({ unit, precinctId, incidentId, onClose }: { unit: string; precinctId: string; incidentId?: string; onClose: () => void }) {
  const { now, contacts, logContact, acknowledge } = useStore();
  const all = useElminaIncidents();
  const precinct = precinctById(precinctId)!;
  const owner = ownerOf(unit);
  // The alert this is about: the one given, else what is going on in this unit right now.
  const incident = all.find((i) => i.id === incidentId) ?? all.find((i) => i.unit === unit && isActive(i, now));
  const [call, setCall] = useState<CallState>(null);
  const [message, setMessage] = useState(() => template(incident, unit, precinct.name));
  const [sentAt, setSentAt] = useState<number | null>(null);
  const log = contacts.filter((c) => c.unit === unit).slice(0, 6);

  // Ringing → connected after a few seconds.
  useEffect(() => {
    if (call?.phase !== 'ringing') return;
    const id = window.setTimeout(() => setCall({ ...call, phase: 'connected', since: Date.now() }), RING_MS);
    return () => window.clearTimeout(id);
  }, [call]);

  const startCall = (who: Who) => setCall({ who, phase: 'ringing', since: Date.now() });
  const endCall = () => {
    if (!call) return;
    const answered = call.phase === 'connected';
    logContact({ unit, incidentId: incident?.id, who: call.who, how: 'call', reached: answered, lengthMs: answered ? Date.now() - call.since : undefined });
    setCall(null);
  };
  const send = () => {
    logContact({ unit, incidentId: incident?.id, who: 'owner', how: 'message', reached: true });
    setSentAt(Date.now());
  };
  const close = () => {
    if (call) endCall();
    onClose();
  };

  const person = (who: Who) => (who === 'owner' ? { name: owner.name, phone: owner.phone } : owner.alternate);
  const meta = incident ? KIND_META[incident.kind] : undefined;
  const live = incident ? isActive(incident, now) : false;

  return (
    <Drawer onClose={close} label={`Contact owner of ${unit}`}>
      <div className="drawer-head">
        <div style={{ flex: 1 }}>
          <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
            {phaseOf(unit)?.name ?? precinct.name} · {precinct.type}
          </div>
          <h2>
            Unit {unit} <span style={{ fontWeight: 600, color: 'var(--muted)', fontSize: 18 }}>Contact owner</span>
          </h2>
          {incident && meta && (
            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
              <Pill tone={meta.tone} icon={meta.icon} dot={live && meta.tone !== 'neutral'}>
                {meta.label}
              </Pill>
              <Pill tone="neutral" icon="schedule">
                {live ? `${duration(now - incident.start)} ago · still going` : `${clock(incident.start)} · ended`}
              </Pill>
            </div>
          )}
        </div>
        <button className="icon-btn" onClick={close} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>

      {/* Call in progress */}
      {call && (
        <div className={`call-card ${call.phase}`}>
          <span className="call-avatar">{initials(person(call.who).name)}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{person(call.who).name}</b>
            <div className="num" style={{ fontSize: 13, opacity: 0.85 }}>
              {call.phase === 'ringing' ? `Calling ${person(call.who).phone}…` : `Connected · ${duration(now - call.since)}`}
            </div>
          </div>
          <button className="btn small danger" onClick={endCall}>
            <Icon name="call_end" />
            End
          </button>
        </div>
      )}

      {/* Owner */}
      <section className="contact-card">
        <span className="call-avatar big">{initials(owner.name)}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Homeowner
          </div>
          <b style={{ fontSize: 17 }}>{owner.name}</b>
          <div className="num muted" style={{ fontSize: 13 }}>
            {owner.phone}
          </div>
        </div>
        <button className="btn primary" onClick={() => startCall('owner')} disabled={!!call}>
          <Icon name="call" />
          Call
        </button>
      </section>

      {/* Message */}
      <section className="contact-card column">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="sms" />
          <b style={{ flex: 1 }}>Message {owner.name.split(' ')[0]}</b>
          {sentAt && (
            <Pill tone="good" icon="done_all">
              Delivered {clock(sentAt)}
            </Pill>
          )}
        </div>
        <textarea
          className="contact-text"
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setSentAt(null);
          }}
          rows={4}
          aria-label="Message to the homeowner"
        />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn small" onClick={() => setMessage(template(incident, unit, precinct.name))}>
            Reset
          </button>
          <button className="btn small primary" onClick={send} disabled={!message.trim() || !!sentAt}>
            <Icon name="send" />
            {sentAt ? 'Sent' : 'Send message'}
          </button>
        </div>
      </section>

      {/* Second contact */}
      <section className="contact-card">
        <span className="call-avatar">{initials(owner.alternate.name)}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            Second contact · {owner.alternate.relation}
          </div>
          <b>{owner.alternate.name}</b>
          <div className="num muted" style={{ fontSize: 13 }}>
            {owner.alternate.phone}
          </div>
        </div>
        <button className="btn small" onClick={() => startCall('alternate')} disabled={!!call}>
          <Icon name="call" />
          Call
        </button>
      </section>

      {incident && !incident.ackAt && incident.kind !== 'offline' && (
        <button className="btn" onClick={() => acknowledge(incident.id)}>
          <Icon name="done" />
          Acknowledge alert
        </button>
      )}

      {/* What has been done for this unit */}
      <div>
        <div className="nav-label" style={{ padding: '4px 2px' }}>
          Contact history
        </div>
        <div className="list">
          {!log.length && <div className="muted" style={{ fontSize: 13, padding: '6px 2px' }}>No calls or messages yet.</div>}
          {log.map((c) => (
            <div className="row" key={c.at}>
              <span className={`status-icon tone-${c.reached ? 'good' : 'warn'}`}>
                <Icon name={c.how === 'call' ? (c.reached ? 'call' : 'phone_missed') : 'sms'} />
              </span>
              <div className="grow">
                <div className="title">{logLine(c, owner)}</div>
                <div className="sub">{clock(c.at, true)}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Drawer>
  );
}

function logLine(c: ContactLog, owner: ReturnType<typeof ownerOf>): string {
  const name = c.who === 'owner' ? owner.name : `${owner.alternate.name} (${owner.alternate.relation.toLowerCase()})`;
  if (c.how === 'message') return `Message sent to ${name}`;
  return c.reached ? `Called ${name} · ${duration(c.lengthMs ?? 0)}` : `Called ${name} · no answer`;
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** Small "Contact owner" button for rows, banners and cards. */
export function ContactButton({
  unit,
  precinctId,
  incidentId,
  variant = 'small',
}: {
  unit: string;
  precinctId: string;
  incidentId?: string;
  variant?: 'small' | 'icon' | 'banner';
}) {
  const { openContact, contacts } = useStore();
  const done = contacts.some((c) => c.unit === unit && (!incidentId || c.incidentId === incidentId));
  const open = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openContact({ unit, precinctId, incidentId });
  };
  if (variant === 'icon')
    return (
      <button className={`icon-btn contact-icon ${done ? 'done' : ''}`} onClick={open} aria-label={`Contact owner of ${unit}`} title={done ? 'Owner contacted · contact again' : 'Contact owner'}>
        <Icon name={done ? 'phone_forwarded' : 'call'} />
      </button>
    );
  return (
    <button className={`btn small ${variant === 'banner' ? 'contact-banner-btn' : ''}`} onClick={open}>
      <Icon name="call" />
      {done ? 'Contact again' : 'Contact owner'}
    </button>
  );
}
