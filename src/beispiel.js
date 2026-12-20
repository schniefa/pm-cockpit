// Frei erfundenes Beispielprojekt. Alle Termine liegen relativ zum heutigen Tag.
const beispielProjekt = (heute) => {
  const t = (n) => Engine.plusTage(heute, n);
  const E = Engine.neuerEintrag;
  const ap = (name, owner, sB, eB, sP, eP, fortschritt, kritisch, euro, pt, lo, mehr = {}) => E('arbeitspakete', { name, owner, startB: t(sB), endeB: t(eB), startP: t(sP), endeP: t(eP), fortschritt, kritisch,
    euroPlan: euro[0], euroIst: euro[1], euroErwartet: euro[2], ptPlan: pt[0], ptIst: pt[1], ptErwartet: pt[2], lieferobjekte: lo.map(([n, k, a]) => ({ name: n, kriterium: k, abgenommen: a })), bestaetigt: t(-2), ...mehr });
  const a1 = ap('Anforderungen', 'Fachbereich', -120, -60, -120, -55, '100', true, [40000, 43000, 43000], [60, 66, 66], [['Anforderungskatalog', 'Vom Fachbereich freigegeben', true]]);
  const a2 = ap('Portal entwickeln', 'Team Entwicklung', -60, 40, -55, 48, '50', true, [220000, 118000, 236000], [380, 205, 410], [['Antragsstrecke', 'Alle Pflichtfälle getestet', true], ['Statusanzeige', 'Alle Pflichtfälle getestet', false]], { agil: true });
  const a3 = ap('Schnittstelle zur Stammdatenbank', 'Team Integration', -30, 25, -25, 30, '25', true, [60000, 14000, 62000], [90, 22, 95], [['Schnittstelle', 'Lasttest bestanden', false]]);
  const a4 = ap('Schulung und Einführung', 'Change-Team', 20, 80, 20, 80, '0', false, [45000, 0, 45000], [70, 0, 70], [['Schulungsunterlagen', 'Pilotgruppe versteht sie ohne Hilfe', false]]);
  const ms = (name, basis, prognose, ist, ende, verlauf) => E('meilensteine', { name, basis: t(basis), prognose: t(prognose), ist: ist === null ? null : t(ist), ende, bestaetigt: t(-2), verlauf: verlauf.map(([d, p]) => ({ datum: t(d), prognose: t(p) })) });
  const p = Engine.neuesProjekt({
    name: 'Beispiel: Kundenportal', beispiel: true, auftraggeber: 'Bereichsleitung Service', ziel: 'Kundinnen und Kunden stellen Anträge online und sehen den Stand jederzeit selbst.',
    erfolg: '60 % der Anträge kommen online. Die Bearbeitung dauert im Mittel höchstens drei Tage.', businessCase: 'Weniger Rückfragen und kürzere Bearbeitung entlasten den Service dauerhaft.', bcStatus: 'ja',
    baselineFest: t(-115), ampel: 'gruen', ampelGrund: 'Entwicklung läuft stabil, der Pilot ist vorbereitet.', ampelDatum: t(-2),
    kurzfassung: 'Die Entwicklung ist zur Hälfte fertig. Der Endtermin rückt um acht Tage nach hinten, weil die Stammdaten später kommen.',
    erreicht: 'Die Antragsstrecke ist abgenommen.', naechstes: 'Liefertermin der Stammdaten verbindlich klären und den Piloten vorbereiten.',
    arbeitspakete: [a1, a2, a3, a4],
    meilensteine: [ms('Anforderungen freigegeben', -60, -55, -55, false, [[-84, -60], [-70, -57]]), ms('Pilot startet', 45, 53, null, false, [[-28, 45], [-21, 47], [-14, 50], [-7, 53]]), ms('Portal ist live', 90, 98, null, true, [[-28, 90], [-21, 92], [-14, 95], [-7, 98]])],
    phasen: [E('phasen', { name: 'Konzept', geplant: t(-60), status: 'freigegeben', datum: t(-54) }), E('phasen', { name: 'Umsetzung', geplant: t(45), notiz: 'Pilotumfang getestet, Support ist bereit' }), E('phasen', { name: 'Einführung', geplant: t(90) })],
    aufgaben: [E('aufgaben', { name: 'Testdaten bereitstellen', owner: 'Datenteam', faellig: t(-3) }), E('aufgaben', { name: 'Teilnehmende für den Piloten benennen', owner: 'Service', faellig: t(5) })],
    entscheidungen: [E('entscheidungen', { name: 'Pilot mit einer oder zwei Regionen?', owner: 'Lenkungskreis', faellig: t(4), optionen: 'Eine Region: weniger Risiko, weniger Erkenntnisse.\nZwei Regionen: mehr Erkenntnisse, zehn zusätzliche Personentage.', empfehlung: 'Mit einer Region starten.', folge: 'Der Pilotstart verschiebt sich.' })],
    risiken: [E('risiken', { name: 'Stammdaten kommen später als zugesagt', ursache: 'Das liefernde Projekt ist ausgelastet', wirkung: 'Der Pilot verschiebt sich', wahrscheinlichkeit: 50, tage: 14, euro: 18000, massnahme: 'Pilot mit einem Datenauszug ermöglichen', owner: 'Team Integration', faellig: t(6) }),
      E('risiken', { name: 'Sicherheitsprüfung findet schwere Mängel', wahrscheinlichkeit: 10, tage: 40, euro: 60000, massnahme: 'Vorabprüfung der Anmeldung', owner: 'Team Entwicklung', faellig: t(12) })],
    issues: [E('issues', { name: 'Testumgebung fällt häufig aus', schwere: 'mittel', owner: 'Betrieb', faellig: t(3), massnahme: 'Eigene Umgebung für das Projekt' })],
    annahmen: [E('annahmen', { name: 'Die Anmeldung läuft über das bestehende Kundenkonto', owner: 'Architektur', faellig: t(10) })],
    aenderungen: [E('aenderungen', { name: 'Dokumente im Portal hochladen', grund: 'Wunsch aus dem Fachbereich', tage: 12, euro: 25000, pt: 40, owner: 'Lenkungskreis', faellig: t(14) })],
    abhaengigkeiten: [E('abhaengigkeiten', { name: 'Bereinigte Stammdaten', richtung: 'brauche', gegenseite: 'Projekt Stammdaten', owner: 'Projektleitung Stammdaten', apId: a3.id, bedarf: t(20), prognose: t(18), status: 'zugesagt', bestaetigt: t(-4) }),
      E('abhaengigkeiten', { name: 'Schnittstellenbeschreibung', richtung: 'schulde', gegenseite: 'Projekt Mobile App', owner: 'Projektleitung App', apId: a3.id, bedarf: t(40), prognose: t(28), status: 'zugesagt', bestaetigt: t(-3) })],
    stakeholder: [E('stakeholder', { name: 'Leitung Service', rolle: 'Nutzt das Ergebnis', einfluss: 'hoch', haltung: 'dafuer', haltungSoll: 'treiber', massnahme: 'Als Fürsprecher für den Piloten gewinnen', faellig: t(6) }), E('stakeholder', { name: 'Regionalteams', rolle: 'Arbeiten mit dem Portal', einfluss: 'mittel', haltung: 'skeptisch', haltungSoll: 'dafuer', massnahme: 'Früh testen lassen', faellig: t(9) })],
    kommunikation: [E('kommunikation', { name: 'Lenkungskreis', zielgruppe: 'Auftraggeber und Bereichsleitungen', rhythmus: 'Alle vier Wochen', owner: 'Projektleitung', faellig: t(11) })],
    wandel: [E('wandel', { name: 'Regionalteams', aendert: 'Anträge kommen digital statt per Post.', a1: '4', d: '2', k: '1', a2: '1', r: '', massnahme: 'Nutzen am eigenen Fall zeigen', owner: 'Change-Team' })],
    nutzen: [E('nutzen', { name: 'Schnellere Bearbeitung', messgroesse: 'Tage je Antrag', ausgang: 8, ziel: 3, istwert: 8, owner: 'Leitung Service', faellig: t(120) })],
    wochen: [[-28, 'gruen', 0, 1, 12], [-21, 'gruen', 2, 2.5, 18], [-14, 'gruen', 5, 3.8, 25], [-7, 'gelb', 8, 5.7, 37]].map(([d, daten, abwTage, euroPct, fortschritt]) => ({ datum: t(d), daten, eigene: 'gruen', abwTage, euroPct, ptPct: euroPct, fortschritt })),
  });
  return p;
};
