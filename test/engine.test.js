const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

const H = '2026-12-20';
const tag = (n) => E.plusTage(H, n);
const ap = (w = {}) => E.neuerEintrag('arbeitspakete', { name: 'AP', startB: tag(-30), endeB: tag(30), startP: tag(-30), endeP: tag(30),
  euroPlan: 1000, euroIst: 100, euroErwartet: 1000, ptPlan: 10, ptIst: 1, ptErwartet: 10, bestaetigt: H, ...w });
const ms = (w = {}) => E.neuerEintrag('meilensteine', { name: 'Ende', basis: tag(60), prognose: tag(60), ende: true, bestaetigt: H, ...w });
const dep = (w = {}) => E.neuerEintrag('abhaengigkeiten', { name: 'API', bedarf: tag(50), prognose: tag(40), status: 'zugesagt', bestaetigt: H, ...w });
const projekt = (w = {}) => E.neuesProjekt({ name: 'P', arbeitspakete: [ap()], meilensteine: [ms()], ...w });
const farbe = (p) => E.lage(p, H).farbe;

test('Datum: ungültige Tage, Schaltjahr und Sommerzeit', () => {
  assert.equal(E.istDatum('2026-02-30'), false);
  assert.equal(E.istDatum('2028-02-29'), true);
  assert.equal(E.istDatum('20.12.2026'), false);
  assert.equal(E.istDatum('0202-12-20'), false);
  assert.equal(E.tageZwischen('2027-03-27', '2027-03-29'), 2);
  assert.equal(E.plusTage('2026-12-31', 1), '2027-01-01');
});

test('Ampelgrenzen liegen genau bei 50 % und 100 % der Toleranz', () => {
  for (const [abw, soll] of [[-20, 'gruen'], [0, 'gruen'], [5, 'gruen'], [5.01, 'gelb'], [10, 'gelb'], [10.01, 'rot'], [null, 'grau']])
    assert.equal(E.ampelAbweichung(abw, 10), soll, String(abw));
  assert.equal(E.ampelAbweichung(0, 0), 'gruen');
  assert.equal(E.ampelAbweichung(1, 0), 'rot');
  assert.equal(E.ampelAbweichung(1, null), 'grau');
});

test('Gesundes Projekt ist grün, leeres Projekt nie', () => {
  assert.equal(farbe(projekt()), 'gruen');
  assert.equal(farbe(E.neuesProjekt({ name: 'leer' })), 'grau');
});

test('Verstrichene Prognose ohne Vollzug zählt als heute', () => {
  const p = projekt({ meilensteine: [ms({ basis: tag(-11), prognose: tag(-11) })] });
  assert.equal(E.zeitStand(p, H).abw, 11);
  assert.equal(farbe(p), 'rot');
  p.meilensteine[0].ist = tag(-11);
  assert.equal(E.zeitStand(p, H).farbe, 'gruen');
});

test('Endtermin: keiner oder mehrere ergeben grau', () => {
  assert.equal(E.zeitStand(projekt({ meilensteine: [] }), H).farbe, 'grau');
  assert.equal(E.zeitStand(projekt({ meilensteine: [ms(), ms()] }), H).farbe, 'grau');
});

test('Veraltet entwertet Grün, verdeckt aber weder Gelb noch Rot', () => {
  const alt = tag(-15);
  assert.equal(E.zeitStand(projekt({ meilensteine: [ms({ bestaetigt: alt })] }), H).farbe, 'grau');
  assert.equal(E.zeitStand(projekt({ meilensteine: [ms({ bestaetigt: tag(-14) })] }), H).farbe, 'gruen');
  assert.equal(E.zeitStand(projekt({ meilensteine: [ms({ bestaetigt: alt, prognose: tag(80) })] }), H).farbe, 'rot');
  assert.equal(E.zeitStand(projekt({ meilensteine: [ms({ bestaetigt: alt, prognose: tag(66) })] }), H).farbe, 'gelb');
});

