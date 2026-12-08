# Full-Stack Error Diagnostics & Resilience Plan

A comprehensive reliability pass across the Tamil Nadu Gazetteer frontend, map renderer, reader/admin workflows, and AI search/guide backend so every route fails gracefully, logs cleanly, and surfaces clear status notices to the user.

## User Review & Critical Decisions

> [!IMPORTANT]
> The diagnostic findings and recovery behaviors below reflect the preferences confirmed during clarification. Approve this plan to apply the fixes and run full verification.

- **Confirmed Decision 1 (Diagnostic Scope)**: Perform an end-to-end diagnostic and hardening pass across the UI rendering layer, AI Search & AI Local Guide pipelines, Leaflet Map Explorer, Admin Console & Sign-In flows, and backend REST routes.
- **Confirmed Decision 2 (Discovery Method)**: Inspect all routes, build/lint diagnostics, and runtime logs automatically to resolve every verified issue in one pass.
- **Confirmed Decision 3 (AI Fallback Behavior)**: Show a clear, factual status notice in the UI whenever live Gemini calls encounter transient availability errors (`503` / `429`) and smoothly use the deterministic local keyword/TF-IDF fallback.

## 1. Overview & Core Concept

- **What It Delivers**: Eliminates silent failures, unhandled promise rejections, blank-screen rendering risks, Leaflet container sizing glitches, and unclear AI fallback states across the entire platform.
- **Target Audience**: Everyday travelers using search/maps/guide, registered readers managing bookmarks, and curators administering records and GPS coordinates.
- **Key Value**: Users never encounter unexplained broken panels or silent failures; every network, map, auth, or AI state produces clear visual feedback and a working recovery path.

## 2. User Experience & Visual Design

- **Key User Flows**:
  - **AI Search & Local Guide**: When Gemini responds normally, results indicate live AI parsing/grounding. If a live Gemini call hits a transient `503` or rate limit after a short retry, the server automatically completes the request via deterministic local retrieval and returns an explicit fallback notice banner on a warm archival background (`#F3EFE6`) so the user understands why local mode ran.
  - **Map Explorer & City Maps**: OpenStreetMap tiles resize automatically with layout changes via `ResizeObserver`, surface a clean inline notice if map tiles fail to load offline, and maintain distinct markers for city hubs versus verified business GPS points.
  - **Account & Admin Workflows**: Every create, verify, delete, bookmark, preference update, and tab switch validates inputs, disables double-submits, catches failed requests cleanly, and handles expired sessions by prompting re-authentication without losing app navigation.
  - **Global Fault Protection**: A top-level React Error Boundary catches unexpected UI exceptions and displays an editorial recovery card with a single reset action instead of a blank screen.
- **Visual Identity & Typography**: Preserves the Archival Warm Paper palette (`#FBF9F5` canvas, `#F3EFE6` secondary surface, `#1C1917` charcoal ink, `#1E3A8A` Deep Lapis primary, `#9A3412` Terracotta accent, `#14532D` Forest Ink verification), `Playfair Display` + `Plus Jakarta Sans` + `IBM Plex Mono` (`tabular-nums`), and zero-pill unboxed metadata discipline.

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Transient AI Retry + Explicit Fallback Metadata**:
  - *Chosen Approach*: Retry transient `503`/`429` Gemini responses once with short backoff (~400 ms), then fall back cleanly to deterministic NLU/retrieval while returning structured `aiStatus` (`"live"` vs `"fallback"`) and `statusNote` fields to the UI.
  - *Why*: Avoids hanging requests during temporary model capacity spikes while keeping users transparently informed.
  - *Alternatives Considered*: Failing hard with HTTP 500 (blocks user discovery) or silent fallback without UI status (confusing when live AI is unavailable).
- **Decision 2 — Unhandled Promise & JSON Error Middleware Sweep**:
  - *Chosen Approach*: Add structured Express JSON error handling for malformed request payloads and consistent `try/catch` + UI error states on every asynchronous frontend fetch.
  - *Why*: Prevents browser console uncaught rejections and guarantees the frontend never tries to parse an HTML error page as JSON.
  - *Alternatives Considered*: Handling errors only on form submits.
- **Decision 3 — Defensive Map & Image Lifecycle**:
  - *Chosen Approach*: Add `ResizeObserver` invalidation and tile-error handling in the Leaflet wrapper, plus prop-change reset for fallback editorial images and native `import.meta.dirname` resolution in the Vite config.
  - *Why*: Prevents half-rendered map canvases on tab switches and eliminates Vite config warnings.

## 4. Technical Architecture & Data Strategy

```
┌──────────────────────────────────────────────────────────────────────┐
│                         React SPA Shell                              │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Global Error Boundary (Fallback Recovery View)                │  │
│  │   ├─ Top Navigation + Route State + In-Memory Bearer Tokens    │  │
│  │   ├─ Discovery / Cities / Evidence / Account / Admin Views     │  │
│  │   │    └─ Explicit Loading, Error & Session-Expiry Handlers    │  │
│  │   ├─ AI Search & Guide Views (Displays Live vs Fallback Note)  │  │
│  │   └─ Leaflet Map Wrapper (ResizeObserver + Tile Error Guard)   │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ JSON / Bearer HTTPS
┌──────────────────────────────────▼───────────────────────────────────┐
│                    Express REST API (/api/v1)                        │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  JSON Parse Guard & Global Error Middleware (Always JSON)      │  │
│  │   ├─ Rate Limiting + Parameterized SQLite Queries              │  │
│  │   ├─ RBAC Guards (User & Admin Bearer Verification)            │  │
│  │   └─ AI Orchestrator (Retry 503/429 -> Deterministic Fallback) │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │   SQLite WAL + FTS5 + Vec   │
                    └─────────────────────────────┘
```

- **Data Model & State**: Preserves the normalized SQLite catalog, verification statuses, verified GPS coordinates (`NULL` until admin-verified), user bookmarks/preferences, and admin audit logs intact.
- **Interactive State Mapping**: Every view initializes cleanly from API state, clears stale error notices on retry, syncs default selections (such as initial city options in admin forms) after asynchronous catalog loading completes, and handles expired tokens gracefully.
- **Security & Privacy Safeguards**:
  - API keys and signing secrets remain exclusively on the server and are never returned to the browser.
  - All database queries use parameterized SQLite statements and validate incoming request shapes, returning safe JSON errors without exposing stack traces.
  - Protected reader and curator actions verify signed Bearer tokens stored strictly in React memory rather than browser web storage.
