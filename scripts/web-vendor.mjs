// Legt die Karten- und Datenbank-Bibliothek für die PC-Seite in public/vendor ab (vor jedem Web-Bau).
// Beide werden als fertige Skripte geladen: Metro würde den Hintergrund-Prozess der Karte beim Umwandeln beschädigen.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = 'public/vendor';
mkdirSync(out, { recursive: true });
for (const f of ['maplibre-gl.js', 'maplibre-gl.css']) copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `${out}/${f}`);
copyFileSync('node_modules/sql.js/dist/sql-wasm.js', `${out}/sql-wasm.js`);
const wasm = readFileSync('node_modules/sql.js/dist/sql-wasm.wasm').toString('base64');
writeFileSync(`${out}/sql-wasm-data.js`, `window.summitSqlWasm = '${wasm}';\n`);