test('Zwischenmeilenstein über Toleranz macht das Projekt gelb, nicht rot', () => {
  assert.equal(farbe(projekt({ meilensteine: [ms(), ms({ ende: false, basis: tag(10), prognose: tag(30) })] })), 'gelb');
});

test('Budget: Grenzen, Lücken, Ist über Erwartung und Plan null', () => {
  const b = (w) => E.budgetStand(projekt({ arbeitspakete: [ap(w)] }), 'euro', H);
  assert.equal(b({ euroErwartet: 1050 }).farbe, 'gruen');
  assert.equal(b({ euroErwartet: 1051 }).farbe, 'gelb');
  assert.equal(b({ euroErwartet: 1100 }).farbe, 'gelb');
  assert.equal(b({ euroErwartet: 1101 }).farbe, 'rot');
  assert.equal(b({ euroErwartet: null }).farbe, 'grau');
  assert.equal(b({ euroIst: 1200 }).pct, 20);
  assert.equal(b({ euroPlan: 0, euroErwartet: 0, euroIst: 0 }).farbe, 'gruen');
  assert.equal(b({ euroPlan: 0, euroErwartet: 5 }).farbe, 'rot');
  const teil = E.budgetStand(projekt({ arbeitspakete: [ap(), ap({ euroErwartet: null })] }), 'euro', H);
  assert.equal(teil.farbe, 'grau');
  assert.equal(teil.plan, 1000);
  assert.equal(E.budgetStand(projekt({ arbeitspakete: [ap({ euroErwartet: 1500 }), ap({ euroErwartet: null })] }), 'euro', H).farbe, 'rot');
});

test('Euro und Personentage werden getrennt bewertet und sind abschaltbar', () => {
  const p = projekt({ arbeitspakete: [ap({ ptErwartet: 20 })] });
  assert.equal(E.lage(p, H).euro.farbe, 'gruen');
  assert.equal(E.lage(p, H).pt.farbe, 'rot');
  p.mitPt = false;
  assert.equal(farbe(p), 'gruen');
});

test('Abhängigkeit: Puffer, kritisch, Richtung', () => {
  const a = ap({ kritisch: true });
  const mit = (w, kritisch = true) => { a.kritisch = kritisch; const d = dep({ apId: a.id, ...w }); return farbe(projekt({ arbeitspakete: [a], abhaengigkeiten: [d] })); };
  assert.equal(mit({}), 'gruen');
  assert.equal(mit({ prognose: tag(44) }), 'gruen');
  assert.equal(mit({ prognose: tag(45) }), 'gelb');
  assert.equal(mit({ prognose: tag(50) }), 'gelb');
  assert.equal(mit({ prognose: tag(51) }), 'rot');
  assert.equal(mit({ prognose: tag(51) }, false), 'gelb');
  assert.equal(mit({ prognose: tag(51), richtung: 'schulde' }), 'gelb');
  assert.equal(mit({ prognose: null }), 'grau');
  assert.equal(mit({ prognose: tag(99), status: 'geliefert' }), 'gruen');
  assert.equal(mit({ bedarf: tag(-3), prognose: tag(-10) }), 'rot');
});

test('Abhängigkeit: Frische, gefährdet, unbestätigt kurz vor Bedarf', () => {
  const p = projekt();
  const s = (w) => E.abhaengigkeitStand(p, dep(w), H);
  assert.equal(s({ bestaetigt: tag(-14) }).farbe, 'gruen');
  assert.equal(s({ bestaetigt: tag(-15) }).farbe, 'grau');
  assert.equal(s({ bedarf: tag(30), prognose: tag(10), bestaetigt: tag(-7) }).farbe, 'gruen');
  assert.equal(s({ bedarf: tag(30), prognose: tag(10), bestaetigt: tag(-8) }).farbe, 'grau');
  assert.equal(s({ status: 'gefaehrdet' }).farbe, 'gelb');
  assert.equal(s({ status: 'angefragt' }).farbe, 'gruen');
  assert.equal(s({ status: 'angefragt', bedarf: tag(30), prognose: tag(10) }).farbe, 'gelb');
});

