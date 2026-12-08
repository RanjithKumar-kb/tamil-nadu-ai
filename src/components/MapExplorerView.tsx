import React, { useEffect, useState } from 'react';
import { Compass, Info, LocateFixed, MapPin, Navigation } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, City } from '../types/api';
import { LeafletMap } from './LeafletMap';

interface MapExplorerViewProps {
  cities: City[];
  onSelectCity: (cityId: string) => void;
  onSelectBusiness: (businessId: string) => void;
}

export const MapExplorerView: React.FC<MapExplorerViewProps> = ({
  cities,
  onSelectCity,
  onSelectBusiness,
}) => {
  const [selectedCityFilter, setSelectedCityFilter] = useState('');
  const [verifiedBusinesses, setVerifiedBusinesses] = useState<Business[]>([]);
  const [loadingVerified, setLoadingVerified] = useState(false);

  // Nearby Search state
  const [latInput, setLatInput] = useState('9.9252');
  const [lngInput, setLngInput] = useState('78.1198');
  const [radiusKm, setRadiusKm] = useState(60);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyResult, setNearbyResult] = useState<{
    verified_businesses: Business[];
    nearby_city_hubs: Array<City & { distance_km: number }>;
    note?: string;
  } | null>(null);

  const [mapCenter, setMapCenter] = useState<[number, number]>([10.85, 78.69]);
  const [mapZoom, setMapZoom] = useState(7);

  useEffect(() => {
    let active = true;
    setLoadingVerified(true);
    const params = new URLSearchParams({ limit: '100', verifiedOnly: 'true' });
    if (selectedCityFilter) params.set('cityId', selectedCityFilter);

    apiFetch<{ businesses: Business[] }>(`/businesses?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setVerifiedBusinesses(
          res.businesses.filter((b) => b.latitude !== null && b.longitude !== null)
        );
      })
      .catch((err) => {
        if (active) {
          setNearbyError(err instanceof Error ? err.message : 'Unable to load verified map pins.');
        }
      })
      .finally(() => {
        if (active) setLoadingVerified(false);
      });

    return () => {
      active = false;
    };
  }, [selectedCityFilter]);

  const handleCityFocus = (cityId: string) => {
    setSelectedCityFilter(cityId);
    const city = cities.find((c) => c.city_id === cityId);
    if (city) {
      setMapCenter([city.city_center_lat, city.city_center_lng]);
      setMapZoom(12);
      setLatInput(String(city.city_center_lat));
      setLngInput(String(city.city_center_lng));
    } else {
      setMapCenter([10.85, 78.69]);
      setMapZoom(7);
    }
  };

  const runNearbySearch = async (latNum?: number, lngNum?: number) => {
    const lat = latNum ?? Number(latInput);
    const lng = lngNum ?? Number(lngInput);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setNearbyError('Please enter valid numeric latitude and longitude values.');
      return;
    }
    setNearbyLoading(true);
    setNearbyError(null);
    try {
      const res = await apiFetch<{
        query: { lat: number; lng: number; radiusKm: number };
        verified_businesses: Business[];
        nearby_city_hubs: Array<City & { distance_km: number }>;
        note?: string;
      }>(`/nearby?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&radiusKm=${radiusKm}`);
      setNearbyResult(res);
      setMapCenter([lat, lng]);
      setMapZoom(10);
    } catch (err) {
      setNearbyError(err instanceof Error ? err.message : 'Nearby lookup failed.');
    } finally {
      setNearbyLoading(false);
    }
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setNearbyError('Browser geolocation is unavailable in this environment.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLatInput(String(lat));
        setLngInput(String(lng));
        runNearbySearch(lat, lng);
      },
      () => {
        setNearbyError('Location permission denied or unavailable. Enter coordinates or pick a city center.');
      },
      { timeout: 6000 }
    );
  };

  const visibleCities = selectedCityFilter
    ? cities.filter((c) => c.city_id === selectedCityFilter)
    : cities;

  const originNumLat = Number(latInput);
  const originNumLng = Number(lngInput);
  const originPin =
    nearbyResult && Number.isFinite(originNumLat) && Number.isFinite(originNumLng)
      ? { lat: originNumLat, lng: originNumLng, label: 'Search Origin' }
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1917]">
            Geographical Map Explorer
          </h1>
          <p className="text-sm text-stone-600 mt-1">
            Explore Tamil Nadu city centers alongside individually verified establishment GPS pins on OpenStreetMap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1E3A8A] inline-block" />
            City Hubs ({visibleCities.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] inline-block" />
            Verified Business Pins ({loadingVerified ? '...' : verifiedBusinesses.length})
          </span>
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="bg-[#F2EDE4] border border-stone-200 rounded-xl p-4 flex items-start gap-3 text-xs text-stone-700 leading-relaxed">
        <Info className="w-4 h-4 text-[#9A3412] shrink-0 mt-0.5" />
        <div>
          <strong>Coordinate Integrity Policy:</strong> Source CSV records include street/area descriptions
          and city center coordinates, not individual storefront GPS points. Individual business pins appear
          on the map only after an admin verifies exact establishment coordinates in the Curator Console.
        </div>
      </div>

      {/* Main Split: Controls + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Sidebar Controls */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h2 className="font-serif text-lg font-semibold text-[#1C1917] flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#1E3A8A]" />
              Focus City Region
            </h2>
            <select
              value={selectedCityFilter}
              onChange={(e) => handleCityFocus(e.target.value)}
              aria-label="Select Tamil Nadu city"
              className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg text-stone-900"
            >
              <option value="">All 25 Tamil Nadu Cities</option>
              {cities.map((c) => (
                <option key={c.city_id} value={c.city_id}>
                  {c.city_name} ({c.actual_businesses ?? c.total_businesses} places)
                </option>
              ))}
            </select>
            {selectedCityFilter && (
              <button
                type="button"
                onClick={() => onSelectCity(selectedCityFilter)}
                className="w-full py-2 text-xs font-medium text-[#1E3A8A] border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A]/5"
              >
                Open Full City Dossier
              </button>
            )}
          </div>

          {/* Nearby Haversine Search */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-semibold text-[#1C1917] flex items-center gap-2">
                <Navigation className="w-4 h-4 text-[#9A3412]" />
                Nearby Discovery
              </h2>
              <button
                type="button"
                onClick={handleUseBrowserGps}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] hover:underline"
              >
                <LocateFixed className="w-3.5 h-3.5" /> Use GPS
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Latitude</label>
                <input
                  type="text"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FBF9F5] border border-stone-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Longitude</label>
                <input
                  type="text"
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FBF9F5] border border-stone-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-stone-500 mb-1">
                Search Radius: <span className="font-mono">{radiusKm} km</span>
              </label>
              <input
                type="range"
                min={10}
                max={250}
                step={10}
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="w-full accent-[#1E3A8A]"
              />
            </div>

            <button
              type="button"
              disabled={nearbyLoading}
              onClick={() => runNearbySearch()}
              className="w-full py-2.5 text-xs font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800 disabled:opacity-50"
            >
              {nearbyLoading ? 'Calculating distances...' : 'Find Nearby Hubs & Verified Places'}
            </button>

            {nearbyError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
                {nearbyError}
              </p>
            )}
          </div>
        </div>

        {/* Interactive Leaflet Map */}
        <div className="lg:col-span-8 h-[460px] lg:h-auto min-h-[460px] border border-stone-200 rounded-xl overflow-hidden bg-stone-100">
          <LeafletMap
            center={mapCenter}
            zoom={mapZoom}
            cities={visibleCities}
            businesses={verifiedBusinesses}
            originPin={originPin}
            onSelectCity={onSelectCity}
            onSelectBusiness={onSelectBusiness}
          />
        </div>
      </div>

      {/* Nearby Results Breakdown */}
      {nearbyResult && (
        <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 pb-4">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              Results Within Radius
            </h2>
            {nearbyResult.note && (
              <p className="text-xs text-stone-600">{nearbyResult.note}</p>
            )}
          </div>

          {nearbyResult.verified_businesses.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#14532D]">
                Verified Businesses ({nearbyResult.verified_businesses.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {nearbyResult.verified_businesses.map((b) => (
                  <button
                    key={b.business_id}
                    type="button"
                    onClick={() => onSelectBusiness(b.business_id)}
                    className="text-left border border-stone-200 rounded-lg p-3.5 hover:border-stone-400"
                  >
                    <div className="flex items-center justify-between text-xs text-stone-500">
                      <span>{b.city_name}</span>
                      <span className="font-mono text-[#14532D] font-medium">{b.distance_km} km</span>
                    </div>
                    <div className="font-serif text-base font-semibold text-[#1C1917] mt-0.5">
                      {b.canonical_name}
                    </div>
                    <div className="text-xs text-stone-600 mt-1 line-clamp-1">{b.area_location}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A]">
              Nearest Covered City Hubs ({nearbyResult.nearby_city_hubs.length})
            </h3>
            {nearbyResult.nearby_city_hubs.length === 0 ? (
              <p className="text-sm text-stone-500">
                No Tamil Nadu city centers fell within {radiusKm} km of that point. Increase the radius slider.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {nearbyResult.nearby_city_hubs.map((c) => (
                  <button
                    key={c.city_id}
                    type="button"
                    onClick={() => onSelectCity(c.city_id)}
                    className="text-left border border-stone-200 rounded-lg p-3.5 hover:border-stone-400"
                  >
                    <div className="flex items-center justify-between text-xs text-stone-500">
                      <span>{c.region}</span>
                      <span className="font-mono text-[#1E3A8A] font-medium">{c.distance_km} km</span>
                    </div>
                    <div className="font-serif text-lg font-semibold text-[#1C1917] mt-0.5">
                      {c.city_name}
                    </div>
                    <div className="text-xs text-stone-600 mt-1 inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#9A3412]" />
                      {c.total_businesses} listed places
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
