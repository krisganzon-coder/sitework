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

Run calculation tests:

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

Storage remains device-local and works offline. This phase does not add accounts, cloud sync or payment dependencies.

Run storage regression tests with:

```sh
npm test
```