test('Weitere Auslöser', () => {
  assert.equal(farbe(projekt({ arbeitspakete: [ap({ kritisch: true, endeP: tag(-1) })] })), 'gelb');
  assert.equal(farbe(projekt({ arbeitspakete: [ap({ endeP: tag(-1) })] })), 'gruen');
  const e = (s, w) => projekt({ [s]: [E.neuerEintrag(s, { name: 'x', ...w })] });
  assert.equal(farbe(e('entscheidungen', { faellig: tag(-1) })), 'gelb');
  assert.equal(farbe(e('entscheidungen', { faellig: H })), 'gruen');
  assert.equal(farbe(e('issues', { faellig: tag(-1), schwere: 'hoch' })), 'gelb');
  assert.equal(farbe(e('issues', { faellig: tag(-1), schwere: 'mittel' })), 'gruen');
  assert.equal(farbe(e('phasen', { geplant: tag(-1) })), 'gelb');
  assert.equal(farbe(e('phasen', { status: 'abgelehnt' })), 'rot');
  assert.equal(farbe(projekt({ bcStatus: 'nein' })), 'rot');
});

test('Eigene Ampel wird verglichen, aber nie überschrieben', () => {
  const p = projekt({ bcStatus: 'nein', ampel: 'gruen' });
  assert.equal(E.lage(p, H).abweichend, true);
  assert.equal(p.ampel, 'gruen');
});

test('Risiken: Erwartungswert, Reihenfolge und seltene Großschäden', () => {
  const r = (w) => E.neuerEintrag('risiken', { name: 'r', ...w });
  const p = projekt({ risiken: [r({ name: 'selten', wahrscheinlichkeit: 5, tage: 60, euro: 100 }), r({ name: 'häufig', wahrscheinlichkeit: 80, tage: 10, euro: 101 }), r({ name: 'leer' })] });
  const s = E.sortiereRisiken(p);
  assert.deepEqual(s.map((x) => x.r.name), ['häufig', 'selten', 'leer']);
  assert.deepEqual(s[1].s, { erwTage: 3, erwEuro: 5, sprengt: ['Termin'] });
  assert.deepEqual(s[0].s.sprengt, ['Budget']);
});

test('Fortschritt gewichtet nur, wenn überall Personentage geplant sind', () => {
  assert.deepEqual(E.fortschritt(projekt({ arbeitspakete: [ap({ ptPlan: 30, fortschritt: '100' }), ap({ ptPlan: 10 })] })), { wert: 75, gewichtet: true });
  assert.deepEqual(E.fortschritt(projekt({ arbeitspakete: [ap({ ptPlan: null, fortschritt: '100' }), ap()] })), { wert: 50, gewichtet: false });
  assert.equal(E.fortschritt(projekt({ arbeitspakete: [] })), null);
});

test('Nutzen und ADKAR', () => {
  assert.equal(E.nutzenGrad({ ausgang: 10, ziel: 4, istwert: 7 }), 50);
  assert.equal(E.nutzenGrad({ ausgang: 4, ziel: 4, istwert: 4 }), null);
  assert.equal(E.adkarHuerde({ a1: '4', d: '3', k: '1', a2: '1', r: '1' }), 'Desire');
  assert.equal(E.adkarHuerde({ a1: '4', d: '', k: '1', a2: '1', r: '1' }), 'Bewertung fehlt');
  assert.equal(E.adkarHuerde({ a1: '4', d: '4', k: '5', a2: '4', r: '4' }), 'Keine');
});

test('100 % nur mit abgenommenen Lieferobjekten', () => {
  const p = projekt();
  const lo = (abgenommen) => [{ name: 'x', kriterium: '', abgenommen }];
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', ap({ fortschritt: '100' })).fortschritt);
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', ap({ fortschritt: '100', lieferobjekte: lo(false) })).fortschritt);
  assert.deepEqual(E.pruefeEintrag(p, 'arbeitspakete', ap({ fortschritt: '100', lieferobjekte: lo(true) })), {});
});

