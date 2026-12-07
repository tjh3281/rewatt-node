import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ACCOUNTS, useElminaIncidents, useFacultyLive, useStore, type AccountId } from '../data/store';
import { ACK_WINDOW, ELMINA, PRECINCTS, TOTAL_HOMES, isActive } from '../data/elmina';
import { ContactOwnerPanel } from './ContactOwner';
import { CAMPUS, FACULTIES, HOME, facultyById } from '../data/um';
import type { FacultyDef, Rollout } from '../data/types';
import { clock, dateLong, duration } from '../lib/format';
import { Icon, Pill, type Tone } from './ui';

export const ROLLOUT: Record<Rollout, { label: string; tone: Tone }> = {
  live: { label: 'Live', tone: 'good' },
  onboarding: { label: 'Onboarding', tone: 'plan' },
  baseline: { label: 'Baseline only', tone: 'neutral' },
};

/** The home account always works on the home; otherwise the faculty in the URL, or the last one opened (Law by default). */
export function useCurrentFaculty(): FacultyDef {
  const { pathname } = useLocation();
  const { account } = useStore();
  const inUrl = facultyById(pathname.split('/')[1]);
  const found = account === 'home' ? HOME : inUrl?.id === HOME.id ? undefined : inUrl;
  useEffect(() => {
    if (found && found.id !== HOME.id) {
      try {
        localStorage.setItem('rw.fac', found.id);
      } catch {
        /* ignore */
      }
    }
  }, [found]);
  if (found) return found;
  let last = 'law';
  try {
    last = localStorage.getItem('rw.fac') || 'law';
  } catch {
    /* ignore */
  }
  return facultyById(last) ?? FACULTIES[0];
}

function navItems(fac: FacultyDef, ghosts: number) {
  const base = `/${fac.id}`;
  if (fac.id === HOME.id) {
    return [
      { to: base, icon: 'home', label: 'Overview', end: true },
      { to: `${base}/cameras`, icon: 'videocam', label: 'Cameras' },
      { to: `${base}/ghost-rooms`, icon: 'running_with_errors', label: 'Ghost Rooms', badge: ghosts },
      { to: `${base}/rooms`, icon: 'meeting_room', label: 'Rooms' },
      { to: `${base}/safety`, icon: 'shield', label: 'Fire & Security' },
      { to: `${base}/nodes`, icon: 'sensors', label: 'Sensor Nodes' },
    ];
  }
  return [
    { to: base, icon: 'dashboard', label: 'Command Center', end: true },
    { to: `${base}/ghost-rooms`, icon: 'running_with_errors', label: 'Ghost Rooms', badge: ghosts },
    { to: `${base}/rooms`, icon: 'meeting_room', label: 'Rooms' },
    { to: `${base}/occupancy`, icon: 'groups', label: 'Occupancy' },
    { to: `${base}/safety`, icon: 'shield', label: 'Fire & Security' },
    { to: `${base}/nodes`, icon: 'sensors', label: 'Sensor Nodes' },
    { to: `${base}/reports`, icon: 'analytics', label: 'Reports' },
  ];
}

/** Elmina Management: fire and security of the residences only. */
function elminaNavItems(unacked: number, ringing: number) {
  return [
    { to: '/elmina', icon: 'dashboard', label: 'Overview', end: true, badge: ringing },
    { to: '/elmina/alerts', icon: 'notifications_active', label: 'Live Alerts', badge: unacked },
    { to: '/elmina/fire', icon: 'local_fire_department', label: 'Fire Safety' },
    { to: '/elmina/security', icon: 'shield', label: 'Security' },
    { to: '/elmina/precincts', icon: 'contact_phone', label: 'Homes & Contacts' },
  ];
}

/** Alerts still waiting for management, and alarms ringing now (Elmina). */
function useElminaBadges() {
  const { now } = useStore();
  const all = useElminaIncidents();
  const unacked = all.filter((i) => !i.ackAt && i.start > now - ACK_WINDOW && i.kind !== 'offline').length;
  const ringing = all.filter((i) => isActive(i, now) && (i.kind === 'fire' || i.kind === 'intruder')).length;
  return { unacked, ringing };
}

