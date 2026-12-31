# Sitework

Surveying and construction tools for the field.

## Development

Requirements: Node.js 20 or newer and npm.

Install dependencies:

```sh
npm install
```

Run the web development server:

```sh
npm run dev
```

Build the production web/PWA bundle:

```sh
npm run build
```

Preview the production bundle:

```sh
npm run preview
```

Run calculation and regression tests:

```sh
npm test
```

Run the Electron desktop app against the production bundle:

```sh
npm run desktop
```

Package desktop installers:

```sh
npm run dist
```

## Project foundation

The current Sitework interface and its existing calculation workflows are retained. Pure geospatial helpers are in `public/scripts/geo.js` and are shared by the app and Node's built-in test runner. The remaining application logic is kept in `public/scripts/sitework-app.js` while it is incrementally decomposed into feature modules.

The Vite build outputs the web app to `dist/`. PWA assets are copied into the production output, and Electron loads that same output so web and desktop use one build artifact.

## Safety

Surveying outputs are calculation aids. Verify critical results against control points, project records, and applicable standards.

## Local data storage

Sitework stores jobs, preferences, report branding and site-photo blobs locally in IndexedDB. The first launch after this update migrates existing `fst-jobs` and supported preferences from `localStorage`; the legacy entries are removed only after the migration succeeds.

Use **Jobs → Full backup and restore** to export all jobs, settings and photos as a portable JSON backup. Keep a copy outside the browser/device. Restoring a backup replaces the current local Sitework data on that device.

Storage remains device-local and works offline. Phase 2 adds no accounts or cloud sync.

## Phase 3 cloud foundation

The Phase 3 branch adds a reviewed Supabase schema and access-model documentation for optional accounts, workspaces, projects, versioned jobs and private attachments. Cloud sync is opt-in and is not wired into the app yet. Local IndexedDB remains the source of truth until the sync queue, conflict recovery and user controls are implemented and tested.

See [Supabase setup and sync contract](supabase/README.md) for the hosted schema status and opt-in sync contract.