test('Eingabeprüfung', () => {
  const p = projekt();
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', ap({ name: ' ' })).name);
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', ap({ startP: tag(5), endeP: tag(4) })).endeP);
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', ap({ euroIst: 500, euroErwartet: 400 })).euroErwartet);
  assert.ok(E.pruefeEintrag(p, 'risiken', E.neuerEintrag('risiken', { name: 'r', wahrscheinlichkeit: 101 })).wahrscheinlichkeit);
  assert.ok(E.pruefeEintrag(p, 'meilensteine', ms()).ende);
  assert.deepEqual(E.pruefeEintrag(p, 'aenderungen', E.neuerEintrag('aenderungen', { name: 'c', tage: -5 })), {});
});

test('Baseline: sperren, schützen, über Antrag öffnen, Historie behalten', () => {
  const p = projekt();
  assert.equal(E.schreibeBaselineFest(p, H), '');
  const a = p.arbeitspakete[0];
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', { ...a, euroPlan: 2000 }).euroPlan);
  assert.deepEqual(E.pruefeEintrag(p, 'arbeitspakete', { ...a, euroErwartet: 2000 }), {});
  assert.ok(E.pruefeEintrag(p, 'arbeitspakete', ap()).euroPlan);
  assert.ok(E.loeschHindernis(p, 'arbeitspakete', a.id));
  const c = E.neuerEintrag('aenderungen', { name: 'CR1' });
  p.aenderungen.push(c);
  assert.ok(E.oeffneBaseline(p, c.id, H));
  c.status = 'genehmigt';
  assert.equal(E.oeffneBaseline(p, c.id, H), '');
  assert.equal(p.baselineFest, null);
  a.euroPlan = 2000;
  assert.equal(p.baselineHistorie[0].stand.arbeitspakete[0].euroPlan, 1000);
  assert.equal(E.schreibeBaselineFest(p, H), '');
  assert.ok(E.oeffneBaseline(p, c.id, H), 'Antrag gilt nur einmal');
});

test('Baseline lässt sich nicht unvollständig festschreiben', () => {
  assert.ok(E.schreibeBaselineFest(projekt({ meilensteine: [] }), H));
  assert.ok(E.schreibeBaselineFest(projekt({ arbeitspakete: [ap({ euroPlan: null })] }), H));
  assert.equal(E.schreibeBaselineFest(projekt({ mitEuro: false, arbeitspakete: [ap({ euroPlan: null })] }), H), '');
});

test('Arbeitspaket mit Abhängigkeit ist vor dem Löschen geschützt', () => {
  const p = projekt();
  p.abhaengigkeiten.push(dep({ apId: p.arbeitspakete[0].id }));
  assert.ok(E.loeschHindernis(p, 'arbeitspakete', p.arbeitspakete[0].id));
  p.abhaengigkeiten[0].apId = null;
  assert.equal(E.loeschHindernis(p, 'arbeitspakete', p.arbeitspakete[0].id), '');
});

test('Wochenstand: gleicher Tag ersetzt, Verlauf wächst', () => {
  const p = projekt();
  E.schliesseWoche(p, tag(-7)); E.schliesseWoche(p, H); E.schliesseWoche(p, H);
  assert.equal(p.wochen.length, 2);
  assert.equal(p.meilensteine[0].verlauf.length, 2);
});

test('Aufmerksamkeit: Reihenfolge, Fristen und Ziel', () => {
  const p = projekt({ meilensteine: [ms({ prognose: tag(90) })],
    aufgaben: [E.neuerEintrag('aufgaben', { name: 'spät', faellig: tag(-1) }), E.neuerEintrag('aufgaben', { name: 'bald', faellig: tag(7) }), E.neuerEintrag('aufgaben', { name: 'fern', faellig: tag(8) }), E.neuerEintrag('aufgaben', { name: 'fertig', faellig: tag(-9), status: 'erledigt' })],
    abhaengigkeiten: [dep({ prognose: tag(55) })] });
  const l = E.aufmerksamkeit(p, H);
  assert.deepEqual(l.filter((x) => x.gruppe < 4).map((x) => x.titel), ['Ende', 'API', 'spät', 'bald']);
  assert.ok(l.every((x) => (x.sammlung || x.bereich)));
  assert.match(l.find((x) => x.titel === 'spät').text, /seit 1 Tag überfällig/);
});

