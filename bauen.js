// Baut index.html aus den Dateien in src/. Start: node bauen.js   (nur prüfen, nichts schreiben: node bauen.js --pruefen)
// Veröffentlicht und ausgeliefert wird weiterhin nur die eine index.html. Geändert wird nur in src/.
// src/seite.html ist das Gerüst. Eine Zeile "@@ js/daten.js" darin wird durch den Inhalt von src/js/daten.js ersetzt, unverändert und in dieser Reihenfolge.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, 'src'), ziel = path.join(__dirname, 'index.html');

function bauen() {
  const benutzt = new Set(['seite.html']);
  const html = fs.readFileSync(path.join(src, 'seite.html'), 'utf8').replace(/^@@ (.+)\n/gm, (zeile, name) => {
    if (benutzt.has(name)) throw new Error('Doppelt eingefügt: ' + name);
    benutzt.add(name);
    const text = fs.readFileSync(path.join(src, name), 'utf8');
    if (!text.endsWith('\n')) throw new Error('Zeilenumbruch am Ende fehlt: ' + name);
    return text;
  });
  const vorhanden = fs.readdirSync(src, { recursive: true, withFileTypes: true }).filter(d => d.isFile())
    .map(d => path.relative(src, path.join(d.parentPath || d.path, d.name)).split(path.sep).join('/'));
  const vergessen = vorhanden.filter(n => !benutzt.has(n));
  if (vergessen.length) throw new Error('Nicht in src/seite.html eingefügt: ' + vergessen.join(', '));
  return html;
}
module.exports = { bauen };
if (require.main !== module) return;

const html = bauen(), vorher = fs.existsSync(ziel) ? fs.readFileSync(ziel, 'utf8') : '';
if (process.argv.includes('--pruefen')) {
  if (html !== vorher) { console.error('index.html passt nicht zu src/. Bitte "node bauen.js" ausführen.'); process.exit(1); }
  console.log('ok  index.html entspricht src/');
} else if (html === vorher) console.log('index.html ist schon aktuell.');
else { fs.writeFileSync(ziel, html); console.log('index.html gebaut, ' + Math.round(Buffer.byteLength(html) / 1024) + ' KB'); }
