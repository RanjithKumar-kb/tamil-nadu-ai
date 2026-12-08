import React, { useEffect, useState } from 'react';
import { BookmarkCheck, LogOut, SlidersHorizontal, Trash2, UserCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, City, UserPreferences, UserProfile } from '../types/api';

interface AccountViewProps {
  cities: City[];
  token: string | null;
  user: UserProfile | null;
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onLogout: () => void;
  onSelectBusiness: (businessId: string) => void;
  onSavedChanged: (savedIds: string[]) => void;
}

const CATEGORIES = ['Iconic Business', 'Roadside Eatery', 'Traditional Item Shop'];

export const AccountView: React.FC<AccountViewProps> = ({
  cities,
  token,
  user,
  onAuthSuccess,
  onLogout,
  onSelectBusiness,
  onSavedChanged,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [savedPlaces, setSavedPlaces] = useState<Business[]>([]);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<UserPreferences>({
    preferredCities: [],
    preferredCategories: [],
    preferredLanguage: 'en',
    budgetPreference: 'any',
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefNotice, setPrefNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setSavedPlaces([]);
      setAccountError(null);
      return;
    }
    let active = true;
    setAccountError(null);
    Promise.all([
      apiFetch<{ preferences: UserPreferences }>('/users/me', {}, token),
      apiFetch<{ saved: Business[] }>('/users/me/saved-businesses', {}, token),
    ])
      .then(([meRes, savedRes]) => {
        if (!active) return;
        setPrefs(meRes.preferences);
        setSavedPlaces(savedRes.saved);
        onSavedChanged(savedRes.saved.map((b) => b.business_id));
      })
      .catch((err) => {
        if (!active) return;
        if (typeof err === 'object' && err !== null && 'status' in err && (err as { status: number }).status === 401) {
          setAuthError('Your session expired. Please sign in again.');
          onLogout();
          return;
        }
        setAccountError(err instanceof Error ? err.message : 'Unable to load saved places and preferences.');
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const body =
        mode === 'login'
          ? { email: email.trim(), password }
          : { email: email.trim(), displayName: displayName.trim(), password };
      const res = await apiFetch<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthSuccess(res.token, res.user);
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveSaved = async (businessId: string) => {
    if (!token) return;
    setAccountError(null);
    try {
      await apiFetch(`/saved-businesses/${encodeURIComponent(businessId)}`, { method: 'DELETE' }, token);
      const updated = savedPlaces.filter((b) => b.business_id !== businessId);
      setSavedPlaces(updated);
      onSavedChanged(updated.map((b) => b.business_id));
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'Could not remove saved business.');
    }
  };

  const toggleCityPref = (cityId: string) => {
    setPrefs((prev) => ({
      ...prev,
      preferredCities: prev.preferredCities.includes(cityId)
        ? prev.preferredCities.filter((id) => id !== cityId)
        : [...prev.preferredCities, cityId],
    }));
  };

  const toggleCatPref = (cat: string) => {
    setPrefs((prev) => ({
      ...prev,
      preferredCategories: prev.preferredCategories.includes(cat)
        ? prev.preferredCategories.filter((c) => c !== cat)
        : [...prev.preferredCategories, cat],
    }));
  };

  const savePreferences = async () => {
    if (!token) return;
    setSavingPrefs(true);
    setPrefNotice(null);
    try {
      const res = await apiFetch<{ preferences: UserPreferences }>(
        '/users/me/preferences',
        {
          method: 'PATCH',
          body: JSON.stringify(prefs),
        },
        token
      );
      setPrefs(res.preferences);
      setPrefNotice('Preferences saved for AI Guide recommendations.');
    } catch (err) {
      setPrefNotice(err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  if (!token || !user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <div className="text-xs font-medium uppercase tracking-wider text-[#9A3412] mb-1">
              Reader Account
            </div>
            <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
              {mode === 'login' ? 'Sign In to Save Places' : 'Create a Reader Account'}
            </h1>
            <p className="text-xs text-stone-600 mt-1">
              Bookmark heritage shops, track food stops, and tailor AI Guide picks to your favorite regions.
            </p>
          </div>

          <div className="flex border-b border-stone-200 text-sm">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setAuthError(null);
              }}
              className={`pb-2.5 px-4 font-medium border-b-2 transition-colors ${
                mode === 'login'
                  ? 'border-[#1E3A8A] text-[#1E3A8A]'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setAuthError(null);
              }}
              className={`pb-2.5 px-4 font-medium border-b-2 transition-colors ${
                mode === 'register'
                  ? 'border-[#1E3A8A] text-[#1E3A8A]'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Display Name</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Kavya Natarajan"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Password {mode === 'register' && '(minimum 8 characters)'}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
              />
            </div>

            {authError && (
              <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-900 rounded-lg">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-medium bg-[#1E3A8A] text-white rounded-lg hover:bg-[#1E3A8A]/90 disabled:opacity-50"
            >
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14532D] mb-1">
            <UserCheck className="w-3.5 h-3.5" /> Signed in as {user.email}
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">{user.displayName}</h1>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-stone-300 rounded-lg text-stone-700 hover:bg-stone-100 self-start"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>

      {accountError && (
        <div className="p-4 border border-red-200 bg-red-50 text-red-900 rounded-xl text-sm">
          {accountError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Saved Places */}
        <section className="lg:col-span-7 space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917] flex items-center gap-2">
            <BookmarkCheck className="w-5 h-5 text-[#1E3A8A]" />
            Saved Places ({savedPlaces.length})
          </h2>

          {savedPlaces.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-sm text-stone-600">
              You have not bookmarked any establishments yet. Click &ldquo;Save&rdquo; on any place in Discover or Home.
            </div>
          ) : (
            <div className="space-y-3">
              {savedPlaces.map((b) => (
                <div
                  key={b.business_id}
                  className="bg-white border border-stone-200 rounded-xl p-4 flex items-center justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onSelectBusiness(b.business_id)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="text-xs text-[#9A3412] font-medium">
                      {b.city_name} · {b.primary_category}
                    </div>
                    <div className="font-serif text-lg font-semibold text-[#1C1917] truncate">
                      {b.canonical_name}
                    </div>
                    <div className="text-xs text-stone-500 truncate">{b.area_location}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSaved(b.business_id)}
                    aria-label={`Remove ${b.canonical_name}`}
                    className="p-2 text-stone-500 hover:text-red-700 border border-stone-200 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Preferences */}
        <section className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-6 space-y-5 self-start">
          <h2 className="font-serif text-xl font-semibold text-[#1C1917] flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#9A3412]" />
            Discovery Preferences
          </h2>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-2">
              Preferred Categories
            </label>
            <div className="space-y-1.5">
              {CATEGORIES.map((cat) => (
                <label key={cat} className="flex items-center gap-2 text-xs text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.preferredCategories.includes(cat)}
                    onChange={() => toggleCatPref(cat)}
                    className="rounded border-stone-300 text-[#1E3A8A]"
                  />
                  {cat}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-2">
              Preferred Cities ({prefs.preferredCities.length} selected)
            </label>
            <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto border border-stone-200 rounded-lg p-2.5 bg-[#FBF9F5]">
              {cities.map((c) => (
                <label key={c.city_id} className="flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.preferredCities.includes(c.city_id)}
                    onChange={() => toggleCityPref(c.city_id)}
                    className="rounded border-stone-300 text-[#1E3A8A]"
                  />
                  <span className="truncate">{c.city_name}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Language</label>
              <select
                value={prefs.preferredLanguage}
                onChange={(e) =>
                  setPrefs((p) => ({
                    ...p,
                    preferredLanguage: e.target.value as UserPreferences['preferredLanguage'],
                  }))
                }
                className="w-full px-2.5 py-2 text-xs bg-[#FBF9F5] border border-stone-300 rounded-lg"
              >
                <option value="en">English</option>
                <option value="ta">Tamil (தமிழ்)</option>
                <option value="tanglish">Tanglish</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Budget Focus</label>
              <select
                value={prefs.budgetPreference}
                onChange={(e) =>
                  setPrefs((p) => ({
                    ...p,
                    budgetPreference: e.target.value as UserPreferences['budgetPreference'],
                  }))
                }
                className="w-full px-2.5 py-2 text-xs bg-[#FBF9F5] border border-stone-300 rounded-lg"
              >
                <option value="any">Any Budget</option>
                <option value="budget">Street / Budget</option>
                <option value="mid">Mid-Range</option>
                <option value="premium">Heritage Crafts / Silk</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={savingPrefs}
            onClick={savePreferences}
            className="w-full py-2.5 text-xs font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800 disabled:opacity-50"
          >
            {savingPrefs ? 'Saving...' : 'Save Discovery Preferences'}
          </button>

          {prefNotice && <p className="text-xs text-[#14532D] font-medium">{prefNotice}</p>}
        </section>
      </div>
    </div>
  );
};
