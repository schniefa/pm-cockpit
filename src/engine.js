// Rechenkern des PM-Cockpits. Reine Funktionen, kein Zugriff auf Browser oder Uhr.
// Datumswerte sind immer Texte im Format JJJJ-MM-TT, fehlende Werte sind null.
const Engine = (() => {
  'use strict';

  const FORMAT = 'pm-cockpit';
  const VERSION = 1;

  /* ---------- Datum ---------- */
  const istDatum = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s >= '1990-01-01' && s <= '2199-12-31';
  };
  const tageZwischen = (von, bis) =>
    Math.round((Date.parse(bis + 'T00:00:00Z') - Date.parse(von + 'T00:00:00Z')) / 864e5);
  const plusTage = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  /* ---------- Datenmodell ---------- */
  // art: text | lang | datum | zahl | wahl | ja | lieferobjekte | verlauf
  const f = (key, label, art = 'text', mehr = {}) => ({ key, label, art, ...mehr });
  const w = (key, label, optionen, standard, mehr = {}) => f(key, label, 'wahl', { optionen, standard, ...mehr });
  const STUFEN = { hoch: 'Hoch', mittel: 'Mittel', niedrig: 'Niedrig' };
  const HALTUNG = { dagegen: 'Dagegen', skeptisch: 'Skeptisch', neutral: 'Neutral', dafuer: 'Dafür', treiber: 'Treibt voran' };
  const SKALA = { '': 'Nicht bewertet', 1: '1 sehr gering', 2: '2 gering', 3: '3 mittel', 4: '4 gut', 5: '5 sehr gut' };

  const SAMMLUNGEN = {
    phasen: { titel: 'Phasen und Freigaben', einzahl: 'Phase', bereich: 'plan', felder: [
      f('name', 'Phase', 'text', { pflicht: true }), f('geplant', 'Freigabe geplant am', 'datum'),
      w('status', 'Freigabe', { offen: 'Offen', freigegeben: 'Freigegeben', bedingt: 'Mit Auflagen', abgelehnt: 'Abgelehnt' }, 'offen'),
      f('datum', 'Entschieden am', 'datum'), f('notiz', 'Kriterien und Auflagen', 'lang')] },
    arbeitspakete: { titel: 'Arbeitspakete', einzahl: 'Arbeitspaket', bereich: 'plan', felder: [
      f('name', 'Arbeitspaket', 'text', { pflicht: true }), f('owner', 'Verantwortlich (R)'),
      f('startB', 'Start laut Baseline', 'datum', { basis: true }), f('endeB', 'Ende laut Baseline', 'datum', { basis: true }),
      f('startP', 'Start (Prognose oder Ist)', 'datum'), f('endeP', 'Ende (Prognose oder Ist)', 'datum'),
      w('fortschritt', 'Fortschritt', { 0: '0 %', 25: '25 %', 50: '50 %', 75: '75 %', 100: '100 %, abgenommen' }, '0'),
      f('kritisch', 'Kritisch für den Endtermin', 'ja'), f('agil', 'Läuft agil', 'ja'),
      f('euroPlan', 'Budget geplant (€)', 'zahl', { basis: true, einheit: 'euro' }), f('euroIst', 'Budget verbraucht (€)', 'zahl', { einheit: 'euro' }),
      f('euroErwartet', 'Budget erwartet gesamt (€)', 'zahl', { einheit: 'euro' }),
      f('ptPlan', 'Personentage geplant', 'zahl', { basis: true, einheit: 'pt' }), f('ptIst', 'Personentage verbraucht', 'zahl', { einheit: 'pt' }),
      f('ptErwartet', 'Personentage erwartet gesamt', 'zahl', { einheit: 'pt' }),
      f('lieferobjekte', 'Lieferobjekte', 'lieferobjekte'),
      f('raciA', 'Rechenschaft (A)'), f('raciC', 'Zu befragen (C)'), f('raciI', 'Zu informieren (I)'),
      f('bestaetigt', 'Zuletzt bestätigt', 'datum', { intern: true })] },
    meilensteine: { titel: 'Meilensteine', einzahl: 'Meilenstein', bereich: 'plan', felder: [
      f('name', 'Meilenstein', 'text', { pflicht: true }), f('basis', 'Termin laut Baseline', 'datum', { basis: true }),
      f('prognose', 'Prognose', 'datum'), f('ist', 'Erreicht am', 'datum'),
      f('ende', 'Ist der Endtermin des Projekts', 'ja'),
      f('verlauf', 'Verlauf', 'verlauf', { intern: true }), f('bestaetigt', 'Zuletzt bestätigt', 'datum', { intern: true })] },
    aufgaben: { titel: 'Offene Punkte', einzahl: 'Offener Punkt', bereich: 'raid', felder: [
      f('name', 'Was ist zu tun?', 'text', { pflicht: true }), f('owner', 'Wer hat es zugesagt?'), f('faellig', 'Fällig am', 'datum'),
      w('status', 'Status', { offen: 'Offen', erledigt: 'Erledigt' }, 'offen'), f('notiz', 'Notiz', 'lang')] },
    entscheidungen: { titel: 'Entscheidungen', einzahl: 'Entscheidung', bereich: 'raid', felder: [
      f('name', 'Welche Frage ist zu entscheiden?', 'text', { pflicht: true }), f('owner', 'Wer entscheidet?'), f('faellig', 'Gebraucht bis', 'datum'),
      f('optionen', 'Optionen mit Folgen', 'lang'), f('empfehlung', 'Meine Empfehlung', 'lang'), f('folge', 'Was passiert ohne Entscheidung?', 'lang'),
      w('status', 'Status', { offen: 'Offen', erledigt: 'Entschieden' }, 'offen'), f('datum', 'Entschieden am', 'datum'), f('ergebnis', 'Ergebnis und Begründung', 'lang')] },
    risiken: { titel: 'Risiken', einzahl: 'Risiko', bereich: 'raid', felder: [
      f('name', 'Was könnte passieren?', 'text', { pflicht: true }), f('ursache', 'Ursache', 'lang'), f('wirkung', 'Wirkung', 'lang'),
      f('wahrscheinlichkeit', 'Wahrscheinlichkeit (%)', 'zahl', { max: 100 }), f('tage', 'Auswirkung in Tagen', 'zahl'), f('euro', 'Auswirkung in Euro', 'zahl'),
      f('massnahme', 'Maßnahme', 'lang'), f('owner', 'Verantwortlich'), f('faellig', 'Nächste Prüfung', 'datum'),
      w('status', 'Status', { offen: 'Offen', eingetreten: 'Eingetreten', erledigt: 'Geschlossen' }, 'offen')] },
    issues: { titel: 'Issues', einzahl: 'Issue', bereich: 'raid', felder: [
      f('name', 'Welches Problem besteht?', 'text', { pflicht: true }), w('schwere', 'Schwere', STUFEN, 'mittel'), f('owner', 'Verantwortlich'),
      f('faellig', 'Zu lösen bis', 'datum'), f('massnahme', 'Lösungsweg', 'lang'), w('status', 'Status', { offen: 'Offen', erledigt: 'Gelöst' }, 'offen')] },
    annahmen: { titel: 'Annahmen', einzahl: 'Annahme', bereich: 'raid', felder: [
      f('name', 'Wovon gehen wir aus?', 'text', { pflicht: true }), f('owner', 'Wer prüft?'), f('faellig', 'Zu prüfen bis', 'datum'),
      w('status', 'Ergebnis', { offen: 'Ungeprüft', erledigt: 'Bestätigt', widerlegt: 'Widerlegt' }, 'offen'), f('notiz', 'Folge, falls falsch', 'lang')] },
    aenderungen: { titel: 'Änderungsanträge', einzahl: 'Änderungsantrag', bereich: 'raid', felder: [
      f('name', 'Was soll sich ändern?', 'text', { pflicht: true }), f('grund', 'Grund', 'lang'), f('tage', 'Wirkung in Tagen', 'zahl', { negativ: true }),
      f('euro', 'Wirkung in Euro', 'zahl', { negativ: true }), f('pt', 'Wirkung in Personentagen', 'zahl', { negativ: true }), f('umfang', 'Wirkung auf den Umfang', 'lang'),
      f('owner', 'Wer entscheidet?'), f('faellig', 'Entscheidung bis', 'datum'),
      w('status', 'Status', { offen: 'Beantragt', genehmigt: 'Genehmigt', abgelehnt: 'Abgelehnt' }, 'offen'),
      f('verwendet', 'In Baseline übernommen am', 'datum', { intern: true })] },
    abhaengigkeiten: { titel: 'Abhängigkeiten', einzahl: 'Abhängigkeit', bereich: 'abhaengigkeiten', felder: [
      f('name', 'Was wird geliefert?', 'text', { pflicht: true }), w('richtung', 'Richtung', { brauche: 'Ich brauche', schulde: 'Ich schulde' }, 'brauche'),
      f('gegenseite', 'Anderes Projekt oder Team'), f('owner', 'Ansprechperson dort'), f('apId', 'Betroffenes Arbeitspaket', 'ap'),
      f('bedarf', 'Gebraucht bis', 'datum'), f('prognose', 'Lieferung voraussichtlich am', 'datum'),
      w('status', 'Status', { angefragt: 'Angefragt', zugesagt: 'Zugesagt', gefaehrdet: 'Gefährdet', geliefert: 'Geliefert', abgenommen: 'Abgenommen' }, 'angefragt'),
      f('notiz', 'Notiz', 'lang'), f('bestaetigt', 'Zuletzt bestätigt', 'datum', { intern: true })] },
    stakeholder: { titel: 'Stakeholder', einzahl: 'Stakeholder', bereich: 'menschen', felder: [
      f('name', 'Person oder Gruppe', 'text', { pflicht: true }), f('rolle', 'Rolle'), w('einfluss', 'Einfluss', STUFEN, 'mittel'),
      w('haltung', 'Haltung heute', HALTUNG, 'neutral'), w('haltungSoll', 'Haltung, die das Projekt braucht', HALTUNG, 'dafuer'),
      f('massnahme', 'Nächster Schritt', 'lang'), f('faellig', 'Nächster Kontakt', 'datum')] },
    kommunikation: { titel: 'Kommunikation', einzahl: 'Kommunikationsweg', bereich: 'menschen', felder: [
      f('name', 'Format', 'text', { pflicht: true }), f('zielgruppe', 'Für wen'), f('inhalt', 'Worum es geht', 'lang'),
      f('rhythmus', 'Rhythmus'), f('owner', 'Wer bereitet vor?'), f('faellig', 'Nächster Termin', 'datum')] },
    wandel: { titel: 'Veränderung nach ADKAR', einzahl: 'Betroffene Gruppe', bereich: 'menschen', felder: [
      f('name', 'Betroffene Gruppe', 'text', { pflicht: true }), f('aendert', 'Was ändert sich für sie?', 'lang'),
      w('a1', 'Awareness: kennt den Grund', SKALA, ''), w('d', 'Desire: will mitmachen', SKALA, ''), w('k', 'Knowledge: weiß, wie es geht', SKALA, ''),
      w('a2', 'Ability: kann es im Alltag', SKALA, ''), w('r', 'Reinforcement: bleibt dabei', SKALA, ''),
      f('massnahme', 'Nächster Schritt', 'lang'), f('owner', 'Verantwortlich')] },
    nutzen: { titel: 'Nutzen', einzahl: 'Nutzenziel', bereich: 'nutzen', felder: [
      f('name', 'Welcher Nutzen soll entstehen?', 'text', { pflicht: true }), f('messgroesse', 'Messgröße mit Einheit'),
      f('ausgang', 'Ausgangswert', 'zahl', { negativ: true }), f('ziel', 'Zielwert', 'zahl', { negativ: true }), f('istwert', 'Istwert', 'zahl', { negativ: true }),
      f('owner', 'Verantwortlich'), f('faellig', 'Nächste Messung', 'datum')] },
    lehren: { titel: 'Lessons Learned', einzahl: 'Lektion', bereich: 'nutzen', felder: [
      f('name', 'Was haben wir gelernt?', 'text', { pflicht: true }), f('folge', 'Was machen wir künftig anders?', 'lang'), f('datum', 'Datum', 'datum')] },
  };

  const KOPF = [
    f('name', 'Projektname', 'text', { pflicht: true }), f('ziel', 'Ziel: Was ist am Ende anders?', 'lang'), f('auftraggeber', 'Auftraggeber'),
    w('vorgehen', 'Vorgehen', { hybrid: 'Hybrid', klassisch: 'Klassisch', agil: 'Agil' }, 'hybrid'),
    f('erfolg', 'Erfolgskriterien', 'lang'), f('businessCase', 'Business Case: Warum lohnt es sich?', 'lang'),
    w('bcStatus', 'Lohnt sich das Projekt weiterhin?', { '': 'Noch nicht geprüft', ja: 'Ja', unklar: 'Unklar', nein: 'Nein' }, ''),
    f('tolTage', 'Toleranz Endtermin (Kalendertage)', 'zahl', { standard: 10 }),
    f('tolEuro', 'Toleranz Budget (%)', 'zahl', { standard: 10 }), f('tolPt', 'Toleranz Personentage (%)', 'zahl', { standard: 10 }),
    f('mitEuro', 'Euro steuern', 'ja', { standard: true }), f('mitPt', 'Personentage steuern', 'ja', { standard: true }),
    f('pufferGelb', 'Puffer wird gelb bis (Tage)', 'zahl', { standard: 5 }), f('veraltetNach', 'Angaben veralten nach (Tage)', 'zahl', { standard: 14 }),
    f('veraltetNah', 'Abhängigkeiten kurz vor Bedarf veralten nach (Tage)', 'zahl', { standard: 7 }),
    f('nahFenster', '„Kurz vor Bedarf“ beginnt (Tage vorher)', 'zahl', { standard: 30 }), f('vorschau', 'Vorschau „bald fällig“ (Tage)', 'zahl', { standard: 7 }),
    w('ampel', 'Eigene Ampel', { '': 'Noch nicht gesetzt', gruen: 'Grün', gelb: 'Gelb', rot: 'Rot' }, ''), f('ampelGrund', 'Begründung', 'lang'), f('ampelDatum', 'Ampel gesetzt am', 'datum'),
    f('kurzfassung', 'Kurzfassung', 'lang'), f('erreicht', 'Erreicht seit dem letzten Bericht', 'lang'), f('naechstes', 'Nächste Schritte', 'lang'),
    f('baselineFest', 'Baseline festgeschrieben am', 'datum'), f('beispiel', 'Beispielprojekt', 'ja'),
  ];

  const leerwert = (feld) => {
    if ('standard' in feld) return feld.standard;
    if (feld.art === 'ja') return false;
    if (feld.art === 'datum' || feld.art === 'zahl' || feld.art === 'ap') return null;
    if (feld.art === 'lieferobjekte' || feld.art === 'verlauf') return [];
    return '';
  };

  let zaehler = 0;
  const neueId = () => {
    const c = globalThis.crypto;
    if (c && c.getRandomValues) return Array.from(c.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('');
    return 'id' + Date.now().toString(16) + (zaehler++).toString(16);
  };
  const neuerEintrag = (sammlung, werte = {}) => {
    const e = { id: neueId() };
    for (const feld of SAMMLUNGEN[sammlung].felder) e[feld.key] = leerwert(feld);
    return Object.assign(e, werte);
  };
  const neuesProjekt = (werte = {}) => {
    const p = { id: neueId() };
    for (const feld of KOPF) p[feld.key] = leerwert(feld);
    for (const s of Object.keys(SAMMLUNGEN)) p[s] = [];
    p.wochen = [];
    p.baselineHistorie = [];
    return Object.assign(p, werte);
  };

  /* ---------- Ampeln ---------- */
  const RANG = { gruen: 0, grau: 1, gelb: 2, rot: 3 };
  const schlechteste = (farben) => farben.reduce((a, b) => (RANG[b] > RANG[a] ? b : a), 'gruen');
  const rund = (x) => Math.round(x * 1e6) / 1e6;

  const ampelAbweichung = (abw, tol) => {
    if (abw === null || abw === undefined || tol === null || tol === undefined) return 'grau';
    if (abw <= 0) return 'gruen';
    if (abw > tol) return 'rot';
    return abw > tol / 2 ? 'gelb' : 'gruen';
  };
  // Ein verstrichener Termin ohne Vollzug gilt frühestens als heute erfüllbar.
  const wirksam = (prognose, ist, heute) => (ist ? ist : !prognose ? null : prognose < heute ? heute : prognose);

  const istVeraltet = (bestaetigt, heute, grenze) => !bestaetigt || tageZwischen(bestaetigt, heute) > grenze;
  // Alte oder fehlende Angaben entwerten nur Grün. Gelb und Rot bleiben sichtbar.
  const entwerte = (farbe, unsicher) => (farbe === 'gruen' && unsicher ? 'grau' : farbe);

  const meilensteinStand = (p, m, heute) => {
    const termin = wirksam(m.prognose, m.ist, heute);
    const abw = m.basis && termin ? tageZwischen(m.basis, termin) : null;
    const veraltet = !m.ist && istVeraltet(m.bestaetigt, heute, p.veraltetNach);
    return { termin, abw, veraltet, verstrichen: !m.ist && !!m.prognose && m.prognose < heute,
      farbe: entwerte(ampelAbweichung(abw, p.tolTage), veraltet) };
  };

  const zeitStand = (p, heute) => {
    const ende = p.meilensteine.filter((m) => m.ende);
    if (ende.length !== 1) return { farbe: 'grau', abw: null, grund: ende.length ? 'Mehrere Endtermine markiert' : 'Kein Endtermin markiert' };
    const s = meilensteinStand(p, ende[0], heute);
    const grund = s.abw === null ? 'Baseline oder Prognose fehlt' : s.veraltet ? 'Prognose nicht aktuell bestätigt' : '';
    return { ...s, grund, meilenstein: ende[0] };
  };

  const budgetStand = (p, einheit, heute) => {
    const [kPlan, kIst, kErw] = [einheit + 'Plan', einheit + 'Ist', einheit + 'Erwartet'];
    const tol = einheit === 'euro' ? p.tolEuro : p.tolPt;
    let plan = 0, ist = 0, erwartet = 0, fehlend = 0, veraltet = 0;
    for (const a of p.arbeitspakete) {
      ist += a[kIst] ?? 0;
      if (a[kPlan] === null || a[kErw] === null) { fehlend++; continue; }
      plan += a[kPlan];
      erwartet += Math.max(a[kErw], a[kIst] ?? 0);
      if (a.fortschritt !== '100' && istVeraltet(a.bestaetigt, heute, p.veraltetNach)) veraltet++;
    }
    const vollstaendig = p.arbeitspakete.length - fehlend;
    if (!vollstaendig) return { farbe: 'grau', plan: null, ist, erwartet: null, pct: null, fehlend, veraltet, grund: 'Noch keine vollständigen Werte' };
    const diff = rund(erwartet - plan);
    const pct = plan > 0 ? rund((diff / plan) * 100) : null;
    let farbe;
    if (tol === null) farbe = 'grau';
    else if (plan > 0) farbe = ampelAbweichung(pct, tol);
    else farbe = diff > 0 ? 'rot' : 'gruen';
    const grund = fehlend ? `${fehlend} Arbeitspaket(e) ohne vollständige Werte` : veraltet ? `${veraltet} Arbeitspaket(e) nicht aktuell bestätigt` : '';
    return { farbe: entwerte(farbe, fehlend > 0 || veraltet > 0), plan, ist, erwartet, diff, pct, fehlend, veraltet, grund };
  };

  const abhaengigkeitStand = (p, a, heute) => {
    const fertig = a.status === 'geliefert' || a.status === 'abgenommen';
    if (fertig) return { fertig, puffer: null, farbe: 'gruen', veraltet: false, gruende: a.status === 'geliefert' ? ['Abnahme steht aus'] : [] };
    const termin = wirksam(a.prognose, null, heute);
    const puffer = a.bedarf && termin ? tageZwischen(termin, a.bedarf) : null;
    const nah = !!a.bedarf && tageZwischen(heute, a.bedarf) <= p.nahFenster;
    const veraltet = istVeraltet(a.bestaetigt, heute, nah ? Math.min(p.veraltetNah, p.veraltetNach) : p.veraltetNach);
    const ap = p.arbeitspakete.find((x) => x.id === a.apId);
    const gruende = [];
    let farbe = 'gruen';
    const setze = (neu, grund) => { if (RANG[neu] > RANG[farbe]) farbe = neu; gruende.push(grund); };
    if (puffer === null) setze('grau', 'Bedarfstermin oder Prognose fehlt');
    else if (puffer < 0) setze(a.richtung === 'brauche' && ap && ap.kritisch ? 'rot' : 'gelb', `${-puffer} Tage zu spät`);
    else if (puffer <= p.pufferGelb) setze('gelb', `nur ${puffer} Tage Puffer`);
    if (a.status === 'gefaehrdet') setze('gelb', 'als gefährdet gemeldet');
    if (a.status === 'angefragt' && nah) setze('gelb', 'kurz vor Bedarf noch nicht zugesagt');
    if (veraltet) { gruende.push('nicht aktuell bestätigt'); farbe = entwerte(farbe, true); }
    return { fertig, puffer, farbe, veraltet, gruende };
  };

  const apUeberfaellig = (a, heute) => a.fortschritt !== '100' && !!a.endeP && a.endeP < heute;
  const faelligOffen = (e, heute) => e.status === 'offen' && !!e.faellig && e.faellig < heute;

  /* ---------- Daten-Ampel ---------- */
  const lage = (p, heute) => {
    const zeit = zeitStand(p, heute);
    const teile = [{ name: 'Endtermin', farbe: zeit.farbe }];
    const euro = p.mitEuro ? budgetStand(p, 'euro', heute) : null;
    const pt = p.mitPt ? budgetStand(p, 'pt', heute) : null;
    if (euro) teile.push({ name: 'Budget', farbe: euro.farbe });
    if (pt) teile.push({ name: 'Personentage', farbe: pt.farbe });
    const ausloeser = [];
    const melde = (farbe, text) => ausloeser.push({ farbe, text });
    if (p.bcStatus === 'nein') melde('rot', 'Der Business Case trägt nicht mehr');
    if (p.bcStatus === 'unklar') melde('gelb', 'Der Business Case ist unklar');
    for (const m of p.meilensteine) {
      if (!m.ende && !m.ist && meilensteinStand(p, m, heute).farbe === 'rot') melde('gelb', `Meilenstein „${m.name}“ reißt die Toleranz`);
    }
    for (const a of p.arbeitspakete) {
      if (a.kritisch && apUeberfaellig(a, heute)) melde('gelb', `Kritisches Arbeitspaket „${a.name}“ ist überfällig`);
      else if (a.fortschritt !== '100' && istVeraltet(a.bestaetigt, heute, p.veraltetNach)) melde('grau', `Arbeitspaket „${a.name}“ ist nicht aktuell bestätigt`);
    }
    for (const i of p.issues) if (i.schwere === 'hoch' && faelligOffen(i, heute)) melde('gelb', `Schweres Issue „${i.name}“ ist überfällig`);
    for (const e of p.entscheidungen) if (faelligOffen(e, heute)) melde('gelb', `Entscheidung „${e.name}“ ist überfällig`);
    for (const ph of p.phasen) {
      if (ph.status === 'abgelehnt') melde('rot', `Freigabe „${ph.name}“ wurde abgelehnt`);
      else if (ph.status === 'offen' && ph.geplant && ph.geplant < heute) melde('gelb', `Freigabe „${ph.name}“ ist überfällig`);
    }
    for (const a of p.abhaengigkeiten) {
      const s = abhaengigkeitStand(p, a, heute);
      if (!s.fertig && s.farbe !== 'gruen') melde(s.farbe, `Abhängigkeit „${a.name}“: ${s.gruende.join(', ')}`);
    }
    const farbe = schlechteste([...teile.map((t) => t.farbe), ...ausloeser.map((a) => a.farbe)]);
    ausloeser.sort((a, b) => RANG[b.farbe] - RANG[a.farbe]);
    const luecken = teile.filter((t) => t.farbe === 'grau').length + ausloeser.filter((a) => a.farbe === 'grau').length;
    return { farbe, zeit, euro, pt, teile, ausloeser, luecken, abweichend: !!p.ampel && p.ampel !== farbe };
  };

  const fortschritt = (p) => {
    if (!p.arbeitspakete.length) return null;
    const gewichtet = p.arbeitspakete.every((a) => a.ptPlan > 0);
    let summe = 0, gewicht = 0;
    for (const a of p.arbeitspakete) { const g = gewichtet ? a.ptPlan : 1; summe += g * Number(a.fortschritt); gewicht += g; }
    return { wert: Math.round(summe / gewicht), gewichtet };
  };

  /* ---------- Risiken ---------- */
  const risikoStand = (p, r) => {
    const anteil = r.wahrscheinlichkeit === null ? null : r.wahrscheinlichkeit / 100;
    const plan = p.arbeitspakete.reduce((s, a) => s + (a.euroPlan ?? 0), 0);
    const sprengt = [];
    if (p.tolTage !== null && r.tage !== null && r.tage > p.tolTage) sprengt.push('Termin');
    if (p.mitEuro && p.tolEuro !== null && plan > 0 && r.euro !== null && rund(r.euro) > rund((plan * p.tolEuro) / 100)) sprengt.push('Budget');
    return { erwTage: anteil === null || r.tage === null ? null : rund(anteil * r.tage), erwEuro: anteil === null || r.euro === null ? null : rund(anteil * r.euro), sprengt };
  };
  const sortiereRisiken = (p, nach = 'tage') => {
    const k = nach === 'euro' ? 'erwEuro' : 'erwTage';
    return p.risiken.map((r) => ({ r, s: risikoStand(p, r) }))
      .sort((a, b) => (a.r.status === 'erledigt') - (b.r.status === 'erledigt') || (b.s[k] ?? -1) - (a.s[k] ?? -1));
  };

  const nutzenGrad = (n) => (n.ausgang === null || n.ziel === null || n.istwert === null || n.ziel === n.ausgang)
    ? null : Math.round(((n.istwert - n.ausgang) / (n.ziel - n.ausgang)) * 100);
  const ADKAR = [['a1', 'Awareness'], ['d', 'Desire'], ['k', 'Knowledge'], ['a2', 'Ability'], ['r', 'Reinforcement']];
  // Erste Stufe mit 3 oder weniger ist die Stelle, an der die Gruppe hängt.
  const adkarHuerde = (g) => { for (const [k, n] of ADKAR) { if (g[k] === '') return 'Bewertung fehlt'; if (Number(g[k]) <= 3) return n; } return 'Keine'; };

  /* ---------- Aufmerksamkeitsliste ---------- */
  const GRUPPEN = ['Toleranz gerissen', 'Lieferung zu spät', 'Überfällig', 'Bald fällig', 'Angaben prüfen'];
  const aufmerksamkeit = (p, heute) => {
    const liste = [];
    const l = lage(p, heute);
    const neu = (gruppe, sammlung, e, text, datum, owner) => liste.push({ gruppe, sammlung, id: e ? e.id : null, titel: e ? e.name : '', text, datum: datum || null, owner: owner || '' });
    if (l.zeit.farbe === 'rot') neu(0, 'meilensteine', l.zeit.meilenstein, `Endtermin ${l.zeit.abw} Tage über Baseline, erlaubt sind ${p.tolTage}`, l.zeit.termin);
    for (const [k, name] of [['euro', 'Budget'], ['pt', 'Personentage']]) {
      if (l[k] && l[k].farbe === 'rot') liste.push({ gruppe: 0, sammlung: 'arbeitspakete', id: null, titel: name, text: l[k].pct === null ? 'Aufwand ohne geplantes Budget' : `${String(l[k].pct.toFixed(1)).replace('.', ',')} % über Plan`, datum: null, owner: '' });
    }
    for (const a of p.abhaengigkeiten) {
      const s = abhaengigkeitStand(p, a, heute);
      if (a.status === 'geliefert') { neu(4, 'abhaengigkeiten', a, 'Geliefert, Abnahme steht aus', a.bedarf, a.owner); continue; }
      if (s.fertig) continue;
      if (s.puffer !== null && s.puffer < 0) neu(1, 'abhaengigkeiten', a, `${a.richtung === 'schulde' ? 'Meine Lieferung' : 'Lieferung'} ${-s.puffer} Tage nach Bedarf`, a.bedarf, a.owner);
      else if (s.gruende.length) neu(s.farbe === 'gelb' ? 3 : 4, 'abhaengigkeiten', a, s.gruende.join(', '), a.bedarf, a.owner);
    }
    const termin = (sammlung, e, datum, wort, owner) => {
      if (!datum) return false;
      const t = tageZwischen(heute, datum);
      if (t < 0) neu(2, sammlung, e, `${wort}, seit ${-t} Tag${t === -1 ? '' : 'en'} überfällig`, datum, owner);
      else if (t <= p.vorschau) neu(3, sammlung, e, `${wort} ${t === 0 ? 'heute' : t === 1 ? 'morgen' : `in ${t} Tagen`}`, datum, owner);
      else return false;
      return true;
    };
    for (const a of p.arbeitspakete) {
      if (a.fortschritt === '100') continue;
      const da = termin('arbeitspakete', a, a.endeP, 'Arbeitspaket endet', a.owner);
      if (!da && istVeraltet(a.bestaetigt, heute, p.veraltetNach)) neu(4, 'arbeitspakete', a, a.bestaetigt ? `Stand ist ${tageZwischen(a.bestaetigt, heute)} Tage alt` : 'Stand noch nie bestätigt', null, a.owner);
    }
    for (const m of p.meilensteine) {
      if (m.ist) continue;
      const s = meilensteinStand(p, m, heute);
      if (!m.ende && s.farbe === 'rot') neu(0, 'meilensteine', m, `${s.abw} Tage über Baseline, erlaubt sind ${p.tolTage}`, s.termin);
      const da = termin('meilensteine', m, m.prognose, 'Meilenstein');
      if (!da && s.veraltet) neu(4, 'meilensteine', m, 'Prognose nicht aktuell bestätigt');
    }
    for (const [s, wort] of [['entscheidungen', 'Entscheidung'], ['aufgaben', 'Zugesagt'], ['issues', 'Lösung'], ['risiken', 'Risikoprüfung'], ['annahmen', 'Prüfung'], ['aenderungen', 'Entscheidung']])
      for (const e of p[s]) {
        if (e.status !== 'offen') { if (e.status === 'widerlegt' || e.status === 'eingetreten') neu(4, s, e, e.status === 'widerlegt' ? 'Annahme widerlegt, Folgen klären' : 'Risiko eingetreten, als Issue führen', null, e.owner); continue; }
        if (!e.faellig) neu(4, s, e, 'Ohne Termin', null, e.owner); else termin(s, e, e.faellig, wort, e.owner);
      }
    for (const e of p.phasen) if (e.status === 'offen') termin('phasen', e, e.geplant, 'Freigabe');
    for (const [s, wort] of [['stakeholder', 'Kontakt'], ['kommunikation', 'Termin'], ['nutzen', 'Messung']]) for (const e of p[s]) termin(s, e, e.faellig, wort, s === 'stakeholder' ? '' : e.owner);
    const hinweis = (titel, text, bereich) => liste.push({ gruppe: 4, sammlung: null, bereich, id: null, titel, text, datum: null, owner: '' });
    if (l.zeit.abw === null) hinweis('Endtermin', l.zeit.grund, 'plan');
    if (!p.baselineFest) hinweis('Baseline', 'Noch nicht festgeschrieben', 'plan');
    if (p.bcStatus === '') hinweis('Business Case', 'Noch nicht geprüft', 'nutzen');
    if (!p.ampel) hinweis('Eigene Ampel', 'Noch nicht gesetzt', 'woche');
    return liste.sort((a, b) => a.gruppe - b.gruppe || (a.datum || '9999').localeCompare(b.datum || '9999') || a.titel.localeCompare(b.titel, 'de'));
  };

  /* ---------- Schreibregeln ---------- */
  // Deutsche Schreibweise: 1.234,5 und 1.500 (Tausenderpunkt), dazu 1.5 als Dezimalzahl. Ungültiges ergibt NaN.
  const liesZahl = (t) => {
    const s = String(t).replace(/[\s\u00A0€%]/g, '');
    if (s === '') return null;
    if (/^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(s)) return Number(s.replaceAll('.', '').replace(',', '.'));
    return /^[+-]?\d+\.\d+$/.test(s) ? Number(s) : NaN;
  };
  const pruefeEintrag = (p, sammlung, e) => {
    const fehler = {};
    for (const feld of SAMMLUNGEN[sammlung].felder) {
      const v = e[feld.key];
      if (feld.pflicht && !String(v).trim()) fehler[feld.key] = 'Bitte ausfüllen.';
      if (feld.art === 'zahl' && v !== null) {
        if (!Number.isFinite(v)) fehler[feld.key] = 'Bitte eine Zahl eingeben.';
        else if (v < 0 && !feld.negativ) fehler[feld.key] = 'Bitte keinen negativen Wert eingeben.';
        else if (feld.max !== undefined && v > feld.max) fehler[feld.key] = `Höchstens ${feld.max}.`;
      }
      if (feld.art === 'datum' && v !== null && !istDatum(v)) fehler[feld.key] = 'Bitte ein gültiges Datum eingeben.';
    }
    if (sammlung === 'arbeitspakete') {
      if (e.startP && e.endeP && e.endeP < e.startP) fehler.endeP = 'Das Ende liegt vor dem Start.';
      if (e.startB && e.endeB && e.endeB < e.startB) fehler.endeB = 'Das Ende liegt vor dem Start.';
      if (e.fortschritt === '100' && (!e.lieferobjekte.length || e.lieferobjekte.some((x) => !x.abgenommen)))
        fehler.fortschritt = '100 % geht erst, wenn mindestens ein Lieferobjekt erfasst ist und alle abgenommen sind.';
      for (const k of ['euro', 'pt']) if (e[k + 'Ist'] !== null && e[k + 'Erwartet'] !== null && e[k + 'Erwartet'] < e[k + 'Ist']) fehler[k + 'Erwartet'] = 'Der erwartete Gesamtwert liegt unter dem bereits verbrauchten.';
    }
    if (sammlung === 'meilensteine' && e.ende && p.meilensteine.some((m) => m.ende && m.id !== e.id)) fehler.ende = 'Es gibt bereits einen Endtermin. Bitte dort zuerst abwählen.';
    if (p.baselineFest && SAMMLUNGEN[sammlung].felder.some((x) => x.basis)) {
      const alt = p[sammlung].find((x) => x.id === e.id);
      for (const feld of SAMMLUNGEN[sammlung].felder) if (feld.basis && (alt ? alt[feld.key] : null) !== e[feld.key]) fehler[feld.key] = 'Die Baseline ist festgeschrieben. Änderung nur über einen genehmigten Änderungsantrag.';
    }
    return fehler;
  };
  const loeschHindernis = (p, sammlung, id) => {
    const e = p[sammlung].find((x) => x.id === id);
    if (!e) return 'Der Eintrag ist nicht mehr vorhanden.';
    if (p.baselineFest && SAMMLUNGEN[sammlung].felder.some((x) => x.basis && e[x.key] !== null)) return 'Der Eintrag gehört zur festgeschriebenen Baseline. Öffne sie zuerst über einen genehmigten Änderungsantrag.';
    if (sammlung === 'arbeitspakete' && p.abhaengigkeiten.some((a) => a.apId === id)) return 'Eine Abhängigkeit verweist auf dieses Arbeitspaket. Ordne sie zuerst um.';
    if (sammlung === 'aenderungen' && e.verwendet) return 'Dieser Antrag hat die Baseline geändert und bleibt als Nachweis erhalten.';
    return '';
  };
  const basisKopie = (p) => ({
    arbeitspakete: p.arbeitspakete.map(({ id, name, startB, endeB, euroPlan, ptPlan }) => ({ id, name, startB, endeB, euroPlan, ptPlan })),
    meilensteine: p.meilensteine.map(({ id, name, basis }) => ({ id, name, basis })),
  });
  const schreibeBaselineFest = (p, heute) => {
    if (p.baselineFest) return 'Die Baseline ist bereits festgeschrieben.';
    if (p.meilensteine.filter((m) => m.ende).length !== 1) return 'Markiere zuerst genau einen Meilenstein als Endtermin.';
    if (p.meilensteine.some((m) => !m.basis)) return 'Jeder Meilenstein braucht einen Baseline-Termin.';
    if (!p.arbeitspakete.length) return 'Lege zuerst Arbeitspakete an.';
    if (p.arbeitspakete.some((a) => !a.startB || !a.endeB)) return 'Jedes Arbeitspaket braucht Start und Ende in der Baseline.';
    if (p.mitEuro && p.arbeitspakete.some((a) => a.euroPlan === null)) return 'Jedes Arbeitspaket braucht ein geplantes Budget. Null ist erlaubt.';
    if (p.mitPt && p.arbeitspakete.some((a) => a.ptPlan === null)) return 'Jedes Arbeitspaket braucht geplante Personentage. Null ist erlaubt.';
    p.baselineFest = heute;
    return '';
  };
  const oeffneBaseline = (p, antragId, heute) => {
    const a = p.aenderungen.find((x) => x.id === antragId);
    if (!p.baselineFest) return 'Die Baseline ist nicht festgeschrieben.';
    if (!a || a.status !== 'genehmigt' || a.verwendet) return 'Dafür ist ein genehmigter, noch nicht verwendeter Änderungsantrag nötig.';
    p.baselineHistorie.push({ festgeschrieben: p.baselineFest, geoeffnet: heute, antrag: a.name, stand: basisKopie(p) });
    a.verwendet = heute;
    p.baselineFest = null;
    return '';
  };
  const schliesseWoche = (p, heute) => {
    const l = lage(p, heute);
    const stand = { datum: heute, daten: l.farbe, eigene: p.ampel, abwTage: l.zeit.abw, euroPct: l.euro ? l.euro.pct : null, ptPct: l.pt ? l.pt.pct : null, fortschritt: fortschritt(p)?.wert ?? null };
    p.wochen = [...p.wochen.filter((x) => x.datum !== heute), stand].sort((a, b) => a.datum.localeCompare(b.datum));
    for (const m of p.meilensteine) {
      const t = wirksam(m.prognose, m.ist, heute);
      if (t) m.verlauf = [...m.verlauf.filter((x) => x.datum !== heute), { datum: heute, prognose: t }].sort((a, b) => a.datum.localeCompare(b.datum));
    }
    return stand;
  };

  /* ---------- Import und Export ---------- */
  class Importfehler extends Error {}
  const objekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const lies = (feld, v, ort) => {
    const falsch = (warum) => { throw new Importfehler(`${ort}, Feld „${feld.label}“: ${warum}`); };
    if (v === undefined) return leerwert(feld);
    if (feld.art === 'text' || feld.art === 'lang') return typeof v === 'string' ? v : falsch('Text erwartet');
    if (feld.art === 'ap') return v === null || typeof v === 'string' ? v : falsch('Verweis erwartet');
    if (feld.art === 'ja') return typeof v === 'boolean' ? v : falsch('Ja oder Nein erwartet');
    if (feld.art === 'datum') return v === null || istDatum(v) ? v : falsch('kein gültiges Datum');
    if (feld.art === 'zahl') return v === null || (typeof v === 'number' && Number.isFinite(v) && (feld.negativ || v >= 0) && (feld.max === undefined || v <= feld.max)) ? v : falsch('keine gültige Zahl');
    if (feld.art === 'wahl') return typeof v === 'string' && Object.hasOwn(feld.optionen, v) ? v : falsch('unbekannter Wert');
    if (!Array.isArray(v)) falsch('Liste erwartet');
    if (feld.art === 'lieferobjekte') return v.map((x) => (objekt(x) && typeof x.name === 'string' && typeof x.kriterium === 'string' && typeof x.abgenommen === 'boolean' ? { name: x.name, kriterium: x.kriterium, abgenommen: x.abgenommen } : falsch('Lieferobjekt ist unvollständig')));
    return v.map((x) => (objekt(x) && istDatum(x.datum) && istDatum(x.prognose) ? { datum: x.datum, prognose: x.prognose } : falsch('Verlauf ist ungültig')));
  };
  const zahlOderNull = (v) => v === null || (typeof v === 'number' && Number.isFinite(v));
  const liesProjekt = (roh, nr) => {
    const ort = `Projekt ${nr}`;
    if (!objekt(roh) || typeof roh.id !== 'string' || !roh.id) throw new Importfehler(`${ort}: Aufbau oder Kennung fehlt`);
    const p = { id: roh.id };
    for (const feld of KOPF) p[feld.key] = lies(feld, roh[feld.key], ort);
    if (!p.name.trim()) throw new Importfehler(`${ort}: Name fehlt`);
    for (const [s, def] of Object.entries(SAMMLUNGEN)) {
      const quelle = roh[s] ?? [];
      if (!Array.isArray(quelle)) throw new Importfehler(`${ort}: „${def.titel}“ ist keine Liste`);
      const ids = new Set();
      p[s] = quelle.map((e, i) => {
        const o = `${ort}, ${def.einzahl} ${i + 1}`;
        if (!objekt(e) || typeof e.id !== 'string' || !e.id || ids.has(e.id)) throw new Importfehler(`${o}: Kennung fehlt oder ist doppelt`);
        ids.add(e.id);
        const neu = { id: e.id };
        for (const feld of def.felder) neu[feld.key] = lies(feld, e[feld.key], o);
        return neu;
      });
    }
    for (const a of p.abhaengigkeiten) if (a.apId !== null && !p.arbeitspakete.some((x) => x.id === a.apId)) throw new Importfehler(`${ort}: Abhängigkeit „${a.name}“ verweist auf ein fehlendes Arbeitspaket`);
    const farben = ['', 'gruen', 'gelb', 'rot', 'grau'];
    p.wochen = (Array.isArray(roh.wochen) ? roh.wochen : []).map((x) => {
      if (!objekt(x) || !istDatum(x.datum) || !farben.includes(x.daten) || !farben.includes(x.eigene) || ![x.abwTage, x.euroPct, x.ptPct, x.fortschritt].every(zahlOderNull)) throw new Importfehler(`${ort}: Wochenstand ist ungültig`);
      return { datum: x.datum, daten: x.daten, eigene: x.eigene, abwTage: x.abwTage, euroPct: x.euroPct, ptPct: x.ptPct, fortschritt: x.fortschritt };
    });
    p.baselineHistorie = (Array.isArray(roh.baselineHistorie) ? roh.baselineHistorie : []).map((x) => {
      if (!objekt(x) || !istDatum(x.festgeschrieben) || !istDatum(x.geoeffnet) || typeof x.antrag !== 'string' || !objekt(x.stand) || !Array.isArray(x.stand.arbeitspakete) || !Array.isArray(x.stand.meilensteine)) throw new Importfehler(`${ort}: Baseline-Historie ist ungültig`);
      return structuredClone(x);
    });
    return p;
  };
  const exportiere = (projekte, zeitpunkt) => JSON.stringify({ format: FORMAT, version: VERSION, exportiert: zeitpunkt, projekte }, null, 1);
  const importiere = (text) => {
    let d;
    try { d = JSON.parse(text); } catch { throw new Importfehler('Die Datei ist kein gültiges JSON.'); }
    if (!objekt(d) || d.format !== FORMAT) throw new Importfehler('Das ist keine Sicherung aus dem PM-Cockpit.');
    if (d.version !== VERSION) throw new Importfehler(`Version ${d.version} wird nicht unterstützt, erwartet wird ${VERSION}.`);
    if (!Array.isArray(d.projekte)) throw new Importfehler('Die Projektliste fehlt.');
    const projekte = d.projekte.map((p, i) => liesProjekt(p, i + 1));
    if (new Set(projekte.map((p) => p.id)).size !== projekte.length) throw new Importfehler('Ein Projekt kommt doppelt vor.');
    return projekte;
  };

  const csv = (p, sammlung) => {
    const felder = SAMMLUNGEN[sammlung].felder.filter((x) => x.art !== 'verlauf');
    const zelle = (feld, v) => {
      let t;
      if (v === null || v === '') return '';
      if (feld.art === 'zahl') return String(v).replace('.', ',');
      if (feld.art === 'ja') return v ? 'Ja' : 'Nein';
      if (feld.art === 'wahl') t = feld.optionen[v];
      else if (feld.art === 'ap') t = p.arbeitspakete.find((a) => a.id === v)?.name ?? '';
      else if (feld.art === 'lieferobjekte') t = v.map((x) => `${x.name} (${x.abgenommen ? 'abgenommen' : 'offen'})`).join(' | ');
      else t = String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // verhindert, dass Excel Text als Formel ausführt
      return /[;"\r\n]/.test(t) ? '"' + t.replaceAll('"', '""') + '"' : t;
    };
    return '\uFEFF' + [felder.map((x) => zelle({ art: 'text' }, x.label)).join(';'), ...p[sammlung].map((e) => felder.map((x) => zelle(x, e[x.key])).join(';'))].join('\r\n');
  };

  return { FORMAT, VERSION, SAMMLUNGEN, KOPF, RANG, GRUPPEN, ADKAR, Importfehler, istDatum, tageZwischen, plusTage, neueId, neuerEintrag, neuesProjekt,
    ampelAbweichung, wirksam, schlechteste, meilensteinStand, zeitStand, budgetStand, abhaengigkeitStand, apUeberfaellig, lage, fortschritt, risikoStand, sortiereRisiken,
    nutzenGrad, adkarHuerde, aufmerksamkeit, liesZahl, pruefeEintrag, loeschHindernis, schreibeBaselineFest, oeffneBaseline, schliesseWoche, exportiere, importiere, csv };
})();
if (typeof module !== 'undefined') module.exports = Engine;
