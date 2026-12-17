import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Der Build landet als eine einzige HTML-Datei in dist/ und lässt sich per Doppelklick starten.
export default defineConfig({
  base: './',
  plugins: [
    // Die Weiterleitung aus der Vorlage darf nicht in den Build, sonst leitet er auf sich selbst weiter
    { name: 'strip-dev-only', apply: 'build', transformIndexHtml: { order: 'pre', handler: (html) => html.replace(/<!-- dev-only[\s\S]*?\/dev-only -->\n?/, '') } },
    viteSingleFile(),
  ],
  build: { target: 'es2022', assetsInlineLimit: 10_000_000 },
});
