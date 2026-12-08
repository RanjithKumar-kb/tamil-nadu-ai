import React, { useEffect, useState } from 'react';
import { Bookmark, Menu, X } from 'lucide-react';
import { apiFetch } from './lib/api';
import type {
  Business,
  CategoryInfo,
  City,
  SocialPost,
  SpecialityCount,
  UserProfile,
} from './types/api';
import { HomeView } from './components/HomeView';
import { DiscoverView } from './components/DiscoverView';
import { CitiesView } from './components/CitiesView';
import { MapExplorerView } from './components/MapExplorerView';
import { EvidenceView } from './components/EvidenceView';
import { GuideView } from './components/GuideView';
import { AccountView } from './components/AccountView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { BusinessDetailModal } from './components/BusinessDetailModal';

type AppTab = 'home' | 'discover' | 'cities' | 'map' | 'guide' | 'evidence' | 'account' | 'admin';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Core catalog state
  const [cities, setCities] = useState<City[]>([]);
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [specialities, setSpecialities] = useState<SpecialityCount[]>([]);
  const [featuredBusinesses, setFeaturedBusinesses] = useState<Business[]>([]);
  const [hiddenGems, setHiddenGems] = useState<Business[]>([]);
  const [recentPosts, setRecentPosts] = useState<SocialPost[]>([]);
  const [bootError, setBootError] = useState<string | null>(null);

  // Navigation filters passed to Discover / Cities
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverCityId, setDiscoverCityId] = useState('');
  const [discoverCategory, setDiscoverCategory] = useState('');
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);

  // Auth tokens kept strictly in React state (never localStorage)
  const [userToken, setUserToken] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const [adminToken, setAdminToken] = useState<string | null>(null);

  const loadCatalog = async () => {
    try {
      const [citiesRes, catRes, featRes, gemsRes, postsRes] = await Promise.all([
        apiFetch<{ cities: City[] }>('/cities'),
        apiFetch<{ categories: CategoryInfo[]; specialities: SpecialityCount[] }>('/categories'),
        apiFetch<{ businesses: Business[] }>('/businesses?sort=mentions_desc&limit=6'),
        apiFetch<{ businesses: Business[] }>('/businesses?hiddenGems=true&limit=6'),
        apiFetch<{ posts: SocialPost[] }>('/social-posts?limit=6'),
      ]);
      setCities(citiesRes.cities);
      setCategories(catRes.categories);
      setSpecialities(catRes.specialities);
      setFeaturedBusinesses(featRes.businesses);
      setHiddenGems(gemsRes.businesses);
      setRecentPosts(postsRes.posts);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to connect to discovery database.');
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  const navigateTo = (tab: AppTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHeroSearch = (q: string) => {
    setDiscoverQuery(q);
    setDiscoverCityId('');
    setDiscoverCategory('');
    navigateTo('discover');
  };

  const handleSelectCity = (cityId: string | null) => {
    setSelectedCityId(cityId);
    navigateTo('cities');
  };

  const handleSelectCategory = (categoryName: string) => {
    setDiscoverQuery('');
    setDiscoverCityId('');
    setDiscoverCategory(categoryName);
    navigateTo('discover');
  };

  const handleToggleSave = async (businessId: string) => {
    if (!userToken) {
      navigateTo('account');
      return;
    }
    const already = savedIds.has(businessId);
    try {
      if (already) {
        await apiFetch(`/saved-businesses/${encodeURIComponent(businessId)}`, { method: 'DELETE' }, userToken);
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.delete(businessId);
          return next;
        });
      } else {
        await apiFetch(
          '/saved-businesses',
          { method: 'POST', body: JSON.stringify({ businessId }) },
          userToken
        );
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.add(businessId);
          return next;
        });
      }
    } catch {
      // If session expired, direct user to sign in again
      setUserToken(null);
      setUserProfile(null);
      navigateTo('account');
    }
  };

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'discover', label: 'Discover' },
    { id: 'cities', label: 'Cities' },
    { id: 'map', label: 'Map' },
    { id: 'guide', label: 'AI Guide' },
    { id: 'admin', label: 'Admin' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF9F5] text-[#1C1917]">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#FBF9F5]/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0"
          >
            Tamil Nadu Gazetteer
          </button>

          {/* Zone 2: Primary Navigation */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'cities') setSelectedCityId(null);
                  navigateTo(item.id);
                }}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'text-[#1E3A8A] underline underline-offset-8 decoration-2'
                    : 'text-stone-600 hover:text-[#1C1917]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('account')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Bookmark className="w-3.5 h-3.5" />
              {userProfile ? `${userProfile.displayName} (${savedIds.size})` : 'Saved & Account'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg border border-stone-300 text-stone-700"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-stone-200 bg-[#FBF9F5] px-4 py-3 flex flex-wrap gap-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'cities') setSelectedCityId(null);
                  navigateTo(item.id);
                }}
                className={`px-3 py-1.5 text-sm rounded-lg border ${
                  activeTab === item.id
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-stone-700 border-stone-200'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigateTo('evidence')}
              className={`px-3 py-1.5 text-sm rounded-lg border ${
                activeTab === 'evidence'
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-stone-700 border-stone-200'
              }`}
            >
              Social Evidence
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {bootError && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
            <div className="p-4 bg-red-50 border border-red-200 text-red-900 rounded-xl text-sm">
              {bootError}
            </div>
          </div>
        )}

        {activeTab === 'home' && (
          <HomeView
            cities={cities}
            categories={categories}
            featuredBusinesses={featuredBusinesses}
            hiddenGems={hiddenGems}
            recentPosts={recentPosts}
            savedIds={savedIds}
            onSearchSubmit={handleHeroSearch}
            onSelectCity={(cid) => handleSelectCity(cid)}
            onSelectCategory={handleSelectCategory}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
            onToggleSave={handleToggleSave}
            onNavigate={(tab) => navigateTo(tab)}
          />
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            cities={cities}
            specialities={specialities}
            initialQuery={discoverQuery}
            initialCityId={discoverCityId}
            initialCategory={discoverCategory}
            savedIds={savedIds}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
            onToggleSave={handleToggleSave}
          />
        )}

        {activeTab === 'cities' && (
          <CitiesView
            cities={cities}
            selectedCityId={selectedCityId}
            savedIds={savedIds}
            onSelectCity={(cid) => setSelectedCityId(cid)}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
            onToggleSave={handleToggleSave}
          />
        )}

        {activeTab === 'map' && (
          <MapExplorerView
            cities={cities}
            onSelectCity={(cid) => handleSelectCity(cid)}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
          />
        )}

        {activeTab === 'evidence' && (
          <EvidenceView
            cities={cities}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
          />
        )}

        {activeTab === 'guide' && (
          <GuideView
            token={userToken}
            savedIds={savedIds}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
            onToggleSave={handleToggleSave}
          />
        )}

        {activeTab === 'account' && (
          <AccountView
            cities={cities}
            token={userToken}
            user={userProfile}
            onAuthSuccess={(token, user) => {
              setUserToken(token);
              setUserProfile(user);
            }}
            onLogout={() => {
              setUserToken(null);
              setUserProfile(null);
              setSavedIds(new Set());
            }}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
            onSavedChanged={(ids) => setSavedIds(new Set(ids))}
          />
        )}

        {activeTab === 'admin' && (
          <AdminDashboardView
            cities={cities}
            adminToken={adminToken}
            onAdminAuth={(token) => setAdminToken(token)}
            onAdminLogout={() => setAdminToken(null)}
            onSelectBusiness={(bid) => setSelectedBusinessId(bid)}
            onDataChanged={loadCatalog}
          />
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-stone-200 bg-[#F3EFE6]/60 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1 max-w-md">
            <div className="font-serif text-lg font-semibold text-[#1C1917]">
              Tamil Nadu Gazetteer
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Regional local discovery archive covering 25 Tamil Nadu cities, traditional craft shops,
              iconic institutions, and roadside eateries grounded in YouTube and Reddit evidence.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-stone-700">
            <button type="button" onClick={() => navigateTo('discover')} className="hover:underline">
              Discover Directory
            </button>
            <button type="button" onClick={() => navigateTo('cities')} className="hover:underline">
              25 Cities
            </button>
            <button type="button" onClick={() => navigateTo('map')} className="hover:underline">
              Map Explorer
            </button>
            <button type="button" onClick={() => navigateTo('evidence')} className="hover:underline">
              Social Evidence
            </button>
            <button type="button" onClick={() => navigateTo('guide')} className="hover:underline">
              AI Local Guide
            </button>
            <button type="button" onClick={() => navigateTo('admin')} className="hover:underline">
              Curator Console
            </button>
          </div>
        </div>
      </footer>

      {/* Business Dossier Modal */}
      <BusinessDetailModal
        businessId={selectedBusinessId}
        token={userToken}
        savedIds={savedIds}
        onClose={() => setSelectedBusinessId(null)}
        onToggleSave={handleToggleSave}
      />
    </div>
  );
}
