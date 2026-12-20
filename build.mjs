// Fügt alle Quelldateien zu einer einzigen index.html zusammen. Keine Abhängigkeiten.
import { readFileSync as lies, writeFileSync } from 'node:fs';
const q = (n) => lies(new URL(`./src/${n}`, import.meta.url), 'utf8');
let html = q('template.html');
for (const [marke, datei] of [['/*STIL*/', 'style.css'], ['/*ENGINE*/', 'engine.js'], ['/*BEISPIEL*/', 'beispiel.js'], ['/*APP*/', 'app.js']]) {
  const inhalt = q(datei);
  if (/<\/(script|style)/i.test(inhalt)) throw new Error(`${datei} enthält ein schließendes Tag`);
  if (html.split(marke).length !== 2) throw new Error(`Marke ${marke} fehlt`);
  html = html.replace(marke, () => inhalt);
}
writeFileSync(new URL('./index.html', import.meta.url), html);
console.log(`index.html geschrieben, ${Math.round(html.length / 1024)} KB`);
