import { useEffect, useRef, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ELMINA, ELMINA_CENTER, ELMINA_LABEL_AT, type PrecinctLevel } from '../data/elmina';
import { layoutLabels, type MapPin, type PinSide } from './CampusMap';

export interface PrecinctPin {
  id: string;
  label: string;
  position: [number, number];
  side: PinSide;
  homes: number;
  level: PrecinctLevel;
  /** Alerts going on there right now. */
  fires: number;
  intruders: number;
  cautions: number;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The City of Elmina on an OpenStreetMap map, one pin per precinct: green all clear, amber caution,
 * red (pulsing) alarm, with a badge per kind of alert going on now. Tapping a pin selects it; tapping
 * the map clears it. Same look as the UM campus map.
 */
export function ElminaMap({
  pins,
  overlay,
  selected,
  onSelect,
  detail,
}: {
  pins: PrecinctPin[];
  overlay?: ReactNode;
  selected?: string | null;
  onSelect: (id: string | null) => void;
  detail?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const entries = useRef<{ pin: MapPin; el: HTMLElement }[]>([]);
  const cityName = useRef<HTMLElement | null>(null);
  const fitted = useRef(false);
  const obstacles = () => [
    cityName.current,
    ...['.campus-map-overlay', '.campus-map-legend', '.leaflet-control-zoom'].map((s) => section.current?.querySelector(s) as HTMLElement | null),
  ];

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, scrollWheelZoom: false, zoomSnap: 0.25 }).setView(ELMINA_CENTER, 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    const name = L.marker(ELMINA_LABEL_AT, {
      icon: L.divIcon({ className: 'pin-wrap', html: `<div class="campus-name elmina-name">${ELMINA.name}</div>`, iconSize: [0, 0] }),
      interactive: false,
      keyboard: false,
      zIndexOffset: -1000,
    }).addTo(m);
    cityName.current = name.getElement()?.querySelector('.campus-name') as HTMLElement | null;
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    m.on('click', () => select.current(null));
    const relayout = () => layoutLabels(entries.current, box.current, obstacles());
    m.on('zoomend', relayout);
    const resize = new ResizeObserver(() => {
      m.invalidateSize();
      relayout();
    });
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
      layer.current = null;
      fitted.current = false;
    };
  }, []);

  const signature = pins.map((p) => `${p.id}:${p.level}:${p.fires}:${p.intruders}:${p.cautions}`).join('|');
  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    const added: { pin: MapPin; el: HTMLElement }[] = [];
    for (const p of pins) {
      const badge = (n: number, icon: string, cls: string) => (n ? `<span class="epin-badge ${cls}"><span class="ms fill">${icon}</span>${n}</span>` : '');
      const html = `
        <div class="pin epin epin-${p.level}" title="${escape(p.label)} · ${p.homes} homes">
          <span class="pin-line"></span>
          <span class="pin-dot"></span>
          <span class="pin-label"><b>${escape(p.label)}</b> · ${p.homes} homes${badge(p.fires, 'local_fire_department', 'fire')}${badge(
            p.intruders,
            'gpp_maybe',
            'intruder',
          )}${badge(p.cautions, 'warning', 'caution')}</span>
        </div>`;
      const marker = L.marker(p.position, {
        icon: L.divIcon({ className: 'pin-wrap', html, iconSize: [0, 0] }),
        keyboard: true,
        zIndexOffset: p.level === 'alarm' ? 1000 : p.level === 'caution' ? 500 : 0,
      })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          select.current(p.id);
        })
        .addTo(group);
      const el = marker.getElement()?.querySelector('.pin') as HTMLElement | null;
      // layoutLabels places alarm precincts' labels first (as the UM map does for the live faculty).
      if (el) added.push({ pin: { id: p.id, label: p.label, position: p.position, side: p.side, nodes: p.homes, rollout: p.level === 'alarm' ? 'live' : 'onboarding', ghosts: 0 }, el });
    }
    entries.current = added;
    if (!fitted.current && pins.length && map.current) {
      map.current.fitBounds(L.latLngBounds(pins.map((p) => p.position)), {
        paddingTopLeft: [70, 120],
        paddingBottomRight: [70, 60],
        maxZoom: 15,
        animate: false,
      });
      fitted.current = true;
    }
    layoutLabels(added, box.current, obstacles());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    for (const { pin, el } of entries.current) el.classList.toggle('pin-selected', pin.id === selected);
  }, [selected, signature]);

  return (
    <section className="campus-map" ref={section}>
      <div ref={box} className="campus-map-canvas" aria-label="Map of the City of Elmina with ReWatt homes" />
      {overlay && <div className="campus-map-overlay">{overlay}</div>}
      {detail && <div className="campus-map-detail">{detail}</div>}
      <div className="campus-map-legend">
        <span>
          <i className="pin-dot epin-dot-clear" /> All clear
        </span>
        <span>
          <i className="pin-dot epin-dot-caution" /> Caution
        </span>
        <span>
          <i className="pin-dot epin-dot-alarm" /> Alarm now
        </span>
      </div>
    </section>
  );
}