/** Elmina demo shortcut: F raises a fire alarm, I an intruder alarm, in a home of Elmina Valley. */
function useElminaDemoKeys(enabled: boolean) {
  const { inject } = useStore();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /input|select|textarea/i.test(target.tagName)) return;
      if (e.key === 'f' || e.key === 'F') inject('fire');
      if (e.key === 'i' || e.key === 'I') inject('intruder');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, inject]);
}

/** Account picture: the logo when the account has one, else its initials. */
export function AccountAvatar({ id, size }: { id: AccountId; size?: number }) {
  const a = ACCOUNTS[id];
  const style = size ? { width: size, height: size, fontSize: Math.round(size / 3) } : undefined;
  return a.logo ? (
    <span className="avatar logo" style={style}>
      <img src={a.logo} alt="" />
    </span>
  ) : (
    <span className={`avatar ${id}`} style={style}>
      {a.initials}
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { account } = useStore();
  const fac = useCurrentFaculty();
  const live = useFacultyLive(fac);
  const ghosts = live.ghosts.length;
  const home = account === 'home';
  const elmina = account === 'elmina';
  const badges = useElminaBadges();
  const items = elmina ? elminaNavItems(badges.unacked, badges.ringing) : navItems(fac, ghosts);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useElminaDemoKeys(elmina);

  // Each account sees only its own space: the home is private, the campus pages are the admin's,
  // and Elmina Management sees only its residences' safety pages.
  useEffect(() => {
    if (elmina) {
      if (!pathname.startsWith('/elmina')) navigate('/elmina', { replace: true });
      return;
    }
    if (pathname.startsWith('/elmina')) navigate(ACCOUNTS[account].start, { replace: true });
    else if (home && !pathname.startsWith('/home') && pathname !== '/settings') navigate('/home', { replace: true });
    else if (!home && pathname.startsWith('/home')) navigate('/', { replace: true });
  }, [account, home, elmina, pathname, navigate]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link to={ACCOUNTS[account].start} className="brand">
          <img src="/logo.png" alt="" />
          <span>
            <b>ReWatt</b>
            <small>{elmina ? 'Residence safety · Elmina' : home ? 'Smart home' : `Energy intelligence · ${CAMPUS.short}`}</small>
          </span>
        </Link>
        {!home && !elmina && (
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Icon name="school" />
            UM Campus
          </NavLink>
        )}
        <div className="nav-label">{elmina ? ELMINA.name : fac.short}</div>
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Icon name={it.icon} />
            {it.label}
            {!!it.badge && (
              <span className="badge">
                <Pill tone="danger">{it.badge}</Pill>
              </span>
            )}
          </NavLink>
        ))}
        {elmina ? (
          <div className="sidebar-partner">
            <img src="/sdp-logo.png" alt="" />
            <span>
              Managed by
              <b>{ELMINA.developer}</b>
            </span>
          </div>
        ) : (
          <>
            <div className="nav-label">General</div>
            <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Icon name="settings" />
              Settings
            </NavLink>
          </>
        )}
      </aside>

      <div className="main">
        <Topbar fac={fac} />
        <main className="content">{children}</main>
      </div>
      {elmina ? <ElminaBottomNav unacked={badges.unacked} /> : <BottomNav fac={fac} ghosts={ghosts} />}
      {elmina && <ContactOwnerPanel />}
      <AlarmOverlay />
    </div>
  );
}

