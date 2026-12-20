(() => {
  'use strict';
  const E = Engine, S = E.SAMMLUNGEN;
  const DATEN = 'pm-cockpit/daten', META = 'pm-cockpit/meta';

  /* ---------- Hilfen ---------- */
  // Baut Elemente ohne innerHTML, damit eingegebener Text nie als Code wirkt.
  const h = (tag, attr, ...kinder) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attr || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = true;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const x of kinder.flat(Infinity)) if (x !== null && x !== undefined && x !== false) el.append(x);
    if (tag === 'select' && attr && 'value' in attr) el.value = attr.value;
    return el;
  };
  const knopf = (text, onclick, art = '', mehr = {}) => h('button', { type: 'button', class: `knopf ${art}`, onclick, ...mehr }, text);
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const datum = (s) => (s ? `${s.slice(8)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '–');
  const zahl = (n, stellen = 1) => (n === null || n === undefined ? '–' : n.toLocaleString('de-DE', { maximumFractionDigits: stellen }));
  const euro = (n) => (n === null || n === undefined ? '–' : `${zahl(n, 0)} €`);
  const vz = (n, einheit, stellen = 1) => (n === null || n === undefined ? '–' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${zahl(Math.abs(n), stellen)} ${einheit}`);
  const WORT = { gruen: 'Grün', gelb: 'Gelb', rot: 'Rot', grau: 'Unklar', '': 'Nicht gesetzt' };
  const ZEICHEN = { gruen: '✓', gelb: '!', rot: '✕', grau: '?', '': '–' };
  const ampel = (farbe, gross, text) => h('span', { class: `ampel ${farbe} ${gross ? 'gross' : ''}` }, h('i', { 'aria-hidden': 'true' }, h('b', {}, ZEICHEN[farbe])), text || WORT[farbe]);

  const melde = (text, aktion) => {
    const box = h('div', {}, h('span', {}, text), aktion && h('button', { type: 'button', onclick: () => { box.remove(); aktion.tun(); } }, aktion.name));
    box.append(h('button', { type: 'button', class: 'zu', 'aria-label': 'Meldung schließen', onclick: () => box.remove() }, '✕'));
    const ort = document.getElementById('meldung');
    ort.append(box);
    // Als Popover liegt die Meldung auch über offenen Dialogen.
    if (ort.showPopover) { if (ort.matches(':popover-open')) ort.hidePopover(); ort.showPopover(); }
    // Solange Maus oder Fokus darauf liegt, bleibt sie stehen.
    const weg = () => { if (box.matches(':hover, :focus-within')) setTimeout(weg, 2000); else box.remove(); };
    setTimeout(weg, aktion ? 20000 : 7000);
  };
  const lade = (name, inhalt, typ) => {
    const url = URL.createObjectURL(new Blob([inhalt], { type: typ }));
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const dateiname = (s) => s.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'projekt';

  /* ---------- Speicher ---------- */
  let projekte = [], meta = { aktiv: null, sicherung: null, modus: '' }, gesperrt = null, speicherFehler = '', letzterText = null;
  let wocheSchritt = 0, listenFilter = {}, risikoNach = 'tage';

  const ladeAlles = () => {
    try { meta = { ...meta, ...JSON.parse(localStorage.getItem(META) || '{}') }; } catch { /* Anzeigeeinstellungen sind verzichtbar */ }
    let text = null;
    try { text = localStorage.getItem(DATEN); } catch { speicherFehler = 'Der Browser erlaubt hier kein Speichern. Sichere deine Arbeit als Datei.'; }
    letzterText = text;
    if (text === null) { projekte = [beispielProjekt(heute())]; return; }
    try { projekte = E.importiere(text); gesperrt = null; } catch (e) { gesperrt = { text, grund: e.message }; projekte = []; }
  };
  const speichereMeta = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch { /* siehe speichere */ } };
  const speicherText = () => (meta.geaendert ? `Gespeichert um ${new Date(meta.geaendert).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : 'Wird automatisch gespeichert');
  const speichere = () => {
    if (gesperrt) return false;
    try {
      if (localStorage.getItem(DATEN) !== letzterText) {
        speicherFehler = 'Das Cockpit wurde in einem anderen Fenster geändert. Deine letzte Änderung hier ist nicht gespeichert. Sichere sie bei Bedarf als Datei und lade die Seite neu.';
        return false;
      }
      const text = E.exportiere(projekte, new Date().toISOString());
      localStorage.setItem(DATEN, text);
      letzterText = text; speicherFehler = '';
      meta.geaendert = new Date().toISOString(); speichereMeta();
      const st = document.getElementById('gespeichert'); if (st) st.textContent = speicherText();
      planeDatei();
      return true;
    } catch { speicherFehler = 'Speichern im Browser ist fehlgeschlagen. Sichere deine Arbeit jetzt als Datei.'; return false; }
  };
  const aktiv = () => projekte.find((p) => p.id === meta.aktiv) || projekte[0] || null;
  const aendere = (fn) => { const erg = fn(); speichere(); zeige(); return erg; };

  /* ---------- Verbundene Sicherungsdatei ---------- */
  let griff = null, griffBereit = false, dateiUhr = null, dateiStand = '';
  const db = (modus, fn) => new Promise((ok, nein) => {
    const r = indexedDB.open('pm-cockpit', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('griffe');
    r.onerror = () => nein(r.error);
    r.onsuccess = () => { const t = r.result.transaction('griffe', modus), q = fn(t.objectStore('griffe')); t.oncomplete = () => { r.result.close(); ok(q.result); }; t.onerror = () => { r.result.close(); nein(t.error); }; };
  });
  const schreibeDatei = async () => {
    if (!griff || !griffBereit || gesperrt) return;
    try {
      const s = await griff.createWritable();
      await s.write(E.exportiere(projekte, new Date().toISOString())); await s.close();
      meta.sicherung = new Date().toISOString(); dateiStand = ''; speichereMeta();
    } catch { griffBereit = false; dateiStand = 'Die verbundene Datei ließ sich nicht schreiben.'; zeige(); }
  };
  const planeDatei = () => { if (griffBereit) { clearTimeout(dateiUhr); dateiUhr = setTimeout(schreibeDatei, 800); } };
  const verbindeDatei = async () => {
    let g;
    try { g = await showSaveFilePicker({ suggestedName: 'pm-cockpit-daten.json', types: [{ description: 'PM-Cockpit-Sicherung', accept: { 'application/json': ['.json'] } }] }); } catch { return; }
    try {
      const inhalt = await (await g.getFile()).text();
      if (inhalt.trim()) {
        let dort;
        try { dort = E.importiere(inhalt); } catch { melde('Diese Datei enthält etwas anderes und bleibt unverändert. Wähle einen neuen Dateinamen.'); return; }
        if (dort.some((x) => JSON.stringify(x) !== JSON.stringify(projekte.find((p) => p.id === x.id))) &&
          !await frage('Datei überschreiben?', 'Die gewählte Datei enthält einen anderen Stand als dieses Cockpit. Beim Verbinden wird er ersetzt. Brauchst du ihn noch, brich ab und importiere die Datei zuerst.', 'Stand ersetzen')) return;
      }
      griff = g; griffBereit = true; dateiStand = '';
      try { await db('readwrite', (s) => s.put(g, 'datei')); } catch { /* Verbindung gilt dann nur bis zum Schließen */ }
      await schreibeDatei();
      if (griffBereit) melde(`Verbunden mit ${g.name}. Änderungen werden dort mitgeschrieben.`);
      zeige();
    } catch { melde('Die Datei konnte nicht verbunden werden.'); }
  };
  const erneuereDatei = async () => {
    try { if (await griff.requestPermission({ mode: 'readwrite' }) !== 'granted') return; } catch { melde('Der Zugriff wurde nicht erteilt.'); return; }
    let anders = false;
    try { const dort = E.importiere(await (await griff.getFile()).text()); anders = JSON.stringify(dort) !== JSON.stringify(projekte); } catch { anders = true; }
    if (anders && !await frage('Datei aktualisieren?', 'Die verbundene Datei hat einen anderen Stand als dieses Cockpit. Beim Fortfahren gilt der Stand aus diesem Fenster.', 'Datei aktualisieren')) return;
    griffBereit = true; await schreibeDatei(); zeige();
  };
  const trenneDatei = async () => { griff = null; griffBereit = false; try { await db('readwrite', (s) => s.delete('datei')); } catch { /* nichts gespeichert */ } zeige(); };

  const sichere = (nur) => {
    const liste = nur ? [nur] : projekte;
    lade(`${nur ? dateiname(nur.name) : 'pm-cockpit-alle'}-${heute()}.json`, E.exportiere(liste, new Date().toISOString()), 'application/json');
    if (!nur || projekte.length === 1) { meta.sicherung = new Date().toISOString(); speichereMeta(); zeige(); }
  };

  /* ---------- Dialoge ---------- */
  let nr = 0;
  const dialog = (titel, inhalt, fuss, { schmal, onsubmit, abbruch } = {}) => {
    const id = `d${++nr}`;
    const d = h('dialog', { class: schmal ? 'schmal' : '', 'aria-labelledby': id },
      h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); if (onsubmit) onsubmit(); } }, h('div', { class: 'dkopf' }, h('h2', { id }, titel)), h('div', { class: 'dinhalt' }, inhalt), h('div', { class: 'dfuss' }, fuss)));
    d.addEventListener('cancel', (e) => { e.preventDefault(); if (abbruch) abbruch(); else d.close(); });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    return d;
  };
  const frage = (titel, text, ja) => new Promise((ok) => {
    const ende = (wert) => { d.close(); ok(wert); };
    const d = dialog(titel, h('p', {}, text), h('div', { class: 'rechts' }, knopf('Abbrechen', () => ende(false)), knopf(ja, () => ende(true), 'haupt')), { schmal: true, abbruch: () => ende(false) });
  });
  const zeigeText = (titel, text) => {
    const feld = h('textarea', { 'aria-label': titel, style: 'width:100%;min-height:240px', value: text });
    const d = dialog(titel, h('div', { class: 'eingabe' }, feld), h('div', { class: 'rechts' }, knopf('Schließen', () => d.close()), knopf('Text kopieren', async () => {
      try { await navigator.clipboard.writeText(feld.value); melde('Text kopiert.'); } catch { feld.select(); melde('Text ist markiert. Kopiere ihn mit Strg+C.'); }
    }, 'haupt')));
  };

  const eingabe = (p, feld, e, gesperrtesFeld) => {
    const id = `f-${feld.key}`, v = e[feld.key];
    const attr = { id, name: feld.key, disabled: gesperrtesFeld, 'aria-required': feld.pflicht ? 'true' : null };
    let el;
    if (feld.art === 'ja') return h('div', { class: 'eingabe ja', 'data-feld': feld.key }, h('label', {}, h('input', { ...attr, type: 'checkbox', checked: v }), feld.label));
    if (feld.art === 'lang') el = h('textarea', { ...attr, value: v });
    else if (feld.art === 'wahl') el = h('select', { ...attr, value: v }, Object.entries(feld.optionen).map(([k, t]) => h('option', { value: k }, t)));
    else if (feld.art === 'ap') el = h('select', { ...attr, value: v ?? '' }, h('option', { value: '' }, 'Keines'), p.arbeitspakete.map((a) => h('option', { value: a.id }, a.name)));
    else if (feld.art === 'datum') el = h('input', { ...attr, type: 'date', value: v ?? '' });
    else if (feld.art === 'zahl') el = h('input', { ...attr, inputmode: 'decimal', autocomplete: 'off', value: v === null ? '' : zahl(v, 6) });
    else el = h('input', { ...attr, autocomplete: 'off', value: v });
    return h('div', { class: `eingabe ${feld.art === 'lang' || feld.pflicht || (feld.key === 'owner' && p.arbeitspakete && e.lieferobjekte) ? 'breit' : feld.art === 'zahl' ? 'drittel' : ''}`, 'data-feld': feld.key }, h('label', { for: id }, feld.label, feld.pflicht && h('span', { class: 'leise pflicht' }, ' (Pflichtfeld)')), el);
  };
  const lieferobjekteFeld = (liste) => {
    const box = h('div', { class: 'breit', 'data-feld': 'lieferobjekte' }, h('h3', { style: 'margin-bottom:8px' }, 'Lieferobjekte'));
    const zeilen = h('div');
    const neu = (x = { name: '', kriterium: '', abgenommen: false }) => {
      const z = h('div', { class: 'lo' }, h('input', { 'aria-label': 'Lieferobjekt', placeholder: 'Lieferobjekt', value: x.name }), h('input', { 'aria-label': 'Abnahmekriterium', placeholder: 'Fertig, wenn …', value: x.kriterium }),
        h('label', {}, h('input', { type: 'checkbox', checked: x.abgenommen }), ' abgenommen'), knopf('Entfernen', () => z.remove(), 'klein'));
      zeilen.append(z); return z;
    };
    liste.forEach(neu);
    box.append(zeilen, knopf('Lieferobjekt hinzufügen', () => neu().querySelector('input').focus(), 'klein'));
    box.lies = () => [...zeilen.children].map((z) => { const [n, k, a] = z.querySelectorAll('input'); return { name: n.value.trim(), kriterium: k.value.trim(), abgenommen: a.checked }; }).filter((x) => x.name || x.kriterium);
    return box;
  };
  const liesFormular = (wurzel, felder, e, p) => {
    for (const feld of felder) {
      const el = wurzel.querySelector(`[name="${feld.key}"]`);
      if (!el) continue;
      if (feld.art === 'ja') e[feld.key] = el.checked;
      else if (feld.art === 'zahl') e[feld.key] = E.liesZahl(el.value);
      else if (feld.art === 'datum') e[feld.key] = el.validity.badInput ? 'ungültig' : el.value || null;
      else if (feld.art === 'ap') e[feld.key] = el.value || null;
      else e[feld.key] = feld.art === 'text' ? el.value.trim() : el.value;
    }
    return e;
  };
  const zeigeFehler = (wurzel, fehler) => {
    wurzel.querySelectorAll('.fehler').forEach((x) => x.remove());
    wurzel.querySelectorAll('[aria-invalid]').forEach((x) => { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); });
    for (const [k, text] of Object.entries(fehler)) {
      const box = wurzel.querySelector(`[data-feld="${k}"]`); if (!box) continue;
      box.append(h('div', { class: 'fehler', id: `e-${k}` }, text));
      const falte = box.closest('details'); if (falte) falte.open = true;
      const el = box.querySelector('[name]'); if (el) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', `e-${k}`); el.addEventListener('input', () => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); box.querySelector('.fehler')?.remove(); }, { once: true }); }
    }
    const erstes = wurzel.querySelector('[aria-invalid]'); if (erstes) erstes.focus();
  };

  // Seltener gebrauchte Felder stehen eingeklappt unter „Weitere Angaben“.
  const SELTEN = { arbeitspakete: ['agil', 'lieferobjekte', 'raciA', 'raciC', 'raciI'], risiken: ['ursache', 'wirkung'], aenderungen: ['pt', 'umfang'], entscheidungen: ['folge', 'datum', 'ergebnis'], abhaengigkeiten: ['notiz'], kommunikation: ['inhalt', 'owner'], phasen: ['datum', 'notiz'] };
  const bearbeite = (sammlung, id, vorgabe = {}) => {
    const p = aktiv(), def = S[sammlung], alt = id ? p[sammlung].find((x) => x.id === id) : null;
    if (id && !alt) return;
    const entwurf = alt ? structuredClone(alt) : E.neuerEintrag(sammlung, vorgabe);
    const felder = def.felder.filter((x) => !x.intern && !(x.einheit === 'euro' && !p.mitEuro) && !(x.einheit === 'pt' && !p.mitPt));
    const lo = felder.some((x) => x.art === 'lieferobjekte') ? lieferobjekteFeld(entwurf.lieferobjekte) : null;
    const selten = (x) => (SELTEN[sammlung] || []).includes(x.key), bau = (x) => (x.art === 'lieferobjekte' ? lo : eingabe(p, x, entwurf, x.basis && !!p.baselineFest));
    const raster = h('div', { class: 'raster' }, felder.filter((x) => !selten(x)).map(bau)), mehr = felder.filter(selten);
    const gefuellt = mehr.filter((x) => { const v = entwurf[x.key]; return Array.isArray(v) ? v.length : v; }).length;
    if (mehr.length) raster.append(h('details', { class: 'breit mehr' }, h('summary', {}, 'Weitere Angaben', h('span', { class: 'leise klein' }, gefuellt ? ` ${gefuellt} ausgefüllt` : '')), h('div', { class: 'raster' }, mehr.map(bau))));
    if (sammlung === 'abhaengigkeiten') raster.append(h('p', { class: 'breit leise' }, 'Puffer = „Gebraucht bis“ minus voraussichtliche Lieferung.'));
    const frisch = def.felder.some((x) => x.key === 'bestaetigt') ? h('input', { type: 'checkbox', checked: true }) : null;
    if (frisch) raster.append(h('div', { class: 'eingabe ja breit' }, h('label', {}, frisch, 'Stand ist heute geprüft')));
    const liesAlles = () => { const e = liesFormular(raster, felder, structuredClone(entwurf), p); if (lo) e.lieferobjekte = lo.lies(); return e; };
    const anfang = JSON.stringify(liesAlles());
    const schliesse = async () => { if (JSON.stringify(liesAlles()) === anfang || await frage('Änderungen verwerfen?', 'Deine Eingaben in diesem Fenster gehen verloren.', 'Verwerfen')) d.close(); };
    const d = dialog(`${sammlung === 'aufgaben' ? 'Offenen Punkt' : def.einzahl} ${alt ? 'bearbeiten' : 'anlegen'}`, [p.baselineFest && felder.some((x) => x.basis) && h('p', { class: 'leise' }, 'Baseline-Werte sind festgeschrieben und hier nicht änderbar.'), raster],
      [alt && knopf('Löschen', async () => {
        const grund = E.loeschHindernis(p, sammlung, id); if (grund) { melde(grund); return; }
        if (!await frage(`${def.einzahl} löschen?`, `„${alt.name}“ wird entfernt. Direkt danach kannst du das rückgängig machen.`, 'Löschen')) return;
        const i = p[sammlung].indexOf(alt); d.close(); aendere(() => p[sammlung].splice(i, 1));
        melde(`${def.einzahl} gelöscht.`, { name: 'Rückgängig', tun: () => { if (projekte.includes(p) && !p[sammlung].some((x) => x.id === alt.id)) aendere(() => p[sammlung].splice(Math.min(i, p[sammlung].length), 0, alt)); } });
      }, 'gefahr'), h('div', { class: 'rechts' }, knopf('Abbrechen', schliesse), h('button', { class: 'knopf haupt', type: 'submit' }, 'Speichern'))],
      { abbruch: schliesse, onsubmit: () => {
        const e = liesAlles(), fehler = E.pruefeEintrag(p, sammlung, e);
        if (Object.keys(fehler).length) { zeigeFehler(raster, fehler); return; }
        if (frisch && frisch.checked) e.bestaetigt = heute();
        d.close(); aendere(() => { if (alt) Object.assign(alt, e); else p[sammlung].push(e); }); melde(`${def.einzahl} gespeichert.`);
      } });
    const erstes = raster.querySelector('input:not(:disabled),select:not(:disabled)'); if (erstes) erstes.focus();
  };
  // Ändert einzelne Felder direkt in einer Tabelle, mit derselben Prüfung wie im Dialog.
  // Ohne Neuaufbau der Seite, damit Fokus und begonnene Klicks erhalten bleiben. Liefert false bei Ablehnung.
  const setze = (sammlung, id, werte) => {
    const p = aktiv(), alt = p[sammlung].find((x) => x.id === id), neu = { ...structuredClone(alt), ...werte };
    const fehler = Object.values(E.pruefeEintrag(p, sammlung, neu));
    if (fehler.length) { melde(fehler[0]); return false; }
    if ('bestaetigt' in neu) neu.bestaetigt = heute();
    Object.assign(alt, neu);
    if (!speichere()) zeige();
    return true;
  };

  const projektFelder = [['Auftrag', ['name', 'auftraggeber', 'vorgehen', 'ziel', 'erfolg', 'businessCase', 'bcStatus']], ['Toleranzen', ['tolTage', 'tolEuro', 'tolPt', 'mitEuro', 'mitPt']], ['Warnschwellen', ['pufferGelb', 'veraltetNach', 'veraltetNah', 'nahFenster', 'vorschau']]];
  const pruefeKopf = (e, felder) => { const f = {}; for (const x of felder) { const v = e[x.key]; if (x.pflicht && !v.trim()) f[x.key] = 'Bitte ausfüllen.'; if (x.art === 'zahl' && (v === null || !Number.isFinite(v) || v < 0)) f[x.key] = 'Bitte eine Zahl ab 0 eingeben.'; } return f; };
  const neuesProjektDialog = () => {
    const felder = E.KOPF.filter((x) => ['name', 'auftraggeber', 'vorgehen', 'ziel'].includes(x.key)), e = E.neuesProjekt();
    const raster = h('div', { class: 'raster' }, felder.map((x) => eingabe(e, x, e)));
    const d = dialog('Neues Projekt', [raster, h('p', { class: 'leise', style: 'margin-top:14px' }, 'Toleranzen starten mit 10 Tagen und 10 %. Du kannst sie in den Einstellungen ändern.')],
      h('div', { class: 'rechts' }, knopf('Abbrechen', () => d.close()), h('button', { class: 'knopf haupt', type: 'submit' }, 'Projekt anlegen')), { onsubmit: () => {
        liesFormular(raster, felder, e); const f = pruefeKopf(e, felder); if (Object.keys(f).length) { zeigeFehler(raster, f); return; }
        d.close(); projekte.push(e); meta.aktiv = e.id; location.hash = '#plan'; aendere(() => {});
      } });
    raster.querySelector('input').focus();
  };

  const importDialog = () => {
    const wahl = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
      const datei = wahl.files[0]; if (!datei) return;
      let neu; try { neu = E.importiere(await datei.text()); } catch (e) { melde(`Import abgelehnt, nichts wurde geändert. ${e.message}`); return; }
      if (!neu.length) { melde('Die Datei enthält keine Projekte.'); return; }
      const da = (x) => projekte.find((p) => p.id === x.id);
      const wahlen = neu.map((x) => h('select', { 'aria-label': `Umgang mit ${x.name}` }, da(x) ? [h('option', { value: 'kopie' }, 'Als Kopie hinzufügen'), h('option', { value: 'ersetzen' }, 'Vorhandenes Projekt ersetzen')] : h('option', { value: 'neu' }, 'Hinzufügen'), h('option', { value: 'nein' }, 'Nicht importieren')));
      const d = dialog('Import prüfen', [h('p', {}, 'Die Datei ist in Ordnung. Entscheide je Projekt, was passieren soll.'), h('table', {}, h('tbody', {}, neu.map((x, i) => h('tr', {}, h('td', {}, h('strong', {}, x.name), h('div', { class: 'leise klein' }, `${x.arbeitspakete.length} Arbeitspakete, ${x.meilensteine.length} Meilensteine`)), h('td', {}, wahlen[i])))))],
        [knopf('Vorher sichern', () => sichere()), h('div', { class: 'rechts' }, knopf('Abbrechen', () => d.close()), h('button', { class: 'knopf haupt', type: 'submit' }, 'Importieren'))], { onsubmit: () => {
          let n = 0;
          neu.forEach((x, i) => { const w = wahlen[i].value; if (w === 'nein') return; n++; if (w === 'ersetzen') projekte[projekte.indexOf(da(x))] = x; else { if (w === 'kopie') { x.id = E.neueId(); x.name += ' (Kopie)'; } projekte.push(x); } meta.aktiv = x.id; });
          d.close(); aendere(() => {}); melde(n === 1 ? '1 Projekt importiert.' : `${n} Projekte importiert.`);
        } });
    } });
    wahl.click();
  };

  /* ---------- Bausteine ---------- */
  const feld = (titel, rechts, ...inhalt) => h('section', { class: 'feld' }, h('div', { class: 'feldkopf' }, h('h2', {}, titel), h('div', { class: 'rechts' }, rechts)), ...inhalt);
  const korridor = (name, stand, abw, tol, text) => {
    const pos = abw === null || abw === undefined ? null : tol > 0 ? Math.max(1, Math.min(99, 33.3333 * (1 + abw / tol))) : abw > 0 ? 99 : 33.3333;
    return h('div', { class: 'korridor' }, h('div', {}, h('strong', {}, name), h('div', { class: 'leise klein zahl' }, text)),
      h('div', { class: 'bahn', role: 'img', 'aria-label': `${name}: ${text}, ${WORT[stand.farbe]}`, title: `${name}: ${text}` }, h('span', { class: 'z0' }), h('span', { class: 'z1' }), h('span', { class: 'z2' }), h('span', { class: 'null' }), pos !== null && h('span', { class: 'zeiger', style: `left:${pos}%` })),
      h('div', {}, ampel(stand.farbe), stand.grund && h('div', { class: 'leise klein' }, stand.grund)));
  };
  const nachfassText = (x) => `Hallo${x.owner ? ' ' + x.owner : ''},\n\nkurze Nachfrage zu „${x.titel}“${x.datum ? ` (Termin: ${datum(x.datum)})` : ''}.\n\nWie ist der aktuelle Stand, und bis wann kann ich fest damit rechnen? Wenn dich etwas aufhält, sag mir bitte, was du von mir brauchst.\n\nViele Grüße`;
  const entscheidungsText = (p, e) => [`Entscheidung gebraucht: ${e.name}`, `Projekt: ${p.name}`, `Gebraucht bis: ${datum(e.faellig)}`, e.owner && `Entscheidet: ${e.owner}`, e.optionen && `\nOptionen:\n${e.optionen}`, e.empfehlung && `\nEmpfehlung:\n${e.empfehlung}`, e.folge && `\nOhne Entscheidung:\n${e.folge}`].filter(Boolean).join('\n');

  // Eine Tabelle, die in schmalen Bereichen zu Karten wird. Rollen bleiben dabei für Screenreader erhalten.
  const gitter = (koepfe, zeilen, klasse = () => '') => h('div', { class: 'ortlich' }, h('table', { role: 'table' }, h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, koepfe.map(([t, r]) => h('th', { role: 'columnheader', scope: 'col', class: r ? 're' : '' }, t)))),
    h('tbody', { role: 'rowgroup' }, zeilen.map((z, n) => h('tr', { role: 'row', class: klasse(n) }, z.map((x, i) => h('td', { role: 'cell', class: koepfe[i][1] ? 're' : '', 'data-l': koepfe[i][0] }, h('div', {}, x))))))));
  const ZELLE = {
    name: (x, s) => h('button', { type: 'button', class: 'textknopf', onclick: () => bearbeite(s, x.id) }, x.name),
  };
  const LEER = {
    phasen: 'Teile das Projekt in Phasen. Am Ende jeder Phase entscheidet der Auftraggeber, ob es weitergeht.', meilensteine: 'Lege zuerst den Endtermin an und hake dort „Ist der Endtermin des Projekts“ an.',
    aufgaben: 'Halte fest, wer dir was bis wann zugesagt hat. Das Cockpit erinnert dich ans Nachfassen.', entscheidungen: 'Trage ein, welche Entscheidung du von wem bis wann brauchst.', risiken: 'Was könnte das Projekt am härtesten treffen? Beginne mit drei bis fünf Risiken.',
    issues: 'Hier stehen Probleme, die bereits eingetreten sind.', annahmen: 'Wovon hängt dein Plan ab, ohne dass es schon geprüft ist?', aenderungen: 'Jede Änderung an Termin, Budget oder Umfang beginnt hier.',
    stakeholder: 'Wer kann das Projekt voranbringen oder stoppen?', kommunikation: 'Wer braucht welche Information, und wie oft?', wandel: 'Welche Gruppen müssen künftig anders arbeiten?', nutzen: 'Woran merkt der Auftraggeber, dass sich das Projekt gelohnt hat?', lehren: 'Halte Erkenntnisse sofort fest, nicht erst am Projektende.',
  };
  const wahlText = (s, k, v) => S[s].felder.find((f) => f.key === k).optionen[v];
  const tabelle = (s, spalten, { eintraege, filter = true, rechts, hinweis, leer } = {}) => {
    const p = aktiv(), fertig = (x) => ['erledigt', 'genehmigt', 'abgelehnt', 'abgenommen', 'widerlegt', 'freigegeben'].includes(x.status);
    const alle = eintraege || p[s], zuAn = filter && alle.some(fertig), offen = listenFilter[s] !== 'alle';
    const liste = zuAn && offen ? alle.filter((x) => !fertig(x)) : alle;
    const kasten = feld(S[s].titel, [rechts, zuAn && knopf(offen ? 'Auch erledigte zeigen' : 'Nur offene zeigen', () => { listenFilter[s] = offen ? 'alle' : ''; zeige(); }, 'klein'), alle.length > 0 && knopf('CSV', () => lade(`${dateiname(p.name)}-${s}-${heute()}.csv`, E.csv(p, s), 'text/csv;charset=utf-8'), 'klein', { title: 'Als CSV für Excel speichern' }), knopf(`${s === 'aufgaben' ? 'Offenen Punkt' : S[s].einzahl} anlegen`, () => bearbeite(s), 'klein')],
      hinweis && h('p', { class: 'leise' }, hinweis),
      liste.length ? gitter(spalten.map(([t, , r]) => [t, r]), liste.map((x) => spalten.map(([, f]) => (typeof f === 'function' ? f(x, s) : f === 'name' ? ZELLE.name(x, s) : x[f] || '–'))), (n) => (fertig(liste[n]) ? 'erledigt' : ''))
        : h('p', { class: 'leise' }, alle.length ? 'Alles erledigt.' : leer || LEER[s] || 'Noch nichts erfasst.'));
    kasten.id = `s-${s}`; return kasten;
  };
  const faellig = (x) => h('span', { class: 'zahl' }, datum(x.faellig), x.status === 'offen' && x.faellig && x.faellig < heute() && h('div', { class: 'fehler' }, 'überfällig'));
  const funke = (p, m) => {
    const v = m.basis ? m.verlauf : []; if (v.length < 2) return h('span', { class: 'leise klein' }, 'ab 2 Wochenständen');
    const y = v.map((x) => E.tageZwischen(m.basis, x.prognose)), lo = Math.min(0, ...y), hi = Math.max(p.tolTage, 1, ...y), X = (i) => 6 + (i * 118) / (v.length - 1), Y = (n) => 30 - ((n - lo) / (hi - lo)) * 24;
    const NS = 'http://www.w3.org/2000/svg', s = (t, a, kind) => { const e = document.createElementNS(NS, t); for (const [k, w] of Object.entries(a)) e.setAttribute(k, w); if (kind) e.append(kind); return e; };
    const bild = s('svg', { width: 130, height: 36, class: 'funke', role: 'img', 'aria-label': `Abweichung je Stand: ${y.map((n, i) => `${datum(v[i].datum)} ${vz(n, 'Tage', 0)}`).join(', ')}` });
    bild.append(s('line', { x1: 0, x2: 130, y1: Y(0), y2: Y(0), stroke: 'var(--linie)' }), s('line', { x1: 0, x2: 130, y1: Y(p.tolTage), y2: Y(p.tolTage), stroke: 'var(--krit)', 'stroke-dasharray': '3 3' }), s('polyline', { points: y.map((n, i) => `${X(i)},${Y(n)}`).join(' '), fill: 'none', stroke: 'var(--aktion)', 'stroke-width': 2 }));
    y.forEach((n, i) => bild.append(s('circle', { cx: X(i), cy: Y(n), r: i === y.length - 1 ? 4 : 2.5, fill: 'var(--aktion)' }, s('title', {}, `${datum(v[i].datum)}: ${vz(n, 'Tage', 0)}`))));
    return bild;
  };

  /* ---------- Bereiche ---------- */
  const eintragZeile = (x) => h('li', {}, h('div', {}, x.sammlung && x.id ? h('button', { type: 'button', class: 'textknopf', onclick: () => bearbeite(x.sammlung, x.id) }, x.titel) : h('a', { class: 'textknopf', href: `#${x.bereich || 'plan'}` }, x.titel),
    h('div', { class: 'leise klein' }, x.text, x.owner && `, ${x.owner}`)), x.owner && x.gruppe < 4 && x.sammlung !== 'kommunikation' ? knopf('Nachfassen', () => zeigeText('Nachricht zum Nachfassen', nachfassText(x)), 'klein') : h('span', { class: 'zahl leise klein' }, x.datum ? datum(x.datum) : ''));
  const listeNachGruppen = (liste) => E.GRUPPEN.map((name, i) => { const t = liste.filter((x) => x.gruppe === i); return t.length ? [h('div', { class: 'gruppe' }, h('h3', {}, name), h('span', { class: 'leise zahl' }, t.length)), h('ul', { class: 'liste' }, t.slice(0, 5).map(eintragZeile)), t.length > 5 && h('details', {}, h('summary', {}, `${t.length - 5} weitere zeigen`), h('ul', { class: 'liste' }, t.slice(5).map(eintragZeile)))] : null; });
  // Führt ein neues Projekt bis zum ersten aussagekräftigen Stand. Verschwindet, sobald alles da ist.
  const einrichten = (p) => {
    const gehe = (b) => () => { location.hash = b; };
    const s = [['Ziel beschreiben', p.ziel.trim(), 'Beschreiben', gehe('#einstellungen')], ['Arbeitspakete anlegen', p.arbeitspakete.length > 0, 'Anlegen', () => bearbeite('arbeitspakete')],
      ['Endtermin festlegen', p.meilensteine.some((m) => m.ende), 'Festlegen', () => bearbeite('meilensteine', null, { ende: true, name: 'Projektende' })], ['Baseline festschreiben', p.baselineFest, 'Zum Plan', gehe('#plan')]];
    const fertig = s.filter((x) => x[1]).length; if (fertig === s.length) return null;
    const dran = s.findIndex((x) => !x[1]);
    return feld('Projekt einrichten', h('span', { class: 'leise' }, `${fertig} von ${s.length} erledigt`), h('ol', { class: 'einrichten' }, s.map(([name, da, tat, tun], i) => h('li', { class: da ? 'da' : '' }, h('span', {}, name, da && h('span', { class: 'leise' }, ', erledigt')), !da && knopf(tat, tun, i === dran ? 'klein haupt' : 'klein', { 'aria-label': `${name}: ${tat}` })))));
  };

  const BEREICHE = {
    lage: ['Lage', (p) => {
      const l = E.lage(p, heute()), liste = E.aufmerksamkeit(p, heute()), f = E.fortschritt(p);
      const offen = p.entscheidungen.filter((x) => x.status === 'offen').sort((a, b) => (a.faellig || '9999').localeCompare(b.faellig || '9999'));
      const ms = p.meilensteine.filter((m) => !m.ist).sort((a, b) => (a.prognose || '9999').localeCompare(b.prognose || '9999')).slice(0, 5), gate = p.phasen.find((x) => x.status === 'offen' || x.status === 'bedingt');
      return [einrichten(p), h('section', { class: 'feld' }, h('div', { class: 'lagekopf' },
        h('div', { class: 'urteile' },
          h('div', {}, h('div', { class: 'leise' }, 'Deine Einschätzung'), ampel(p.ampel, true), p.ampelGrund && h('div', { class: 'klein' }, p.ampelGrund)),
          h('div', {}, h('div', { class: 'leise' }, 'Das sagen die Daten'), ampel(l.farbe, true), l.luecken > 0 && h('div', { class: 'klein leise' }, `${l.luecken} Angabe${l.luecken > 1 ? 'n fehlen oder sind' : ' fehlt oder ist'} veraltet`)),
          h('div', { class: 'leise' }, f ? `Fortschritt ${f.wert} %, ${f.gewichtet ? 'nach Personentagen gewichtet' : 'Mittel der Arbeitspakete'}` : 'Noch kein Fortschritt', gate && h('div', {}, `Nächste Freigabe: ${gate.name}, ${datum(gate.geplant)}`))),
        h('div', {}, h('h2', { style: 'margin-bottom:8px' }, 'Kurs im Toleranzkorridor'),
          korridor('Endtermin', l.zeit, l.zeit.abw, p.tolTage, vz(l.zeit.abw, 'Tage', 0)), l.euro && korridor('Budget', l.euro, l.euro.pct, p.tolEuro, vz(l.euro.pct, '%')), l.pt && korridor('Personentage', l.pt, l.pt.pct, p.tolPt, vz(l.pt.pct, '%')),
          h('div', { class: 'skala', 'aria-hidden': 'true' }, h('div'), h('div', {}, h('span', { style: 'left:33.33%' }, 'Baseline'), h('span', { style: 'left:66.66%' }, 'Toleranzgrenze')), h('div')))),
        l.abweichend && h('div', { class: 'hinweis', style: 'margin:18px 0 0' }, h('strong', {}, `Du sagst ${WORT[p.ampel]}, die Daten sagen ${WORT[l.farbe]}.`), h('a', { class: 'textknopf', href: '#woche' }, 'Im Wochen-Check klären')),
        l.ausloeser.length > 0 && h('details', { style: 'margin-top:14px' }, h('summary', {}, 'Was die Daten-Ampel beeinflusst'), h('ul', { class: 'liste' }, l.ausloeser.map((a) => h('li', {}, a.text, ampel(a.farbe)))))),
      h('div', { class: 'zwei' }, feld('Braucht deine Aufmerksamkeit', null, liste.length ? listeNachGruppen(liste) : h('p', {}, 'Nichts offen. Der nächste Wochen-Check hält das so.')),
        h('div', {}, feld('Offene Entscheidungen', knopf('Anlegen', () => bearbeite('entscheidungen'), 'klein'), offen.length ? h('ul', { class: 'liste' }, offen.map((e) => h('li', {}, h('div', {}, h('button', { type: 'button', class: 'textknopf', onclick: () => bearbeite('entscheidungen', e.id) }, e.name), h('div', { class: 'leise klein' }, `${e.owner || 'Niemand benannt'}, bis ${datum(e.faellig)}`)), knopf('Vorlage', () => zeigeText('Entscheidungsvorlage', entscheidungsText(p, e)), 'klein')))) : h('p', { class: 'leise' }, 'Keine offen.')),
          feld('Nächste Meilensteine', null, ms.length ? h('ul', { class: 'liste' }, ms.map((m) => { const s = E.meilensteinStand(p, m, heute()); return h('li', {}, h('div', {}, m.name, h('div', { class: 'leise klein zahl' }, `${datum(m.prognose)}, ${vz(s.abw, 'Tage', 0)}`)), ampel(s.farbe)); })) : h('p', { class: 'leise' }, 'Keine offen.')),
          p.wochen.length > 0 && feld('Wochenstände', null, h('table', {}, h('thead', {}, h('tr', {}, ['Stand', 'Daten', 'Termin', 'Fortschritt'].map((x, i) => h('th', { class: i > 1 ? 're' : '', scope: 'col' }, x)))), h('tbody', {}, p.wochen.slice(-5).reverse().map((x) => h('tr', {}, h('td', { class: 'zahl' }, datum(x.datum)), h('td', {}, ampel(x.daten)), h('td', { class: 're' }, vz(x.abwTage, 'T', 0)), h('td', { class: 're' }, x.fortschritt === null ? '–' : `${x.fortschritt} %`))))))))];
    }],
    plan: ['Plan', (p) => [baselineFeld(p), zeitachse(p),
      tabelle('arbeitspakete', [['Arbeitspaket', (x, s) => [ZELLE.name(x, s), h('div', { class: 'leise klein' }, [x.owner, x.kritisch && 'kritisch', x.agil && 'agil'].filter(Boolean).join(', '))]], ['Ende', (x) => [datum(x.endeP), E.apUeberfaellig(x, heute()) && h('div', { class: 'fehler' }, 'überfällig')]], ['gegen Baseline', (x) => vz(x.endeB && x.endeP ? E.tageZwischen(x.endeB, x.endeP) : null, 'Tage', 0), 1], ['Fortschritt', (x) => `${x.fortschritt} %`, 1],
        ...(p.mitEuro ? [['Plan €', (x) => zahl(x.euroPlan, 0), 1], ['Verbraucht €', (x) => zahl(x.euroIst, 0), 1], ['Erwartet €', (x) => zahl(x.euroErwartet, 0), 1]] : []), ...(p.mitPt ? [['Plan PT', (x) => zahl(x.ptPlan), 1], ['Verbraucht PT', (x) => zahl(x.ptIst), 1], ['Erwartet PT', (x) => zahl(x.ptErwartet), 1]] : [])], { leer: 'Lege das erste Arbeitspaket an. Faustregel: ein klares Ergebnis, eine verantwortliche Person.' }),
      tabelle('meilensteine', [['Meilenstein', (x, s) => [ZELLE.name(x, s), x.ende && h('div', { class: 'leise klein' }, 'Endtermin')]], ['Baseline', (x) => datum(x.basis)], ['Prognose oder Ist', (x) => (x.ist ? `erreicht ${datum(x.ist)}` : datum(x.prognose))], ['Abweichung', (x) => vz(E.meilensteinStand(p, x, heute()).abw, 'Tage', 0), 1], ['Stand', (x) => ampel(E.meilensteinStand(p, x, heute()).farbe)], ['Trend der Abweichung', (x) => funke(p, x)]], { hinweis: 'Steigt der Trend von Woche zu Woche, verschiebt sich der Termin schleichend. Die gestrichelte Linie ist die Toleranz.' }),
      tabelle('phasen', [['Phase', 'name'], ['Freigabe geplant', (x) => datum(x.geplant)], ['Freigabe', (x) => wahlText('phasen', 'status', x.status)], ['Entschieden am', (x) => datum(x.datum)], ['Kriterien und Auflagen', 'notiz']], { filter: false })]],
    raid: ['Risiken und Offenes', (p) => {
      const r = E.sortiereRisiken(p, risikoNach);
      const sprung = ['aufgaben', 'entscheidungen', 'risiken', 'issues', 'annahmen', 'aenderungen'];
      return [h('div', { class: 'sprung', role: 'group', 'aria-label': 'Zum Abschnitt springen' }, sprung.map((s) => h('button', { type: 'button', onclick: () => { const z = document.getElementById(`s-${s}`), t = z.querySelector('h2'); t.tabIndex = -1; t.focus({ preventScroll: true }); z.scrollIntoView({ block: 'start' }); } }, S[s].titel, h('span', { class: 'zahl' }, p[s].filter((x) => x.status === 'offen' || x.status === 'eingetreten').length, h('span', { class: 'nurvor' }, ' offen'))))),
        tabelle('aufgaben', [['Offener Punkt', 'name'], ['Zugesagt von', 'owner'], ['Fällig', faellig]]),
        tabelle('entscheidungen', [['Entscheidung', 'name'], ['Entscheidet', 'owner'], ['Gebraucht bis', faellig], ['Ergebnis', 'ergebnis'], ['', (x) => x.status === 'offen' && knopf('Vorlage', () => zeigeText('Entscheidungsvorlage', entscheidungsText(p, x)), 'klein')]]),
        tabelle('risiken', [['Risiko', (x, s) => [ZELLE.name(x, s), E.risikoStand(p, x).sprengt.length > 0 && h('div', { class: 'fehler' }, `würde die Toleranz sprengen: ${E.risikoStand(p, x).sprengt.join(', ')}`)]], ['Wahrsch.', (x) => (x.wahrscheinlichkeit === null ? '–' : `${zahl(x.wahrscheinlichkeit)} %`), 1], ['Tage', (x) => zahl(x.tage), 1], ['Euro', (x) => zahl(x.euro, 0), 1], ['Erwartungswert', (x) => { const s = E.risikoStand(p, x); return `${zahl(s.erwTage)} T / ${euro(s.erwEuro)}`; }, 1], ['Maßnahme', 'massnahme'], ['Verantwortlich', 'owner'], ['Prüfung', faellig]],
          { eintraege: r.map((x) => x.r), rechts: knopf(risikoNach === 'tage' ? 'Nach Euro sortieren' : 'Nach Tagen sortieren', () => { risikoNach = risikoNach === 'tage' ? 'euro' : 'tage'; zeige(); }, 'klein'), hinweis: 'Erwartungswert = Wahrscheinlichkeit mal Auswirkung. Seltene, aber sehr teure Risiken sind eigens markiert, weil der Erwartungswert sie unterschätzt.' }),
        tabelle('issues', [['Issue', 'name'], ['Schwere', (x) => wahlText('issues', 'schwere', x.schwere)], ['Verantwortlich', 'owner'], ['Lösen bis', faellig], ['Lösungsweg', 'massnahme']]),
        tabelle('annahmen', [['Annahme', 'name'], ['Prüft', 'owner'], ['Prüfen bis', faellig], ['Ergebnis', (x) => wahlText('annahmen', 'status', x.status)]]),
        tabelle('aenderungen', [['Änderungsantrag', 'name'], ['Tage', (x) => vz(x.tage, '', 0), 1], ['Euro', (x) => vz(x.euro, '', 0), 1], ['PT', (x) => vz(x.pt, ''), 1], ['Entscheidet', 'owner'], ['Entscheidung bis', faellig], ['Status', (x) => [wahlText('aenderungen', 'status', x.status), x.verwendet && h('div', { class: 'leise klein' }, 'in Baseline übernommen')]]])];
    }],
    abhaengigkeiten: ['Abhängigkeiten', (p) => {
      const sp = [['Lieferung', (x, s) => [ZELLE.name(x, s), h('div', { class: 'leise klein' }, p.arbeitspakete.find((a) => a.id === x.apId)?.name)]], ['Gegenseite', (x) => [x.gegenseite || '–', h('div', { class: 'leise klein' }, x.owner)]], ['Gebraucht bis', (x) => datum(x.bedarf)], ['Voraussichtlich', (x) => datum(x.prognose)], ['Puffer', (x) => { const n = E.abhaengigkeitStand(p, x, heute()).puffer; return n === null ? '–' : `${zahl(n)} Tage`; }, 1], ['Status', (x) => wahlText('abhaengigkeiten', 'status', x.status)], ['Bewertung', (x) => { const s = E.abhaengigkeitStand(p, x, heute()); return [ampel(s.farbe), h('div', { class: 'leise klein' }, s.gruende.join(', '))]; }], ['Bestätigt', (x) => datum(x.bestaetigt)]];
      const teil = (r, titel, leer) => { const t = tabelle('abhaengigkeiten', sp, { eintraege: p.abhaengigkeiten.filter((x) => x.richtung === r), leer }); t.querySelector('h2').textContent = titel; t.removeAttribute('id'); return t; };
      return [teil('brauche', 'Was ich brauche', 'Erfasse nur Lieferungen, deren Ausbleiben deinen Plan spürbar trifft.'), teil('schulde', 'Was ich anderen schulde', 'Worauf warten andere Projekte von dir?')];
    }],
    menschen: ['Menschen', (p) => [
      tabelle('stakeholder', [['Stakeholder', (x, s) => [ZELLE.name(x, s), h('div', { class: 'leise klein' }, x.rolle)]], ['Einfluss', (x) => wahlText('stakeholder', 'einfluss', x.einfluss)], ['Haltung heute', (x) => wahlText('stakeholder', 'haltung', x.haltung)], ['Gebraucht', (x) => wahlText('stakeholder', 'haltungSoll', x.haltungSoll)], ['Nächster Schritt', 'massnahme'], ['Kontakt', (x) => datum(x.faellig)]]),
      p.arbeitspakete.length > 0 && feld('Rollen je Arbeitspaket', null, gitter(['Arbeitspaket', 'Verantwortlich (R)', 'Rechenschaft (A)', 'Befragen (C)', 'Informieren (I)'].map((x) => [x]), p.arbeitspakete.map((a) => [ZELLE.name(a, 'arbeitspakete'), ...[a.owner, a.raciA, a.raciC, a.raciI].map((x) => x || '–')]))),
      tabelle('wandel', [['Gruppe', 'name'], ...E.ADKAR.map(([k, n]) => [n, (x) => x[k] || '–', 1]), ['Hürde', (x) => E.adkarHuerde(x)], ['Nächster Schritt', 'massnahme']], { hinweis: 'Skala 1 bis 5. Die Hürde ist die erste Stufe mit 3 oder weniger. Setze dort an, nicht weiter hinten.' }),
      tabelle('kommunikation', [['Format', 'name'], ['Für wen', 'zielgruppe'], ['Rhythmus', 'rhythmus'], ['Vorbereitung', 'owner'], ['Nächster Termin', (x) => datum(x.faellig)]])]],
    nutzen: ['Nutzen', (p) => [feld('Lohnt sich das Projekt weiterhin?', h('a', { class: 'knopf klein', href: '#einstellungen' }, 'Bearbeiten'), h('p', {}, h('strong', {}, E.KOPF.find((x) => x.key === 'bcStatus').optionen[p.bcStatus])), [['Ziel', p.ziel], ['Erfolgskriterien', p.erfolg], ['Business Case', p.businessCase]].map(([t, x]) => [h('h3', { style: 'margin-top:12px' }, t), h('p', { style: 'white-space:pre-line' }, x || 'Noch nicht beschrieben')])),
      tabelle('nutzen', [['Nutzen', 'name'], ['Messgröße', 'messgroesse'], ['Ausgang', (x) => zahl(x.ausgang, 2), 1], ['Ist', (x) => zahl(x.istwert, 2), 1], ['Ziel', (x) => zahl(x.ziel, 2), 1], ['Erreicht', (x) => { const n = E.nutzenGrad(x); return n === null ? '–' : `${n} %`; }, 1], ['Verantwortlich', 'owner'], ['Nächste Messung', (x) => datum(x.faellig)]]),
      tabelle('lehren', [['Lektion', 'name'], ['Künftig anders', 'folge'], ['Datum', (x) => datum(x.datum)]])]],
    bericht: ['Bericht', (p) => [h('div', { class: 'feldkopf nichtdruck' }, knopf('Drucken oder als PDF speichern', () => window.print(), 'haupt'), knopf('Als Text kopieren', () => zeigeText('Statusbericht als Text', berichtText(p))), knopf('Texte bearbeiten', () => berichtTexte(p))), bericht(p)]],
    woche: ['Wochen-Check', (p) => wochenCheck(p)],
    hilfe: ['Methoden', () => [feld('Methoden, kurz erklärt', null, HILFE.map(([t, ...x]) => h('details', {}, h('summary', {}, t), x.map((y) => h('p', {}, y)))))]],
    einstellungen: ['Einstellungen', (p) => einstellungen(p)],
  };

  const HILFE = [
    ['Wie das Cockpit rechnet', 'Grün heißt: höchstens die Hälfte der Toleranz ist verbraucht. Gelb reicht bis zur Grenze. Darüber ist die Toleranz gerissen, das ist Rot.', 'Unklar heißt: Daten fehlen oder sind veraltet. Veraltete Angaben machen nur Grün unklar, Gelb und Rot bleiben sichtbar.', 'Ein Termin, der verstrichen und nicht erreicht ist, zählt als frühestens heute erfüllbar. Seine Abweichung wächst also täglich.'],
    ['Eskalation', 'Innerhalb der Toleranz entscheidest du. Ist absehbar, dass eine Toleranz reißt, informierst du den Auftraggeber sofort: Was ist passiert, welche Folgen hat es, welche Optionen gibt es, was empfiehlst du?'],
    ['Klassisch, agil oder hybrid', 'Klassisch passt, wenn Ergebnis und Weg weitgehend feststehen. Agil passt, wenn ihr das Richtige erst im Tun herausfindet. Hybrid verbindet feste Freigaben und Meilensteine mit agiler Arbeit in einzelnen Paketen.'],
    ['Premortem', 'Stellt euch vor, das Projekt ist in einem Jahr gescheitert. Alle schreiben fünf Minuten still auf, woran es lag. Sammelt die Gründe und übernehmt die wichtigsten als Risiken.'],
    ['Von außen schätzen', 'Sucht drei bis zehn ähnliche abgeschlossene Projekte. Wie weit lagen sie über Plan? Beginnt mit diesem Wert und korrigiert nur mit guten Gründen.'],
    ['MoSCoW', 'Teilt den Umfang in Muss, Soll, Kann und Diesmal nicht. Achtet darauf, dass die Muss-Anteile allein deutlich unter der verfügbaren Kapazität bleiben.'],
    ['WSJF', 'Kosten der Verzögerung geteilt durch Dauer. Hohe Werte zuerst. Hilfreich, wenn viele Themen um dieselbe Kapazität konkurrieren.'],
    ['Eisenhower', 'Trennt Wichtiges von Dringendem. Wichtiges ohne Termindruck braucht einen festen Platz im Kalender, sonst gewinnt immer das Dringende.'],
    ['RACI', 'R führt aus, A trägt die Verantwortung für das Ergebnis, C wird vorher gefragt, I wird informiert. Je Arbeitspaket sollte es genau ein A geben.'],
    ['ADKAR', 'Menschen brauchen nacheinander Bewusstsein, Wunsch, Wissen, Fähigkeit und Verstärkung. Eine Schulung hilft nicht, wenn der Wunsch fehlt.'],
    ['Retrospektive', 'Was lief gut, was nicht, was ändern wir konkret? Haltet höchstens zwei Änderungen fest, jeweils mit Namen und Termin.'],
  ];

  const baselineFeld = (p) => {
    const frei = p.aenderungen.filter((a) => a.status === 'genehmigt' && !a.verwendet);
    const oeffnen = () => {
      if (!frei.length) { melde('Dafür brauchst du einen genehmigten Änderungsantrag, der noch nicht verwendet wurde.'); return; }
      const w = h('select', { id: 'antrag' }, frei.map((a) => h('option', { value: a.id }, a.name)));
      const d = dialog('Baseline öffnen', [h('p', {}, 'Die bisherige Baseline bleibt in der Historie erhalten. Danach kannst du Planwerte ändern und neu festschreiben.'), h('div', { class: 'eingabe' }, h('label', { for: 'antrag' }, 'Genehmigter Änderungsantrag'), w)], h('div', { class: 'rechts' }, knopf('Abbrechen', () => d.close()), h('button', { class: 'knopf haupt', type: 'submit' }, 'Baseline öffnen')), { schmal: true, onsubmit: () => { d.close(); aendere(() => E.oeffneBaseline(p, w.value, heute())); } });
    };
    return feld('Baseline', p.baselineFest ? knopf('Baseline öffnen', oeffnen, 'klein') : knopf('Baseline festschreiben', () => { const f = aendere(() => E.schreibeBaselineFest(p, heute())); melde(f || 'Baseline festgeschrieben.'); }, 'klein haupt'),
      h('p', {}, p.baselineFest ? `Festgeschrieben am ${datum(p.baselineFest)}. Abweichungen werden dagegen gemessen.` : 'Noch offen. Schreibe sie fest, sobald der Plan abgestimmt ist. Erst dann sind Abweichungen aussagekräftig.'),
      p.baselineHistorie.length > 0 && h('details', {}, h('summary', {}, `Frühere Fassungen (${p.baselineHistorie.length})`), h('ul', {}, p.baselineHistorie.map((b) => h('li', {}, `${datum(b.festgeschrieben)} bis ${datum(b.geoeffnet)}, geändert durch „${b.antrag}“`, h('div', { class: 'leise klein' }, b.stand.meilensteine.map((m) => `${m.name}: ${datum(m.basis)}`).join('; ')))))));
  };
  const zeitachse = (p) => {
    const alle = [...p.arbeitspakete.flatMap((a) => [a.startB, a.endeB, a.startP, a.endeP]), ...p.meilensteine.flatMap((m) => [m.basis, m.prognose, m.ist])].filter(Boolean).sort();
    if (!alle.length) return null;
    const von = [alle[0], heute()].sort()[0], bis = [alle[alle.length - 1], heute()].sort()[1], spanne = Math.max(1, E.tageZwischen(von, bis)), x = (d) => (E.tageZwischen(von, d) / spanne) * 98 + 1;
    const balken = (a, b, k, anteil = 1) => a && b && h('span', { class: `balken ${k}`, style: `left:${x(a)}%;width:${Math.max(0, x(b) - x(a)) * anteil}%` });
    const strich = () => h('span', { class: 'heute', style: `left:${x(heute())}%` });
    return feld('Zeitachse', null, h('div', { class: 'ortlich' }, h('div', { class: 'zeitachse' },
      p.arbeitspakete.map((a) => h('div', { class: 'zeile' }, h('div', { title: a.name }, a.name), h('div', { class: 'spur', title: `${a.name}: Prognose ${datum(a.startP)} bis ${datum(a.endeP)}, Baseline ${datum(a.startB)} bis ${datum(a.endeB)}, ${a.fortschritt} %` }, balken(a.startB, a.endeB, 'basis'), balken(a.startP, a.endeP, 'prog'), a.fortschritt !== '0' && balken(a.startP, a.endeP, 'fertig', Number(a.fortschritt) / 100), strich()))),
      p.meilensteine.map((m) => h('div', { class: 'zeile' }, h('div', { title: m.name }, m.name), h('div', { class: 'spur', title: `${m.name}: ${m.ist ? `erreicht ${datum(m.ist)}` : `Prognose ${datum(m.prognose)}`}, Baseline ${datum(m.basis)}` }, m.basis && h('span', { class: 'raute basis', style: `left:${x(m.basis)}%` }), (m.ist || m.prognose) && h('span', { class: 'raute', style: `left:${x(m.ist || m.prognose)}%` }), strich()))),
      h('div', { class: 'zeile leise klein zahl' }, h('div'), h('div', { style: 'display:flex;justify-content:space-between' }, h('span', {}, datum(von)), h('span', {}, datum(bis)))))),
    h('div', { class: 'legende' }, h('span', {}, h('i', { style: 'background:var(--aktion)' }), 'Fortschritt'), h('span', {}, h('i', { style: 'background:var(--aktion);opacity:.45' }), 'Prognose'), h('span', {}, h('i', { style: 'background:var(--unklar);height:5px' }), 'Baseline'), h('span', {}, h('i', { style: 'background:var(--krit);width:2px;height:14px' }), 'Heute')));
  };

  /* ---------- Bericht ---------- */
  const berichtDaten = (p) => {
    const l = E.lage(p, heute()), kappe = (a, n) => ({ zeige: a.slice(0, n), rest: Math.max(0, a.length - n) });
    const nachTermin = (a, k) => [...a].sort((x, y) => (x[k] || '9999').localeCompare(y[k] || '9999'));
    return { l, f: E.fortschritt(p), ms: kappe(nachTermin([...p.meilensteine.filter((m) => !m.ist)], 'prognose'), 4), ri: kappe(E.sortiereRisiken(p).filter((x) => x.r.status !== 'erledigt').sort((a, b) => b.s.sprengt.length - a.s.sprengt.length), 3),
      en: kappe(nachTermin(p.entscheidungen.filter((x) => x.status === 'offen'), 'faellig'), 3), ab: kappe(p.abhaengigkeiten.map((a) => ({ a, s: E.abhaengigkeitStand(p, a, heute()) })).filter((x) => !x.s.fertig && x.s.farbe !== 'gruen').sort((x, y) => E.RANG[y.s.farbe] - E.RANG[x.s.farbe]), 3),
      ae: kappe(nachTermin(p.aenderungen.filter((x) => x.status === 'offen'), 'faellig'), 3) };
  };
  const kurz = (t, n) => { const z = t.trim().split(/\n+/), s = z.slice(0, 5).join('\n'); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : z.length > 5 ? s + ' …' : s; };
  const rest = (n) => n > 0 && h('div', { class: 'leise' }, `und ${n} weitere`);
  const messzeilen = (p, l) => [['Endtermin', datum(l.zeit.meilenstein?.basis), datum(l.zeit.termin), vz(l.zeit.abw, 'Tage', 0), `${zahl(p.tolTage)} Tage`, l.zeit.farbe], l.euro && ['Budget', euro(l.euro.plan), euro(l.euro.erwartet), vz(l.euro.pct, '%'), `${zahl(p.tolEuro)} %`, l.euro.farbe], l.pt && ['Personentage', zahl(l.pt.plan), zahl(l.pt.erwartet), vz(l.pt.pct, '%'), `${zahl(p.tolPt)} %`, l.pt.farbe]].filter(Boolean);
  const bericht = (p) => {
    const d = berichtDaten(p), l = d.l, abs = (t, inhalt, r) => h('div', {}, h('h2', {}, t), inhalt, rest(r));
    return h('article', { class: 'feld bericht' }, h('div', { style: 'display:flex;justify-content:space-between;gap:20px' }, h('div', {}, h('h1', {}, kurz(p.name, 90)), h('div', { class: 'leise' }, `Statusbericht vom ${datum(heute())}${p.auftraggeber ? `, Auftraggeber: ${p.auftraggeber}` : ''}`)), h('div', { class: 'leise' }, d.f ? `Fortschritt ${d.f.wert} %` : '')),
      h('div', { style: 'display:flex;gap:28px;margin:10px 0 6px' }, h('div', {}, 'Einschätzung der Projektleitung ', ampel(p.ampel)), h('div', {}, 'Datenlage ', ampel(l.farbe))),
      p.ampelGrund && h('p', {}, kurz(p.ampelGrund, 220)), l.abweichend && h('p', {}, h('strong', {}, 'Einschätzung und Datenlage weichen voneinander ab. '), l.ausloeser[0] ? `Wichtigster Grund in den Daten: ${kurz(l.ausloeser[0].text, 160)}.` : `Auslöser: ${l.teile.filter((t) => t.farbe === l.farbe).map((t) => t.name).join(', ')}.`),
      p.kurzfassung && h('p', {}, kurz(p.kurzfassung, 420)),
      h('table', {}, h('thead', {}, h('tr', {}, ['', 'Baseline', 'Erwartet', 'Abweichung', 'Toleranz', 'Stand'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, messzeilen(p, l).map((z) => h('tr', {}, z.map((x, i) => h('td', { class: 'zahl' }, i === 5 ? ampel(x) : x)))))),
      h('div', { class: 'paar' }, abs('Erreicht', h('p', {}, kurz(p.erreicht, 300) || '–')), abs('Nächste Schritte', h('p', {}, kurz(p.naechstes, 300) || '–'))),
      abs('Entscheidungsbedarf', d.en.zeige.length ? h('ul', {}, d.en.zeige.map((e) => h('li', {}, h('strong', {}, kurz(e.name, 110)), `, bis ${datum(e.faellig)}${e.owner ? `, ${kurz(e.owner, 40)}` : ''}${e.empfehlung ? `. Empfehlung: ${kurz(e.empfehlung, 90)}` : ''}`))) : h('p', {}, 'Keiner.'), d.en.rest),
      h('div', { class: 'paar' }, abs('Meilensteine', h('ul', {}, d.ms.zeige.map((m) => h('li', {}, `${kurz(m.name, 60)}: ${datum(m.prognose)} (${vz(E.meilensteinStand(p, m, heute()).abw, 'Tage', 0)})`))), d.ms.rest), abs('Größte Risiken', d.ri.zeige.length ? h('ul', {}, d.ri.zeige.map(({ r }) => h('li', {}, `${kurz(r.name, 80)} (${r.wahrscheinlichkeit === null ? 'nicht bewertet' : `${zahl(r.wahrscheinlichkeit)} %, ${r.tage === null ? '–' : zahl(r.tage)} Tage, ${euro(r.euro)}`})`))) : h('p', {}, 'Keine erfasst.'), d.ri.rest),
        abs('Kritische Abhängigkeiten', d.ab.zeige.length ? h('ul', {}, d.ab.zeige.map(({ a, s }) => h('li', {}, `${kurz(a.name, 60)}${a.gegenseite ? `, ${kurz(a.gegenseite, 40)}` : ''}: ${s.gruende.join(', ')}`))) : h('p', {}, 'Keine.'), d.ab.rest), abs('Offene Änderungsanträge', d.ae.zeige.length ? h('ul', {}, d.ae.zeige.map((a) => h('li', {}, `${kurz(a.name, 70)} (${vz(a.tage, 'Tage', 0)}, ${vz(a.euro, '€', 0)})`))) : h('p', {}, 'Keine.'), d.ae.rest)));
  };
  const berichtText = (p) => {
    const d = berichtDaten(p), l = d.l, block = (t, a, r) => `${t}\n${a.length ? a.map((x) => `- ${x}`).join('\n') : '- keine'}${r ? `\n- und ${r} weitere` : ''}`;
    return [`${p.name}: Statusbericht vom ${datum(heute())}`, `Einschätzung der Projektleitung: ${WORT[p.ampel]}${p.ampelGrund ? `. ${p.ampelGrund}` : ''}\nDatenlage: ${WORT[l.farbe]}${l.abweichend ? ' (weicht von der Einschätzung ab)' : ''}`, p.kurzfassung, messzeilen(p, l).map((z) => `${z[0]}: ${z[2]} erwartet, ${z[3]} gegen Baseline, Toleranz ${z[4]}, ${WORT[z[5]]}`).join('\n'), p.erreicht && `Erreicht\n${p.erreicht}`, p.naechstes && `Nächste Schritte\n${p.naechstes}`,
      block('Entscheidungsbedarf', d.en.zeige.map((e) => `${e.name}, bis ${datum(e.faellig)}`), d.en.rest), block('Meilensteine', d.ms.zeige.map((m) => `${m.name}: ${datum(m.prognose)}`), d.ms.rest), block('Größte Risiken', d.ri.zeige.map((x) => x.r.name), d.ri.rest), block('Kritische Abhängigkeiten', d.ab.zeige.map((x) => `${x.a.name}: ${x.s.gruende.join(', ')}`), d.ab.rest)].filter(Boolean).join('\n\n');
  };
  const kopfFelder = (p, keys) => E.KOPF.filter((x) => keys.includes(x.key)).map((x) => eingabe(p, x, p));
  const berichtTexte = (p) => {
    const keys = ['kurzfassung', 'erreicht', 'naechstes'], raster = h('div', { class: 'raster' }, kopfFelder(p, keys));
    const d = dialog('Berichtstexte', raster, h('div', { class: 'rechts' }, knopf('Abbrechen', () => d.close()), h('button', { class: 'knopf haupt', type: 'submit' }, 'Speichern')), { onsubmit: () => { d.close(); aendere(() => liesFormular(raster, E.KOPF.filter((x) => keys.includes(x.key)), p)); } });
  };

  /* ---------- Wochen-Check ---------- */
  const wochenCheck = (p) => {
    const namen = ['Arbeitspakete', 'Risiken und Offenes', 'Abhängigkeiten', 'Ampel', 'Bericht'], H = heute();
    const feldIn = (s, x, k, art, label) => {
      const id = `${s}-${x.id}-${k}`, v = x[k];
      const anzeige = () => (x[k] === null ? '' : art === 'zahl' ? zahl(x[k], 6) : x[k]);
      const lies = (el) => {
        const wert = el.validity.badInput ? 'ungültig' : art === 'zahl' ? E.liesZahl(el.value) : art === 'datum' ? el.value || null : el.value;
        if (wert === x[k]) return;
        if (setze(s, x.id, { [k]: wert })) frischeZeile(s, x, el); else el.value = anzeige();
      };
      // Datumsfelder melden schon beim Tippen Zwischenstände, deshalb erst beim Verlassen übernehmen.
      const a = { id, 'aria-label': `${label}, ${x.name}`, [art === 'datum' ? 'onblur' : 'onchange']: (e) => lies(e.target) };
      if (art === 'wahl') return h('select', { ...a, value: v }, Object.entries(S[s].felder.find((f) => f.key === k).optionen).map(([o, t]) => h('option', { value: o }, t)));
      return art === 'datum' ? h('input', { ...a, type: 'date', value: v ?? '' }) : h('input', { ...a, inputmode: 'decimal', value: v === null ? '' : zahl(v, 6) });
    };
    const frischeZeile = (s, x, el) => { const z = el.closest('tr'); z.lastElementChild.firstElementChild.replaceChildren(ok(s, x)); const b = z.querySelector('[data-bewertung]'); if (b) b.replaceChildren(ampel(E.abhaengigkeitStand(p, x, H).farbe)); };
    const ok = (s, x) => (x.bestaetigt === H ? h('span', { class: 'ampel gruen' }, h('i', { 'aria-hidden': 'true' }, '✓'), 'Heute geprüft') : knopf('Stimmt noch', (e) => { if (setze(s, x.id, {})) frischeZeile(s, x, e.target); }, 'klein', { id: `ok-${x.id}`, 'aria-label': `${x.name}: Stand stimmt noch` }));
    const tab = (koepfe, zeilen) => gitter(koepfe.map((x) => [x]), zeilen);
    const leer = h('p', { class: 'leise' }, 'Nichts zu prüfen.');
    const inhalt = [
      () => { const a = p.arbeitspakete.filter((x) => x.fortschritt !== '100'), m = p.meilensteine.filter((x) => !x.ist);
        return [feld('Stimmen Termine und Aufwand noch?', null, a.length ? tab(['Arbeitspaket', 'Ende', 'Fortschritt', ...(p.mitEuro ? ['Verbraucht €', 'Erwartet €'] : []), ...(p.mitPt ? ['Verbraucht PT', 'Erwartet PT'] : []), ''], a.map((x) => [ZELLE.name(x, 'arbeitspakete'), feldIn('arbeitspakete', x, 'endeP', 'datum', 'Ende'), feldIn('arbeitspakete', x, 'fortschritt', 'wahl', 'Fortschritt'), ...(p.mitEuro ? [feldIn('arbeitspakete', x, 'euroIst', 'zahl', 'Verbraucht Euro'), feldIn('arbeitspakete', x, 'euroErwartet', 'zahl', 'Erwartet Euro')] : []), ...(p.mitPt ? [feldIn('arbeitspakete', x, 'ptIst', 'zahl', 'Verbraucht Personentage'), feldIn('arbeitspakete', x, 'ptErwartet', 'zahl', 'Erwartet Personentage')] : []), ok('arbeitspakete', x)])) : leer),
          feld('Halten die Meilensteine?', null, m.length ? tab(['Meilenstein', 'Baseline', 'Prognose', 'Erreicht am', ''], m.map((x) => [ZELLE.name(x, 'meilensteine'), datum(x.basis), feldIn('meilensteine', x, 'prognose', 'datum', 'Prognose'), feldIn('meilensteine', x, 'ist', 'datum', 'Erreicht am'), ok('meilensteine', x)])) : leer)]; },
      () => { const l = E.aufmerksamkeit(p, H).filter((x) => S[x.sammlung]?.bereich === 'raid');
        return [feld('Was ist fällig oder unklar?', [knopf('Risiko anlegen', () => bearbeite('risiken'), 'klein'), knopf('Offenen Punkt anlegen', () => bearbeite('aufgaben'), 'klein')], l.length ? listeNachGruppen(l) : leer, h('p', { class: 'leise', style: 'margin-top:16px' }, 'Frage an dich: Was ist seit letzter Woche neu, das uns treffen könnte?'))]; },
      () => { const a = p.abhaengigkeiten.filter((x) => !E.abhaengigkeitStand(p, x, H).fertig);
        return [feld('Hat die Gegenseite den Termin bestätigt?', null, a.length ? tab(['Lieferung', 'Gegenseite', 'Gebraucht bis', 'Voraussichtlich', 'Status', 'Bewertung', ''], a.map((x) => [ZELLE.name(x, 'abhaengigkeiten'), x.gegenseite || '–', datum(x.bedarf), feldIn('abhaengigkeiten', x, 'prognose', 'datum', 'Voraussichtlich'), feldIn('abhaengigkeiten', x, 'status', 'wahl', 'Status'), h('span', { 'data-bewertung': true }, ampel(E.abhaengigkeitStand(p, x, H).farbe)), ok('abhaengigkeiten', x)])) : leer)]; },
      () => { const l = E.lage(p, H), box = h('div', { class: 'raster' }, kopfFelder(p, ['ampel', 'ampelGrund']));
        return [feld('Wie schätzt du das Projekt ein?', null, h('p', {}, 'Die Daten sagen ', ampel(l.farbe), '.'), l.ausloeser.length > 0 && h('ul', {}, l.ausloeser.slice(0, 6).map((a) => h('li', {}, a.text))), box, h('div', { style: 'margin-top:14px' }, knopf('Ampel setzen', () => {
          const e = liesFormular(box, E.KOPF.filter((x) => ['ampel', 'ampelGrund'].includes(x.key)), {});
          if (!e.ampel) { zeigeFehler(box, { ampel: 'Bitte eine Farbe wählen.' }); return; }
          if (e.ampel !== l.farbe && !e.ampelGrund.trim()) { zeigeFehler(box, { ampelGrund: 'Du weichst von den Daten ab. Bitte kurz begründen.' }); return; }
          wocheSchritt = 4; aendere(() => Object.assign(p, e, { ampelDatum: H })); melde('Ampel gesetzt.');
        }, 'haupt')))]; },
      () => { const keys = ['kurzfassung', 'erreicht', 'naechstes'], box = h('div', { class: 'raster', onchange: () => { liesFormular(box, E.KOPF.filter((x) => keys.includes(x.key)), p); if (!speichere()) zeige(); } }, kopfFelder(p, keys));
        return [feld('Was soll der Lenkungskreis wissen?', null, box, h('div', { style: 'margin-top:14px' }, knopf('Woche abschließen und Bericht öffnen', () => { wocheSchritt = 0; aendere(() => { liesFormular(box, E.KOPF.filter((x) => keys.includes(x.key)), p); E.schliesseWoche(p, H); }); location.hash = '#bericht'; melde('Wochenstand gespeichert.'); }, 'haupt')))]; },
    ][wocheSchritt]();
    return [h('div', { class: 'schritte' }, namen.map((n, i) => h('button', { type: 'button', id: `schritt-${i}`, 'aria-current': i === wocheSchritt ? 'step' : null, onclick: () => { wocheSchritt = i; zeige(); } }, `${i + 1}. ${n}`))), inhalt, wocheSchritt < 4 && knopf(`Weiter zu ${namen[wocheSchritt + 1]}`, () => { wocheSchritt++; zeige(); scrollTo(0, 0); }, 'haupt')];
  };

  /* ---------- Einstellungen ---------- */
  const einstellungen = (p) => {
    const keys = projektFelder.flatMap((x) => x[1]), felder = E.KOPF.filter((x) => keys.includes(x.key));
    const form = h('div', {}, projektFelder.map(([t, k]) => [h('h3', { style: 'margin:18px 0 10px' }, t), h('div', { class: 'raster' }, kopfFelder(p, k))]));
    return [feld('Projekt', null, form, h('div', { style: 'margin-top:18px;display:flex;gap:8px;flex-wrap:wrap' }, knopf('Einstellungen speichern', () => {
      const e = liesFormular(form, felder, {}), f = pruefeKopf(e, felder); if (Object.keys(f).length) { zeigeFehler(form, f); return; }
      aendere(() => Object.assign(p, e)); melde('Einstellungen gespeichert.');
    }, 'haupt'), knopf(p.beispiel ? 'Beispielprojekt entfernen' : 'Projekt löschen', () => loescheProjekt(p), 'gefahr'))),
    feld('Sicherung', null, h('p', {}, 'Deine Daten liegen nur in diesem Browser, unverschlüsselt. Beim Löschen der Browserdaten gehen sie verloren. Sichere sie deshalb regelmäßig, zum Beispiel in deinem Google Drive.'), h('p', { class: 'leise' }, `Letzte Sicherung: ${meta.sicherung ? new Date(meta.sicherung).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'noch keine'}`),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, knopf('Alle Projekte sichern', () => sichere(), 'haupt'), knopf('Nur dieses Projekt sichern', () => sichere(p)), knopf('Sicherung importieren', importDialog)),
      'showSaveFilePicker' in window && h('div', { style: 'margin-top:18px' }, h('h3', {}, 'Datei laufend mitschreiben'), h('p', {}, griff ? (griffBereit ? `Verbunden mit ${griff.name}.` : `${griff.name} ist bekannt, der Zugriff muss nach dem Neustart bestätigt werden.`) : 'Das Cockpit schreibt jede Änderung zusätzlich in eine Datei deiner Wahl. Liegt sie in einem synchronisierten Ordner, hast du sie auch in der Cloud.'), dateiStand && h('p', { class: 'fehler' }, dateiStand),
        h('div', { style: 'display:flex;gap:8px' }, griff && !griffBereit && knopf('Verbindung erneuern', erneuereDatei, 'haupt'), knopf(griff ? 'Andere Datei wählen' : 'Datei verbinden', verbindeDatei), griff && knopf('Verbindung trennen', trenneDatei)))),
    feld('Darstellung', null, h('div', { class: 'eingabe', style: 'max-width:280px' }, h('label', { for: 'modus' }, 'Farbmodus'), h('select', { id: 'modus', value: meta.modus, onchange: (e) => { meta.modus = e.target.value; speichereMeta(); zeige(); } }, h('option', { value: '' }, 'Wie im System'), h('option', { value: 'hell' }, 'Hell'), h('option', { value: 'dunkel' }, 'Dunkel'))))];
  };
  const loescheProjekt = async (p) => {
    if (!p.beispiel && !await frage('Projekt löschen?', `„${p.name}“ wird mit allen Einträgen entfernt. Sichere es vorher, wenn du es noch brauchst.`, 'Projekt löschen')) return;
    const i = projekte.indexOf(p); aendere(() => projekte.splice(i, 1));
    melde(`„${p.name}“ entfernt.`, { name: 'Rückgängig', tun: () => { if (!projekte.some((x) => x.id === p.id)) { meta.aktiv = p.id; aendere(() => projekte.splice(Math.min(i, projekte.length), 0, p)); } } });
  };

  /* ---------- Seite ---------- */
  /* ---------- Befehlssuche ---------- */
  const glatt = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss');
  const palette = () => {
    const p = aktiv(); if (gesperrt || !p || document.querySelector('dialog[open]')) return;
    const ziele = [
      ...Object.keys(BEREICHE).map((k) => ({ t: BEREICHE[k][0], a: 'Bereich', tun: () => { location.hash = k; } })),
      ...Object.keys(S).map((s) => ({ t: `${s === 'aufgaben' ? 'Offenen Punkt' : S[s].einzahl} anlegen`, a: 'Aktion', tun: () => bearbeite(s) })),
      { t: 'Neues Projekt anlegen', a: 'Aktion', tun: neuesProjektDialog }, { t: 'Alle Projekte sichern', a: 'Aktion', tun: () => sichere() }, { t: 'Sicherung importieren', a: 'Aktion', tun: importDialog },
      ...projekte.filter((x) => x !== p).map((x) => ({ t: x.name, a: 'Projekt öffnen', tun: () => { meta.aktiv = x.id; wocheSchritt = 0; speichereMeta(); zeige(); } })),
      ...Object.keys(S).flatMap((s) => p[s].map((x) => ({ t: x.name, a: S[s].einzahl, mehr: [x.owner, x.gegenseite].filter(Boolean).join(' '), tun: () => bearbeite(s, x.id) }))),
    ];
    let treffer = [], wahl = 0;
    const liste = h('ul', { id: 'pal-liste', role: 'listbox', 'aria-label': 'Treffer' }), stand = h('div', { class: 'nurvor', role: 'status' });
    const los = (z) => { d.close(); z.tun(); };
    const markiere = () => { [...liste.children].forEach((x, i) => x.setAttribute('aria-selected', i === wahl ? 'true' : 'false')); if (treffer.length) { feldS.setAttribute('aria-activedescendant', `pal-${wahl}`); liste.children[wahl].scrollIntoView({ block: 'nearest' }); } else feldS.removeAttribute('aria-activedescendant'); };
    const suche = () => {
      const w = glatt(feldS.value).split(/\s+/).filter(Boolean);
      const rang = (z) => (glatt(z.t).startsWith(w[0] || '') ? 0 : 1);
      treffer = ziele.filter((z) => { const n = glatt(`${z.t} ${z.a} ${z.mehr || ''}`); return w.every((x) => n.includes(x)); }); if (w.length) treffer.sort((a, b) => rang(a) - rang(b));
      const alle = treffer.length; treffer = treffer.slice(0, 40); wahl = 0;
      liste.replaceChildren(...(treffer.length ? treffer.map((z, i) => h('li', { id: `pal-${i}`, role: 'option', onclick: () => los(z) }, h('span', {}, z.t), h('span', { class: 'leise klein' }, z.a))) : [h('li', { class: 'leise', role: 'presentation' }, 'Nichts gefunden. Versuche ein anderes Wort.')]));
      stand.textContent = `${alle} Treffer`; markiere();
    };
    const feldS = h('input', { type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-liste', 'aria-autocomplete': 'list', 'aria-label': 'Suchen oder Befehl eingeben', placeholder: 'Eintrag, Bereich oder Aktion suchen', autocomplete: 'off', oninput: suche, onkeydown: (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (treffer.length) { wahl = (wahl + (e.key === 'ArrowDown' ? 1 : -1) + treffer.length) % treffer.length; markiere(); } }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (treffer[wahl]) los(treffer[wahl]); }
    } });
    const d = h('dialog', { class: 'palette', 'aria-label': 'Suchen', onclick: (e) => { if (e.target === d) d.close(); }, onclose: () => d.remove() }, h('div', {}, feldS, liste, stand, h('div', { class: 'palfuss leise klein' }, 'Pfeiltasten wählen, Enter öffnet, Esc schließt')));
    document.body.append(d); d.showModal(); suche(); feldS.focus();
  };

  let menueOffen = false;
  const bereich = () => { const b = location.hash.slice(1); return Object.hasOwn(BEREICHE, b) ? b : 'lage'; };
  const zeige = () => {
    const app = document.getElementById('app'), fokus = document.activeElement?.id, p = aktiv(), b = bereich();
    if (meta.modus) document.documentElement.dataset.modus = meta.modus; else delete document.documentElement.dataset.modus;
    document.body.classList.toggle('druckbar', b === 'bericht');
    document.title = p && !gesperrt ? `${BEREICHE[b][0]}, ${p.name} | PM-Cockpit` : 'PM-Cockpit';
    if (gesperrt) {
      app.replaceChildren(h('div', { class: 'start' }, h('h1', {}, 'Die gespeicherten Daten sind nicht lesbar'), h('p', {}, gesperrt.grund), h('p', {}, 'Nichts wurde verändert. Sichere zuerst den Rohstand, dann kannst du neu beginnen und eine Sicherung importieren.'), h('div', { style: 'display:flex;gap:8px' }, knopf('Rohstand sichern', () => lade(`pm-cockpit-rohstand-${heute()}.txt`, gesperrt.text, 'text/plain'), 'haupt'), knopf('Neu beginnen', async () => { if (await frage('Neu beginnen?', 'Der unlesbare Stand wird aus diesem Browser entfernt.', 'Neu beginnen')) { gesperrt = null; projekte = []; aendere(() => {}); } }))));
      return;
    }
    if (!p) {
      app.replaceChildren(h('div', { class: 'start' }, h('h1', {}, 'PM-Cockpit'), h('p', {}, 'Lege dein erstes Projekt an oder importiere eine Sicherung.'), speicherFehler && h('div', { class: 'hinweis schlimm' }, speicherFehler), h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, knopf('Projekt anlegen', neuesProjektDialog, 'haupt'), knopf('Sicherung importieren', importDialog), knopf('Beispiel ansehen', () => aendere(() => projekte.push(beispielProjekt(heute())))))));
      return;
    }
    const anzahl = E.aufmerksamkeit(p, heute()).filter((x) => x.gruppe < 3).length;
    const nav = (k, mehr = '') => h('a', { href: `#${k}`, class: mehr, 'aria-current': k === b ? 'page' : null }, BEREICHE[k][0], k === 'lage' && anzahl > 0 && h('span', { class: 'zahl', 'aria-label': `${anzahl} dringend` }, anzahl));
    const alt = meta.sicherung ? Math.floor((Date.now() - Date.parse(meta.sicherung)) / 864e5) : null;
    const mahnung = projekte.some((x) => !x.beispiel) && !griffBereit && (alt === null || alt > 7);
    const menue = h('button', { type: 'button', class: 'menue', 'aria-expanded': String(menueOffen), 'aria-controls': 'bereiche', onclick: () => { menueOffen = !menueOffen; menue.setAttribute('aria-expanded', String(menueOffen)); links.classList.toggle('offen', menueOffen); } }, 'Menü');
    const links = h('div', { id: 'bereiche', class: `links ${menueOffen ? 'offen' : ''}` }, ['lage', 'plan', 'raid', 'abhaengigkeiten'].map((k) => nav(k)), nav('menschen', 'luft'), nav('nutzen'), nav('woche', 'luft'), nav('bericht'), nav('hilfe', 'abstand'), nav('einstellungen'));
    app.replaceChildren(h('button', { type: 'button', class: 'ueberspringen', onclick: () => document.querySelector('h1').focus() }, 'Zum Inhalt springen'), h('div', { class: 'huelle' }, h('nav', { class: 'leiste', 'aria-label': 'Bereiche' }, h('div', { class: 'marke' }, 'PM-Cockpit'), menue, links),
      h('main', {}, h('div', { class: 'kopf' }, h('select', { id: 'projektwahl', 'aria-label': 'Projekt wählen', value: p.id, onchange: (e) => { meta.aktiv = e.target.value; wocheSchritt = 0; speichereMeta(); zeige(); } }, projekte.map((x) => h('option', { value: x.id }, x.name))), knopf('Neues Projekt', neuesProjektDialog), h('button', { type: 'button', id: 'suche', class: 'knopf suche', 'aria-keyshortcuts': 'Control+K', onclick: palette }, 'Suchen oder anlegen', h('kbd', {}, /Mac/.test(navigator.platform) ? '⌘K' : 'Strg K')), h('div', { class: 'rechts' }, p.beispiel && knopf('Beispiel entfernen', () => loescheProjekt(p)), b !== 'woche' && h('a', { class: 'knopf haupt', href: '#woche', style: 'text-decoration:none' }, 'Wochen-Check starten'))),
        speicherFehler && h('div', { class: 'hinweis schlimm', role: 'alert' }, speicherFehler, knopf('Als Datei sichern', () => sichere(), 'klein'), knopf('Neu laden', () => location.reload(), 'klein')),
        mahnung && h('div', { class: 'hinweis' }, alt === null ? 'Deine Projekte sind noch nicht gesichert.' : `Die letzte Sicherung ist ${alt} Tage alt.`, griff ? knopf('Verbindung erneuern', erneuereDatei, 'klein') : knopf('Jetzt sichern', () => sichere(), 'klein')),
        h('div', { class: 'titelzeile nichtdruck' }, h('h1', { tabindex: -1 }, BEREICHE[b][0]), h('span', { id: 'gespeichert', class: 'leise klein' }, speicherFehler ? 'Nicht gespeichert' : speicherText())), BEREICHE[b][1](p))));
    if (fokus) document.getElementById(fokus)?.focus();
  };

  ladeAlles();
  if (letzterText === null && !speicherFehler) speichere();
  addEventListener('hashchange', () => { menueOffen = false; zeige(); scrollTo(0, 0); if (!document.querySelector('dialog[open]')) document.querySelector('main h1')?.focus({ preventScroll: true }); });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });
  // Änderungen aus einem zweiten Fenster übernehmen, solange hier nichts in Bearbeitung ist.
  addEventListener('storage', (e) => { if (e.key === DATEN && e.newValue !== null && !document.querySelector('dialog[open]')) { ladeAlles(); zeige(); melde('Stand aus dem anderen Fenster übernommen.'); } });
  let tag = heute();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tag !== heute() && !document.querySelector('dialog[open]')) { tag = heute(); zeige(); } });
  zeige();
  if ('showSaveFilePicker' in window) db('readonly', (s) => s.get('datei')).then(async (g) => { if (!g) return; griff = g; try { griffBereit = await g.queryPermission({ mode: 'readwrite' }) === 'granted'; } catch { griffBereit = false; } if (bereich() === 'einstellungen' || !griffBereit) zeige(); }).catch(() => {});
})();
