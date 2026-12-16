Sitework - desktop app (Electron)

Build on your own computer (needs Node.js 20 or newer):
  npm install
  npm run dist
Results appear in the dist folder:
  Windows: one portable .exe (build on Windows)
  macOS:   a .dmg (build on a Mac; unsigned, so right-click Open the first time)
  Linux:   an .AppImage (build on Linux)

Build without installing anything:
  1. Create a free GitHub repository and upload everything in this folder,
     including the hidden .github folder.
  2. Open the Actions tab and run "Build apps" (it also runs on every push).
  3. When it finishes, download the three apps from the run's Artifacts section.

Run without building:  npm install, then npm start
Saved jobs are stored inside the app's own data folder on each computer.