function Topbar({ fac }: { fac: FacultyDef }) {
  const { now, account } = useStore();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const menuRef = useRef<HTMLDivElement>(null);
  const onCampus = location.pathname === '/';

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  /** Same page in another faculty (e.g. /law/rooms → /fsktm/rooms). */
  const switchTo = (id: string) => {
    setOpen(false);
    const parts = location.pathname.split('/').filter(Boolean);
    const sub = facultyById(parts[0]) ? parts.slice(1).join('/') : '';
    navigate(`/${id}${sub ? `/${sub}` : ''}`);
  };

  return (
    <header className="topbar">
      <Link to={ACCOUNTS[account].start} className="mobile-brand" aria-label="ReWatt home">
        <img src="/logo.png" alt="" />
      </Link>
      {account === 'elmina' ? (
        // The Overview's own heading already reads "City of Elmina", so the chip only shows on the other pages.
        location.pathname.replace(/\/$/, '') !== '/elmina' && (
        <span className="chip-btn" style={{ cursor: 'default' }}>
          <img className="chip-logo" src="/elmina-emblem.png" alt="" />
          <span>
            {ELMINA.name}
            <span className="muted hide-sm" style={{ fontWeight: 500 }}>
              {` · ${PRECINCTS.length} precincts · ${TOTAL_HOMES} homes`}
            </span>
          </span>
        </span>
        )
      ) : account === 'home' ? (
        <span className="chip-btn" style={{ cursor: 'default' }}>
          <Icon name="home" />
          <span>
            {HOME.name}
            <span className="muted hide-sm" style={{ fontWeight: 500 }}>
              {` · ${HOME.rooms.length} rooms`}
            </span>
          </span>
        </span>
      ) : (
        <div className="menu-wrap" ref={menuRef}>
          <button className="chip-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
            <img className="chip-logo" src="/um-crest.png" alt="" />
            <span>
              {onCampus ? CAMPUS.name : fac.name}
              <span className="muted hide-sm" style={{ fontWeight: 500 }}>
                {onCampus ? ` · ${FACULTIES.length} faculties` : ` · ${CAMPUS.short}`}
              </span>
            </span>
            <Icon name="expand_more" />
          </button>
          {open && (
            <div className="menu" role="menu">
              <button role="menuitem" onClick={() => (setOpen(false), navigate('/'))}>
                <img className="menu-logo" src="/um-crest.png" alt="" />
                <span style={{ flex: 1 }}>
                  <b>{CAMPUS.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Campus overview · all faculties
                  </div>
                </span>
              </button>
              <div className="sep" />
              {FACULTIES.map((f) => (
                <button key={f.id} role="menuitem" onClick={() => switchTo(f.id)}>
                  <Icon name="apartment" className="faint" />
                  <span style={{ flex: 1, fontWeight: f.id === fac.id && !onCampus ? 800 : 500 }}>{f.name}</span>
                  <Pill tone={ROLLOUT[f.rollout].tone}>{ROLLOUT[f.rollout].label}</Pill>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <span className="spacer" />
      <span className="hide-sm muted num" style={{ fontSize: 13 }} title="Malaysia time">
        {dateLong(now)} · <b style={{ color: 'var(--ink)' }}>{clock(now, true)}</b>
      </span>
      <AccountMenu />
    </header>
  );
}

/** The signed-in account (top right): tap it, then "Switch account" to move between the campus and the home. */
function AccountMenu() {
  const { account, setAccount } = useStore();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const me = ACCOUNTS[account];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setSwitching(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const choose = (id: AccountId) => {
    setOpen(false);
    setSwitching(false);
    if (id === account) return;
    setAccount(id);
    navigate(ACCOUNTS[id].start);
  };

  return (
    <div className="menu-wrap" ref={ref}>
      <button className="account-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label={`${me.name} account`}>
        <AccountAvatar id={account} />
        <span className="hide-sm">{me.name}</span>
        <Icon name="expand_more" />
      </button>
      {open && (
        <div className="menu account-menu" role="menu">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px' }}>
            <AccountAvatar id={account} size={36} />
            <span>
              <b>{me.name}</b>
              <div className="muted" style={{ fontSize: 12 }}>
                {me.place}
              </div>
            </span>
          </div>
          <div className="sep" />
          {!switching ? (
            <button role="menuitem" onClick={() => setSwitching(true)}>
              <Icon name="switch_account" />
              Switch account
            </button>
          ) : (
            <>
              <div className="nav-label" style={{ padding: '6px 10px 4px' }}>
                Switch to
              </div>
              {(Object.keys(ACCOUNTS) as AccountId[]).map((id) => (
                <button key={id} role="menuitem" onClick={() => choose(id)}>
                  <AccountAvatar id={id} />
                  <span style={{ flex: 1 }}>
                    <b>{ACCOUNTS[id].name}</b>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {ACCOUNTS[id].place}
                    </div>
                  </span>
                  {id === account && <Icon name="check" className="faint" />}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Phone width: the app's floating pill menu. */
function BottomNav({ fac, ghosts }: { fac: FacultyDef; ghosts: number }) {
  const [more, setMore] = useState(false);
  const base = `/${fac.id}`;
  const link = (to: string, icon: string, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')} onClick={() => setMore(false)}>
      <Icon name={icon} />
      {label}
    </NavLink>
  );
  const home = fac.id === HOME.id;
  const moreLinks = home
    ? [
        [`${base}/ghost-rooms`, 'running_with_errors', ghosts ? `Ghost Rooms · ${ghosts}` : 'Ghost Rooms'],
        [`${base}/nodes`, 'sensors', 'Sensor Nodes'],
        ['/settings', 'settings', 'Settings'],
      ]
    : [
        ['/', 'school', 'UM Campus'],
        [`${base}/occupancy`, 'groups', 'Occupancy'],
        [`${base}/nodes`, 'sensors', 'Sensor Nodes'],
        [`${base}/reports`, 'analytics', 'Reports'],
        ['/settings', 'settings', 'Settings'],
      ];
  return (
    <>
      {more && (
        <div className="menu" style={{ position: 'fixed', left: 16, right: 16, bottom: 82, top: 'auto', zIndex: 31 }}>
          {moreLinks.map(([to, icon, label]) => (
            <Link key={to} to={to} onClick={() => setMore(false)}>
              <Icon name={icon} />
              {label}
            </Link>
          ))}
        </div>
      )}
      <nav className="bottom-nav" aria-label="Main">
        {link(base, home ? 'home' : 'dashboard', 'Home', true)}
        {home
          ? link(`${base}/cameras`, 'videocam', 'Cameras')
          : link(`${base}/ghost-rooms`, 'running_with_errors', ghosts ? `Ghost · ${ghosts}` : 'Ghost')}
        {link(`${base}/rooms`, 'meeting_room', 'Rooms')}
        {link(`${base}/safety`, 'shield', 'Safety')}
        <button onClick={() => setMore((m) => !m)} className={more ? 'active' : ''} aria-expanded={more}>
          <Icon name="menu" />
          More
        </button>
      </nav>
    </>
  );
}

/** Phone width, Elmina Management: the same floating pill menu with its five pages. */
function ElminaBottomNav({ unacked }: { unacked: number }) {
  const link = (to: string, icon: string, label: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')}>
      <Icon name={icon} />
      {label}
    </NavLink>
  );
  return (
    <nav className="bottom-nav" aria-label="Main">
      {link('/elmina', 'dashboard', 'Home', true)}
      {link('/elmina/alerts', 'notifications_active', unacked ? `Alerts · ${unacked}` : 'Alerts')}
      {link('/elmina/fire', 'local_fire_department', 'Fire')}
      {link('/elmina/security', 'shield', 'Security')}
      {link('/elmina/precincts', 'contact_phone', 'Contacts')}
    </nav>
  );
}

/** Full-screen alarm, like the app: live clock, when it started, how long it has rung, DISMISS. */
function AlarmOverlay() {
  const { alarm, setAlarm, now } = useStore();
  useEffect(() => {
    if (!alarm) return;
    // A soft two-tone siren while the test alarm shows.
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.06;
    osc.type = 'square';
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    const id = window.setInterval(() => osc.frequency.setValueAtTime(osc.frequency.value > 800 ? 650 : 950, ctx.currentTime), 450);
    return () => {
      window.clearInterval(id);
      osc.stop();
      void ctx.close();
    };
  }, [alarm]);
  if (!alarm) return null;
  const fire = alarm.kind === 'fire';
  return (
    <div className="alarm" role="alertdialog" aria-label={fire ? 'Fire alert' : 'Intruder alert'}>
      <div className="heading">
        <Icon name="warning" fill />
        {fire ? 'FIRE ALERT' : 'INTRUDER ALERT'}
      </div>
      <div style={{ fontSize: 17 }}>
        {fire ? 'Possible fire detected in' : 'Unrecognised person detected in'} {alarm.roomCode} · {alarm.facultyName}
      </div>
      <div className="clock">{clock(now, true)}</div>
      <div style={{ opacity: 0.85 }}>{dateLong(now)}</div>
      <div className="started">
        Started {clock(alarm.startedAt, true)} · ringing {duration(now - alarm.startedAt)}
      </div>
      <div style={{ opacity: 0.9 }}>{alarm.detail}</div>
      <button className="dismiss" onClick={() => setAlarm(null)}>
        DISMISS
      </button>
    </div>
  );
}
