'use strict';
/*
 * Auto-test embarqué (--smoke-test). Exécuté sur l'application *empaquetée* (installée ou portable)
 * par GitHub Actions : vérifie que l'interface se charge, que les modules sont bien dans le paquet,
 * que le stockage, l'export/import Excel et la génération de PDF fonctionnent réellement.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function run({ win, app, log, excel, Store }) {
  const Engine = require('../core/engine');
  const Schema = require('../core/schema');
  const checks = [];
  const started = Date.now();

  async function check(name, fn) {
    const t = Date.now();
    try {
      const detail = await fn();
      checks.push({ name, ok: true, ms: Date.now() - t, detail });
    } catch (e) {
      checks.push({ name, ok: false, ms: Date.now() - t, error: String((e && e.stack) || e) });
    }
  }

  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-smoke-'));

  await check('interface chargée', async () => {
    for (let i = 0; i < 100; i++) {
      if (await js('window.__ecolerrReady === true')) break;
      await sleep(200);
    }
    const info = await js(`({
      ready: window.__ecolerrReady === true,
      api: typeof window.ecolerr === 'object' && typeof window.ecolerr.loadState === 'function',
      engine: typeof window.EcolerrEngine === 'object',
      nav: document.querySelectorAll('[data-nav]').length,
      errors: window.__ecolerrErrors || [],
      title: document.title
    })`);
    if (!info.ready) throw new Error('L\'interface ne s\'est pas initialisée : ' + JSON.stringify(info));
    if (!info.api) throw new Error('Le pont sécurisé (preload) est absent.');
    if (!info.engine) throw new Error('Le moteur de calcul n\'est pas chargé dans l\'interface.');
    if (info.nav < 10) throw new Error('Navigation incomplète : ' + info.nav);
    if (info.errors.length) throw new Error('Erreurs JavaScript : ' + JSON.stringify(info.errors));
    return info;
  });

  await check('navigation entre tous les écrans', async () => {
    const res = await js(`(async () => {
      const out = [];
      for (const b of document.querySelectorAll('[data-nav]')) {
        b.click();
        await new Promise(r => setTimeout(r, 150));
        const h = document.getElementById('pageTitle');
        const v = document.getElementById('view');
        out.push({ nav: b.dataset.nav, title: h && v.innerHTML.length > 40 ? h.textContent : null });
      }
      return { out, errors: window.__ecolerrErrors || [] };
    })()`);
    const bad = res.out.filter((x) => !x.title);
    if (bad.length) throw new Error('Écrans vides : ' + JSON.stringify(bad));
    if (res.errors.length) throw new Error('Erreurs JavaScript : ' + JSON.stringify(res.errors));
    return res.out.map((x) => x.title);
  });

  const state = Schema.defaultState();
  state.settings.school = 'École test';
  state.settings.year = '2026-2027';
  state.settings.threshold = 10;
  state.programs.find((p) => p.id === 'primaire').subjects = [
    { id: 'ma', name: 'Maths', coef: 2 },
    { id: 'fr', name: 'Français', coef: 1 },
  ];
  state.programs.find((p) => p.id === 'college').subjects = [{ id: 'sv', name: 'SVT', coef: 2 }];
  state.classes = [
    { id: 'c1', name: '6ème A', programId: 'primaire', teacher: 'M. Test' },
    { id: 'c2', name: '8ème B', programId: 'college', teacher: '' },
  ];
  state.students = [
    { id: 'e1', classId: 'c1', matricule: '001', nom: 'Test', prenom: 'Un', sexe: 'F', naissance: '2015-03-12' },
    { id: 'e2', classId: 'c1', matricule: '002', nom: 'Test', prenom: 'Deux', sexe: 'M' },
    { id: 'e3', classId: 'c2', matricule: '003', nom: 'Test', prenom: 'Trois', sexe: 'F' },
  ];
  state.grades = { e1: { dec: { ma: 15, fr: 12 } }, e2: { dec: { ma: 8, fr: 9 } }, e3: { oct: { sv: 13 } } };
  const classOf = (st, id) => Engine.classState(st, id);

  await check('moteur de calcul', async () => {
    const res = Engine.compute(classOf(state, 'c1'));
    const a = Engine.resultFor(res, 'e1', 'dec');
    const b = Engine.resultFor(res, 'e2', 'dec');
    if (a.avg !== 14 || a.rank !== 1 || b.avg !== 8.33 || b.rank !== 2) throw new Error(JSON.stringify({ a, b }));
    const c = Engine.compute(classOf(state, 'c2'));
    if (Engine.resultFor(c, 'e3', 'oct').avg !== 13) throw new Error('Collège : moyenne du mois incorrecte');
    return { a, b };
  });

  await check('stockage : enregistrement et relecture', async () => {
    const dir = path.join(tmp, 'store');
    const s1 = new Store(dir, '0');
    s1.save(state);
    const back = new Store(dir, '0').load();
    if (back.state.students.length !== 3 || back.state.classes.length !== 2 || back.state.grades.e1.dec.ma !== 15) throw new Error('Relecture incorrecte');
    const b = s1.createBackup(state, 'manuelle');
    if (!s1.listBackups().some((x) => x.name === b)) throw new Error('Sauvegarde introuvable');
    return { backup: b };
  });

  await check('Excel : export de la classe puis import comme nouvelle classe', async () => {
    const file = path.join(tmp, 'export.xlsx');
    const ex = await excel.exportWorkbook(classOf(state, 'c1'), file, 'dec');
    const size = fs.statSync(file).size;
    if (size < 5000) throw new Error('Fichier Excel trop petit : ' + size);
    const { data, report } = await excel.importWorkbook(file);
    const added = Schema.addImportedClass(state, data, { programId: 'primaire', className: 'Copie' });
    const cs = Engine.classState(added.state, added.classId);
    const res = Engine.compute(cs);
    const a = Engine.resultFor(res, cs.students[0].id, 'dec');
    if (report.students !== 2 || report.grades !== 4 || a.avg !== 14 || cs.students[0].naissance !== '2015-03-12') throw new Error(JSON.stringify({ report, a, nai: cs.students[0].naissance }));
    return { sheets: ex.sheets.length, size, report: { students: report.students, grades: report.grades } };
  });

  await check("Export de l'école (Excel et JSON)", async () => {
    const fx = path.join(tmp, 'ecole.xlsx');
    const fj = path.join(tmp, 'ecole.json');
    const cx = await excel.exportSchoolWorkbook(state, fx);
    const cj = excel.exportSchoolJson(state, fj);
    const j = JSON.parse(fs.readFileSync(fj, 'utf8'));
    if (cx.students !== 3 || cx.grades !== 5 || j.format !== 'ecolerr-export' || j.tables.students.length !== 3 || fs.statSync(fx).size < 5000) throw new Error(JSON.stringify({ cx, cj }));
    return cx;
  });

  await check('PDF : génération', async () => {
    const buf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
    if (buf.length < 1000 || buf.slice(0, 4).toString() !== '%PDF') throw new Error('PDF invalide (' + buf.length + ' octets)');
    return { bytes: buf.length };
  });

  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch (_) {
    /* ignore */
  }

  const ok = checks.every((c) => c.ok);
  return { ok, version: app.getVersion(), electron: process.versions.electron, packaged: app.isPackaged, exe: process.execPath, ms: Date.now() - started, checks };
}

module.exports = { run };
