import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { APP_RULES, useElminaIncidents, useStore } from '../data/store';
import {
  ACK_WINDOW,
  ELMINA,
  KIND_META,
  PRECINCTS,
  TOTAL_HOMES,
  homesLive,
  isActive,
  phaseOf,
  placeOf,
  precinctById,
  precinctLevel,
  type HomeLive,
  type Incident,
  type IncidentKind,
  type Precinct,
  type PrecinctLevel,
} from '../data/elmina';
import { ago, clock, dateTime, duration, num, pct } from '../lib/format';
import { ElminaMap, type PrecinctPin } from '../components/ElminaMap';
import { ContactButton } from '../components/ContactOwner';
import { Card, Empty, Icon, Kpi, Meter, PageHead, Pill, Seg, type Tone } from '../components/ui';
import { GAS_META, gasLevel, useParamState } from './shared';

const H = 3_600_000;
const DAY = 24 * H;

const LEVEL_META: Record<PrecinctLevel, { label: string; tone: Tone; icon: string }> = {
  alarm: { label: 'Alarm now', tone: 'danger', icon: 'notifications_active' },
  caution: { label: 'Caution', tone: 'warn', icon: 'warning' },
  clear: { label: 'All clear', tone: 'good', icon: 'check_circle' },
};

/** Everything the Elmina pages share: alerts, what is going on now, and every home's live state. */
function useElmina() {
  const { now } = useStore();
  const all = useElminaIncidents();
  const active = all.filter((i) => isActive(i, now));
  const minute = Math.floor(now / 60_000);
  const activeKey = active.map((a) => a.id).join('|');
  const homes = useMemo(
    () => Object.fromEntries(PRECINCTS.map((p) => [p.id, homesLive(p, now, active)])) as Record<string, HomeLive[]>,
    // Homes drift once a minute; an alert starting or ending updates them straight away.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minute, activeKey],
  );
  const allHomes = Object.values(homes).flat();
  const unacked = all.filter((i) => !i.ackAt && i.start > now - ACK_WINDOW && i.kind !== 'offline');
  return { now, all, active, homes, allHomes, unacked };
}

const alarmKinds: IncidentKind[] = ['fire', 'intruder'];

// ── Shared pieces ───────────────────────────────────────────────────────────

