'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { KnowledgePlace } from '@/lib/api/knowledge';

/**
 * The map's background: OpenStreetMap's own tiles, free for light use with credit and no key. Another
 * tile service is a change of these two lines (and nothing else).
 */
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

// Drawn here rather than loaded: Leaflet's own marker pictures don't survive bundling.
const PIN = L.divIcon({
  className: 'knowledge-map-pin',
  html: '<svg width="34" height="42" viewBox="0 0 34 42" aria-hidden="true"><path d="M17 41C17 41 32 26.6 32 16A15 15 0 1 0 2 16C2 26.6 17 41 17 41Z" fill="#dc3b41" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>',
  iconSize: [34, 42],
  iconAnchor: [17, 41],
  tooltipAnchor: [0, -38],
});

/** One place on a map: centred, marked and named, zoomed to fit it. Moves when the place changes. */
export default function LocationMap({ name, place }: { name: string; place: KnowledgePlace }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ map: L.Map; marker: L.Marker } | null>(null);

  useEffect(() => {
    if (!box.current) return;
    // The page keeps the scroll wheel; the map zooms with its buttons, a double click or two fingers.
    const m = L.map(box.current, { scrollWheelZoom: false, worldCopyJump: true }).setView([0, 0], 2);
    m.attributionControl.setPrefix(false);
    L.tileLayer(TILES, { maxZoom: 19, attribution: CREDIT, referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(m);
    const marker = L.marker([0, 0], { icon: PIN, keyboard: false, interactive: false }).addTo(m);
    map.current = { map: m, marker };
    const resized = new ResizeObserver(() => m.invalidateSize());
    resized.observe(box.current);
    return () => {
      resized.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  const { latitude, longitude } = place;
  const bounds = place.bounds.join(',');
  useEffect(() => {
    if (!map.current) return;
    const { map: m, marker } = map.current;
    marker.setLatLng([latitude, longitude]);
    // Text, never HTML: the name may have been typed.
    const label = document.createElement('span');
    label.textContent = name.split(',')[0];
    marker.unbindTooltip().bindTooltip(label, { permanent: true, direction: 'top' });
    const [west, south, east, north] = bounds ? bounds.split(',').map(Number) : [];
    if (north !== undefined && east > west && east - west < 180) {
      // Around the pin, so it is always in the middle.
      const dLat = Math.max(north - latitude, latitude - south);
      const dLng = Math.max(east - longitude, longitude - west);
      const fit = L.latLngBounds([Math.max(latitude - dLat, -85), longitude - dLng], [Math.min(latitude + dLat, 85), longitude + dLng]);
      m.setView([latitude, longitude], Math.min(m.getBoundsZoom(fit), 13), { animate: true });
    } else m.setView([latitude, longitude], 10, { animate: true });
  }, [name, latitude, longitude, bounds]);

  return <div ref={box} role="region" aria-label={`Map of ${name}`} className="h-full w-full" />;
}