const voll = () => {
  const p = projekt({ ziel: 'Ä "ö"; <b>', ampel: 'gelb' });
  for (const s of Object.keys(E.SAMMLUNGEN)) if (!p[s].length) p[s].push(E.neuerEintrag(s, { name: 'x' + s }));
  p.arbeitspakete[0].lieferobjekte.push({ name: 'Konzept', kriterium: 'ok', abgenommen: true });
  p.abhaengigkeiten[0].apId = p.arbeitspakete[0].id;
  E.schreibeBaselineFest(p, H);
  p.aenderungen[0].status = 'genehmigt';
  E.oeffneBaseline(p, p.aenderungen[0].id, H);
  E.schliesseWoche(p, H);
  return p;
};

test('Export und Import ergeben exakt denselben Stand', () => {
  const a = [voll(), voll()];
  assert.deepEqual(E.importiere(E.exportiere(a, 'jetzt')), a);
});

test('Defekte Dateien werden abgelehnt', () => {
  const kaputt = (aendere) => { const d = JSON.parse(E.exportiere([voll()], 'x')); aendere(d, d.projekte[0]); return JSON.stringify(d); };
  const faelle = ['', '{', '[]', 'null', '{"format":"anders"}', kaputt((d) => { d.version = 2; }), kaputt((d) => { d.projekte = {}; }), kaputt((d) => d.projekte.push(d.projekte[0])),
    kaputt((d, p) => { p.name = ''; }), kaputt((d, p) => { p.tolTage = '10'; }), kaputt((d, p) => { p.arbeitspakete[0].endeP = '2026-02-31'; }), kaputt((d, p) => { p.arbeitspakete[0].fortschritt = '33'; }),
    kaputt((d, p) => { p.issues[0].schwere = 'toString'; }), kaputt((d, p) => { p.risiken = 'x'; }), kaputt((d, p) => { p.abhaengigkeiten[0].apId = 'weg'; }), kaputt((d, p) => { p.wochen[0].datum = 1; })];
  for (const t of faelle) assert.throws(() => E.importiere(t), E.Importfehler, t.slice(0, 40));
});

test('Projekte sind unabhängig', () => {
  const a = voll(), b = voll(), vorher = JSON.stringify(b);
  a.arbeitspakete[0].euroErwartet = 9999; E.schliesseWoche(a, tag(1)); a.risiken.push(E.neuerEintrag('risiken'));
  assert.equal(JSON.stringify(b), vorher);
});

test('CSV: Trennzeichen, Anführungszeichen und Formelschutz', () => {
  const p = projekt({ aufgaben: [E.neuerEintrag('aufgaben', { name: '=1+1', notiz: 'a;"b"' })] });
  const z = E.csv(p, 'aufgaben').split('\r\n');
  assert.ok(z[0].startsWith('\uFEFFWas ist zu tun?;'));
  assert.ok(z[1].startsWith("'=1+1;"));
  assert.ok(z[1].endsWith('"a;""b"""'));
});

test('Zahlen in deutscher Schreibweise', () => {
  for (const [t, soll] of [['', null], ['1.234,5', 1234.5], ['1.500', 1500], ['1.5', 1.5], ['12,75 €', 12.75], ['-3', -3], ['1.234.567', 1234567], ['0', 0]]) assert.equal(E.liesZahl(t), soll, t);
  for (const t of ['abc', '1,2,3', '1.23.4', '1e5', '--1']) assert.ok(Number.isNaN(E.liesZahl(t)), t);
});