/** Red bar across the top while a fire or intruder alarm is ringing in any home. */
function AlarmBanner({ active }: { active: Incident[] }) {
  const { now, acknowledge } = useStore();
  const ringing = active.filter((a) => alarmKinds.includes(a.kind));
  if (!ringing.length) return null;
  return (
    <div className="elmina-banner" role="alert">
      {ringing.slice(0, 3).map((a) => {
        return (
          <div className="elmina-banner-row" key={a.id}>
            <Icon name={KIND_META[a.kind].icon} fill size={26} />
            <div className="grow">
              <b>{KIND_META[a.kind].label.toUpperCase()}</b> · {placeOf(a.unit)} · Unit {a.unit}
              <div className="sub">
                Started {clock(a.start, true)} · ringing {duration(now - a.start)}
                {a.kind === 'fire' && a.voc != null ? ` · VOC ${a.voc} · NOx ${a.nox}` : ''}
              </div>
            </div>
            <ContactButton unit={a.unit} precinctId={a.precinctId} incidentId={a.id} variant="banner" />
            {a.ackAt ? (
              <span className="elmina-acked">
                <Icon name="check_circle" fill /> Acknowledged {clock(a.ackAt)}
              </span>
            ) : (
              <button className="btn small" onClick={() => acknowledge(a.id)}>
                <Icon name="done" />
                Acknowledge
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function AckCell({ incident }: { incident: Incident }) {
  const { acknowledge, now } = useStore();
  if (incident.kind === 'offline') return <span className="muted">—</span>;
  if (incident.ackAt)
    return (
      <Pill tone="good" icon="check_circle">
        {clock(incident.ackAt)}
      </Pill>
    );
  if (incident.start < now - ACK_WINDOW) return <span className="muted">—</span>;
  return (
    <button className="btn small primary" onClick={() => acknowledge(incident.id)}>
      Acknowledge
    </button>
  );
}

function statusText(i: Incident, now: number): string {
  if (isActive(i, now)) return i.kind === 'offline' ? `Offline ${duration(now - i.start)}` : i.kind === 'gas' ? `Caution for ${duration(now - i.start)}` : `Ringing ${duration(now - i.start)}`;
  if (i.kind === 'offline') return `Back online after ${duration(i.end - i.start)}`;
  if (i.kind === 'gas') return `Normal after ${duration(i.end - i.start)}`;
  if (i.kind === 'no_face') return `Recorded ${duration(i.end - i.start)} · owner notified`;
  return `Dismissed by owner after ${duration(i.end - i.start)}`;
}

function detailText(i: Incident): string {
  switch (i.kind) {
    case 'fire':
      return `VOC ${i.voc} · NOx ${i.nox} · siren and torch`;
    case 'gas':
      return `VOC ${i.voc} · NOx ${i.nox} · no siren`;
    case 'intruder':
      return 'Unknown or masked face · siren and torch';
    case 'no_face':
      return 'Person seen, face hidden · voice warning';
    case 'offline':
      return 'No readings from the home node';
  }
}

/** One alert as a list row: what, where, when, and the management action. */
function AlertRow({ incident, compact }: { incident: Incident; compact?: boolean }) {
  const { now } = useStore();
  const meta = KIND_META[incident.kind];
  const live = isActive(incident, now);
  return (
    <div className={`row ${live && meta.tone === 'danger' ? 'elmina-row-live' : ''}`}>
      <span className={`status-icon tone-${meta.tone}`}>
        <Icon name={meta.icon} fill />
      </span>
      <div className="grow">
        <div className="title">
          {meta.label} · {placeOf(incident.unit)} · {incident.unit}
          {live && meta.tone !== 'neutral' && (
            <span style={{ marginLeft: 6 }}>
              <Pill tone={meta.tone} dot>
                Now
              </Pill>
            </span>
          )}
        </div>
        <div className="sub">
          {whenText(incident.start, now)} · {detailText(incident)}
          {meta.group === 'security' && <PrivateTag />}
        </div>
      </div>
      <ContactButton unit={incident.unit} precinctId={incident.precinctId} incidentId={incident.id} variant={live && meta.tone === 'danger' && !compact ? 'small' : 'icon'} />
      <AckCell incident={incident} />
    </div>
  );
}

function PrivateTag() {
  return (
    <span className="private-tag" title="Photos and video stay on the homeowner's phone">
      <Icon name="lock" size={13} /> Media private
    </span>
  );
}

/** What management can and cannot see. */
function PrivacyCard() {
  return (
    <Card title="Privacy by design" subtitle="Camera media never leaves the home: management gets the alert, not the footage">
      <div className="grid cols-2" style={{ gap: 12 }}>
        <div className="well">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 800 }}>
            <span className="status-icon tone-good">
              <Icon name="visibility" />
            </span>
            Management sees
          </div>
          <ul className="privacy-list">
            <li>When and where: precinct and unit</li>
            <li>The kind of alert: fire, smoke / gas caution, intruder, face hidden</li>
            <li>Gas readings (VOC / NOx) behind a fire alert</li>
            <li>Whether the alarm is ringing or was dismissed</li>
            <li>Which homes are armed and online</li>
          </ul>
        </div>
        <div className="well">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 800 }}>
            <span className="status-icon tone-danger">
              <Icon name="lock" />
            </span>
            Stays with the homeowner
          </div>
          <ul className="privacy-list">
            <li>Photos and video clips from the ReWatt node</li>
            <li>The live camera view</li>
            <li>Faces, face-match results and registered family members</li>
            <li>Anything recorded inside the home</li>
          </ul>
        </div>
      </div>
    </Card>
  );
}

/** "12m ago" today; a date and time once it is more than a day old. */
const whenText = (t: number, now: number) => (now - t < DAY ? ago(now - t) : dateTime(t));

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function counts(list: Incident[], since: number) {
  const recent = list.filter((i) => i.start >= since);
  const of = (k: IncidentKind) => recent.filter((i) => i.kind === k).length;
  return { fire: of('fire'), gas: of('gas'), intruder: of('intruder'), noFace: of('no_face'), offline: of('offline'), total: recent.length };
}

// ── Overview ────────────────────────────────────────────────────────────────

export function ElminaOverview() {
  const { now, all, active, homes, allHomes, unacked } = useElmina();
  const [selected, setSelected] = useState<string | null>(null);
  const week = counts(all, now - 7 * DAY);
  const online = allHomes.filter((h) => h.online).length;
  const armed = allHomes.filter((h) => h.armed && h.online).length;
  const ringing = active.filter((a) => alarmKinds.includes(a.kind));

  const pins: PrecinctPin[] = PRECINCTS.map((p) => {
    const here = active.filter((a) => a.precinctId === p.id);
    return {
      id: p.id,
      label: p.name,
      position: p.position,
      side: p.side,
      homes: p.homes,
      level: precinctLevel(p, active),
      fires: here.filter((a) => a.kind === 'fire').length,
      intruders: here.filter((a) => a.kind === 'intruder').length,
      cautions: here.filter((a) => a.kind === 'gas' || a.kind === 'no_face').length,
    };
  });
  const pick = precinctById(selected);

  return (
    <>
      <PageHead
        logo="/elmina-emblem.png"
        title={ELMINA.name}
        subtitle={`Residence safety · ${PRECINCTS.length} precincts · ${num(TOTAL_HOMES)} homes protected by ReWatt · ${ELMINA.developer}`}
      />
      <AlarmBanner active={active} />

      <ElminaMap
        pins={pins}
        selected={selected}
        onSelect={setSelected}
        detail={pick && <PrecinctDetail precinct={pick} homes={homes[pick.id]} all={all} active={active} onClose={() => setSelected(null)} />}
        overlay={
          <div className="map-card">
            <div className="top">
              <b style={{ whiteSpace: 'nowrap' }}>Homes online</b>
              <Pill tone={ringing.length ? 'danger' : 'good'} dot>
                {ringing.length ? plural(ringing.length, 'alarm') : 'Live'}
              </Pill>
              <span className="figure">
                {online}
                <small> / {TOTAL_HOMES}</small>
              </span>
            </div>
            <div className="bar">
              <div style={{ width: `${Math.max(2, (armed / TOTAL_HOMES) * 100)}%` }} />
            </div>
            <div className="bottom">
              <Pill tone="neutral">{pct(armed / TOTAL_HOMES, 0)}</Pill>
              <span>{armed} homes armed now</span>
              <span style={{ marginLeft: 'auto', color: unacked.length ? 'var(--danger)' : undefined, fontWeight: unacked.length ? 700 : 400 }}>
                {unacked.length} to acknowledge
              </span>
            </div>
          </div>
        }
      />

      <div className="kpis">
        <Kpi
          label="Alarms ringing now"
          icon="notifications_active"
          tone={ringing.length ? 'danger' : 'good'}
          value={ringing.length}
          sub={ringing.length ? ringing.map((r) => `${KIND_META[r.kind].short} ${r.unit}`).join(' · ') : 'No fire or intruder alarm'}
        />
        <Kpi label="To acknowledge" icon="pending_actions" tone={unacked.length ? 'warn' : 'good'} value={unacked.length} sub="New alerts waiting for management" />
        <Kpi label="Fire alarms" icon="local_fire_department" tone="danger" value={week.fire} sub={`${week.gas} smoke / gas cautions · 7 days`} />
        <Kpi label="Intruder alarms" icon="gpp_maybe" tone="danger" value={week.intruder} sub={`${week.noFace} face-hidden events · 7 days`} />
      </div>

      <div className="grid cols-2">
        <Card
          title="Latest safety alerts"
          subtitle="Newest first · fire and security from every home"
          right={
            <Link to="/elmina/alerts" className="btn small">
              View all
            </Link>
          }
        >
          <div className="list">
            {all.slice(0, 8).map((i) => (
              <AlertRow key={i.id} incident={i} />
            ))}
          </div>
        </Card>
        <Card title="Precincts" subtitle="Status now and alerts in the last 24 hours">
          <div className="list">
            {PRECINCTS.map((p) => {
              const level = precinctLevel(p, active);
              const day = counts(
                all.filter((i) => i.precinctId === p.id),
                now - DAY,
              );
              const ph = homes[p.id];
              return (
                <Link to={`/elmina/precincts?p=${p.id}`} className="row clickable-row" key={p.id}>
                  <span className={`status-icon tone-${LEVEL_META[level].tone}`}>
                    <Icon name={LEVEL_META[level].icon} fill />
                  </span>
                  <div className="grow">
                    <div className="title">{p.name}</div>
                    <div className="sub">
                      {p.homes} homes · {ph.filter((h) => h.armed && h.online).length} armed · {plural(day.fire + day.intruder, 'alarm')}, {plural(day.gas + day.noFace, 'caution')} today
                    </div>
                  </div>
                  <Pill tone={LEVEL_META[level].tone}>{LEVEL_META[level].label}</Pill>
                </Link>
              );
            })}
          </div>
        </Card>
      </div>

      <PrivacyCard />
    </>
  );
}

/** The tapped precinct, over the map. */
function PrecinctDetail({ precinct, homes, all, active, onClose }: { precinct: Precinct; homes: HomeLive[]; all: Incident[]; active: Incident[]; onClose: () => void }) {
  const { now } = useStore();
  const level = precinctLevel(precinct, active);
  const here = all.filter((i) => i.precinctId === precinct.id);
  const armed = homes.filter((h) => h.armed && h.online).length;
  const online = homes.filter((h) => h.online).length;
  const maxVoc = Math.max(...homes.filter((h) => h.online).map((h) => h.voc));
  const latest = here[0];
  return (
    <div className="fac-detail" role="dialog" aria-label={precinct.name}>
      <div className="fac-detail-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <h3>{precinct.name}</h3>
            <Pill tone={LEVEL_META[level].tone} dot={level !== 'clear'}>
              {LEVEL_META[level].label}
            </Pill>
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            {precinct.type} · {precinct.phasesText}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
          <span className="muted">Homes armed now</span>
          <b>
            {armed} / {precinct.homes}
          </b>
        </div>
        <Meter value={armed / precinct.homes} color="var(--ink)" />
      </div>
      <div className="kv">
        <div>
          <small>Homes online</small>
          <b>
            {online}/{precinct.homes}
          </b>
        </div>
        <div>
          <small>Highest VOC</small>
          <b style={{ color: GAS_META[gasLevel(maxVoc, 1)].color }}>{maxVoc}</b>
        </div>
        <div>
          <small>Alerts · 7 days</small>
          <b>{here.filter((i) => i.kind !== 'offline').length}</b>
        </div>
        <div>
          <small>Latest</small>
          <b style={{ fontSize: 14 }}>{latest ? whenText(latest.start, now) : '—'}</b>
          <div className="muted" style={{ fontSize: 11 }}>
            {latest ? `${KIND_META[latest.kind].short} · ${latest.unit}` : ''}
          </div>
        </div>
      </div>
      {active.filter((a) => a.precinctId === precinct.id).map((a) => (
        <div key={a.id} className="well" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 10 }}>
          <span className={`status-icon tone-${KIND_META[a.kind].tone}`}>
            <Icon name={KIND_META[a.kind].icon} fill />
          </span>
          <div style={{ flex: 1, fontSize: 13 }}>
            <b>{KIND_META[a.kind].label}</b> · {a.unit}
            <div className="muted" style={{ fontSize: 12 }}>
              {statusText(a, now)}
            </div>
          </div>
          <ContactButton unit={a.unit} precinctId={a.precinctId} incidentId={a.id} variant={KIND_META[a.kind].tone === 'danger' ? 'small' : 'icon'} />
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link to={`/elmina/precincts?p=${precinct.id}`} className="btn primary small" style={{ flex: 1 }}>
          <Icon name="holiday_village" />
          Open {precinct.name}
        </Link>
        <Link to={`/elmina/alerts?p=${precinct.id}`} className="btn small">
          Alerts
        </Link>
      </div>
    </div>
  );
}

// ── Live alerts ─────────────────────────────────────────────────────────────

type Filter = 'all' | 'fire' | 'security' | 'system';

export function ElminaAlerts() {
  const { now, all, active, unacked } = useElmina();
  const [filter, setFilter] = useState<Filter>('all');
  const [precinct, setPrecinct] = useParamState('p');
  const list = all.filter((i) => (filter === 'all' || KIND_META[i.kind].group === filter) && (!precinct || i.precinctId === precinct));
  const groupCount = (g: Filter) => all.filter((i) => (g === 'all' || KIND_META[i.kind].group === g) && (!precinct || i.precinctId === precinct)).length;
  return (
    <>
      <PageHead title="Live alerts" subtitle="Every fire and security alert from the homes of Elmina · last 7 days · updates live" />
      <AlarmBanner active={active} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Seg<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'all', label: 'All', count: groupCount('all') },
            { id: 'fire', label: 'Fire', count: groupCount('fire') },
            { id: 'security', label: 'Security', count: groupCount('security') },
            { id: 'system', label: 'Node', count: groupCount('system') },
          ]}
        />
        <PrecinctPicker value={precinct} onChange={setPrecinct} />
        <span className="spacer" style={{ flex: 1 }} />
        {unacked.length > 0 && <Pill tone="warn" icon="pending_actions">{`${unacked.length} to acknowledge`}</Pill>}
      </div>
      <Card>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Alert</th>
                <th>Precinct · Unit</th>
                <th className="hide-sm">Details</th>
                <th className="hide-sm">Status</th>
                <th>Management</th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => {
                const meta = KIND_META[i.kind];
                const live = isActive(i, now);
                return (
                  <tr key={i.id} className={live && meta.tone === 'danger' ? 'elmina-tr-live' : ''}>
                    <td className="num">
                      {dateTime(i.start)}
                      <div className="muted" style={{ fontSize: 11 }}>
                        {ago(now - i.start)}
                      </div>
                    </td>
                    <td>
                      <Pill tone={meta.tone} icon={meta.icon}>
                        {meta.label}
                      </Pill>
                    </td>
                    <td>
                      <b>{precinctById(i.precinctId)!.name}</b>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Unit {i.unit} · {phaseOf(i.unit)?.name}
                      </div>
                    </td>
                    <td className="muted hide-sm">
                      {detailText(i)}
                      {meta.group === 'security' && (
                        <div>
                          <PrivateTag />
                        </div>
                      )}
                    </td>
                    <td className="hide-sm">
                      {live && meta.tone !== 'neutral' ? (
                        <Pill tone={meta.tone} dot>
                          {statusText(i, now)}
                        </Pill>
                      ) : (
                        <span className="muted">{statusText(i, now)}</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <ContactButton unit={i.unit} precinctId={i.precinctId} incidentId={i.id} variant="icon" />
                        <AckCell incident={i} />
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!list.length && (
                <tr>
                  <td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                    No alerts match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function PrecinctPicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  return (
    <label className="select-wrap">
      <Icon name="holiday_village" className="faint" />
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Precinct">
        <option value="">All precincts</option>
        {PRECINCTS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}

// ── Fire ────────────────────────────────────────────────────────────────────

export function ElminaFire() {
  const { now, all, active, homes, allHomes } = useElmina();
  const onlineHomes = allHomes.filter((h) => h.online);
  const levels = onlineHomes.map((h) => gasLevel(h.voc, h.nox));
  const worst = levels.includes('danger') ? 'danger' : levels.includes('caution') ? 'caution' : 'safe';
  const fireLog = all.filter((i) => KIND_META[i.kind].group === 'fire');
  const week = counts(all, now - 7 * DAY);
  const top = Math.max(...onlineHomes.map((h) => h.voc));
  return (
    <>
      <PageHead title="Fire safety" subtitle="Every home's ReWatt node reads smoke and gas (SGP41 VOC / NOx) all the time, armed or not" />
      <AlarmBanner active={active.filter((a) => a.kind === 'fire')} />
      <div className="kpis">
        <Kpi label="Fire status now" icon={GAS_META[worst].icon} tone={GAS_META[worst].tone} value={GAS_META[worst].label} sub={`${levels.filter((l) => l !== 'safe').length} homes above normal`} />
        <Kpi label="Highest VOC now" icon="air" tone="neutral" value={top} sub={`Alarm at ≥ ${APP_RULES.fireVoc} (or NOx ≥ ${APP_RULES.fireNox})`} />
        <Kpi label="Fire alarms" icon="local_fire_department" tone="danger" value={week.fire} sub="Last 7 days" />
        <Kpi label="Smoke / gas cautions" icon="warning" tone="warn" value={week.gas} sub="Last 7 days · no siren" />
      </div>
      <div className="grid cols-2">
        <Card title="Air by precinct" subtitle="Highest reading among each precinct's homes right now">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Precinct</th>
                  <th className="right">Homes</th>
                  <th className="right">VOC</th>
                  <th className="right">NOx</th>
                  <th>Level</th>
                </tr>
              </thead>
              <tbody>
                {PRECINCTS.map((p) => {
                  const on = homes[p.id].filter((h) => h.online);
                  const voc = Math.max(...on.map((h) => h.voc));
                  const nox = Math.max(...on.map((h) => h.nox));
                  const lv = gasLevel(voc, nox);
                  return (
                    <tr key={p.id}>
                      <td>
                        <b>{p.name}</b>
                      </td>
                      <td className="right num">
                        {on.length}/{p.homes}
                      </td>
                      <td className="right num">{voc}</td>
                      <td className="right num">{nox}</td>
                      <td>
                        <Pill tone={GAS_META[lv].tone} icon={GAS_META[lv].icon}>
                          {lv === 'safe' ? 'Normal' : GAS_META[lv].label}
                        </Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Fire and smoke alerts" subtitle="Siren, torch and a full-screen alert in the home · management alerted at once">
          <div className="list">
            {fireLog.slice(0, 10).map((i) => (
              <AlertRow key={i.id} incident={i} />
            ))}
            {!fireLog.length && <Empty icon="local_fire_department" title="No fire alerts in 7 days" />}
          </div>
        </Card>
      </div>
      <Card title="How a fire alert works" subtitle="The same rule as the ReWatt app">
        <div className="fac-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {[
            { icon: 'air', tone: 'neutral' as Tone, title: 'Always watching', text: 'The node reads VOC and NOx every second, whether the home is armed or not.' },
            { icon: 'warning', tone: 'warn' as Tone, title: 'Caution', text: 'Raised gas readings (cooking smoke, solvents): shown here, no siren.' },
            { icon: 'local_fire_department', tone: 'danger' as Tone, title: 'Fire alarm', text: `VOC ≥ ${APP_RULES.fireVoc} or NOx ≥ ${APP_RULES.fireNox} on ${APP_RULES.fireHits} readings in a row: siren, torch strobe, full-screen alert.` },
            { icon: 'apartment', tone: 'good' as Tone, title: 'Management alerted', text: 'The alert reaches this dashboard at the same moment; the home sees "Property management has been alerted".' },
          ].map((r) => (
            <div className="well" key={r.title} style={{ display: 'flex', gap: 10 }}>
              <span className={`status-icon tone-${r.tone}`}>
                <Icon name={r.icon} />
              </span>
              <div>
                <b>{r.title}</b>
                <div className="muted" style={{ fontSize: 12 }}>
                  {r.text}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

// ── Security ────────────────────────────────────────────────────────────────

export function ElminaSecurity() {
  const { now, all, active, homes, allHomes } = useElmina();
  const sec = all.filter((i) => KIND_META[i.kind].group === 'security');
  const week = counts(all, now - 7 * DAY);
  const armed = allHomes.filter((h) => h.armed && h.online).length;
  const offline = allHomes.filter((h) => !h.online).length;
  return (
    <>
      <PageHead title="Security" subtitle="Intruder alerts from armed homes · the face check runs on each home's phone, no footage is shared" />
      <AlarmBanner active={active.filter((a) => a.kind === 'intruder')} />
      <div className="kpis">
        <Kpi label="Homes armed now" icon="shield" tone="ink" value={`${armed}/${TOTAL_HOMES}`} sub={pct(armed / TOTAL_HOMES, 0) + ' of Elmina homes'} />
        <Kpi label="Intruder alarms" icon="gpp_maybe" tone="danger" value={week.intruder} sub="Unknown or masked face · 7 days" />
        <Kpi label="Face hidden" icon="person_alert" tone="warn" value={week.noFace} sub="Person seen, face not shown · 7 days" />
        <Kpi label="Nodes offline" icon="wifi_off" tone={offline ? 'warn' : 'good'} value={offline} sub={offline ? 'Check with the homeowner' : 'Every home reporting'} />
      </div>
      <div className="grid cols-2">
        <Card title="Security alerts" subtitle="Last 7 days · details only, the photos and video stay with the homeowner">
          <div className="list">
            {sec.slice(0, 12).map((i) => (
              <AlertRow key={i.id} incident={i} />
            ))}
          </div>
        </Card>
        <Card title="Armed homes by precinct" subtitle="Right now">
          <div className="list">
            {PRECINCTS.map((p) => {
              const ph = homes[p.id];
              const a = ph.filter((h) => h.armed && h.online).length;
              return (
                <div className="row" key={p.id}>
                  <div className="grow">
                    <div className="title" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{p.name}</span>
                      <span className="num">
                        {a}/{p.homes}
                      </span>
                    </div>
                    <Meter value={a / p.homes} color="var(--ink)" />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
      <PrivacyCard />
    </>
  );
}

// ── Precincts (homes) ───────────────────────────────────────────────────────

export function ElminaPrecincts() {
  const { now, all, active, homes } = useElmina();
  const { openContact } = useStore();
  const [param, setParam] = useParamState('p');
  const precinct = precinctById(param) ?? PRECINCTS[0];
  const list = homes[precinct.id];
  const level = precinctLevel(precinct, active);
  const recent = all.filter((i) => i.precinctId === precinct.id).slice(0, 8);
  return (
    <>
      <PageHead title="Homes & Contacts" subtitle="Every ReWatt home by precinct and phase, status right now · tap a home to call or message its owner" />
      <AlarmBanner active={active.filter((a) => a.precinctId === precinct.id)} />
      <div style={{ overflowX: 'auto' }}>
        <Seg<string>
          value={precinct.id}
          onChange={(id) => setParam(id)}
          options={PRECINCTS.map((p) => ({ id: p.id, label: p.name.replace('Elmina ', ''), count: active.filter((a) => a.precinctId === p.id && a.kind !== 'offline').length || undefined }))}
        />
      </div>
      <div className="grid cols-main">
        <Card
          title={precinct.name}
          subtitle={`${precinct.type} · ${precinct.phasesText} · ${precinct.homes} homes with ReWatt`}
          right={
            <Pill tone={LEVEL_META[level].tone} icon={LEVEL_META[level].icon}>
              {LEVEL_META[level].label}
            </Pill>
          }
        >
          {precinct.phases.map((ph) => {
            const inPhase = list.filter((h) => h.phase === ph.name);
            const alarms = inPhase.filter((h) => homeState(h) === 'alarm').length;
            return (
              <div className="phase-block" key={ph.code}>
                <div className="phase-head">
                  <b>{ph.name}</b>
                  <span className="muted">
                    {plural(inPhase.length, 'home')} · {inPhase.filter((h) => h.armed && h.online).length} armed
                    {ph.note ? ` · ${ph.note}` : ''}
                  </span>
                  {alarms > 0 && (
                    <Pill tone="danger" dot>
                      {plural(alarms, 'alarm')}
                    </Pill>
                  )}
                </div>
                <div className="home-grid">
                  {inPhase.map((h) => {
                    const state = homeState(h);
                    return (
                      // Tap a home to reach its owner (straight away when it is in alarm).
                      <button
                        key={h.unit}
                        className={`home-tile hs-${state}`}
                        title={`Unit ${h.unit} · ${HOME_STATE[state].label}${h.online ? ` · VOC ${h.voc}` : ''} · tap to contact the owner`}
                        onClick={() => openContact({ unit: h.unit, precinctId: precinct.id, incidentId: h.active?.id })}
                      >
                        <span className="unit">{h.unit}</span>
                        <Icon name={state === 'alarm' ? 'call' : HOME_STATE[state].icon} fill size={16} />
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="legend" style={{ marginTop: 12 }}>
            {(Object.keys(HOME_STATE) as HomeState[]).map((s) => (
              <span key={s}>
                <i className={`hs-${s}`} />
                {HOME_STATE[s].label}
              </span>
            ))}
          </div>
        </Card>
        <Card title="Recent alerts here" subtitle="Last 7 days">
          <div className="list">
            {recent.map((i) => (
              <AlertRow key={i.id} incident={i} compact />
            ))}
            {!recent.length && <Empty icon="verified_user" title="No alerts in 7 days" />}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            Updated {clock(now, true)}
          </div>
        </Card>
      </div>
    </>
  );
}

type HomeState = 'alarm' | 'caution' | 'armed' | 'home' | 'offline';

const HOME_STATE: Record<HomeState, { label: string; icon: string }> = {
  alarm: { label: 'Alarm', icon: 'notifications_active' },
  caution: { label: 'Caution', icon: 'warning' },
  armed: { label: 'Armed', icon: 'shield' },
  home: { label: 'Disarmed', icon: 'home' },
  offline: { label: 'Offline', icon: 'wifi_off' },
};

function homeState(h: HomeLive): HomeState {
  if (!h.online) return 'offline';
  if (h.active && (h.active.kind === 'fire' || h.active.kind === 'intruder')) return 'alarm';
  if ((h.active && h.active.kind !== 'offline') || gasLevel(h.voc, h.nox) !== 'safe') return 'caution';
  return h.armed ? 'armed' : 'home';
}
