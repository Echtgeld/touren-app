// Legt die Karten- und Datenbank-Bibliothek für die PC-Seite in public/vendor ab (vor jedem Web-Bau).
// Beide werden als fertige Skripte geladen: Metro würde den Hintergrund-Prozess der Karte beim Umwandeln beschädigen.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = 'public/vendor';
mkdirSync(out, { recursive: true });
for (const f of ['maplibre-gl.js', 'maplibre-gl.css']) copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `${out}/${f}`);
copyFileSync('node_modules/sql.js/dist/sql-wasm.js', `${out}/sql-wasm.js`);
const wasm = readFileSync('node_modules/sql.js/dist/sql-wasm.wasm').toString('base64');
writeFileSync(`${out}/sql-wasm-data.js`, `window.summitSqlWasm = '${wasm}';\n`);

// Version der PC-Seite: Datum und Uhrzeit des Baus
const now = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
writeFileSync('src/buildInfo.web.ts', `// Erzeugt von scripts/web-vendor.mjs\nexport const BUILD_NUMBER: number = 0;\nexport const BUILD_DATE: string = '${now}';\n`);
