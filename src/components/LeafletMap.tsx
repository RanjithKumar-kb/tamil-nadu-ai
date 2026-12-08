import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { Business, City } from '../types/api';

interface LeafletMapProps {
  center?: [number, number];
  zoom?: number;
  cities: City[];
  businesses: Business[];
  originPin?: { lat: number; lng: number; label?: string } | null;
  onSelectCity?: (cityId: string) => void;
  onSelectBusiness?: (businessId: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  center = [10.85, 78.69],
  zoom = 7,
  cities,
  businesses,
  originPin = null,
  onSelectCity,
  onSelectBusiness,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectCityRef = useRef(onSelectCity);
  const onSelectBusinessRef = useRef(onSelectBusiness);
  const [tileError, setTileError] = useState(false);

  onSelectCityRef.current = onSelectCity;
  onSelectBusinessRef.current = onSelectBusiness;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center,
      zoom,
      scrollWheelZoom: true,
    });

    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    });

    tiles.on('tileerror', () => {
      setTileError(true);
    });
    tiles.on('tileload', () => {
      setTileError(false);
    });
    tiles.addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(el);
    }

    return () => {
      window.clearTimeout(timer);
      if (observer) observer.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setView(center, zoom);
  }, [center[0], center[1], zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. City Center Hubs (distinct indigo markers)
    for (const city of cities) {
      if (!Number.isFinite(city.city_center_lat) || !Number.isFinite(city.city_center_lng)) continue;
      const count = city.actual_businesses ?? city.total_businesses;
      const posts = city.actual_posts ?? city.total_posts;

      const marker = L.circleMarker([city.city_center_lat, city.city_center_lng], {
        radius: Math.min(11, Math.max(6, 5 + Math.sqrt(count) * 0.7)),
        color: '#1E3A8A',
        weight: 2,
        fillColor: '#1E3A8A',
        fillOpacity: 0.25,
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs space-y-1 min-w-[170px]';
      popupEl.innerHTML = `
        <div class="font-semibold text-[#1C1917] text-sm">${escapeHtml(city.city_name)}</div>
        <div class="text-stone-600">${escapeHtml(city.district)} · ${escapeHtml(city.region)}</div>
        <div class="font-mono text-stone-700">${count} businesses · ${posts} posts</div>
        <div class="text-[11px] text-stone-500">City center hub coordinates</div>
      `;

      if (onSelectCityRef.current) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Open city dossier';
        btn.className = 'mt-1.5 text-xs font-medium text-[#1E3A8A] underline cursor-pointer';
        btn.addEventListener('click', () => onSelectCityRef.current?.(city.city_id));
        popupEl.appendChild(btn);
      }

      marker.bindPopup(popupEl);
      marker.addTo(group);
    }

    // 2. Verified Individual Business Pins (distinct heritage green markers — ONLY when real coords exist)
    for (const biz of businesses) {
      if (biz.latitude === null || biz.longitude === null) continue;
      if (!Number.isFinite(biz.latitude) || !Number.isFinite(biz.longitude)) continue;

      const marker = L.circleMarker([biz.latitude, biz.longitude], {
        radius: 8,
        color: '#14532D',
        weight: 2,
        fillColor: '#16A34A',
        fillOpacity: 0.85,
      });

      const popupEl = document.createElement('div');
      popupEl.className = 'text-xs space-y-1 min-w-[190px]';
      popupEl.innerHTML = `
        <div class="text-[11px] font-medium text-[#14532D]">Verified Business GPS</div>
        <div class="font-semibold text-[#1C1917] text-sm">${escapeHtml(biz.canonical_name)}</div>
        <div class="text-stone-600">${escapeHtml(biz.city_name)} · ${escapeHtml(biz.primary_category)}</div>
        <div class="text-stone-500">${escapeHtml(biz.area_location)}</div>
      `;

      if (onSelectBusinessRef.current) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Inspect business';
        btn.className = 'mt-1.5 text-xs font-medium text-[#9A3412] underline cursor-pointer';
        btn.addEventListener('click', () => onSelectBusinessRef.current?.(biz.business_id));
        popupEl.appendChild(btn);
      }

      marker.bindPopup(popupEl);
      marker.addTo(group);
    }

    // 3. Optional User / Origin Pin
    if (originPin && Number.isFinite(originPin.lat) && Number.isFinite(originPin.lng)) {
      const marker = L.circleMarker([originPin.lat, originPin.lng], {
        radius: 7,
        color: '#9A3412',
        weight: 2,
        fillColor: '#EA580C',
        fillOpacity: 0.9,
      });
      marker.bindPopup(
        `<div class="text-xs font-medium text-[#1C1917]">${escapeHtml(
          originPin.label || 'Selected Reference Point'
        )}</div>`
      );
      marker.addTo(group);
    }
  }, [cities, businesses, originPin]);

  return (
    <div className="relative w-full h-full min-h-[280px] bg-stone-100">
      <div ref={containerRef} className="w-full h-full min-h-[280px]" />
      {tileError && (
        <div className="absolute bottom-3 left-3 right-3 z-[400] bg-[#FBF9F5]/95 border border-stone-300 rounded-lg px-3 py-2 text-xs text-stone-700 pointer-events-none">
          OpenStreetMap tiles could not be loaded right now; city and business markers remain active.
        </div>
      )}
    </div>
  );
};
