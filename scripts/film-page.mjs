// Baut die Seite, die am iPhone im WebView den Film zu einer Tour zeichnet (src/film/page.ts, nicht in Git).
// Läuft nach jedem „npm ci“ von selbst. Nach Änderungen an src/film/engine.ts: node scripts/film-page.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (!existsSync('node_modules/typescript')) {
  console.warn('film-page: TypeScript fehlt (Installation ohne Entwicklungspakete), src/film/page.ts wurde nicht gebaut');
  process.exit(0);
}
const { default: ts } = await import('typescript');
const engine = ts.transpileModule(readFileSync('src/film/engine.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
if (/\brequire\(/.test(engine)) throw new Error('src/film/engine.ts darf nur Typen importieren');
const bridge = readFileSync('src/film/bridge.js', 'utf8');
const lib = (f) => readFileSync(`node_modules/${f}`, 'utf8').replace(/\/\/# sourceMappingURL=.*$/m, '');
/** Skripttext so verändern, dass er im HTML nicht vorzeitig endet */
const script = (js) => `<script>${js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>`;

const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${lib('maplibre-gl/dist/maplibre-gl.css')}
html,body{margin:0;height:100%;overflow:hidden;background:transparent;-webkit-user-select:none;-webkit-touch-callout:none}#film{position:fixed;inset:0;overflow:hidden}</style></head>
<body><div id="film"></div>
${script(lib('maplibre-gl/dist/maplibre-gl.js'))}${script(lib('mp4-muxer/build/mp4-muxer.js'))}
${script(`const engine = (() => { const exports = {}; ${engine}; return exports; })();\n${bridge}`)}</body></html>`;

// Nur ASCII, sonst speichert die JavaScript-Maschine des iPhones den Text doppelt so groß
const text = JSON.stringify(html).replace(/[\u007f-\uffff]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
writeFileSync('src/film/page.ts', `// Erzeugt von scripts/film-page.mjs\nexport const FILM_PAGE: string = ${text};\n`);
console.log(`src/film/page.ts: ${(text.length / 1e6).toFixed(1)} MB`);
