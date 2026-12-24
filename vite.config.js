import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Every build gets a unique id. The TV polls /version.json and reloads
// itself when the id changes — that's the over-the-air update.
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || `local-${Date.now().toString(36)}`;
const BUILT_AT = new Date().toISOString();

const versionFile = () => ({
  name: 'edt-version-file',
  enforce: 'post',
  // `assets`: what a store screen keeps a copy of, so it can run this version offline
  // and go back to it later (the dashboard's own files aren't needed there).
  generateBundle(_o, bundle) {
    const assets = Object.keys(bundle).filter((f) => /^assets\/.+\.(js|css|woff2?|svg|png|webp|jpg)$/.test(f) && !/\/(AdminApp|pdf|Promoter|PhoneBooth)[-.]/.test(f)).map((f) => `/${f}`);
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID, builtAt: BUILT_AT, assets }) });
  },
});

export default defineConfig({
  plugins: [react(), versionFile()],
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
    __BUILT_AT__: JSON.stringify(BUILT_AT),
  },
});
