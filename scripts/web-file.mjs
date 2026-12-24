// Packt den Web-Bau (dist/) in eine einzige Datei, die sich am PC per Doppelklick öffnen lässt.
// Aufruf: node scripts/web-file.mjs [Ziel], vorher „npm run web:build“.
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

// Der Dateiname trägt dieselbe Version wie die Anzeige in der App, z. B. „Summit-PC 2026-12-22 21-01.html“
const built = readFileSync('src/buildInfo.web.ts', 'utf8').match(/(\d{2})\.(\d{2})\.(\d{4}), (\d{2}):(\d{2})/);
if (!built) throw new Error('Keine Version in src/buildInfo.web.ts, zuerst „npm run web:build“ ausführen');
const [, day, month, year, hour, minute] = built;
const target = process.argv[2] ?? `dist/Summit-PC ${year}-${month}-${day} ${hour}-${minute}.html`;
// ältere Fassungen im Ausgabeordner entfernen, damit nur die neueste dort liegt
for (const f of readdirSync('dist')) if (/^Summit-PC.*\.html$/.test(f)) rmSync(join('dist', f));
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.gif': 'image/gif' };
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

// Bilder der Bibliotheken direkt einsetzen
const assets = existsSync('dist/assets') ? walk('dist/assets').map((f) => [f.slice('dist'.length), `data:${MIME[extname(f)] ?? 'application/octet-stream'};base64,${readFileSync(f).toString('base64')}`]) : [];

/** Skripttext so verändern, dass er im HTML nicht vorzeitig endet */
const safe = (js) => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

function script(src) {
  let js = readFileSync(join('dist', src), 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '');
  if (src.includes('/_expo/')) {
    for (const [name, data] of assets) js = js.split(name).join(data);
    // Adresse der Seite über den Ersatz aus index.html lesen (siehe dort)
    js = js.replace(/\bwindow\.location\b/g, 'window.summitLocation').replace(/\bwindow\?\.location\b/g, 'window.summitLocation')
      .replace(/\{\s*location(?::([\w$]+))?\s*\}\s*=\s*window\b/g, (_, name) => `{summitLocation:${name ?? 'location'}}=window`);
  }
  return safe(js);
}

let late = '';
let html = readFileSync('dist/index.html', 'utf8')
  .replace(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g, (_, href) => `<style>${readFileSync(join('dist', href), 'utf8')}</style>`)
  .replace(/<link rel="(?:preload|icon|shortcut icon)"[^>]*>/g, '')
  .replace(/<script src="([^"]+)"( defer)?[^>]*><\/script>/g, (_, src, defer) => {
    const tag = `<script>${script(src)}</script>`;
    if (!defer) return tag;
    late += tag;
    return '';
  });
html = html.replace('</body>', () => `${late}</body>`);
html = html.replace('</head>', () => `<link rel="icon" href="data:image/png;base64,${readFileSync('assets/favicon.png').toString('base64')}"></head>`);
if (/(?:src|href)="\//.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw new Error('Es fehlen noch eingebettete Dateien');
writeFileSync(target, html);
console.log(`${target}: ${(html.length / 1e6).toFixed(1)} MB`);
