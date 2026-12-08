import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Business, City } from '../types/api';

interface AdminDashboardViewProps {
  cities: City[];
  adminToken: string | null;
  onAdminAuth: (token: string, displayName: string) => void;
  onAdminLogout: () => void;
  onSelectBusiness: (businessId: string) => void;
  onDataChanged: () => void;
}

type AdminTab = 'overview' | 'businesses' | 'quality' | 'summaries' | 'audit';

interface OverviewData {
  counts: {
    cities: number;
    businesses: number;
    posts: number;
    mentions: number;
    summaries: number;
    geminiEmbeddings: number;
    openFeedback: number;
  };
  qualitySummary: {
    total_businesses: number;
    missing_coordinates: number;
    verified_coordinates: number;
    unverified_businesses: number;
    verified_businesses: number;
    malformed_names: number;
    missing_ai_summaries: number;
    duplicate_candidates: number;
  };
  aiProviderConfigured: boolean;
  settings: Record<string, unknown>;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  cities,
  adminToken,
  onAdminAuth,
  onAdminLogout,
  onSelectBusiness,
  onDataChanged,
}) => {
  const [statusMode, setStatusMode] = useState<'loading' | 'needs_claim' | 'env_passcode' | 'claimed_password'>('loading');
  const [adminName, setAdminName] = useState('Lead Curator');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Business Management state
  const [bizFilter, setBizFilter] = useState('');
  const [bizList, setBizList] = useState<Business[]>([]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newBiz, setNewBiz] = useState({
    canonicalName: '',
    cityId: cities[0]?.city_id || 'TN-MDU',
    primaryCategory: 'Traditional Item Shop',
    signatureItemsSummary: '',
    areaLocation: '',
  });

  // Verification / Edit drawer state
  const [editingBiz, setEditingBiz] = useState<Business | null>(null);
  const [verifyForm, setVerifyForm] = useState({
    status: 'verified',
    latitude: '',
    longitude: '',
    openingHours: '',
    contactPhone: '',
    editorialNotes: '',
  });

  // Data quality & duplicates
  const [qualityReport, setQualityReport] = useState<{
    flagged_records: Array<{
      issue_type: string;
      severity: string;
      business_id: string;
      canonical_name: string;
      city_name: string;
      detail: string;
    }>;
    duplicates: Array<{
      city_name: string;
      business_a_id: string;
      business_a_name: string;
      business_b_id: string;
      business_b_name: string;
      similarity: number;
      reason: string;
    }>;
  } | null>(null);

  // Summaries, Feedback, Audit Logs
  const [summaries, setSummaries] = useState<
    Array<{
      business_id: string;
      canonical_name: string;
      city_name: string;
      summary_text: string;
      model_provider: string;
      review_status: string;
      generated_at: string;
    }>
  >([]);
  const [feedbackRows, setFeedbackRows] = useState<
    Array<{
      feedback_id: number;
      business_id: string | null;
      canonical_name: string | null;
      city_name: string | null;
      feedback_type: string;
      comment: string;
      status: string;
      created_at: string;
    }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      log_id: number;
      actor_id: string;
      action: string;
      target_type: string;
      target_id: string;
      created_at: string;
    }>
  >([]);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    if (cities.length > 0 && !cities.some((c) => c.city_id === newBiz.cityId)) {
      setNewBiz((prev) => ({ ...prev, cityId: cities[0].city_id }));
    }
  }, [cities]);

  useEffect(() => {
    apiFetch<{ configured: boolean; mode: 'needs_claim' | 'env_passcode' | 'claimed_password' }>('/admin/status')
      .then((res) => setStatusMode(res.mode))
      .catch(() => setStatusMode('needs_claim'));
  }, []);

  const loadDashboard = async () => {
    if (!adminToken) return;
    try {
      const ov = await apiFetch<OverviewData>('/admin/overview', {}, adminToken);
      setOverview(ov);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin session expired. Please unlock again.');
      onAdminLogout();
    }
  };

  useEffect(() => {
    if (adminToken) {
      loadDashboard();
    }
  }, [adminToken]);

  useEffect(() => {
    if (!adminToken) return;
    setActionError(null);
    if (tab === 'businesses') {
      const params = new URLSearchParams({ limit: '50' });
      if (bizFilter.trim()) params.set('q', bizFilter.trim());
      apiFetch<{ businesses: Business[] }>(`/businesses?${params.toString()}`)
        .then((res) => setBizList(res.businesses))
        .catch((err) => setActionError(err instanceof Error ? err.message : 'Failed to load businesses.'));
    } else if (tab === 'quality') {
      apiFetch<{
        flagged_records: NonNullable<typeof qualityReport>['flagged_records'];
        duplicates: NonNullable<typeof qualityReport>['duplicates'];
      }>('/admin/data-quality', {}, adminToken)
        .then((res) => setQualityReport(res))
        .catch((err) => setActionError(err instanceof Error ? err.message : 'Failed to load data quality report.'));
    } else if (tab === 'summaries') {
      apiFetch<{ summaries: typeof summaries }>('/admin/summaries', {}, adminToken)
        .then((res) => setSummaries(res.summaries))
        .catch((err) => setActionError(err instanceof Error ? err.message : 'Failed to load AI summaries.'));
    } else if (tab === 'audit') {
      Promise.all([
        apiFetch<{ feedback: typeof feedbackRows }>('/admin/feedback', {}, adminToken),
        apiFetch<{ logs: typeof auditLogs }>('/admin/audit-logs', {}, adminToken),
      ])
        .then(([fb, lg]) => {
          setFeedbackRows(fb.feedback);
          setAuditLogs(lg.logs);
        })
        .catch((err) => setActionError(err instanceof Error ? err.message : 'Failed to load feedback & audit logs.'));
    }
  }, [adminToken, tab, bizFilter]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      if (statusMode === 'needs_claim') {
        const res = await apiFetch<{ token: string; admin: { displayName: string } }>('/admin/bootstrap', {
          method: 'POST',
          body: JSON.stringify({ adminName: adminName.trim() || 'Primary Curator', password }),
        });
        setStatusMode('claimed_password');
        onAdminAuth(res.token, res.admin.displayName);
      } else {
        const res = await apiFetch<{ token: string; admin: { displayName: string } }>('/admin/login', {
          method: 'POST',
          body: JSON.stringify({ password }),
        });
        onAdminAuth(res.token, res.admin.displayName);
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setActionError(null);
    try {
      const res = await apiFetch<{ businessId: string }>(
        '/admin/businesses',
        { method: 'POST', body: JSON.stringify(newBiz) },
        adminToken
      );
      setNotice(`Created business record ${res.businessId}.`);
      setShowCreateForm(false);
      setNewBiz({ ...newBiz, canonicalName: '', signatureItemsSummary: '', areaLocation: '' });
      const listRes = await apiFetch<{ businesses: Business[] }>('/businesses?limit=50');
      setBizList(listRes.businesses);
      loadDashboard();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create business.');
    }
  };

  const openVerifyEditor = (b: Business) => {
    setEditingBiz(b);
    setVerifyForm({
      status: b.verification_status || 'verified',
      latitude: b.latitude !== null ? String(b.latitude) : '',
      longitude: b.longitude !== null ? String(b.longitude) : '',
      openingHours: b.opening_hours || '',
      contactPhone: b.contact_phone || '',
      editorialNotes: '',
    });
  };

  const handleSaveVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editingBiz) return;
    setActionError(null);
    const lat = verifyForm.latitude.trim() ? Number(verifyForm.latitude) : undefined;
    const lng = verifyForm.longitude.trim() ? Number(verifyForm.longitude) : undefined;

    try {
      await apiFetch(
        `/admin/businesses/${encodeURIComponent(editingBiz.business_id)}/verify`,
        {
          method: 'POST',
          body: JSON.stringify({
            status: verifyForm.status,
            latitude: Number.isFinite(lat) ? lat : undefined,
            longitude: Number.isFinite(lng) ? lng : undefined,
            openingHours: verifyForm.openingHours || undefined,
            contactPhone: verifyForm.contactPhone || undefined,
            editorialNotes: verifyForm.editorialNotes || undefined,
          }),
        },
        adminToken
      );
      setNotice(`Updated verification & coordinates for ${editingBiz.canonical_name}.`);
      setEditingBiz(null);
      const listRes = await apiFetch<{ businesses: Business[] }>(
        `/businesses?limit=50${bizFilter ? `&q=${encodeURIComponent(bizFilter)}` : ''}`
      );
      setBizList(listRes.businesses);
      loadDashboard();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  const handleDeleteBusiness = async (businessId: string, name: string) => {
    if (!adminToken) return;
    try {
      await apiFetch(`/admin/businesses/${encodeURIComponent(businessId)}`, { method: 'DELETE' }, adminToken);
      setNotice(`Removed record ${name} (${businessId}).`);
      setBizList((prev) => prev.filter((b) => b.business_id !== businessId));
      loadDashboard();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete business.');
    }
  };

  const handleAiBatch = async (task: 'summarize' | 'embed') => {
    if (!adminToken) return;
    setAiBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ processed: number }>(
        '/admin/ai/process',
        { method: 'POST', body: JSON.stringify({ task, limit: 5 }) },
        adminToken
      );
      setNotice(`Processed ${res.processed} records (${task}).`);
      loadDashboard();
      if (tab === 'summaries') {
        const sRes = await apiFetch<{ summaries: typeof summaries }>('/admin/summaries', {}, adminToken);
        setSummaries(sRes.summaries);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'AI batch task failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSummaryReview = async (businessId: string, reviewStatus: 'approved' | 'rejected') => {
    if (!adminToken) return;
    setActionError(null);
    try {
      await apiFetch(
        `/admin/summaries/${encodeURIComponent(businessId)}`,
        { method: 'PATCH', body: JSON.stringify({ reviewStatus }) },
        adminToken
      );
      setSummaries((prev) =>
        prev.map((s) => (s.business_id === businessId ? { ...s, review_status: reviewStatus } : s))
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update summary review.');
    }
  };

  const handleFeedbackStatus = async (feedbackId: number, status: 'reviewed' | 'resolved') => {
    if (!adminToken) return;
    setActionError(null);
    try {
      await apiFetch(
        `/admin/feedback/${feedbackId}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        adminToken
      );
      setFeedbackRows((prev) =>
        prev.map((f) => (f.feedback_id === feedbackId ? { ...f, status } : f))
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update feedback status.');
    }
  };

  // Gate UI when not signed in as admin
  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[#9A3412] mb-1">
              <ShieldCheck className="w-4 h-4" /> Curator &amp; Admin Console
            </div>
            <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
              {statusMode === 'needs_claim'
                ? 'Initialize Admin Access'
                : 'Curator Sign-In'}
            </h1>
            <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
              {statusMode === 'needs_claim'
                ? 'No admin password is set yet. Claim curator ownership for this deployment to unlock record verification, GPS tagging, and AI summary review.'
                : 'Enter the curator passcode to manage Tamil Nadu business records, GPS coordinates, and editorial audits.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {statusMode === 'needs_claim' && (
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Curator Name</label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                {statusMode === 'needs_claim' ? 'Create Admin Password (min 8 chars)' : 'Admin Passcode / Password'}
              </label>
              <input
                type="password"
                required
                minLength={statusMode === 'needs_claim' ? 8 : 1}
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
              disabled={authSubmitting || statusMode === 'loading'}
              className="w-full py-2.5 text-sm font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800 disabled:opacity-50"
            >
              {authSubmitting
                ? 'Verifying...'
                : statusMode === 'needs_claim'
                ? 'Claim Curator Access'
                : 'Unlock Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-[#9A3412]">
            Editorial Operations
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1917]">
            Gazetteer Curator Console
          </h1>
        </div>

        <button
          type="button"
          onClick={onAdminLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-stone-300 rounded-lg text-stone-700 hover:bg-stone-100 self-start"
        >
          <LogOut className="w-3.5 h-3.5" /> Lock Console
        </button>
      </div>

      {/* Sub-navigation */}
      <nav className="flex flex-wrap gap-2 border-b border-stone-200 pb-3" aria-label="Admin sections">
        {(
          [
            ['overview', 'Overview'],
            ['businesses', 'Businesses & Verification'],
            ['quality', 'Data Quality & Duplicates'],
            ['summaries', 'AI Summaries'],
            ['audit', 'Feedback & Audit Logs'],
          ] as Array<[AdminTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              tab === id
                ? 'bg-[#1C1917] text-white border-[#1C1917]'
                : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {notice && (
        <div className="p-3 bg-[#14532D]/10 border border-[#14532D]/30 text-[#14532D] rounded-lg text-xs font-medium">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-lg text-xs">
          {actionError}
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <div className="text-xs text-stone-500">Businesses</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#1C1917] mt-1">
                {overview.counts.businesses}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {overview.qualitySummary.verified_businesses} verified
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <div className="text-xs text-stone-500">Verified GPS Pins</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#1C1917] mt-1">
                {overview.qualitySummary.verified_coordinates}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {overview.qualitySummary.missing_coordinates} awaiting GPS
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <div className="text-xs text-stone-500">AI Grounded Summaries</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#1C1917] mt-1">
                {overview.counts.summaries}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {overview.counts.geminiEmbeddings} Gemini vectors
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4">
              <div className="text-xs text-stone-500">Flagged / Feedback</div>
              <div className="font-mono tabular-nums text-2xl font-semibold text-[#9A3412] mt-1">
                {overview.qualitySummary.malformed_names} / {overview.counts.openFeedback}
              </div>
              <div className="text-xs text-stone-500 mt-1">
                {overview.qualitySummary.duplicate_candidates} duplicate pairs
              </div>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#1C1917] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#1E3A8A]" />
                  AI Indexing &amp; Summarization Jobs
                </h2>
                <p className="text-xs text-stone-600 mt-1">
                  Provider status:{' '}
                  <span className="font-mono text-stone-900">
                    {overview.aiProviderConfigured ? 'Gemini API Active' : 'Local Deterministic Fallback'}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => handleAiBatch('summarize')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white rounded-lg disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiBusy ? 'Processing...' : 'Summarize Next 5 Places'}
                </button>
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => handleAiBatch('embed')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-stone-300 bg-white text-stone-800 rounded-lg disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Embed Next 5 Places
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BUSINESSES & VERIFICATION */}
      {tab === 'businesses' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <input
              type="text"
              value={bizFilter}
              onChange={(e) => setBizFilter(e.target.value)}
              placeholder="Filter businesses by name, city, or dish..."
              className="flex-1 max-w-md px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg"
            />
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white rounded-lg self-start"
            >
              <Plus className="w-4 h-4" /> Add New Business
            </button>
          </div>

          {showCreateForm && (
            <form
              onSubmit={handleCreateBusiness}
              className="bg-white border border-stone-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              <input
                type="text"
                required
                placeholder="Canonical Business Name"
                value={newBiz.canonicalName}
                onChange={(e) => setNewBiz({ ...newBiz, canonicalName: e.target.value })}
                className="px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
              <select
                value={newBiz.cityId}
                onChange={(e) => setNewBiz({ ...newBiz, cityId: e.target.value })}
                className="px-3 py-2 text-sm border border-stone-300 rounded-lg"
              >
                {cities.map((c) => (
                  <option key={c.city_id} value={c.city_id}>
                    {c.city_name}
                  </option>
                ))}
              </select>
              <select
                value={newBiz.primaryCategory}
                onChange={(e) => setNewBiz({ ...newBiz, primaryCategory: e.target.value })}
                className="px-3 py-2 text-sm border border-stone-300 rounded-lg"
              >
                <option value="Iconic Business">Iconic Business</option>
                <option value="Roadside Eatery">Roadside Eatery</option>
                <option value="Traditional Item Shop">Traditional Item Shop</option>
              </select>
              <input
                type="text"
                required
                placeholder="Street / Area Location"
                value={newBiz.areaLocation}
                onChange={(e) => setNewBiz({ ...newBiz, areaLocation: e.target.value })}
                className="px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Signature Items Summary"
                value={newBiz.signatureItemsSummary}
                onChange={(e) => setNewBiz({ ...newBiz, signatureItemsSummary: e.target.value })}
                className="md:col-span-2 px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-3.5 py-2 text-xs border border-stone-300 rounded-lg"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#1C1917] text-white rounded-lg">
                  Save Record
                </button>
              </div>
            </form>
          )}

          {editingBiz && (
            <form
              onSubmit={handleSaveVerification}
              className="bg-[#F2EDE4] border border-stone-300 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-[#1C1917]">
                  Verify &amp; Geotag: {editingBiz.canonical_name} ({editingBiz.city_name})
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingBiz(null)}
                  className="text-xs text-stone-600 underline"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-stone-600 mb-1">Status</label>
                  <select
                    value={verifyForm.status}
                    onChange={(e) => setVerifyForm({ ...verifyForm, status: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                  >
                    <option value="verified">verified</option>
                    <option value="pending_review">pending_review</option>
                    <option value="flagged">flagged</option>
                    <option value="unverified">unverified</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-stone-600 mb-1">Verified Latitude</label>
                  <input
                    type="text"
                    placeholder="e.g. 9.9195"
                    value={verifyForm.latitude}
                    onChange={(e) => setVerifyForm({ ...verifyForm, latitude: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-600 mb-1">Verified Longitude</label>
                  <input
                    type="text"
                    placeholder="e.g. 78.1193"
                    value={verifyForm.longitude}
                    onChange={(e) => setVerifyForm({ ...verifyForm, longitude: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-stone-300 rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Opening Hours (e.g. 07:00 AM - 10:00 PM)"
                  value={verifyForm.openingHours}
                  onChange={(e) => setVerifyForm({ ...verifyForm, openingHours: e.target.value })}
                  className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Contact Phone"
                  value={verifyForm.contactPhone}
                  onChange={(e) => setVerifyForm({ ...verifyForm, contactPhone: e.target.value })}
                  className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Curator Editorial Notes"
                  value={verifyForm.editorialNotes}
                  onChange={(e) => setVerifyForm({ ...verifyForm, editorialNotes: e.target.value })}
                  className="px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-lg"
                >
                  Save Verification &amp; GPS
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-stone-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3EFE6] text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="py-3 px-4 font-medium">Business</th>
                  <th className="py-3 px-4 font-medium">City</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">GPS</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {bizList.map((b) => (
                  <tr key={b.business_id} className="hover:bg-stone-50">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectBusiness(b.business_id)}
                        className="font-medium text-[#1C1917] hover:underline text-left"
                      >
                        {b.canonical_name}
                      </button>
                      <div className="font-mono text-[11px] text-stone-400">{b.business_id}</div>
                    </td>
                    <td className="py-3 px-4 text-stone-700">{b.city_name}</td>
                    <td className="py-3 px-4 text-stone-600">{b.primary_category}</td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          b.verification_status === 'verified'
                            ? 'text-[#14532D] font-medium'
                            : 'text-stone-500'
                        }
                      >
                        {b.verification_status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-600">
                      {b.latitude !== null && b.longitude !== null
                        ? `${b.latitude.toFixed(3)}, ${b.longitude.toFixed(3)}`
                        : 'Missing'}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openVerifyEditor(b)}
                        className="px-2.5 py-1 border border-stone-300 rounded text-stone-800 hover:bg-stone-100"
                      >
                        Verify / GPS
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBusiness(b.business_id, b.canonical_name)}
                        aria-label={`Delete ${b.canonical_name}`}
                        className="p-1 text-stone-400 hover:text-red-700 align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: DATA QUALITY & DUPLICATES */}
      {tab === 'quality' && qualityReport && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#9A3412]" />
              Flagged CSV Anomalies ({qualityReport.flagged_records.length})
            </h2>
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {qualityReport.flagged_records.map((item) => (
                <div key={item.business_id} className="border border-stone-200 rounded-lg p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => onSelectBusiness(item.business_id)}
                      className="font-semibold text-[#1E3A8A] hover:underline"
                    >
                      {item.canonical_name}
                    </button>
                    <span className="font-mono text-stone-500">
                      {item.business_id} · {item.city_name}
                    </span>
                  </div>
                  <div className="text-stone-600">{item.detail}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              Candidate Duplicate Pairs ({qualityReport.duplicates.length})
            </h2>
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {qualityReport.duplicates.map((dup, idx) => (
                <div key={idx} className="border border-stone-200 rounded-lg p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between text-stone-500">
                    <span>{dup.city_name}</span>
                    <span className="font-mono text-[#9A3412]">Similarity: {dup.similarity}</span>
                  </div>
                  <div className="font-medium text-stone-900">
                    <button
                      type="button"
                      onClick={() => onSelectBusiness(dup.business_a_id)}
                      className="underline text-[#1E3A8A]"
                    >
                      {dup.business_a_name}
                    </button>{' '}
                    ↔{' '}
                    <button
                      type="button"
                      onClick={() => onSelectBusiness(dup.business_b_id)}
                      className="underline text-[#1E3A8A]"
                    >
                      {dup.business_b_name}
                    </button>
                  </div>
                  <div className="text-stone-600">{dup.reason}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: AI SUMMARIES */}
      {tab === 'summaries' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              Generated Grounded Summaries ({summaries.length})
            </h2>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => handleAiBatch('summarize')}
              className="px-4 py-2 text-xs font-medium bg-[#1E3A8A] text-white rounded-lg disabled:opacity-50"
            >
              {aiBusy ? 'Generating...' : 'Generate Next 5 Summaries'}
            </button>
          </div>
          {summaries.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-sm text-stone-600">
              No summaries generated yet. Click &ldquo;Generate Next 5 Summaries&rdquo; to produce grounded profiles.
            </div>
          ) : (
            <div className="space-y-3">
              {summaries.map((s) => (
                <div key={s.business_id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectBusiness(s.business_id)}
                      className="font-serif text-base font-semibold text-[#1C1917] hover:underline"
                    >
                      {s.canonical_name} ({s.city_name})
                    </button>
                    <span className="font-mono text-stone-500">
                      {s.model_provider} · {s.review_status}
                    </span>
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed">{s.summary_text}</p>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSummaryReview(s.business_id, 'approved')}
                      className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium border border-[#14532D] text-[#14532D] rounded-md"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSummaryReview(s.business_id, 'rejected')}
                      className="px-3 py-1 text-xs font-medium border border-stone-300 text-stone-700 rounded-md"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: FEEDBACK & AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              Community Feedback ({feedbackRows.length})
            </h2>
            {feedbackRows.length === 0 ? (
              <p className="text-xs text-stone-500">No community feedback submitted yet.</p>
            ) : (
              <div className="space-y-2.5">
                {feedbackRows.map((fb) => (
                  <div key={fb.feedback_id} className="border border-stone-200 rounded-lg p-3 text-xs space-y-1.5">
                    <div className="flex justify-between text-stone-500">
                      <span>{fb.feedback_type} · {fb.canonical_name || 'General'}</span>
                      <span className="font-mono">{fb.status}</span>
                    </div>
                    <p className="text-stone-800">{fb.comment}</p>
                    {fb.status === 'open' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleFeedbackStatus(fb.feedback_id, 'reviewed')}
                          className="px-2.5 py-1 border border-stone-300 rounded text-stone-700"
                        >
                          Mark Reviewed
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFeedbackStatus(fb.feedback_id, 'resolved')}
                          className="px-2.5 py-1 border border-[#14532D] text-[#14532D] rounded"
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
              Admin Audit Logs ({auditLogs.length})
            </h2>
            <div className="space-y-2 max-h-[460px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.log_id}
                  className="border-b border-stone-100 pb-2 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-medium text-[#1E3A8A]">{log.action}</span>{' '}
                    <span className="text-stone-700">
                      on {log.target_type} ({log.target_id})
                    </span>
                    <div className="text-[11px] text-stone-500">by {log.actor_id}</div>
                  </div>
                  <span className="font-mono text-[11px] text-stone-400 shrink-0">
                    {log.created_at.slice(0, 16)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
