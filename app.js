/* TA Intelligent Sales Assessment — client-side only. No data leaves the browser.
   Storage: localStorage key ta-assessment-v1 (documented temporary limitation). */
'use strict';
const LS_KEY = 'ta-assessment-v1';
const EXAM_SECONDS = 1800, TOTAL_Q = 25, TOTAL_POINTS = 100, PASS = 80;
const GRANDSTREAM_PRICES = { '63005P': 1975, '63005W': 2050, '63008P': 2750, '63008W': 2850, '63015P': 2150, '63015W': 2250, '63018P': 2875, '63018W': 2975 };
const TRAINING_TAG = 'سعر تدريبي';
const CATS = { image_analysis: 'تحليل صور', technical: 'تفكير فني', needs: 'احتياجات العميل', errors: 'اكتشاف الأخطاء', simulation: 'محاكاة', quotation: 'عرض سعر' };
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtSAR = n => (Number(n) || 0).toLocaleString('en-US') + ' ريال';
const fmtTime = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const todayStr = () => new Date().toISOString().slice(0, 10);
function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/* ---------- admin passwords: hash fingerprint only, never plain text ---------- */
// Admin passwords are stored ONLY as a hash (local fingerprint). No default password
// exists anywhere in the code. This is a local-only check, not server auth.
function adminHash(pw) {
  let h = hashStr('ta-admin-salt:' + pw);
  for (let i = 0; i < 500; i++) h = hashStr('ta-admin-round:' + i + ':' + h);
  return h.toString(16).padStart(8, '0');
}
const currentAdmin = () => (DB.admins || []).find(a => a.id === DB.adminId) || null;
const isPrimaryAdmin = () => currentAdmin() && currentAdmin().primary === true;
function ensureAdminsArray() { if (!Array.isArray(DB.admins)) DB.admins = []; }
// Migration: an old locally-saved admin code/hash becomes the primary admin account
// (Islam, the owner) with the same fingerprint — no reset is asked for. The plain-text
// field (if present) is hashed once here, then deleted; it is never stored afterwards.
function migrateAdmins() {
  ensureAdminsArray();
  if (DB.admins.length) { delete DB.adminCode; delete DB.adminCodeHash; return; }
  if (typeof DB.adminCodeHash === 'string' && DB.adminCodeHash) {
    DB.admins.push({ id: uid('adm'), name: 'إسلام', hash: DB.adminCodeHash, createdAt: todayStr(), primary: true });
  } else if (typeof DB.adminCode === 'string' && DB.adminCode) {
    DB.admins.push({ id: uid('adm'), name: 'إسلام', hash: adminHash(DB.adminCode), createdAt: todayStr(), primary: true });
  }
  delete DB.adminCode; delete DB.adminCodeHash;
}
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
function download(name, content, mime) {
  const blob = new Blob([content], { type: mime || 'application/octet-stream' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/* ---------- trainee code rule (manager, Dec 2026): NAME-YYYY-MM ---------- */
// Code format: Latin transliteration of the trainee's name + creation year + month.
// Short vowels are not written in Arabic names, so transliteration is consonant-based
// (e.g. محمود شعبان -> MHMOUD-SHABAN); the seeded Mahmoud code uses the manager-given
// form MAHMOUD-2026-12. No code without month and year is ever saved.
const AR_LATIN = { 'ا': 'A', 'أ': 'A', 'إ': 'A', 'آ': 'A', 'ب': 'B', 'ت': 'T', 'ث': 'TH', 'ج': 'J', 'ح': 'H', 'خ': 'KH', 'د': 'D', 'ذ': 'DH', 'ر': 'R', 'ز': 'Z', 'س': 'S', 'ش': 'SH', 'ص': 'S', 'ض': 'D', 'ط': 'T', 'ظ': 'Z', 'ع': 'A', 'غ': 'GH', 'ف': 'F', 'ق': 'Q', 'ك': 'K', 'ل': 'L', 'م': 'M', 'ن': 'N', 'ه': 'H', 'ة': 'A', 'و': 'OU', 'ي': 'I', 'ى': 'A', 'ء': '', 'ؤ': 'OU', 'ئ': 'I' };
function latinName(name) {
  const clean = (name || '').replace(/[ًٌٍَُِّْـ]/g, '');
  let out = '';
  for (const ch of clean) {
    if (/[A-Za-z0-9]/.test(ch)) out += ch.toUpperCase();
    else if (AR_LATIN[ch]) out += AR_LATIN[ch];
    else if (ch === ' ' || ch === '-') out += '-';
  }
  return out.replace(/-+/g, '-').replace(/^-|-$/g, '');
}
function isValidTraineeCode(code) { return /^[A-Z0-9]+(-[A-Z0-9]+)*-\d{4}-\d{2}(-\d+)?$/.test(code || ''); }
function traineeCodeFor(name, when) {
  const d = when || new Date();
  const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  let base = latinName(name);
  if (base.length < 3) base = 'TA';
  let code = base + '-' + ym, n = 2;
  while (DB.trainees.some(t => t.code === code)) { code = base + '-' + ym + '-' + n; n++; }
  return code;
}
const examLinkFor = t => (t.examLink ? t.examLink : location.origin + location.pathname + '?code=' + t.code);
function traineeWhatsMessage(t) {
  return 'مرحبًا ' + t.name + '،\n'
    + 'تم تفعيل اختبار التقييم الذكي لمندوبي المبيعات — شركة طيف الألماس التجارية.\n'
    + 'رابط الاختبار: ' + examLinkFor(t) + '\n'
    + 'كود الدخول: ' + t.code + '\n'
    + 'التعليمات: مدة الاختبار 30 دقيقة، 25 سؤالًا، محاولة واحدة فقط. أدخل الكود واضغط «بدء الاختبار»، وأجب عن كل الأسئلة قبل انتهاء الوقت. لا تغلق الصفحة أثناء الاختبار. بالتوفيق!';
}
function copyText(txt, okMsg) {
  const done = () => alert(okMsg || 'تم النسخ.');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done));
  } else fallbackCopy(txt, done);
}
function fallbackCopy(txt, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); document.body.removeChild(ta); done();
  } catch (e) { alert('تعذّر النسخ التلقائي — انسخ النص يدويًا:\n' + txt); }
}
function attemptDuration(att) {
  if (!att || !att.startedAt) return '—';
  const end = att.submittedAt ? new Date(att.submittedAt).getTime() : Date.now();
  const s = Math.max(0, Math.floor((end - new Date(att.startedAt).getTime()) / 1000));
  return Math.floor(s / 60) + ' دقيقة';
}
function reducedMotion() {
  try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}

/* ---------- database ---------- */
function defaultDB() {
  return {
    version: 1, admins: [], adminId: null, adminAuthed: false,
    trainees: [
      { id: 'tr-demo1', name: 'متدرب تجريبي 1', role: 'مندوب مبيعات', code: 'DEMO-2026', examActive: true, status: 'not-started', createdAt: todayStr() },
      { id: 'tr-demo2', name: 'متدرب تجريبي 2', role: 'مندوب مبيعات', code: 'DEMO-2026-B', examActive: true, status: 'not-started', createdAt: todayStr() },
      { id: 'tr-mahmoud', name: 'محمود شعبان', role: 'مندوب مبيعات فرع الخبر', whatsapp: '0546859960', code: 'MAHMOUD-2026-12', examLink: 'https://ta-intelligent-sales-assessment.vercel.app/?code=MAHMOUD-2026-12', examActive: false, status: 'not-started', createdAt: todayStr(), note: 'المتدرب الأول الحقيقي — بانتظار اعتماد المدير' }
    ],
    attempts: []
  };
}
let DB = defaultDB();
function saveDB() { try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); } catch (e) { console.warn('save failed', e); } }
function loadDB() {
  try { const raw = localStorage.getItem(LS_KEY); if (raw) { const d = JSON.parse(raw); if (d && d.trainees) DB = d; } } catch (e) { console.warn('load failed', e); }
  migrateAdmins();
  // A stored session pointing at an admin that no longer exists must re-login.
  if (DB.adminAuthed && !currentAdmin()) { DB.adminAuthed = false; DB.adminId = null; }
  if (!DB.trainees.find(t => t.code === 'DEMO-2026')) DB.trainees.unshift(defaultDB().trainees[0]);
  if (!DB.trainees.find(t => t.code === 'DEMO-2026-B')) DB.trainees.splice(1, 0, defaultDB().trainees[1]);
  if (!DB.trainees.find(t => t.name === 'محمود شعبان')) DB.trainees.push(defaultDB().trainees[2]);
  // Merge manager-provided contact data into an already-stored Mahmoud record
  // (browsers that opened the platform before this update keep their stored copy).
  // Only fills missing fields; never touches examActive.
  const m = DB.trainees.find(t => t.name === 'محمود شعبان');
  if (m) {
    if (m.role === 'مندوب مبيعات') m.role = 'مندوب مبيعات فرع الخبر';
    if (!m.whatsapp) m.whatsapp = '0546859960';
    // Coding rule (manager, Dec 2026): trainee code must include month+year.
    // Migrate a stored copy that still carries the old code/link.
    if (m.code === 'MAHMOUD-2026') m.code = 'MAHMOUD-2026-12';
    if (!m.examLink || m.examLink === 'https://ta-intelligent-sales-assessment.vercel.app/?code=MAHMOUD-2026') m.examLink = 'https://ta-intelligent-sales-assessment.vercel.app/?code=MAHMOUD-2026-12';
    saveDB();
  }
}
loadDB();

/* ---------- data loading ---------- */
let BANK = [], PRODUCTS = [], BLUEPRINT = null, BANK_SOURCE = 'sample';
async function loadData() {
  try { const r = await fetch('data/products.json'); if (r.ok) PRODUCTS = await r.json(); } catch (e) { console.warn('products load failed', e); }
  try { const r = await fetch('data/exam-blueprint.json'); if (r.ok) BLUEPRINT = await r.json(); } catch (e) { console.warn('blueprint load failed', e); }
  try {
    const r = await fetch('data/questions.json');
    if (r.ok) { const q = await r.json(); if (Array.isArray(q) && q.length >= 25) { BANK = q; BANK_SOURCE = 'questions.json'; return; } }
  } catch (e) { console.warn('questions.json unavailable, trying shards', e); }
  // Sharded bank (production deployment splits the bank so each file stays
  // small enough for the deploy upload; same content, concatenated here).
  try {
    const parts = [];
    for (let i = 1; ; i++) {
      const r = await fetch('data/questions-shard-' + String(i).padStart(2, '0') + '.json');
      if (!r.ok) break;
      const arr = await r.json();
      if (Array.isArray(arr)) parts.push(...arr);
    }
    if (parts.length >= 25) { BANK = parts; BANK_SOURCE = 'questions-shards'; return; }
  } catch (e) { console.warn('question shards unavailable, using fallback', e); }
  try {
    const r2 = await fetch('data/sample-questions.json');
    if (r2.ok) { BANK = await r2.json(); BANK_SOURCE = 'sample-questions.json (fallback)'; return; }
  } catch (e) { console.warn('sample questions unavailable', e); }
  BANK = []; BANK_SOURCE = 'غير متوفر — ملفات البيانات غير منشورة';
}
const prodBySku = sku => PRODUCTS.find(p => (p.sku || p.s) === sku);
const prodImg = sku => { const p = prodBySku(sku); return p ? (p.image || p.i || '') : ''; };
const prodName = sku => { const p = prodBySku(sku); return p ? (p.name || p.n || sku) : sku; };

/* ---------- exam generation (seeded) ---------- */
// Context-only scenario variation (display fields only — never scored facts).
// The prompt is the authoritative question text, so business / clientType /
// problem are NEVER varied: the prompt pins them (e.g. Q-007 «بثلاثة فروع»،
// Q-121 «45 موظفًا و3 فروع»). Only these change per seed:
//  - a training-client display name (new field `scenario.clientName`),
//  - branches/employees, and only when the prompt does NOT state the
//    original number (digits or Arabic words) — see promptPinsNumber,
//  - a logistical note in `scenario.constraints`, only when it is empty.
// No price, no scored count (ports/channels/storage), no correct answer
// and no option text is ever touched here.
const SCENARIO_CLIENT_NAMES = ['أسواق السلام', 'متجر النخبة', 'أسواق الواحة', 'متجر البركة', 'أسواق النور', 'متجر الصفوة', 'أسواق الأصالة', 'متجر الفجر', 'أسواق الياسمين', 'متجر الريان'];
const SCENARIO_LOGISTICS = ['يريد التنفيذ خلال أسبوع', 'يفضّل التركيب خارج أوقات العمل', 'يريد تدريبًا موجزًا للموظفين بعد التركيب', 'موقعه في مدينة أخرى ويحتاج تنسيق زيارة معاينة'];
const AR_NUM_WORDS = { 1: ['واحد', 'واحدة'], 2: ['اثنان', 'اثنين', 'فرعين', 'اثنتان'], 3: ['ثلاثة'], 4: ['أربعة'], 5: ['خمسة'], 6: ['ستة'], 7: ['سبعة'], 8: ['ثمانية'], 9: ['تسعة'], 10: ['عشرة'] };
function promptPinsNumber(prompt, value) {
  if ((prompt || '').includes(String(value))) return true;
  const words = AR_NUM_WORDS[value];
  return !!words && words.some(w => (prompt || '').includes(w));
}
function applyScenarioVariant(copy, seed) {
  const s = copy.scenario;
  if (!s) return;
  // Per-question deterministic sub-stream: a question's variant depends only
  // on (seed, question id), never on pick order, so the same trainee +
  // same attempt number + same day always sees the same variant.
  const vrnd = mulberry32(hashStr(String(seed) + '|' + copy.id));
  copy._variant = 'seed-' + (seed % 997) + '-' + copy.id;
  s.clientName = SCENARIO_CLIENT_NAMES[Math.floor(vrnd() * SCENARIO_CLIENT_NAMES.length)];
  if (s.branches != null && !promptPinsNumber(copy.prompt || '', s.branches)) {
    s.branches = s.branches <= 1 ? (vrnd() < 0.5 ? 1 : 2) : Math.max(2, s.branches + (vrnd() < 0.5 ? -1 : 1));
  }
  if (s.employees != null && !promptPinsNumber(copy.prompt || '', s.employees)) {
    const delta = Math.round(s.employees * 0.25);
    s.employees = Math.max(3, s.employees + Math.floor(vrnd() * (2 * delta + 1)) - delta);
  }
  if (!s.constraints) {
    s.constraints = SCENARIO_LOGISTICS[Math.floor(vrnd() * SCENARIO_LOGISTICS.length)];
  }
}
function generateExam(trainee, attemptNo) {
  // Attempt number: previous attempts of this trainee + 1. The seed is
  // hash(code + date + attemptNo): the same trainee + same attempt number +
  // same day regenerates the same exam on reload, while a retake on the
  // same day gets a substantially different exam (not just a new date).
  const attNo = (Number.isInteger(attemptNo) && attemptNo > 0) ? attemptNo
    : ((typeof DB !== 'undefined' && DB.attempts) ? DB.attempts.filter(a => a.traineeCode === trainee.code).length + 1 : 1);
  const seed = hashStr(trainee.code + '|' + todayStr() + '|' + attNo);
  const rnd = mulberry32(seed);
  // Retake freshness: prefer questions this trainee has NOT seen in a
  // previous attempt (same code, any day). Falls back to seen questions
  // only when the unseen pool is too small — pools are small for
  // simulation (5) and quotation (4), so a 3rd+ attempt reuses some.
  // First attempts (no history) are unaffected.
  const prevUsed = new Set();
  if (typeof DB !== 'undefined' && DB.attempts) {
    DB.attempts.forEach(a => { if (a.traineeCode === trainee.code && a.questions) a.questions.forEach(q => prevUsed.add(q.id)); });
  }
  const freshFirst = arr => arr.filter(q => !prevUsed.has(q.id)).concat(arr.filter(q => prevUsed.has(q.id)));
  const dist = (BLUEPRINT && BLUEPRINT.distribution) || [
    { category: 'image_analysis', count: 8 }, { category: 'technical', count: 6 },
    { category: 'needs', count: 4 }, { category: 'errors', count: 4 },
    { category: 'simulation', count: 2 }, { category: 'quotation', count: 1 }];
  // Difficulty quotas per category (fairness: every model is balanced —
  // foundation 7 / applied 13 / analytical 5 of 25, matching the bank mix
  // 29/51/20). Points are category-determined, so quotas never change the
  // 100-point total. Quotas sum to the category counts above.
  const DIFF_QUOTA = {
    image_analysis: { foundation: 3, applied: 4, analytical: 1 },
    technical: { foundation: 2, applied: 3, analytical: 1 },
    needs: { foundation: 1, applied: 2, analytical: 1 },
    errors: { foundation: 1, applied: 2, analytical: 1 },
    simulation: { foundation: 0, applied: 1, analytical: 1 },
    quotation: { foundation: 0, applied: 1, analytical: 0 } };
  const DIFFS = ['foundation', 'applied', 'analytical'];
  const picked = [];
  const used = new Set();
  // Reserve one slot for an integrative (cross-section) question when one
  // is available: it counts toward its own category/difficulty quota, so
  // every model contains at least one cross-section scenario.
  let reserved = null;
  {
    const pool = freshFirst(shuffle(BANK.filter(q => q.integrative && !used.has(q.id)), rnd));
    if (pool.length) { reserved = pool[0]; used.add(reserved.id); picked.push(reserved); }
  }
  for (const d of dist) {
    const quota = Object.assign({}, DIFF_QUOTA[d.category]);
    if (reserved && reserved.category === d.category) {
      // The reserved question takes one slot of its category. If its own
      // difficulty quota is already 0 (e.g. a quotation/analytical
      // integrative question), take the slot from the largest remaining
      // quota instead, so the category count (hence points) stays exact.
      if ((quota[reserved.difficulty] || 0) > 0) quota[reserved.difficulty]--;
      else for (const diff of ['applied', 'foundation', 'analytical']) { if ((quota[diff] || 0) > 0) { quota[diff]--; break; } }
    }
    let need = 0;
    for (const diff of DIFFS) {
      const n = quota[diff] || 0;
      const pool = freshFirst(shuffle(BANK.filter(q => q.category === d.category && q.difficulty === diff && !used.has(q.id)), rnd));
      // Quotation slot: prefer the interactive builder (catalog-bearing) so
      // every exam includes the quotation simulator; judgment-style
      // quotation questions stay in the pool as fallback.
      if (d.category === 'quotation') pool.sort((a, b) => (((b.quotation && b.quotation.catalog && b.quotation.catalog.length) ? 1 : 0) - ((a.quotation && a.quotation.catalog && a.quotation.catalog.length) ? 1 : 0)));
      for (const q of pool.slice(0, n)) { used.add(q.id); picked.push(q); }
      need += n - Math.min(n, pool.length);
    }
    if (need > 0) {
      // Bucket shortfall (only with a partial bank): fill from the same
      // category, any difficulty, preferring applied, then foundation.
      const rest = freshFirst(shuffle(BANK.filter(q => q.category === d.category && !used.has(q.id)), rnd));
      const pref = { applied: 0, foundation: 1, analytical: 2 };
      rest.sort((a, b) => pref[a.difficulty] - pref[b.difficulty]);
      for (const q of rest.slice(0, need)) { used.add(q.id); picked.push(q); }
    }
  }
  // Fill any shortfall from remaining bank (keeps 25 even with a partial bank)
  if (picked.length < TOTAL_Q) {
    const rest = freshFirst(shuffle(BANK.filter(q => !used.has(q.id)), rnd));
    for (const q of rest.slice(0, TOTAL_Q - picked.length)) { used.add(q.id); picked.push(q); }
  }
  // Section-coverage repair (mirrors data/validate-questions.py gen_exam):
  // a category-first pick can miss thin sections (10 has 16 questions, 11
  // has 11). Up to 3 passes: for each missing section, swap a picked
  // question — never one from sections 10/11, which are thin and must be
  // preserved — with a same-category candidate from the missing section,
  // same difficulty first (quotas preserved), any difficulty in the same
  // category as fallback (quota drifts by at most 1 per swap). Two guards
  // stop the old ping-pong (one seed in 220 used to miss a section):
  // a slot already repaired in this generation is never swapped again
  // (protectedSlots), and a question that is the sole representative of
  // its section is never swapped out (swapping it would un-cover it).
  // Category counts (hence points: 100) are preserved by same-category swaps.
  // The reserved integrative slot is protected too: a repair must never
  // swap out the model's guaranteed cross-section question.
  const protectedSlots = new Set(reserved ? [0] : []);
  for (let pass = 0; pass < 3; pass++) {
    const covered = new Set(picked.map(q => q.section));
    const missing = [];
    for (let s = 1; s <= 11; s++) if (!covered.has(s)) missing.push(s);
    if (!missing.length) break;
    const secCount = {};
    picked.forEach(q => { secCount[q.section] = (secCount[q.section] || 0) + 1; });
    for (const s of missing) {
      const usedIds = new Set(picked.map(q => q.id));
      // Try replaceable slots in order of most candidates for this section
      // first (ties keep their shuffled order — stable sort), so the
      // repair uses the category with the most choice instead of pinning
      // a single forced question (e.g. Q-079 is the only image_analysis
      // question in section 10). Within a slot, prefer a question the
      // trainee has not seen; fall back to a seen one only if necessary.
      const slots = shuffle(picked.map((q, i) => i).filter(i => !protectedSlots.has(i) && picked[i].section !== 10 && picked[i].section !== 11 && (secCount[picked[i].section] || 0) >= 2), rnd);
      const candsFor = (i, sameDiff) => freshFirst(shuffle(BANK.filter(q => q.section === s && q.category === picked[i].category && (!sameDiff || q.difficulty === picked[i].difficulty) && !usedIds.has(q.id)), rnd));
      const candCount = (i, sameDiff) => BANK.filter(q => q.section === s && q.category === picked[i].category && (!sameDiff || q.difficulty === picked[i].difficulty) && !usedIds.has(q.id)).length;
      let placed = false;
      for (const sameDiff of [true, false]) {
        if (placed) break;
        const ordered = slots.slice().sort((a, b) => candCount(b, sameDiff) - candCount(a, sameDiff));
        for (const i of ordered) {
          const c = candsFor(i, sameDiff);
          if (!c.length) continue;
          const pick = c.find(q => !prevUsed.has(q.id)) || c[0];
          const oldSection = picked[i].section;
          picked[i] = pick; protectedSlots.add(i); usedIds.add(pick.id);
          secCount[oldSection] = (secCount[oldSection] || 0) - 1;
          secCount[s] = (secCount[s] || 0) + 1;
          placed = true; break;
        }
      }
    }
  }
  const questions = shuffle(picked, rnd).map(q => {
    const copy = JSON.parse(JSON.stringify(q));
    if (copy.options && copy.options.length > 1) copy.options = shuffle(copy.options, rnd);
    applyScenarioVariant(copy, seed);
    return copy;
  });
  return {
    id: uid('att'), traineeId: trainee.id, traineeName: trainee.name, traineeCode: trainee.code,
    seed, attemptNo: attNo, date: todayStr(), status: 'in-progress', createdAt: new Date().toISOString(),
    startedAt: null, submittedAt: null, durationSeconds: EXAM_SECONDS,
    questions, answers: {}, flagged: [], events: [], score: null, classification: null,
    approvedBy: null, retakeAllowed: false
  };
}

/* ---------- scoring ---------- */
function scoreQuestion(q, ans) {
  const max = q.points || 0;
  if (!ans) return { score: 0, max, explanation: 'لم تتم الإجابة.', needsReview: false };
  const correct = q.correctOptionIds || (q.options || []).filter(o => o.correct).map(o => o.id);
  switch (q.type) {
    case 'single': case 'image_choice': case 'spec_compare': case 'error_spot': {
      const sel = (ans.selected || [])[0];
      const ok = sel && correct.includes(sel);
      const why = ok ? '' : (q.options.find(o => o.id === sel)?.why || '');
      return { score: ok ? max : 0, max, explanation: ok ? 'إجابة صحيحة.' : ('إجابة غير صحيحة. ' + why), needsReview: false };
    }
    case 'multi': {
      const sel = new Set(ans.selected || []);
      const cset = new Set(correct);
      const good = [...sel].filter(x => cset.has(x)).length;
      const bad = [...sel].filter(x => !cset.has(x)).length;
      let s = cset.size ? (good / cset.size) * max - (bad * max * 0.25) : 0;
      s = Math.max(0, Math.round(s * 10) / 10);
      return { score: s, max, explanation: 'إجابات صحيحة: ' + good + ' من ' + cset.size + '، وإجابات خاطئة: ' + bad + '.', needsReview: false };
    }
    case 'match': {
      const pairs = ans.pairs || {};
      const items = q.matchItems || [];
      if (!items.length) return { score: 0, max, explanation: 'سؤال توصيل بلا عناصر.', needsReview: true };
      let good = 0; items.forEach(it => { if (pairs[it.id] === it.correctOptionId) good++; });
      const s = Math.round((good / items.length) * max * 10) / 10;
      return { score: s, max, explanation: 'توصيلات صحيحة: ' + good + ' من ' + items.length + '.', needsReview: false };
    }
    case 'order': {
      const order = ans.order || [];
      const steps = (q.orderSteps || []).map(s => s.id);
      let good = 0; steps.forEach((id, i) => { if (order[i] === id) good++; });
      const s = Math.round((good / steps.length) * max * 10) / 10;
      return { score: s, max, explanation: 'خطوات في موضعها الصحيح: ' + good + ' من ' + steps.length + '.', needsReview: false };
    }
    case 'hotspot': {
      const zones = q.hotspots || [];
      const z = zones.find(z => z.label === ans.zone);
      const ok = !!(z && z.correct);
      return { score: ok ? max : 0, max, explanation: ok ? 'أشرت إلى الموضع الصحيح.' : 'الموضع المشار إليه غير صحيح.', needsReview: false };
    }
    case 'scenario_chat': {
      const s = Math.min(max, Number(ans.chatScore || 0));
      return { score: s, max, explanation: 'نتيجة المحادثة المتفرعة: ' + s + ' من ' + max + ' حسب الردود المختارة. راجع سجل الحوار في التفاصيل.', needsReview: true };
    }
    case 'quotation': {
      let s = 0; const notes = [];
      const items = ans.items || {};
      const qt = q.quotation || {};
      // Judgment-style quotation question (no interactive catalog: the
      // correct behaviour is a single-choice professional judgment,
      // e.g. no price exists in the catalog). Score it as single choice.
      if ((!qt.catalog || !qt.catalog.length) && (q.options || []).length) {
        const correct = q.correctOptionIds || (q.options || []).filter(o => o.correct).map(o => o.id);
        const sel = (ans.selected || [])[0];
        const ok = sel && correct.includes(sel);
        const why = ok ? '' : ((q.options || []).find(o => o.id === sel)?.why || '');
        return { score: ok ? max : 0, max, explanation: ok ? 'إجابة صحيحة.' : ('إجابة غير صحيحة. ' + why), needsReview: true };
      }
      const correctSku = (qt.catalog || []).find(c => (q.correctOptionIds || []).includes(c.sku))?.sku
        || ((q.options || []).find(o => o.correct)?.text.match(/6300\d[PW]/) || [])[0];
      const targetSku = q.quotationTargetSku || correctSku || '63008P';
      if (Number(items[targetSku] || 0) === 1) { s += 5; notes.push('الباقة الصحيحة ' + targetSku + ' بكمية 1 (5)'); }
      else if (Number(items[targetSku] || 0) > 0) { s += 2; notes.push('الباقة صحيحة لكن الكمية غير دقيقة (2)'); }
      else notes.push('لم تُختر الباقة الصحيحة ' + targetSku);
      const extra = Object.keys(items).filter(k => Number(items[k]) > 0 && k !== targetSku);
      if (!extra.length) { s += 1; notes.push('بلا ملحقات غير مطلوبة (1)'); } else notes.push('ملحقات إضافية غير مطلوبة: ' + extra.join('، '));
      const sub = ans.subtotal || 0;
      const expectedVat = Math.round(sub * 0.15);
      if (ans.vatApplied && Math.abs((ans.vatAmount || 0) - expectedVat) <= 1) { s += 1; notes.push('ضريبة 15% محسوبة بشكل صحيح (1)'); }
      else notes.push('حساب الضريبة غير صحيح أو غير مطبق');
      if (ans.trainingTagSeen) { s += 1; notes.push('تمييز وسم «سعر تدريبي» (1)'); }
      s = Math.min(max, s);
      return { score: s, max, explanation: notes.join('؛ ') + '.', needsReview: true };
    }
    case 'short': {
      const t = (ans.text || '').trim();
      if (!t) return { score: 0, max, explanation: 'لم تتم الإجابة.', needsReview: false };
      return { score: null, max, explanation: 'إجابة قصيرة بانتظار مراجعة المدير (لا خصم على الإملاء؛ تُقبل البدائل الصحيحة فنيًا).', needsReview: true };
    }
    default: return { score: 0, max, explanation: 'نوع سؤال غير معروف.', needsReview: true };
  }
}
function gradeAttempt(att) {
  let total = 0, needsReview = 0;
  const perQ = att.questions.map(q => {
    const r = scoreQuestion(q, att.answers[q.id]);
    const override = (att.overrides || {})[q.id];
    const score = override ? override.score : (r.score == null ? 0 : r.score);
    if (r.needsReview) needsReview++;
    total += score;
    return { id: q.id, score, max: q.points, explanation: override ? ('تعديل مدير: ' + override.reason) : r.explanation, needsReview: r.needsReview, overridden: !!override };
  });
  const pct = Math.round((total / TOTAL_POINTS) * 100);
  const classification = pct >= 90 ? 'ممتاز' : pct >= 80 ? 'اجتاز' : pct >= 65 ? 'تدريب إضافي' : 'إعادة تأهيل';
  att.score = { total, pct, classification, perQ, needsReview };
  return att.score;
}
function sectionStats(att) {
  const map = {};
  att.questions.forEach((q, i) => {
    const r = (att.score && att.score.perQ[i]) || scoreQuestion(q, att.answers[q.id]);
    const key = q.section + '|' + q.sectionAr;
    map[key] = map[key] || { section: q.section, name: q.sectionAr, got: 0, max: 0 };
    map[key].got += (att.overrides && att.overrides[q.id]) ? att.overrides[q.id].score : (r.score || 0);
    map[key].max += q.points;
  });
  return Object.values(map).sort((a, b) => a.section - b.section);
}
function categoryStats(att) {
  const map = {};
  att.questions.forEach((q, i) => {
    const r = (att.score && att.score.perQ[i]) || scoreQuestion(q, att.answers[q.id]);
    const key = q.category || 'technical';
    map[key] = map[key] || { name: CATS[key] || key, got: 0, max: 0 };
    map[key].got += (att.overrides && att.overrides[q.id]) ? att.overrides[q.id].score : (r.score || 0);
    map[key].max += q.points;
  });
  return Object.values(map);
}
function retrainingPlan(att) {
  const weak = sectionStats(att).filter(s => s.max && (s.got / s.max) < 0.6);
  const weakCat = categoryStats(att).filter(s => s.max && (s.got / s.max) < 0.6);
  const plan = [];
  weak.forEach(s => plan.push('قسم «' + s.name + '»: ' + Math.round(s.got / s.max * 100) + '% — مراجعة منتجات القسم وصورها ومواصفاتها مع تدريب عملي على أسئلة تحليل الصور.'));
  weakCat.forEach(s => plan.push('مهارة «' + s.name + '»: ' + Math.round(s.got / s.max * 100) + '% — جلسة تدريب مركّزة على هذه المهارة مع أمثلة من مواقف عملاء حقيقية.'));
  if (att.score && att.score.classification === 'إعادة تأهيل') plan.push('إعادة تأهيل شاملة: إعادة الاختبار بعد إتمام خطة التدريب كاملة واعتماد المدير.');
  else if (att.score && att.score.classification === 'تدريب إضافي') plan.push('تدريب إضافي قبل إعادة الاختبار، مع التركيز على الأقسام الأضعف أعلاه.');
  if (!plan.length) plan.push('لا توجد نقاط ضعف حرجة (كل الأقسام ≥ 60%). يُنصح بمراجعة خفيفة للأخطاء الفردية فقط.');
  return plan;
}

/* ---------- motion state (all motion < 300ms, one-shot, no audio) ---------- */
let navDir = 0;            // question-enter direction: 1 next, -1 previous, 0 fade
let chatTypingInt = null;  // scenario_chat typing interval (cleared on any re-render)
let beatTimeout = null;    // low-time timer beat (240ms class toggle, see renderExam)
let saveToastEl = null, saveToastTimer = null;
function clearChatTyping() { if (chatTypingInt) { clearInterval(chatTypingInt); chatTypingInt = null; } }
// Neutral "answer recorded" toast: confirms the click was saved, never
// reveals right/wrong. Silent by design (no audio anywhere in the app).
function showSavedTick() {
  if (typeof document === 'undefined' || !document.body) return;
  if (!saveToastEl) {
    saveToastEl = document.createElement('div');
    saveToastEl.className = 'save-toast'; saveToastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(saveToastEl);
  }
  saveToastEl.textContent = '✓ تم تسجيل إجابتك';
  saveToastEl.classList.add('show');
  clearTimeout(saveToastTimer);
  saveToastTimer = setTimeout(() => { if (saveToastEl) saveToastEl.classList.remove('show'); }, 1200);
}
function preloadNextImages(att) {
  if (!att || currentIdx >= att.questions.length - 1) return;
  const q = att.questions[currentIdx + 1];
  if (!q) return;
  const urls = [];
  (q.images || []).forEach(im => { if (im.url) urls.push(im.url); });
  (q.products || []).forEach(p => { if (p.image) urls.push(p.image); });
  if (q.quotation && q.quotation.catalog) q.quotation.catalog.forEach(c => { if (c.image) urls.push(c.image); });
  urls.slice(0, 6).forEach(u => { const im = new Image(); im.decoding = 'async'; im.src = u; });
}

/* ---------- session / router ---------- */
let currentAttempt = null, currentIdx = 0, timerInt = null, saveTimer = null;
let qnavOpen = null; // question-number navigator: null = auto (open on desktop, collapsed on mobile)
function activeAttemptFor(code) {
  return DB.attempts.find(a => a.traineeCode === code && a.status === 'in-progress');
}
function findTrainee(code) { return DB.trainees.find(t => t.code === (code || '').trim().toUpperCase()); }
function logEvent(att, type, detail) {
  if (!att) return;
  att.events.push({ t: new Date().toISOString(), type, detail: detail || '' });
  saveDB();
}
function setSaveState(txt) { const el = $('#saveState'); if (el) el.textContent = txt; }
function saveAttemptSoon() {
  setSaveState('جارٍ الحفظ…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveDB(); setSaveState('تم الحفظ ✓'); }, 400);
}
function route() {
  clearInterval(timerInt); timerInt = null; clearChatTyping();
  const h = location.hash || '#/';
  // During the exam the static site header is hidden (the exam bar itself
  // carries the logo), so nothing overlaps on mobile and the question is
  // visible at once.
  document.body.classList.toggle('in-exam', h.startsWith('#/exam'));
  $$('.topnav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === h.split('?')[0] || (h === '#/' && a.getAttribute('href') === '#/')));
  if (h.startsWith('#/admin')) return renderAdmin();
  if (h.startsWith('#/exam')) return renderExam();
  if (h.startsWith('#/review')) return renderReviewPage();
  if (h.startsWith('#/done')) return renderDone();
  return renderWelcome();
}
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => {
  if (!currentAttempt || currentAttempt.status !== 'in-progress') return;
  logEvent(currentAttempt, document.hidden ? 'page-leave' : 'page-return', document.hidden ? 'غادر المتدرب الصفحة (تبويب آخر / تصغير)' : 'عاد المتدرب إلى الصفحة');
});
window.addEventListener('offline', () => { if (currentAttempt) { logEvent(currentAttempt, 'offline', 'انقطع الاتصال بالإنترنت'); alert('انقطع الاتصال بالإنترنت. تم تسجيل الحدث؛ إجاباتك محفوظة محليًا ويمكنك المتابعة.'); } });
window.addEventListener('online', () => { if (currentAttempt) logEvent(currentAttempt, 'online', 'عاد الاتصال بالإنترنت'); });

/* ---------- welcome ---------- */
function renderWelcome() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code') || '';
  const app = $('#app');
  app.innerHTML = `
  <section class="card hero">
    <img class="hero-logo" src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA"
         onerror="this.style.display='none';document.getElementById('heroFallback').style.display='block'">
    <div id="heroFallback" style="display:none;font-size:3rem;font-weight:800;color:#C9A227">TA</div>
    <h1>TA Intelligent Sales Assessment</h1>
    <h2 style="color:#e3c25a">منصة التقييم الذكي لمندوبي المبيعات</h2>
    <p>شركة طيف الألماس التجارية — تقييم مهارات البيع الفني: تحليل صور المنتجات، التفكير الفني، فهم احتياجات العميل، اكتشاف الأخطاء، المحاكاة، وعرض السعر.</p>
  </section>
  <section class="card">
    <div class="stat-grid">
      <div class="stat"><b>30</b><span>دقيقة</span></div>
      <div class="stat"><b>25</b><span>سؤالًا</span></div>
      <div class="stat"><b>100</b><span>درجة</span></div>
      <div class="stat"><b>80</b><span>درجة النجاح</span></div>
    </div>
    <h3>تعليمات الاختبار</h3>
    <ul>
      <li>أدخل كود الدخول الخاص بك (يُرسله لك المدير) ثم اضغط «بدء الاختبار».</li>
      <li>يبدأ العد التنازلي (30 دقيقة) فور بدء الاختبار، ويُسلَّم تلقائيًا عند انتهاء الوقت.</li>
      <li>يمكنك التنقل بين الأسئلة وتحديد أي سؤال للمراجعة؛ إجاباتك تُحفظ تلقائيًا.</li>
      <li>إذا حدّثت الصفحة فستُستعاد جلستك والوقت المتبقي دون إعادة ضبط العداد.</li>
      <li>لا تظهر لك الإجابات النموذجية أو الدرجات أبدًا — النتيجة تُراجَع من الإدارة وتُبلَّغ لك لاحقًا.</li>
      <li>يُسجَّل مغادرة الصفحة والعودة إليها وانقطاع الاتصال، ويُبلَّغ المدير بذلك.</li>
      <li>لا سعر يُذكر لعميل قبل أخذ مطلوبه كاملًا وعرض رسمي وجمع العنوان الوطني والشهادة الضريبية والسجل التجاري.</li>
    </ul>
    <div class="field"><label for="codeInput">كود الدخول</label>
      <input id="codeInput" placeholder="مثال: DEMO-2026" value="${esc(code)}" autocomplete="off"></div>
    <div class="field"><label for="nameInput">اسم المتدرب (يظهر من الكود تلقائيًا)</label>
      <input id="nameInput" placeholder="سيظهر اسمك بعد إدخال الكود" readonly></div>
    <div id="welcomeMsg"></div>
    <div id="myAttempts"></div>
    <div class="row">
      <button class="btn btn-gold" id="startBtn">بدء الاختبار</button>
      <button class="btn btn-ghost" id="checkBtn">التحقق من الكود</button>
    </div>
    <p class="muted small" style="margin-top:14px">كود تجريبي للاطلاع: <code>DEMO-2026</code> — وللمدير: لوحة المدير من الأعلى برقمه السري الخاص.</p>
  </section>`;
  const check = () => {
    const t = findTrainee($('#codeInput').value);
    const msg = $('#welcomeMsg');
    const sb = $('#startBtn'); if (sb) sb.disabled = false;
    if (!t) { $('#nameInput').value = ''; const box = $('#myAttempts'); if (box) box.innerHTML = ''; msg.innerHTML = '<div class="alert alert-danger">الكود غير صحيح أو غير مسجّل. تأكد من الكود أو تواصل مع المدير.</div>'; return null; }
    $('#nameInput').value = t.name + (t.role ? ' — ' + t.role : '');
    if (!t.examActive) { msg.innerHTML = '<div class="alert alert-warn">بانتظار اعتماد المدير — الرابط غير مفعّل. لا يمكنك بدء الاختبار حتى يفعّله المدير من لوحته.</div>'; return null; }
    const done = DB.attempts.find(a => a.traineeCode === t.code && (a.status === 'submitted' || a.status === 'under-review' || a.status === 'approved'));
    if (done && !t.retakeAllowed) {
      // Locked after submission: clear title, receipt message, no new entry.
      msg.innerHTML = '<div class="alert alert-warn"><h3 style="margin:0 0 6px">تم التسليم ✓</h3>تم استلام إجاباتك بنجاح. سيتم مراجعة نتيجة الاختبار من الإدارة وإبلاغك بالتقييم النهائي.</div>';
      if (sb) sb.disabled = true;
      renderMyAttempts(t);
      return null;
    }
    msg.innerHTML = '<div class="alert alert-ok">مرحبًا ' + esc(t.name) + ' — الكود صحيح والاختبار مفعّل. اضغط «بدء الاختبار».</div>';
    renderMyAttempts(t);
    return t;
  };
  $('#checkBtn').onclick = check;
  $('#codeInput').addEventListener('change', check);
  $('#startBtn').onclick = () => {
    const t = check(); if (!t) return;
    const existing = activeAttemptFor(t.code);
    if (existing) { currentAttempt = existing; location.hash = '#/exam'; return; }
    // Attempt number = this trainee's previous attempts + 1. It feeds the
    // seed, so a retake on the same day gets a different exam. Old
    // attempts are never deleted here — the new one is only appended.
    const attemptNo = DB.attempts.filter(a => a.traineeCode === t.code).length + 1;
    const att = generateExam(t, attemptNo);
    // A retake permission covers exactly one new attempt: consume it now,
    // so the next submission locks again until the manager allows another.
    if (t.retakeAllowed) t.retakeAllowed = false;
    att.startedAt = new Date().toISOString();
    att.events.push({ t: att.startedAt, type: 'exam-start', detail: 'بدء الاختبار — بنك الأسئلة: ' + BANK_SOURCE });
    DB.attempts.push(att);
    t.status = 'in-progress'; saveDB();
    currentAttempt = att; currentIdx = 0;
    location.hash = '#/exam';
  };
  if (code) check();
}
// Trainee's own record ("his account"): only his attempts, newest last.
// The score column shows a score ONLY after the manager approves the
// attempt — never scores or answers before approval.
function renderMyAttempts(t) {
  const box = $('#myAttempts'); if (!box) return;
  const list = DB.attempts.filter(a => a.traineeCode === t.code)
    .slice().sort((a, b) => new Date(a.createdAt || a.date) - new Date(b.createdAt || b.date));
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<h3>محاولاتك السابقة</h3><table class="data"><thead><tr><th>المحاولة</th><th>التاريخ</th><th>المدة</th><th>الحالة</th><th>الدرجة</th></tr></thead><tbody>'
    + list.map((a, i) => '<tr><td>المحاولة ' + (a.attemptNo || (i + 1)) + '</td><td>' + esc(a.date) + '</td><td>' + esc(attemptDuration(a)) + '</td><td>' + statusBadge(a.status) + '</td><td>' + ((a.status === 'approved' && a.score) ? a.score.pct + '%' : '—') + '</td></tr>').join('')
    + '</tbody></table><p class="muted small">الدرجة تظهر هنا فقط بعد اعتماد المدير للنتيجة.</p>';
}

/* ---------- exam ---------- */
function remainingSeconds(att) {
  if (!att.startedAt) return EXAM_SECONDS;
  return Math.max(0, EXAM_SECONDS - Math.floor((Date.now() - new Date(att.startedAt).getTime()) / 1000));
}
function submitAttempt(att, auto) {
  if (!att || att.status !== 'in-progress') return;
  att.status = 'submitted'; att.submittedAt = new Date().toISOString();
  gradeAttempt(att);
  att.events.push({ t: att.submittedAt, type: auto ? 'auto-submit' : 'submit', detail: auto ? 'تسليم تلقائي عند انتهاء الوقت' : 'تسليم يدوي من المتدرب' });
  const tr = DB.trainees.find(t => t.id === att.traineeId); if (tr) tr.status = 'submitted';
  saveDB(); currentAttempt = null;
  location.hash = '#/done';
}
function renderExam() {
  const att = currentAttempt || DB.attempts.find(a => a.status === 'in-progress');
  if (!att) { location.hash = '#/'; return; }
  currentAttempt = att;
  if (!att.startedAt) att.startedAt = new Date().toISOString();
  const app = $('#app');
  const answeredCount = att.questions.filter(q => att.answers[q.id]).length;
  app.innerHTML = `
  <div class="exam-top">
    <div class="row between" style="align-items:center">
      <div style="display:flex;align-items:center;gap:10px">
        <img class="exam-logo" src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA" style="width:auto;display:block" onerror="this.style.display='none'">
        <div class="exam-brand-text"><strong>طيف الألماس التجارية</strong><br><span class="muted small">TA Intelligent Sales Assessment</span></div>
      </div>
      <div class="exam-trainee"><strong>${esc(att.traineeName)}</strong> <span class="muted">— ${esc(att.traineeCode)}</span></div>
      <div class="timer" id="timerEl">${fmtTime(remainingSeconds(att))}</div>
      <span id="saveState" class="muted small">تم الحفظ ✓</span>
    </div>
    <div class="progress"><div style="width:${Math.round(answeredCount / TOTAL_Q * 100)}%"></div></div>
    <div class="muted small bank-src">أجبت على ${answeredCount} من ${TOTAL_Q} أسئلة — بنك الأسئلة: ${esc(BANK_SOURCE)}</div>
    <button type="button" class="btn btn-ghost qnav-toggle" id="qnavToggle" aria-expanded="true">أرقام الأسئلة ▾</button>
    <div class="qnav" id="qnav"></div>
  </div>
  <div class="alert alert-info small">يُسجَّل مغادرة هذه الصفحة والعودة إليها وانقطاع الاتصال، وتظهر هذه الأحداث للمدير في سجل المحاولة. لا يُسمح بتعديل الإجابات بعد التسليم.</div>
  <div id="qbox"></div>
  <div class="card"><div class="row between">
    <button class="btn btn-ghost" id="prevBtn">← السابق</button>
    <button class="btn btn-ghost" id="flagBtn">تحديد للمراجعة</button>
    <button class="btn btn-navy" id="nextBtn">التالي →</button>
    <button class="btn btn-gold" id="reviewBtn">مراجعة وتسليم</button>
  </div></div>`;
  const nav = $('#qnav');
  att.questions.forEach((q, i) => {
    const b = document.createElement('button');
    b.textContent = i + 1;
    b.className = (att.answers[q.id] ? 'answered ' : '') + (att.flagged.includes(q.id) ? 'flagged ' : '') + (i === currentIdx ? 'current' : '');
    b.title = q.sectionAr + ' — ' + q.points + ' درجات';
    b.onclick = () => { navDir = i > currentIdx ? 1 : (i < currentIdx ? -1 : 0); currentIdx = i; renderExam(); };
    nav.appendChild(b);
  });
  // Question-number navigator: collapsible. Default open on desktop,
  // collapsed on mobile so the numbers never cover the question.
  if (qnavOpen === null) qnavOpen = window.innerWidth > 760;
  const qnavBtn = $('#qnavToggle');
  nav.classList.toggle('collapsed', !qnavOpen);
  qnavBtn.setAttribute('aria-expanded', String(qnavOpen));
  qnavBtn.textContent = 'أرقام الأسئلة — أجبت على ' + answeredCount + ' من ' + TOTAL_Q + (qnavOpen ? ' ▴' : ' ▾');
  qnavBtn.onclick = () => { qnavOpen = !qnavOpen; renderExam(); window.scrollTo(0, 0); };
  renderQuestion(att, att.questions[currentIdx], currentIdx, true);
  preloadNextImages(att);
  $('#prevBtn').onclick = () => { if (currentIdx > 0) { navDir = -1; currentIdx--; renderExam(); } };
  $('#nextBtn').onclick = () => { if (currentIdx < att.questions.length - 1) { navDir = 1; currentIdx++; renderExam(); } else location.hash = '#/review'; };
  $('#flagBtn').onclick = () => {
    const id = att.questions[currentIdx].id;
    const i = att.flagged.indexOf(id);
    if (i >= 0) att.flagged.splice(i, 1); else att.flagged.push(id);
    saveAttemptSoon(); renderExam();
  };
  $('#reviewBtn').onclick = () => { location.hash = '#/review'; };
  clearInterval(timerInt);
  timerInt = setInterval(() => {
    const rem = remainingSeconds(att);
    const el = $('#timerEl'); if (el) {
      el.textContent = fmtTime(rem); el.classList.toggle('low', rem <= 300);
      // Gentle beat in the last 5 minutes only: a 240ms scale transition
      // every 2s (CSS transition < 300ms; no infinite CSS animation).
      if (rem <= 300 && rem > 0 && rem % 2 === 0 && !reducedMotion()) {
        el.classList.add('beat'); clearTimeout(beatTimeout);
        beatTimeout = setTimeout(() => { const t2 = $('#timerEl'); if (t2) t2.classList.remove('beat'); }, 240);
      }
    }
    if (rem <= 0) { clearInterval(timerInt); alert('انتهى وقت الاختبار (30 دقيقة). سيتم تسليم إجاباتك تلقائيًا.'); submitAttempt(att, true); }
  }, 1000);
  // Every (re)render opens at the top of the page: pressing "next" must show
  // the next question at the top, never leave the trainee at the bottom.
  window.scrollTo(0, 0);
}
function scenarioHtml(q) {
  if (!q.scenario) return '';
  const s = q.scenario;
  return `<div class="scenario"><strong>سيناريو العميل</strong><dl>
    ${s.clientName ? `<dt>العميل التدريبي</dt><dd>${esc(s.clientName)}</dd>` : ''}
    ${s.clientType ? `<dt>العميل</dt><dd>${esc(s.clientType)}</dd>` : ''}
    ${s.business ? `<dt>النشاط</dt><dd>${esc(s.business)}</dd>` : ''}
    ${s.branches != null ? `<dt>الفروع</dt><dd>${esc(s.branches)}</dd>` : ''}
    ${s.employees != null ? `<dt>الموظفون</dt><dd>${esc(s.employees)}</dd>` : ''}
    ${s.problem ? `<dt>المشكلة</dt><dd>${esc(s.problem)}</dd>` : ''}
    ${s.constraints ? `<dt>القيود</dt><dd>${esc(s.constraints)}</dd>` : ''}
  </dl></div>`;
}
function imagesHtml(q, zoomable) {
  if (!q.images || !q.images.length) return '';
  return `<div class="img-grid">` + q.images.map((im, i) => `
    <figure style="margin:0">
      <img class="qimg" src="${esc(im.url)}" alt="صورة منتج ${esc(im.sku)}" decoding="async" data-zoom="${esc(im.url)}" data-cap="${esc(prodName(im.sku))}">
      <figcaption class="muted small" style="text-align:center">${esc(prodName(im.sku))} <button type="button" class="zoom-btn" data-zoom="${esc(im.url)}" data-cap="${esc(prodName(im.sku))}">تكبير 🔍</button></figcaption>
    </figure>`).join('') + `</div>`;
}
function bindZoom(box) {
  box.querySelectorAll('[data-zoom]').forEach(el => el.addEventListener('click', e => {
    e.stopPropagation();
    $('#imgModalImg').src = el.getAttribute('data-zoom');
    $('#imgModalCap').textContent = el.getAttribute('data-cap') || '';
    $('#imgModal').hidden = false;
  }));
}
function setAnswer(att, qid, ans, quiet) { att.answers[qid] = ans; saveAttemptSoon(); if (!quiet) showSavedTick(); }
function renderQuestion(att, q, idx, animate) {
  clearChatTyping();
  const box = $('#qbox');
  const ans = att.answers[q.id] || {};
  const flagged = att.flagged.includes(q.id);
  // Short one-shot enter animation on navigation only (220ms); internal
  // re-renders (chat steps, order redraws) stay still. Skipped entirely
  // under prefers-reduced-motion.
  const animCls = (animate && !reducedMotion()) ? ' q-enter' + (navDir > 0 ? ' q-enter-next' : navDir < 0 ? ' q-enter-prev' : '') : '';
  navDir = 0;
  box.innerHTML = `
  <section class="card${animCls}">
    <div class="row between">
      <span class="badge badge-navy">السؤال ${idx + 1} من ${TOTAL_Q}</span>
      <span class="badge badge-gold">${esc(q.sectionAr)} — ${q.points} درجات</span>
      ${flagged ? '<span class="badge badge-gold">محدد للمراجعة ★</span>' : ''}
    </div>
    <h2 class="q-title" style="margin-top:12px">${esc(q.prompt)}</h2>
    ${scenarioHtml(q)}
    <div id="qbody"></div>
  </section>`;
  const body = $('#qbody');
  const optList = (opts, multi) => opts.map(o => `
    <label class="opt ${((ans.selected || []).includes(o.id)) ? 'selected' : ''}">
      <input type="${multi ? 'checkbox' : 'radio'}" name="q-${q.id}" value="${esc(o.id)}" ${((ans.selected || []).includes(o.id)) ? 'checked' : ''}>
      <span>${esc(o.text)}</span>
    </label>`).join('');
  const collectChoice = multi => {
    const sel = $$('input[name="q-' + q.id + '"]:checked').map(i => i.value);
    setAnswer(att, q.id, { selected: sel });
    body.querySelectorAll('.opt').forEach(l => l.classList.toggle('selected', sel.includes(l.querySelector('input').value)));
    renderExamNavOnly(att);
  };
  if (q.type === 'single' || q.type === 'spec_compare') {
    if (q.specTable) {
      body.innerHTML = `<table class="spec"><thead><tr>${q.specTable.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${q.specTable.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` + optList(q.options || [], false);
    } else {
      body.innerHTML = imagesHtml(q) + optList(q.options || [], false);
    }
    bindZoom(body);
    body.querySelectorAll('input').forEach(i => i.addEventListener('change', () => collectChoice(false)));
  } else if (q.type === 'multi') {
    body.innerHTML = imagesHtml(q) + `<p class="muted small">اختر كل الإجابات الصحيحة.</p>` + optList(q.options || [], true);
    bindZoom(body);
    body.querySelectorAll('input').forEach(i => i.addEventListener('change', () => collectChoice(true)));
  } else if (q.type === 'image_choice') {
    body.innerHTML = `<p class="muted small">اختر المنتج الصحيح من صوره — اضغط «تكبير» لرؤية الصورة بحجم أكبر.</p>
    <div class="img-grid">` + (q.products || []).map((p, i) => {
      const opt = (q.options || [])[i];
      const oid = opt ? opt.id : p.sku;
      const sel = (ans.selected || []).includes(oid);
      return `<div class="img-choice ${sel ? 'selected' : ''}" data-opt="${esc(oid)}">
        <img src="${esc(p.image)}" alt="${esc(p.name)}" decoding="async">
        <p>${esc(p.name)}</p>
        <button type="button" class="zoom-btn" data-zoom="${esc(p.image)}" data-cap="${esc(p.name)}">تكبير 🔍</button>
      </div>`;
    }).join('') + `</div>
    <div id="imgChoiceWhy" class="muted small" style="margin-top:10px">${esc((q.options || []).find(o => (ans.selected || []).includes(o.id))?.text || '')}</div>`;
    bindZoom(body);
    body.querySelectorAll('.img-choice').forEach(el => el.addEventListener('click', e => {
      if (e.target.closest('.zoom-btn')) return;
      setAnswer(att, q.id, { selected: [el.getAttribute('data-opt')] });
      body.querySelectorAll('.img-choice').forEach(x => x.classList.toggle('selected', x === el));
      renderExamNavOnly(att);
    }));
  } else if (q.type === 'match') {
    const items = q.matchItems || (q.products || []).map((p, i) => ({ id: 'm' + i, label: p.name, correctOptionId: (q.options || [])[i]?.id }));
    const opts = q.options || [];
    body.innerHTML = `<p class="muted small">صِل كل منتج بوظيفته الصحيحة من القائمة المنسدلة (بديل الجوال — يعمل على كل الأجهزة).</p>` +
      items.map(it => `<div class="field"><label>${esc(it.label)}</label>
        <select data-match="${esc(it.id)}"><option value="">— اختر الوظيفة —</option>
        ${opts.map(o => `<option value="${esc(o.id)}" ${(ans.pairs || {})[it.id] === o.id ? 'selected' : ''}>${esc(o.text)}</option>`).join('')}</select></div>`).join('');
    body.querySelectorAll('select[data-match]').forEach(s => s.addEventListener('change', () => {
      // Read the CURRENT stored answer: the render-time `ans` closure is
      // stale after the first change, and reusing it would drop all pairs
      // except the last one changed (verified: 1/4 instead of 4/4).
      const cur = att.answers[q.id] || {};
      const pairs = Object.assign({}, cur.pairs);
      pairs[s.getAttribute('data-match')] = s.value;
      setAnswer(att, q.id, { pairs }); renderExamNavOnly(att);
    }));
  } else if (q.type === 'order') {
    const steps = q.orderSteps || [];
    // Display order must start shuffled: orderSteps itself is the correct
    // order, so showing it as-is would hand the trainee full marks.
    let order = ans.order || shuffle(steps.map(s => s.id), Math.random);
    const draw = () => {
      body.innerHTML = `<p class="muted small">رتّب الخطوات بالسحب من المقبض ⠿ أو بالإفلات أو بأزرار ↑ ↓ (تعمل بلوحة المفاتيح).</p>` + order.map((id, i) => {
        const st = steps.find(s => s.id === id);
        return `<div class="order-item" draggable="true" data-id="${esc(id)}"><span class="drag-handle" title="اسحب للترتيب" aria-hidden="true">⠿</span><span class="num">${i + 1}</span><span>${esc(st ? st.text : id)}</span>
          <span class="mv"><button type="button" data-up="${i}" aria-label="انقل الخطوة لأعلى" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" data-down="${i}" aria-label="انقل الخطوة لأسفل" ${i === order.length - 1 ? 'disabled' : ''}>↓</button></span></div>`;
      }).join('');
      body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.getAttribute('data-up'); [order[i - 1], order[i]] = [order[i], order[i - 1]]; setAnswer(att, q.id, { order: order.slice() }, true); draw(); renderExamNavOnly(att); });
      body.querySelectorAll('[data-down]').forEach(b => b.onclick = () => { const i = +b.getAttribute('data-down'); [order[i], order[i + 1]] = [order[i + 1], order[i]]; setAnswer(att, q.id, { order: order.slice() }, true); draw(); renderExamNavOnly(att); });
      let dragId = null;
      body.querySelectorAll('.order-item').forEach(el => {
        el.addEventListener('dragstart', () => { dragId = el.getAttribute('data-id'); });
        el.addEventListener('dragover', e => e.preventDefault());
        el.addEventListener('drop', e => { e.preventDefault(); const to = el.getAttribute('data-id'); order = order.filter(x => x !== dragId); order.splice(order.indexOf(to), 0, dragId); setAnswer(att, q.id, { order: order.slice() }, true); draw(); renderExamNavOnly(att); });
      });
      // Touch drag (Pointer Events): HTML5 drag-and-drop does not work on
      // touch screens, so the grip handle ⠿ starts a pointer drag. The
      // handle has touch-action:none; the rest of the row still scrolls.
      // A floating clone follows the finger; release commits the reorder.
      // Buttons above stay the keyboard alternative.
      body.querySelectorAll('.drag-handle').forEach(h => {
        h.addEventListener('pointerdown', e => {
          const itemEl = h.closest('.order-item');
          const id = itemEl.getAttribute('data-id');
          const startY = e.clientY;
          let dragging = false, clone = null, targetIdx = order.indexOf(id);
          try { h.setPointerCapture(e.pointerId); } catch (err) { /* no capture: move events still arrive while over the handle */ }
          const onMove = ev => {
            const dy = ev.clientY - startY;
            if (!dragging && Math.abs(dy) < 8) return;
            if (!dragging) {
              dragging = true;
              clone = itemEl.cloneNode(true);
              const r = itemEl.getBoundingClientRect();
              clone.style.cssText = 'position:fixed;z-index:300;pointer-events:none;opacity:.92;box-shadow:0 8px 24px rgba(11,31,58,.25);width:' + itemEl.offsetWidth + 'px;left:' + r.left + 'px;top:' + r.top + 'px';
              document.body.appendChild(clone);
              itemEl.classList.add('dragging');
            }
            if (clone) clone.style.top = (itemEl.getBoundingClientRect().top + dy) + 'px';
            const rects = Array.from(body.querySelectorAll('.order-item')).map(el => el.getBoundingClientRect());
            let idx = rects.length - 1;
            for (let k = 0; k < rects.length; k++) { if (ev.clientY < rects[k].top + rects[k].height / 2) { idx = k; break; } }
            if (idx !== targetIdx) {
              targetIdx = idx;
              body.querySelectorAll('.order-item').forEach((el, k) => el.classList.toggle('drop-target', k === idx));
            }
          };
          const onUp = () => {
            h.removeEventListener('pointermove', onMove);
            h.removeEventListener('pointerup', onUp);
            h.removeEventListener('pointercancel', onUp);
            if (clone) clone.remove();
            if (dragging) {
              const from = order.indexOf(id);
              order.splice(from, 1);
              order.splice(targetIdx, 0, id);
              setAnswer(att, q.id, { order: order.slice() }, true);
              draw(); renderExamNavOnly(att);
            }
          };
          h.addEventListener('pointermove', onMove);
          h.addEventListener('pointerup', onUp);
          h.addEventListener('pointercancel', onUp);
          e.preventDefault();
        });
      });
    };
    draw();
    if (!ans.order) setAnswer(att, q.id, { order: order.slice() }, true);
  } else if (q.type === 'hotspot' || q.type === 'error_spot') {
    const im = (q.images && q.images[0]) || (q.products && q.products[0] ? { url: q.products[0].image, sku: q.products[0].sku } : null);
    body.innerHTML = (q.type === 'error_spot' ? `<p class="muted small">انقر على موضع الخطأ في الصورة، ثم اختر وصفه من الخيارات.</p>` : `<p class="muted small">انقر على الجزء المطلوب في الصورة.</p>`) +
      (im ? `<div class="hotspot-wrap" id="hsWrap"><img src="${esc(im.url)}" alt="صورة السؤال" decoding="async">
        ${(q.hotspots || []).map((z, i) => `<button type="button" class="hotspot-dot ${ans.zone === z.label ? 'picked' : ''}" style="left:${z.x}%;top:${z.y}%" data-zone="${esc(z.label)}" title="${esc(z.label)}">${i + 1}</button>`).join('')}
      </div>` : '') +
      (q.options && q.options.length ? optList(q.options, false) : '');
    bindZoom(body);
    body.querySelectorAll('.hotspot-dot').forEach(d => d.addEventListener('click', e => {
      e.stopPropagation();
      const cur = att.answers[q.id] || {};
      setAnswer(att, q.id, Object.assign({}, cur, { zone: d.getAttribute('data-zone') }));
      body.querySelectorAll('.hotspot-dot').forEach(x => x.classList.toggle('picked', x === d));
      renderExamNavOnly(att);
    }));
    body.querySelectorAll('input').forEach(i => i.addEventListener('change', () => {
      const cur = att.answers[q.id] || {};
      setAnswer(att, q.id, Object.assign({}, cur, { selected: [i.value] }));
      renderExamNavOnly(att);
    }));
  } else if (q.type === 'short') {
    body.innerHTML = `<div class="field"><label>إجابتك المختصرة</label>
      <textarea id="shortAns" rows="4" placeholder="اكتب إجابتك هنا…">${esc(ans.text || '')}</textarea></div>
      <p class="muted small">تُصحَّح هذه الإجابة من المدير؛ لا خصم على الإملاء، وتُقبل البدائل الصحيحة فنيًا.</p>`;
    $('#shortAns').addEventListener('input', e => { setAnswer(att, q.id, { text: e.target.value }, true); renderExamNavOnly(att); });
  } else if (q.type === 'scenario_chat') {
    renderChat(att, q, body, ans);
  } else if (q.type === 'quotation') {
    renderQuotation(att, q, body, ans);
  } else {
    body.innerHTML = imagesHtml(q) + optList(q.options || [], false);
    body.querySelectorAll('input').forEach(i => i.addEventListener('change', () => collectChoice(false)));
  }
}
function renderExamNavOnly(att) {
  const answeredCount = att.questions.filter(q => att.answers[q.id]).length;
  const nav = $('#qnav');
  if (nav) att.questions.forEach((q, i) => {
    const b = nav.children[i]; if (!b) return;
    b.className = (att.answers[q.id] ? 'answered ' : '') + (att.flagged.includes(q.id) ? 'flagged ' : '') + (i === currentIdx ? 'current' : '');
  });
  const bar = document.querySelector('.progress>div');
  if (bar) bar.style.width = Math.round(answeredCount / TOTAL_Q * 100) + '%';
}
function renderChat(att, q, body, ans) {
  const turns = q.dialogueTurns || [];
  const step = ans.chatStep || 0;
  const log = ans.chatLog || [];
  const score = ans.chatScore || 0;
  if (step >= turns.length) {
    body.innerHTML = `<div class="chat-sys">انتهت المحادثة. مجموع نقاطك في هذه المحادثة: ${score} من ${q.points} (يُراجعها المدير مع سجل الحوار).</div>
      <div>${log.map(l => `<div class="chat-bubble ${l.who === 'customer' ? 'chat-customer' : 'chat-agent'}"><strong>${l.who === 'customer' ? 'العميل' : 'أنت'}:</strong> ${esc(l.text)}${l.feedback ? `<br><span class="muted small">${esc(l.feedback)}</span>` : ''}</div>`).join('')}</div>
      <button class="btn btn-ghost" id="chatReplay">إعادة المحادثة</button>`;
    $('#chatReplay').onclick = () => { setAnswer(att, q.id, { chatStep: 0, chatScore: 0, chatLog: [] }, true); renderQuestion(att, q, currentIdx); };
    return;
  }
  const turn = turns[step];
  const historyHtml = log.map(l => `<div class="chat-bubble ${l.who === 'customer' ? 'chat-customer' : 'chat-agent'}"><strong>${l.who === 'customer' ? 'العميل' : 'أنت'}:</strong> ${esc(l.text)}${l.feedback ? `<br><span class="muted small">${esc(l.feedback)}</span>` : ''}</div>`).join('');
  const choicesHtml = `<p><strong>اختر ردك:</strong></p>`
    + turn.choices.map((c, i) => `<button class="btn btn-ghost" style="display:block;width:100%;text-align:right;margin:6px 0" data-ch="${i}">${esc(c.text)}</button>`).join('');
  // Typing effect: the customer's message types gradually (~8-20ms/char,
  // capped so a long message finishes in ~1.2s). The reply choices are
  // rendered immediately and stay clickable while typing — typing never
  // blocks interaction or consumes exam time. Click the bubble to skip
  // to the full text. Previous turns are shown in full, in order.
  // Under prefers-reduced-motion the message appears instantly.
  if (reducedMotion()) {
    body.innerHTML = historyHtml
      + `<div class="chat-bubble chat-customer"><strong>العميل:</strong> ${esc(turn.customer)}</div>`
      + choicesHtml;
  } else {
    body.innerHTML = historyHtml
      + `<div class="chat-bubble chat-customer typing-bubble" id="typingBubble" title="اضغط لإظهار الرسالة كاملة"><strong>العميل:</strong> <span id="typingText"></span><span id="typingDots">…</span></div>`
      + choicesHtml;
    const full = turn.customer || '';
    const bubble = $('#typingBubble'), span = $('#typingText'), dots = $('#typingDots');
    const perChar = Math.max(8, Math.min(20, Math.floor(1200 / Math.max(1, full.length))));
    let i = 0;
    const finish = () => { clearChatTyping(); if (span) span.textContent = full; if (dots) dots.remove(); };
    if (bubble) bubble.addEventListener('click', finish);
    chatTypingInt = setInterval(() => {
      i++;
      if (span) span.textContent = full.slice(0, i);
      if (i >= full.length) finish();
    }, perChar);
  }
  body.querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => {
    const c = turn.choices[+b.getAttribute('data-ch')];
    const newLog = log.concat([{ who: 'customer', text: turn.customer }, { who: 'agent', text: c.text, feedback: c.feedback }]);
    const next = (c.next == null || c.next < 0) ? turns.length : c.next;
    setAnswer(att, q.id, { chatStep: next, chatScore: score + (c.score || 0), chatLog: newLog }, true);
    renderQuestion(att, q, currentIdx); renderExamNavOnly(att);
  }));
}
function renderQuotation(att, q, body, ans) {
  const qt = q.quotation || { catalog: [], clientRequest: '', taxNote: '' };
  if ((!qt.catalog || !qt.catalog.length) && (q.options || []).length) {
    // Judgment-style quotation question (no interactive catalog).
    body.innerHTML = `<div class="alert alert-info"><strong>سؤال عرض سعر (حُكم مهني):</strong> ${esc(q.prompt || '')}</div>` + optList(q.options || [], false);
    body.querySelectorAll('input').forEach(i => i.addEventListener('change', () => { setAnswer(att, q.id, { selected: [i.value] }); renderExamNavOnly(att); }));
    return;
  }
  const items = Object.assign({}, ans.items || {});
  const vatOn = ans.vatApplied !== false;
  const draw = () => {
    let sub = 0;
    const rows = qt.catalog.map(c => {
      const qty = Number(items[c.sku] || 0);
      const real = c.priceSAR != null;
      const lineTotal = real ? c.priceSAR * qty : 0;
      sub += lineTotal;
      return `<div class="quote-item">
        <img src="${esc(c.image)}" alt="${esc(c.name)}">
        <div style="flex:1"><strong>${esc(c.name)}</strong><br>
          <span class="price-tag ${real ? 'price-real' : 'price-train'}">${real ? fmtSAR(c.priceSAR) + ' — سعر حقيقي' : TRAINING_TAG + ' — بلا سعر حقيقي'}</span>
          <span class="muted small"> ${esc(c.priceNote || '')}</span></div>
        <div class="qty"><button type="button" data-dec="${esc(c.sku)}">−</button><strong>${qty}</strong><button type="button" data-inc="${esc(c.sku)}">+</button></div>
      </div>`;
    }).join('');
    const vat = vatOn ? Math.round(sub * 0.15) : 0;
    body.innerHTML = `
      <div class="alert alert-info"><strong>طلب العميل:</strong> ${esc(qt.clientRequest)}</div>
      <p class="muted small">اختر المنتجات والكميات. الأسعار الحقيقية الوحيدة هي أسعار باكجات Grandstream الثمانية؛ أي عنصر بلا سعر حقيقي موسوم بـ«${TRAINING_TAG}» صراحةً.</p>
      ${rows}
      <label class="opt"><input type="checkbox" id="vatChk" ${vatOn ? 'checked' : ''}> <span>تطبيق ضريبة القيمة المضافة 15% (عند الانطباق)</span></label>
      <div class="totals">
        <div class="line"><span>المجموع الفرعي</span><strong>${fmtSAR(sub)}</strong></div>
        <div class="line"><span>ضريبة 15%</span><strong>${fmtSAR(vat)}</strong></div>
        <div class="line total"><span>الإجمالي</span><strong>${fmtSAR(sub + vat)}</strong></div>
      </div>
      <p class="muted small">${esc(qt.taxNote || '')}</p>
      <div class="alert alert-warn small">تذكير بقاعدة التسعير: هذا عرض تدريبي. لا يُقدَّم سعر نهائي لعميل قبل أخذ مطلوبه كاملًا وعرض رسمي وجمع العنوان الوطني والشهادة الضريبية والسجل التجاري.</div>`;
    body.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { items[b.getAttribute('data-inc')] = Number(items[b.getAttribute('data-inc')] || 0) + 1; persist(); });
    body.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const k = b.getAttribute('data-dec'); items[k] = Math.max(0, Number(items[k] || 0) - 1); persist(); });
    $('#vatChk').addEventListener('change', e => persist(e.target.checked));
    function persist(v) {
      let s2 = 0; qt.catalog.forEach(c => { if (c.priceSAR != null) s2 += c.priceSAR * Number(items[c.sku] || 0); });
      const vatOn2 = v == null ? vatOn : v;
      setAnswer(att, q.id, { items: Object.assign({}, items), vatApplied: vatOn2, subtotal: s2, vatAmount: vatOn2 ? Math.round(s2 * 0.15) : 0, trainingTagSeen: true }, true);
      draw(); renderExamNavOnly(att);
    }
  };
  draw();
}
function renderReviewPage() {
  const att = currentAttempt || DB.attempts.find(a => a.status === 'in-progress');
  const app = $('#app');
  if (!att) { location.hash = '#/'; return; }
  currentAttempt = att;
  const rows = att.questions.map((q, i) => {
    const answered = !!att.answers[q.id];
    const flagged = att.flagged.includes(q.id);
    return `<tr><td>${i + 1}</td><td>${esc(q.sectionAr)}</td><td>${q.points}</td>
      <td>${answered ? '<span class="badge badge-green">مكتمل</span>' : '<span class="badge badge-red">غير مجاب</span>'}</td>
      <td>${flagged ? '★ محدد للمراجعة' : '—'}</td>
      <td><button class="btn btn-ghost btn-sm" data-go="${i}">فتح</button></td></tr>`;
  }).join('');
  app.innerHTML = `<section class="card">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <img src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA" style="height:44px;width:auto;display:block" onerror="this.style.display='none'">
      <div><strong>طيف الألماس التجارية</strong><br><span class="muted small">TA Intelligent Sales Assessment</span></div>
    </div>
    <h2>مراجعة قبل التسليم</h2>
    <p>الوقت المتبقي: <strong class="timer">${fmtTime(remainingSeconds(att))}</strong> — أجبت على ${att.questions.filter(q => att.answers[q.id]).length} من ${TOTAL_Q} أسئلة.</p>
    <table class="data"><thead><tr><th>#</th><th>القسم</th><th>الدرجة</th><th>الحالة</th><th>مراجعة</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row" style="margin-top:16px">
      <button class="btn btn-gold" id="finalSubmit">تسليم نهائي</button>
      <button class="btn btn-ghost" id="backExam">عودة للاختبار</button>
    </div>
    <p class="muted small">بعد التسليم لا يمكن تعديل أي إجابة. ستظهر لك رسالة استلام فقط، دون درجات أو إجابات نموذجية.</p>
  </section>`;
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const gi = +b.getAttribute('data-go'); navDir = gi > currentIdx ? 1 : (gi < currentIdx ? -1 : 0); currentIdx = gi; location.hash = '#/exam'; });
  $('#backExam').onclick = () => { location.hash = '#/exam'; };
  $('#finalSubmit').onclick = () => {
    confirmDlg('تسليم نهائي؟', 'بعد التسليم لا يمكنك تعديل إجاباتك. هل أنت متأكد؟', () => submitAttempt(att, false));
  };
}
function renderDone() {
  $('#app').innerHTML = `<section class="card" style="text-align:center;padding:48px 24px">
    <div style="font-size:3rem">✓</div>
    <h2>تم استلام إجاباتك بنجاح. سيتم مراجعة نتيجة الاختبار من الإدارة وإبلاغك بالتقييم النهائي.</h2>
    <p class="muted">شكرًا لمشاركتك في التقييم. لا تظهر هنا أي درجات أو إجابات نموذجية.</p>
    <a class="btn btn-navy" href="#/">العودة للرئيسية</a>
  </section>`;
}
function confirmDlg(title, text, onYes) {
  $('#confirmTitle').textContent = title; $('#confirmText').textContent = text;
  $('#confirmModal').hidden = false;
  $('#confirmYes').onclick = () => { $('#confirmModal').hidden = true; onYes(); };
  $('#confirmNo').onclick = () => { $('#confirmModal').hidden = true; };
}
$('#imgModalClose').addEventListener('click', () => { $('#imgModal').hidden = true; });
$('#imgModal').addEventListener('click', e => { if (e.target.id === 'imgModal') $('#imgModal').hidden = true; });

/* ---------- admin ---------- */
let adminTab = 'overview', adminAttemptId = null, adminTraineeId = null, lastAddedId = null;
function renderAdmin() {
  const app = $('#app');
  if (!DB.adminAuthed) {
    // First run on this browser: no admin yet — create the primary admin (Islam, owner/founder).
    if (!DB.admins.length) {
      app.innerHTML = `<section class="card" style="max-width:520px;margin:0 auto">
        <div style="text-align:center"><img src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA" style="height:84px" onerror="this.style.display='none'"></div>
        <h2 style="text-align:center">لوحة المدير</h2>
        <p class="muted">لا يوجد مدير بعد على هذا المتصفح. أنشئ حساب المدير الرئيسي (المالك) — الاسم والرقم السري يُحفظان محليًا فقط، والرقم السري يُحفظ كبصمة تجزئة ولا يظهر نصًا صريحًا أبدًا.</p>
        <div class="field"><label for="adminSetupName">اسم المدير الرئيسي</label><input id="adminSetupName" value="إسلام" autocomplete="off"></div>
        <div class="field"><label for="adminSetupPass">الرقم السري (6 أحرف/أرقام على الأقل)</label><input id="adminSetupPass" type="password" placeholder="رقم سري جديد" autocomplete="new-password"></div>
        <div class="field"><label for="adminSetupPass2">تأكيد الرقم السري</label><input id="adminSetupPass2" type="password" placeholder="أعد كتابة الرقم السري" autocomplete="new-password"></div>
        <div id="adminMsg"></div>
        <button class="btn btn-navy" id="adminSetup">إنشاء المدير الرئيسي ودخول</button>
      </section>`;
      $('#adminSetup').onclick = () => {
        const name = $('#adminSetupName').value.trim() || 'إسلام';
        const p1 = $('#adminSetupPass').value, p2 = $('#adminSetupPass2').value;
        if (p1.length < 6) { $('#adminMsg').innerHTML = '<div class="alert alert-danger">الرقم السري يجب أن يكون 6 أحرف/أرقام على الأقل.</div>'; return; }
        if (p1 !== p2) { $('#adminMsg').innerHTML = '<div class="alert alert-danger">تأكيد الرقم السري غير مطابق.</div>'; return; }
        const a = { id: uid('adm'), name, hash: adminHash(p1), createdAt: todayStr(), primary: true };
        DB.admins.push(a); DB.adminId = a.id; DB.adminAuthed = true; saveDB(); renderAdmin();
      };
      return;
    }
    // Existing admins: choose a name, then enter that admin's password.
    app.innerHTML = `<section class="card" style="max-width:520px;margin:0 auto">
      <div style="text-align:center"><img src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA" style="height:84px" onerror="this.style.display='none'"></div>
      <h2 style="text-align:center">لوحة المدير</h2>
      <p class="muted">اختر اسم المدير ثم أدخل رقمه السري.</p>
      <div class="field"><label for="adminSelect">اسم المدير</label><select id="adminSelect">${DB.admins.map(a => `<option value="${esc(a.id)}">${esc(a.name)}${a.primary ? ' (رئيسي)' : ''}</option>`).join('')}</select></div>
      <div class="field"><label for="adminCode">الرقم السري</label><input id="adminCode" type="password" placeholder="أدخل الرقم السري" autocomplete="current-password"></div>
      <div id="adminMsg"></div>
      <button class="btn btn-navy" id="adminLogin">دخول</button>
    </section>`;
    $('#adminLogin').onclick = () => {
      const a = DB.admins.find(x => x.id === $('#adminSelect').value);
      if (a && adminHash($('#adminCode').value) === a.hash) { DB.adminId = a.id; DB.adminAuthed = true; saveDB(); renderAdmin(); }
      else $('#adminMsg').innerHTML = '<div class="alert alert-danger">الاسم أو الرقم السري غير صحيح.</div>';
    };
    $('#adminCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('#adminLogin').click(); });
    return;
  }
  const attempts = DB.attempts;
  const submitted = attempts.filter(a => ['submitted', 'under-review', 'approved', 'needs-retraining'].includes(a.status));
  const active = attempts.filter(a => a.status === 'in-progress').length;
  const approved = submitted.filter(a => a.status === 'approved');
  const pcts = submitted.filter(a => a.score).map(a => a.score.pct);
  const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
  const passRate = pcts.length ? Math.round(pcts.filter(p => p >= PASS).length / pcts.length * 100) : 0;
  const needReview = submitted.filter(a => a.status === 'submitted' || a.status === 'under-review').length;
  app.innerHTML = `
  <section class="card">
    <div class="row between">
      <div class="row"><img src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA" style="height:56px" onerror="this.style.display='none'">
      <h2 style="margin:0">لوحة المدير</h2></div>
      <div class="row"><button class="btn btn-ghost btn-sm" id="exportBackup">تصدير نسخة احتياطية JSON</button>
      <button class="btn btn-ghost btn-sm" id="importBackupBtn">استيراد نسخة احتياطية</button>
      <input type="file" id="importBackup" accept="application/json" hidden>
      <button class="btn btn-ghost btn-sm" id="adminLogout">خروج</button></div>
    </div>
    <div class="stat-grid">
      <div class="stat"><b>${DB.trainees.length}</b><span>متدربون</span></div>
      <div class="stat"><b>${active}</b><span>نشط الآن</span></div>
      <div class="stat"><b>${submitted.length}</b><span>مكتمل</span></div>
      <div class="stat"><b>${needReview}</b><span>يحتاج مراجعة</span></div>
      <div class="stat"><b>${passRate}%</b><span>نسبة النجاح</span></div>
      <div class="stat"><b>${avg}%</b><span>متوسط الدرجات</span></div>
      <div class="stat"><b>${DB.attempts.length}</b><span>كل المحاولات</span></div>
      <div class="stat"><b>${esc(BANK_SOURCE)}</b><span>بنك الأسئلة</span></div>
    </div>
    <div class="admin-tabs">
      <button data-tab="overview" class="${adminTab === 'overview' ? 'active' : ''}">نظرة عامة</button>
      <button data-tab="trainees" class="${adminTab === 'trainees' ? 'active' : ''}">المتدربون</button>
      <button data-tab="attempts" class="${adminTab === 'attempts' ? 'active' : ''}">المحاولات</button>
      <button data-tab="settings" class="${adminTab === 'settings' ? 'active' : ''}">الإعدادات</button>
    </div>
    <div id="adminBody"></div>
  </section>`;
  $$('.admin-tabs button').forEach(b => b.onclick = () => { adminTab = b.getAttribute('data-tab'); adminAttemptId = null; adminTraineeId = null; renderAdmin(); });
  $('#adminLogout').onclick = () => { DB.adminAuthed = false; saveDB(); renderAdmin(); };
  $('#exportBackup').onclick = () => download('ta-assessment-backup-' + todayStr() + '.json', JSON.stringify(DB, null, 2), 'application/json');
  $('#importBackupBtn').onclick = () => $('#importBackup').click();
  $('#importBackup').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => { try { const d = JSON.parse(rd.result); if (!d.trainees || !d.attempts) throw new Error('bad file'); DB = d; migrateAdmins(); DB.adminAuthed = false; DB.adminId = null; saveDB(); alert('تم استيراد النسخة الاحتياطية بنجاح. سجّل دخول المدير مجددًا.'); renderAdmin(); } catch (err) { alert('ملف النسخة الاحتياطية غير صالح.'); } };
    rd.readAsText(f);
  });
  const body = $('#adminBody');
  if (adminTab === 'overview') renderAdminOverview(body, submitted);
  else if (adminTab === 'trainees') renderAdminTrainees(body);
  else if (adminTab === 'attempts') renderAdminAttempts(body);
  else renderAdminSettings(body);
}
function statusBadge(s) {
  const m = { 'not-started': ['badge-grey', 'لم يبدأ'], 'in-progress': ['badge-gold', 'قيد التنفيذ'], 'submitted': ['badge-navy', 'تم التسليم'], 'under-review': ['badge-gold', 'قيد مراجعة المدير'], 'approved': ['badge-green', 'تم الاعتماد'], 'needs-retraining': ['badge-red', 'يحتاج إعادة تدريب'], 'cancelled': ['badge-red', 'ملغى'] };
  const x = m[s] || ['badge-grey', s];
  return `<span class="badge ${x[0]}">${x[1]}</span>`;
}
function renderAdminOverview(body, submitted) {
  if (!submitted.length) { body.innerHTML = '<p class="empty">لا توجد محاولات مكتملة بعد. جرّب الاختبار بالكود التجريبي DEMO-2026 ثم سلّمه لترى الإحصاءات هنا.</p>'; return; }
  const secAgg = {}, catAgg = {};
  submitted.filter(a => a.score).forEach(a => {
    sectionStats(a).forEach(s => { secAgg[s.name] = secAgg[s.name] || { got: 0, max: 0 }; secAgg[s.name].got += s.got; secAgg[s.name].max += s.max; });
    categoryStats(a).forEach(s => { catAgg[s.name] = catAgg[s.name] || { got: 0, max: 0 }; catAgg[s.name].got += s.got; catAgg[s.name].max += s.max; });
  });
  const bars = agg => Object.entries(agg).map(([n, v]) => {
    const p = v.max ? Math.round(v.got / v.max * 100) : 0;
    return `<div class="bar-row"><span>${esc(n)}</span><div class="bar-track"><div class="bar-fill" style="width:${p}%"></div></div><strong>${p}%</strong></div>`;
  }).join('');
  body.innerHTML = `<h3>متوسط كل قسم (كل المحاولات المكتملة)</h3>${bars(secAgg)}
    <h3>متوسط كل مهارة</h3>${bars(catAgg)}
    <h3>آخر المحاولات</h3>
    <table class="data"><thead><tr><th>المتدرب</th><th>التاريخ</th><th>الدرجة</th><th>التصنيف</th><th>الحالة</th></tr></thead><tbody>
    ${submitted.slice(-8).reverse().map(a => `<tr><td>${esc(a.traineeName)}</td><td>${esc(a.date)}</td><td>${a.score ? a.score.pct + '%' : '—'}</td><td>${a.score ? esc(a.score.classification) : '—'}</td><td>${statusBadge(a.status)}</td></tr>`).join('')}
    </tbody></table>`;
}
function renderAdminTrainees(body) {
  // Trainee record view ("his account"): only this trainee's attempts.
  if (adminTraineeId) {
    const recT = DB.trainees.find(x => x.id === adminTraineeId);
    if (recT) return renderTraineeRecord(body, recT);
    adminTraineeId = null;
  }
  const lastAdded = lastAddedId ? DB.trainees.find(x => x.id === lastAddedId) : null;
  body.innerHTML = `
  <div class="alert alert-info"><strong>قيد صريح — سجل المتدرب:</strong> سجل المتدرب في هذه النسخة الثابتة محلي على متصفح الجهاز الذي أُجري عليه الاختبار، مع تصدير/استيراد JSON كامل من لوحة المدير. حساب متدرب حقيقي متزامن بين الأجهزة يتطلب قاعدة بيانات خادم (Supabase) كخطوة تالية باعتماد المدير — وهي غير موجودة حاليًا.</div>
  <p class="muted small">كل المديرين يضيفون متدربًا جديدًا ويولّدون كوده ورابطه وينسخون الرابط ورسالة الواتساب. تفعيل اختبار متدرب والموافقة على إعادة الاختبار حصريًا للمدير الرئيسي (إسلام) — زرا «تفعيل» و«إنشاء اختبار جديد» يظهران له فقط، ومتدرب يضيفه مدير غير رئيسي يبقى غير مفعّل حتى يفعّله المدير الرئيسي.</p>
  ${lastAdded ? `<div class="alert alert-ok"><strong>تمت الإضافة: ${esc(lastAdded.name)}</strong><br>الكود: <code>${esc(lastAdded.code)}</code> — الرابط: <code>${esc(examLinkFor(lastAdded))}</code>${lastAdded.examActive ? '' : '<br><span class="badge badge-gold">بانتظار تفعيل المدير الرئيسي — الرابط غير مفعّل بعد</span>'}
    <div class="row" style="margin-top:10px">
      <button class="btn btn-navy btn-sm" id="laCopyCode">نسخ الكود</button>
      <button class="btn btn-navy btn-sm" id="laCopyWa">نسخ رسالة واتساب</button>
      <button class="btn btn-ghost btn-sm" id="laHide">إخفاء</button>
    </div></div>` : ''}
  <h3>إضافة متدرب</h3>
  <div class="grid grid-2">
    <div class="field"><label>الاسم</label><input id="ntName" placeholder="اسم المتدرب"></div>
    <div class="field"><label>الوظيفة</label><input id="ntRole" placeholder="مندوب مبيعات" value="مندوب مبيعات"></div>
    <div class="field"><label>رقم واتساب (اختياري)</label><input id="ntWhats" placeholder="05xxxxxxxx" dir="ltr" autocomplete="off"></div>
    <div class="field"><label>&nbsp;</label><button class="btn btn-gold" id="ntAdd">إضافة وتوليد كود</button></div>
  </div>
  <h3>قائمة المتدربين</h3>
  <table class="data"><thead><tr><th>الاسم</th><th>الوظيفة</th><th>الكود</th><th>الرابط</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
  ${DB.trainees.map(t => `<tr>
    <td>${esc(t.name)}${t.note ? `<br><span class="muted small">${esc(t.note)}</span>` : ''}${t.whatsapp ? `<br><span class="muted small">واتساب: <span dir="ltr">${esc(t.whatsapp)}</span></span>` : ''}</td>
    <td>${esc(t.role || '')}</td><td><code>${esc(t.code)}</code></td>
    <td>${t.examActive ? `<button class="btn btn-ghost btn-sm" data-copy="${esc(examLinkFor(t))}">نسخ الرابط</button> <button class="btn btn-ghost btn-sm" data-copy-code="${esc(t.id)}">نسخ الكود</button>` : '<span class="badge badge-gold">بانتظار اعتماد المدير — الرابط غير مفعّل</span>'}</td>
    <td>${statusBadge(t.status)}</td>
    <td>
      <button class="btn btn-navy btn-sm" data-record="${esc(t.id)}">السجل</button>
      <button class="btn btn-ghost btn-sm" data-wa="${esc(t.id)}">نسخ رسالة واتساب</button>
      ${isPrimaryAdmin() ? `<button class="btn btn-ghost btn-sm" data-toggle="${esc(t.id)}">${t.examActive ? 'إلغاء التفعيل' : 'تفعيل'}</button>
      <button class="btn btn-ghost btn-sm" data-retake="${esc(t.id)}">إنشاء اختبار جديد</button>` : ''}
      <button class="btn btn-danger btn-sm" data-del="${esc(t.id)}">حذف</button>
    </td></tr>`).join('')}
  </tbody></table>`;
  if (lastAdded) {
    $('#laCopyCode').onclick = () => copyText(lastAdded.code, 'تم نسخ الكود: ' + lastAdded.code);
    $('#laCopyWa').onclick = () => { if (!lastAdded.examActive) { alert('الرابط غير مفعّل بعد — فعّل الاختبار من لوحة المدير الرئيسي أولًا قبل إرسال رسالة الواتساب.'); return; } copyText(traineeWhatsMessage(lastAdded), 'تم نسخ رسالة واتساب — الصقها في المحادثة.'); };
    $('#laHide').onclick = () => { lastAddedId = null; renderAdmin(); };
  }
  $('#ntAdd').onclick = () => {
    const name = $('#ntName').value.trim(); if (!name) { alert('أدخل اسم المتدرب.'); return; }
    const code = traineeCodeFor(name);
    if (!isValidTraineeCode(code)) { alert('تعذّر توليد كود صحيح (الاسم-سنة-شهر). تأكد من الاسم وحاول مجددًا.'); return; }
    // Activation is primary-only: a trainee added by a non-primary admin starts
    // inactive until the primary admin (Islam) activates the exam.
    const t = { id: uid('tr'), name, role: $('#ntRole').value.trim() || 'مندوب مبيعات', code, whatsapp: $('#ntWhats').value.trim(), examActive: isPrimaryAdmin(), status: 'not-started', createdAt: todayStr() };
    DB.trainees.push(t); saveDB();
    lastAddedId = t.id;
    renderAdmin();
  };
  body.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copyText(b.getAttribute('data-copy'), 'تم نسخ الرابط.'));
  body.querySelectorAll('[data-copy-code]').forEach(b => b.onclick = () => { const t = DB.trainees.find(x => x.id === b.getAttribute('data-copy-code')); if (t) copyText(t.code, 'تم نسخ الكود: ' + t.code); });
  body.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => { const t = DB.trainees.find(x => x.id === b.getAttribute('data-wa')); if (!t) return; if (!t.examActive) { alert('الرابط غير مفعّل بعد — فعّل الاختبار من لوحة المدير أولًا قبل إرسال رسالة الواتساب.'); return; } copyText(traineeWhatsMessage(t), 'تم نسخ رسالة واتساب — الصقها في المحادثة.'); });
  body.querySelectorAll('[data-record]').forEach(b => b.onclick = () => { adminTraineeId = b.getAttribute('data-record'); renderAdmin(); });
  body.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => { if (!isPrimaryAdmin()) { alert('تفعيل اختبار متدرب حصري للمدير الرئيسي (إسلام).'); return; } const t = DB.trainees.find(x => x.id === b.getAttribute('data-toggle')); t.examActive = !t.examActive; saveDB(); renderAdmin(); });
  body.querySelectorAll('[data-retake]').forEach(b => b.onclick = () => {
    if (!isPrimaryAdmin()) { alert('الموافقة على إعادة الاختبار حصرية للمدير الرئيسي (إسلام).'); return; }
    const t = DB.trainees.find(x => x.id === b.getAttribute('data-retake'));
    t.retakeAllowed = true; t.status = 'not-started'; saveDB();
    // Next attempt number (seeded by attempt number, not by date alone).
    const nextNo = DB.attempts.filter(a => a.traineeCode === t.code).length + 1;
    alert('تم إنشاء اختبار جديد لـ ' + t.name + ' — يمكنه الآن الدخول بكوده نفسه بنموذج مختلف (المحاولة رقم ' + nextNo + ' — البذرة برقم المحاولة).');
    renderAdmin();
  });
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    const t = DB.trainees.find(x => x.id === b.getAttribute('data-del'));
    confirmDlg('حذف متدرب؟', 'سيتم حذف ' + t.name + ' وكوده. المحاولات السابقة تبقى محفوظة.', () => { DB.trainees = DB.trainees.filter(x => x.id !== t.id); saveDB(); renderAdmin(); });
  });
}
// Trainee record in the admin panel: this trainee's attempts only, in
// chronological order. Old attempts are never deleted on retake — new
// attempts are only appended (see start flow in renderWelcome).
function renderTraineeRecord(body, t) {
  const list = DB.attempts.filter(a => a.traineeCode === t.code)
    .slice().sort((a, b) => new Date(a.createdAt || a.date) - new Date(b.createdAt || b.date));
  body.innerHTML = `
  <button class="btn btn-ghost btn-sm" id="backTrainees">← كل المتدربين</button>
  <h3 style="margin-top:12px">سجل المتدرب: ${esc(t.name)}</h3>
  <p class="muted">الكود: <code>${esc(t.code)}</code>${t.whatsapp ? ' — واتساب: <span dir="ltr">' + esc(t.whatsapp) + '</span>' : ''} — الحالة: ${statusBadge(t.status)}</p>
  <p class="muted small">سجل المتدرب في هذه النسخة الثابتة محلي على متصفح الجهاز الذي أُجري عليه الاختبار، مع تصدير/استيراد JSON من لوحة المدير. حساب متزامن بين الأجهزة يتطلب قاعدة بيانات خادم (Supabase) كخطوة تالية باعتماد المدير.</p>
  <div class="row" style="margin-bottom:12px"><button class="btn btn-ghost btn-sm" id="recCopyWa">نسخ رسالة واتساب</button></div>
  ${!list.length ? '<p class="empty">لا توجد محاولات لهذا المتدرب بعد.</p>' : `<table class="data"><thead><tr><th>المحاولة</th><th>التاريخ</th><th>المدة</th><th>الدرجة</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
  ${list.map((a, i) => `<tr><td>المحاولة ${a.attemptNo || (i + 1)}</td><td>${esc(a.date)}</td><td>${esc(attemptDuration(a))}</td><td>${a.score ? a.score.pct + '%' : '—'}</td><td>${statusBadge(a.status)}</td>
    <td><button class="btn btn-navy btn-sm" data-open-att="${esc(a.id)}">مراجعة</button></td></tr>`).join('')}
  </tbody></table>`}`;
  $('#backTrainees').onclick = () => { adminTraineeId = null; renderAdmin(); };
  $('#recCopyWa').onclick = () => { if (!t.examActive) { alert('الرابط غير مفعّل بعد — فعّل الاختبار من لوحة المدير أولًا قبل إرسال رسالة الواتساب.'); return; } copyText(traineeWhatsMessage(t), 'تم نسخ رسالة واتساب — الصقها في المحادثة.'); };
  body.querySelectorAll('[data-open-att]').forEach(b => b.onclick = () => { adminTab = 'attempts'; adminAttemptId = b.getAttribute('data-open-att'); adminTraineeId = null; renderAdmin(); });
}
function renderAdminAttempts(body) {
  if (adminAttemptId) return renderAttemptDetail(body, DB.attempts.find(a => a.id === adminAttemptId));
  if (!DB.attempts.length) { body.innerHTML = '<p class="empty">لا توجد محاولات بعد.</p>'; return; }
  body.innerHTML = `<table class="data"><thead><tr><th>المتدرب</th><th>التاريخ</th><th>الحالة</th><th>الدرجة</th><th>التصنيف</th><th>إجراءات</th></tr></thead><tbody>
  ${DB.attempts.slice().reverse().map(a => `<tr><td>${esc(a.traineeName)}<br><span class="muted small">${esc(a.traineeCode)}</span></td>
    <td>${esc(a.date)}<br><span class="muted small">${a.submittedAt ? 'سُلّم ' + new Date(a.submittedAt).toLocaleString('ar') : 'لم يُسلَّم'}</span></td>
    <td>${statusBadge(a.status)}</td><td>${a.score ? a.score.pct + '%' : '—'}</td><td>${a.score ? esc(a.score.classification) : '—'}</td>
    <td><button class="btn btn-navy btn-sm" data-open="${esc(a.id)}">مراجعة</button>
    <button class="btn btn-ghost btn-sm" data-export="${esc(a.id)}">تصدير CSV</button></td></tr>`).join('')}
  </tbody></table>
  <div class="row" style="margin-top:14px"><button class="btn btn-ghost" id="exportAllCsv">تصدير كل المحاولات CSV</button></div>`;
  body.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { adminAttemptId = b.getAttribute('data-open'); renderAdmin(); });
  body.querySelectorAll('[data-export]').forEach(b => b.onclick = () => exportAttemptCsv(DB.attempts.find(a => a.id === b.getAttribute('data-export'))));
  $('#exportAllCsv').onclick = () => exportAllCsv();
}
function renderAttemptDetail(body, att) {
  if (!att) { adminAttemptId = null; renderAdmin(); return; }
  if (!att.score) gradeAttempt(att);
  const secs = sectionStats(att), cats = categoryStats(att);
  const techAlert = secs.filter(s => s.max && (s.got / s.max) < 0.6);
  const bars = arr => arr.map(s => { const p = s.max ? Math.round(s.got / s.max * 100) : 0; return `<div class="bar-row"><span>${esc(s.name)}</span><div class="bar-track"><div class="bar-fill" style="width:${p}%"></div></div><strong>${p}%</strong></div>`; }).join('');
  body.innerHTML = `
  <button class="btn btn-ghost btn-sm" id="backList">← كل المحاولات</button>
  <h3 style="margin-top:12px">${esc(att.traineeName)} — ${esc(att.date)}</h3>
  <div class="row"><span>الحالة: ${statusBadge(att.status)}</span>
    <span class="badge badge-navy">الدرجة: ${att.score.pct}% (${att.score.total}/100)</span>
    <span class="badge badge-gold">التصنيف: ${esc(att.score.classification)}</span>
    ${att.score.needsReview ? `<span class="badge badge-gold">${att.score.needsReview} أسئلة تحتاج مراجعة بشرية</span>` : ''}</div>
  ${techAlert.length ? `<div class="alert alert-danger"><strong>تنبيه مستقل:</strong> قسم فني أقل من 60%: ${techAlert.map(s => esc(s.name) + ' (' + Math.round(s.got / s.max * 100) + '%)').join('، ')}</div>` : ''}
  <h4>الدرجات لكل قسم</h4>${bars(secs)}
  <h4>الدرجات لكل مهارة</h4>${bars(cats)}
  <h4>خطة إعادة التدريب المخصصة</h4>
  <ul>${retrainingPlan(att).map(p => `<li>${esc(p)}</li>`).join('')}</ul>
  <div class="row no-print" style="margin:12px 0">
    <button class="btn btn-navy" id="approveBtn">اعتماد النتيجة</button>
    <button class="btn btn-ghost" id="retrainBtn">يحتاج إعادة تدريب</button>
    ${isPrimaryAdmin() ? '<button class="btn btn-ghost" id="retakeBtn">السماح بإعادة الاختبار</button>' : ''}
    <button class="btn btn-ghost" id="cancelBtn">إلغاء المحاولة</button>
    <button class="btn btn-gold" id="printBtn">تقرير PDF (طباعة)</button>
    <button class="btn btn-ghost" id="csvBtn">تصدير CSV</button>
  </div>
  <h4>سجل الأحداث</h4>
  <p class="muted small">${att.events.length ? att.events.map(e => esc(new Date(e.t).toLocaleString('ar')) + ' — ' + esc(e.type) + ': ' + esc(e.detail)).join('<br>') : 'لا أحداث مسجلة.'}</p>
  <h4>مراجعة إجابة كل سؤال</h4>
  <div id="qReview"></div>`;
  const qr = $('#qReview');
  att.questions.forEach((q, i) => {
    const ans = att.answers[q.id];
    const r = att.score.perQ[i];
    const ov = (att.overrides || {})[q.id];
    const div = document.createElement('div');
    div.className = 'review-q';
    div.innerHTML = `
      <div class="row between"><strong>س${i + 1} — ${esc(q.sectionAr)} (${esc(CATS[q.category] || q.category)})</strong>
      <span class="badge badge-navy">${r.score}/${r.max} درجة</span></div>
      <p><strong>السؤال:</strong> ${esc(q.prompt)}</p>
      ${q.images && q.images[0] ? `<img class="qthumb" src="${esc(q.images[0].url)}" alt="صورة السؤال">` : ''}
      ${q.products && q.products[0] && q.type === 'image_choice' ? `<p class="muted small">المنتجات المعروضة: ${q.products.map(p => esc(p.name)).join(' | ')}</p>` : ''}
      <dl class="kv">
        <dt>إجابة المتدرب</dt><dd>${esc(answerSummary(q, ans))}</dd>
        <dt>الإجابة النموذجية</dt><dd>${esc(modelAnswer(q))}</dd>
        <dt>تفسير الدرجة</dt><dd>${esc(r.explanation)}</dd>
        <dt>المهارة / القسم</dt><dd>${esc(CATS[q.category] || q.category)} / ${esc(q.sectionAr)}</dd>
        <dt>المصدر</dt><dd>${esc(q.source || 'data-products.json')}</dd>
        <dt>البصمة</dt><dd><code>${esc(q.fingerprint || '')}</code></dd>
      </dl>
      <div class="grid grid-3" style="margin-top:10px">
        <div class="field"><label>تعديل الدرجة (0–${r.max})</label><input type="number" min="0" max="${r.max}" step="0.5" value="${ov ? ov.score : r.score}" data-score="${esc(q.id)}"></div>
        <div class="field"><label>سبب التعديل</label><input placeholder="سبب مسجَّل" value="${ov ? esc(ov.reason) : ''}" data-reason="${esc(q.id)}"></div>
        <div class="field"><label>&nbsp;</label><button class="btn btn-navy btn-sm" data-save-grade="${esc(q.id)}">حفظ الدرجة</button></div>
      </div>`;
    qr.appendChild(div);
  });
  qr.querySelectorAll('[data-save-grade]').forEach(b => b.onclick = () => {
    const qid = b.getAttribute('data-save-grade');
    const score = parseFloat(qr.querySelector(`[data-score="${qid}"]`).value);
    const reason = qr.querySelector(`[data-reason="${qid}"]`).value.trim();
    const q = att.questions.find(x => x.id === qid);
    if (isNaN(score) || score < 0 || score > q.points) { alert('الدرجة يجب أن تكون بين 0 و ' + q.points); return; }
    if (!reason) { alert('اكتب سبب التعديل — يُسجَّل مع الدرجة.'); return; }
    att.overrides = att.overrides || {};
    att.overrides[qid] = { score, reason, by: 'admin', at: new Date().toISOString() };
    gradeAttempt(att); saveDB(); renderAdmin();
  });
  $('#backList').onclick = () => { adminAttemptId = null; renderAdmin(); };
  $('#approveBtn').onclick = () => { att.status = 'approved'; att.approvedBy = 'admin'; const tr = DB.trainees.find(t => t.id === att.traineeId); if (tr) tr.status = 'approved'; saveDB(); alert('تم اعتماد النتيجة.'); renderAdmin(); };
  $('#retrainBtn').onclick = () => { att.status = 'needs-retraining'; saveDB(); alert('تم تصنيف المحاولة: يحتاج إعادة تدريب.'); renderAdmin(); };
  if ($('#retakeBtn')) $('#retakeBtn').onclick = () => { if (!isPrimaryAdmin()) { alert('الموافقة على إعادة الاختبار حصرية للمدير الرئيسي (إسلام).'); return; } const tr = DB.trainees.find(t => t.id === att.traineeId); if (tr) { tr.retakeAllowed = true; tr.status = 'not-started'; } saveDB(); const nextNo = DB.attempts.filter(a => a.traineeCode === att.traineeCode).length + 1; alert('تم السماح بإعادة الاختبار — يدخل المتدرب بكوده نفسه بنموذج مختلف (المحاولة رقم ' + nextNo + ' — البذرة برقم المحاولة).'); renderAdmin(); };
  $('#cancelBtn').onclick = () => confirmDlg('إلغاء المحاولة؟', 'سيتم وضع علامة «ملغى» على هذه المحاولة.', () => { att.status = 'cancelled'; saveDB(); renderAdmin(); });
  $('#printBtn').onclick = () => printReport(att);
  $('#csvBtn').onclick = () => exportAttemptCsv(att);
}
function answerSummary(q, ans) {
  if (!ans) return '— لم يجب —';
  if (ans.selected) return (q.options || []).filter(o => ans.selected.includes(o.id)).map(o => o.text).join(' | ') || ans.selected.join('، ');
  if (ans.text) return ans.text;
  if (ans.zone) return 'أشار إلى: ' + ans.zone + (ans.selected ? ' + ' + (q.options || []).filter(o => ans.selected.includes(o.id)).map(o => o.text).join(' | ') : '');
  if (ans.pairs) return Object.entries(ans.pairs).map(([k, v]) => { const it = (q.matchItems || []).find(x => x.id === k); const o = (q.options || []).find(x => x.id === v); return (it ? it.label : k) + ' ← ' + (o ? o.text : v); }).join('؛ ');
  if (ans.order) return (q.orderSteps || []).filter(s => ans.order.includes(s.id)).sort((a, b) => ans.order.indexOf(a.id) - ans.order.indexOf(b.id)).map((s, i) => (i + 1) + '. ' + s.text).join(' ← ');
  if (ans.chatLog) return ans.chatLog.filter(l => l.who === 'agent').map(l => l.text).join(' ← ') + ' (نقاط المحادثة: ' + (ans.chatScore || 0) + ')';
  if (ans.items) return Object.entries(ans.items).filter(([, v]) => Number(v) > 0).map(([k, v]) => prodName(k) + ' × ' + v).join('، ') + ' — الإجمالي: ' + fmtSAR((ans.subtotal || 0) + (ans.vatAmount || 0)) + ' (شامل ضريبة 15%: ' + fmtSAR(ans.vatAmount || 0) + ')';
  return JSON.stringify(ans);
}
function modelAnswer(q) {
  if (q.type === 'scenario_chat') return 'انظر إلى rubric: ' + (q.rubric || '') + ' — ' + (q.explanation || '');
  if (q.type === 'order') return (q.orderSteps || []).map((s, i) => (i + 1) + '. ' + s.text).join(' ← ');
  if (q.type === 'quotation') return 'الباقة الصحيحة: 63008P × 1 بسعر حقيقي 2750 ريال + ضريبة 15% عند الانطباق. ' + (q.explanation || '');
  if (q.type === 'short') return 'إجابة مفتوحة — تُراجع حسب rubric: ' + (q.rubric || q.explanation || '');
  const correct = q.correctOptionIds || (q.options || []).filter(o => o.correct).map(o => o.id);
  const texts = (q.options || []).filter(o => correct.includes(o.id)).map(o => o.text);
  return (texts.join(' | ') || '—') + (q.explanation ? ' — ' + q.explanation : '');
}
function renderAdminSettings(body) {
  const me = currentAdmin();
  const primary = isPrimaryAdmin();
  body.innerHTML = `
  <h3>تغيير رقمي السري</h3>
  <p class="muted">كل مدير يغيّر رقمه السري الخاص به فقط — لا يستطيع أي مدير تغيير الرقم السري لمدير آخر، عدا المدير الرئيسي (إسلام) الذي يغيّر أرقام المديرين الآخرين من قائمة المديرين أدناه.</p>
  <div class="grid grid-2">
    <div class="field"><label>الرقم السري الحالي</label><input id="curPass" type="password" autocomplete="current-password"></div>
    <div class="field"><label>الرقم السري الجديد (6 أحرف/أرقام على الأقل)</label><input id="newPass" type="password" autocomplete="new-password"></div>
    <div class="field"><label>تأكيد الرقم السري الجديد</label><input id="newPass2" type="password" autocomplete="new-password"></div>
    <div class="field"><label>&nbsp;</label><button class="btn btn-navy" id="changeOwnPass">حفظ رقمي السري الجديد</button></div>
  </div>
  <div id="setMsg"></div>
  <h3>المديرون</h3>
  <p class="muted">المدير الرئيسي (المالك: إسلام) هو أول حساب مدير أُنشئ على هذا المتصفح، وهو وحده الذي يضيف المديرين ويعدّلهم ويحذفهم ويغيّر أرقامهم السرية. أزرار الإضافة والتعديل والحذف تظهر للمدير الرئيسي فقط وتُخفى تمامًا عن باقي المديرين. لا يُسمح بحذف حساب المدير الرئيسي، ولا بحذف آخر مدير متبقٍ.</p>
  <div class="table-wrap"><table><thead><tr><th>الاسم</th><th>تاريخ الإضافة</th><th>الدور</th>${primary ? '<th>إجراءات</th>' : ''}</tr></thead>
  <tbody>${DB.admins.map(a => `<tr>
    <td>${esc(a.name)}</td><td>${esc(a.createdAt)}</td><td>${a.primary ? 'مدير رئيسي (المالك)' : 'مدير'}</td>
    ${primary ? `<td>${a.primary || DB.admins.length === 1 ? '' : `<button class="btn btn-ghost btn-sm" data-rename="${esc(a.id)}">تعديل الاسم</button> <button class="btn btn-ghost btn-sm" data-resetpass="${esc(a.id)}">تغيير الرقم السري</button> <button class="btn btn-danger btn-sm" data-deladmin="${esc(a.id)}">حذف</button>`}</td>` : ''}
  </tr>`).join('')}</tbody></table></div>
  <div id="adminActionArea"></div>
  ${primary ? `
  <h3>إضافة مدير جديد</h3>
  <div class="grid grid-2">
    <div class="field"><label>اسم المدير الجديد</label><input id="newAdminName" autocomplete="off" placeholder="اسم المدير"></div>
    <div class="field"><label>الرقم السري (6 أحرف/أرقام على الأقل)</label><input id="newAdminPass" type="password" autocomplete="new-password" placeholder="رقم سري جديد"></div>
    <div class="field"><label>تأكيد الرقم السري</label><input id="newAdminPass2" type="password" autocomplete="new-password" placeholder="أعد كتابة الرقم السري"></div>
    <div class="field"><label>&nbsp;</label><button class="btn btn-navy" id="addAdminBtn">إضافة المدير</button></div>
  </div>
  <div id="addAdminMsg"></div>` : ''}
  <h3>عن الحفظ</h3>
  <p class="muted">كل البيانات محفوظة محليًا في هذا المتصفح (localStorage — مفتاح ta-assessment-v1) مع تصدير/استيراد JSON كامل من لوحة المدير. حسابات المديرين محلية على متصفح هذا الجهاز فقط — مدير مضاف على جهاز لا يظهر على جهاز آخر. حسابات مديرين حقيقية متزامنة بين الأجهزة تتطلب قاعدة بيانات خادم كخطوة تالية باعتماد المدير. لا تُرسل أي بيانات خارج المتصفح، ولا كاميرا ولا ميكروفون.</p>
  <p class="muted">بنك الأسئلة الحالي: ${esc(BANK_SOURCE)} — يُحمَّل ملف questions.json أولًا ثم الاحتياطي sample-questions.json عند غيابه.</p>
  <button class="btn btn-danger" id="wipeBtn">مسح كل البيانات المحلية (إعادة تعيين)</button>`;
  $('#changeOwnPass').onclick = () => {
    const meNow = currentAdmin();
    if (!meNow) return;
    const cur = $('#curPass').value, np = $('#newPass').value, np2 = $('#newPass2').value;
    if (adminHash(cur) !== meNow.hash) { $('#setMsg').innerHTML = '<div class="alert alert-danger">الرقم السري الحالي غير صحيح.</div>'; return; }
    if (np.length < 6) { $('#setMsg').innerHTML = '<div class="alert alert-danger">الرقم السري الجديد يجب أن يكون 6 أحرف/أرقام على الأقل.</div>'; return; }
    if (np !== np2) { $('#setMsg').innerHTML = '<div class="alert alert-danger">تأكيد الرقم السري غير مطابق.</div>'; return; }
    meNow.hash = adminHash(np); saveDB();
    $('#setMsg').innerHTML = '<div class="alert alert-ok">تم تغيير رقمك السري وحفظه كبصمة تجزئة محليًا.</div>';
    $('#curPass').value = ''; $('#newPass').value = ''; $('#newPass2').value = '';
  };
  if (primary) {
    $('#addAdminBtn').onclick = () => {
      const name = $('#newAdminName').value.trim();
      const p1 = $('#newAdminPass').value, p2 = $('#newAdminPass2').value;
      if (!name) { $('#addAdminMsg').innerHTML = '<div class="alert alert-danger">أدخل اسم المدير الجديد.</div>'; return; }
      if (p1.length < 6) { $('#addAdminMsg').innerHTML = '<div class="alert alert-danger">الرقم السري يجب أن يكون 6 أحرف/أرقام على الأقل.</div>'; return; }
      if (p1 !== p2) { $('#addAdminMsg').innerHTML = '<div class="alert alert-danger">تأكيد الرقم السري غير مطابق.</div>'; return; }
      DB.admins.push({ id: uid('adm'), name, hash: adminHash(p1), createdAt: todayStr(), primary: false });
      saveDB(); renderAdmin();
    };
    body.querySelectorAll('[data-rename]').forEach(b => b.onclick = () => {
      const a = DB.admins.find(x => x.id === b.dataset.rename);
      if (!a || !isPrimaryAdmin()) return;
      $('#adminActionArea').innerHTML = `<div class="card" style="margin-top:12px"><h4>تعديل اسم المدير: ${esc(a.name)}</h4>
        <div class="field"><label>الاسم الجديد</label><input id="renameInput" value="${esc(a.name)}" autocomplete="off"></div>
        <button class="btn btn-navy" id="renameSave">حفظ الاسم</button> <button class="btn btn-ghost" id="renameCancel">إلغاء</button></div>`;
      $('#renameCancel').onclick = () => renderAdmin();
      $('#renameSave').onclick = () => {
        const v = $('#renameInput').value.trim();
        if (!v) { alert('أدخل اسمًا غير فارغ.'); return; }
        a.name = v; saveDB(); renderAdmin();
      };
    });
    body.querySelectorAll('[data-resetpass]').forEach(b => b.onclick = () => {
      const a = DB.admins.find(x => x.id === b.dataset.resetpass);
      if (!a || !isPrimaryAdmin()) return;
      $('#adminActionArea').innerHTML = `<div class="card" style="margin-top:12px"><h4>تغيير الرقم السري للمدير: ${esc(a.name)}</h4>
        <div class="field"><label>الرقم السري الجديد (6 أحرف/أرقام على الأقل)</label><input id="resetPass1" type="password" autocomplete="new-password"></div>
        <div class="field"><label>تأكيد الرقم السري الجديد</label><input id="resetPass2" type="password" autocomplete="new-password"></div>
        <button class="btn btn-navy" id="resetSave">حفظ الرقم السري الجديد</button> <button class="btn btn-ghost" id="resetCancel">إلغاء</button></div>`;
      $('#resetCancel').onclick = () => renderAdmin();
      $('#resetSave').onclick = () => {
        const p1 = $('#resetPass1').value, p2 = $('#resetPass2').value;
        if (p1.length < 6) { alert('الرقم السري يجب أن يكون 6 أحرف/أرقام على الأقل.'); return; }
        if (p1 !== p2) { alert('تأكيد الرقم السري غير مطابق.'); return; }
        a.hash = adminHash(p1); saveDB(); renderAdmin();
      };
    });
    body.querySelectorAll('[data-deladmin]').forEach(b => b.onclick = () => {
      const a = DB.admins.find(x => x.id === b.dataset.deladmin);
      if (!a || !isPrimaryAdmin()) return;
      if (a.primary) { alert('لا يُسمح بحذف حساب المدير الرئيسي.'); return; }
      if (DB.admins.length <= 1) { alert('لا يُسمح بحذف آخر مدير متبقٍ.'); return; }
      confirmDlg('حذف المدير؟', 'سيُحذف حساب المدير «' + a.name + '» نهائيًا من هذا المتصفح ولن يستطيع الدخول بعدها.', () => {
        DB.admins = DB.admins.filter(x => x.id !== a.id); saveDB(); renderAdmin();
      });
    });
  }
  $('#wipeBtn').onclick = () => confirmDlg('مسح كل البيانات؟', 'سيتم حذف كل المتدربين والمحاولات المحلية نهائيًا. صدّر نسخة احتياطية أولًا إن احتجتها.', () => { localStorage.removeItem(LS_KEY); DB = defaultDB(); saveDB(); location.hash = '#/'; location.reload(); });
}
function exportAttemptCsv(att) {
  const head = ['trainee', 'code', 'date', 'question', 'section', 'category', 'points', 'score', 'answer', 'model_answer', 'explanation', 'status', 'classification'];
  const lines = [head.join(',')];
  att.questions.forEach((q, i) => {
    const r = (att.score && att.score.perQ[i]) || { score: 0 };
    lines.push([att.traineeName, att.traineeCode, att.date, 'Q' + (i + 1), q.sectionAr, CATS[q.category] || q.category, q.points, r.score, answerSummary(q, att.answers[q.id]), modelAnswer(q), r.explanation, att.status, att.score ? att.score.classification : ''].map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','));
  });
  download('attempt-' + att.traineeCode + '-' + att.date + '.csv', '﻿' + lines.join('\n'), 'text/csv;charset=utf-8');
}
function exportAllCsv() {
  const lines = [['trainee', 'code', 'date', 'status', 'score_pct', 'classification'].join(',')];
  DB.attempts.forEach(a => lines.push([a.traineeName, a.traineeCode, a.date, a.status, a.score ? a.score.pct : '', a.score ? a.score.classification : ''].map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')));
  download('all-attempts-' + todayStr() + '.csv', '﻿' + lines.join('\n'), 'text/csv;charset=utf-8');
}
function printReport(att) {
  const secs = sectionStats(att), cats = categoryStats(att);
  const w = window.open('', '_blank', 'width=900,height=700');
  w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>تقرير التقييم — ${esc(att.traineeName)}</title>
  <style>body{font-family:Tahoma,Arial,sans-serif;color:#0B1F3A;padding:30px;line-height:1.8}h1{color:#0B1F3A}h2{border-bottom:2px solid #C9A227;padding-bottom:4px}
  table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:8px;text-align:right}th{background:#0B1F3A;color:#fff}
  .logo{height:90px}.bar{height:14px;background:#eee}.bar>div{height:100%;background:#C9A227}</style></head><body>
  <img class="logo" src="assets/ta-logo.png" alt="شعار طيف الألماس التجارية TA">
  <h1>تقرير التقييم الذكي لمندوبي المبيعات</h1>
  <p><strong>شركة طيف الألماس التجارية</strong> — TA Intelligent Sales Assessment</p>
  <p>المتدرب: <strong>${esc(att.traineeName)}</strong> (${esc(att.traineeCode)}) — التاريخ: ${esc(att.date)} — الحالة: ${esc(att.status)}</p>
  <p>الدرجة: <strong>${att.score.pct}% (${att.score.total}/100)</strong> — التصنيف: <strong>${esc(att.score.classification)}</strong></p>
  <h2>الدرجات لكل قسم</h2>
  ${secs.map(s => `<p>${esc(s.name)}: ${s.got}/${s.max} (${Math.round(s.got / s.max * 100)}%)</p><div class="bar"><div style="width:${Math.round(s.got / s.max * 100)}%"></div></div>`).join('')}
  <h2>الدرجات لكل مهارة</h2>
  ${cats.map(s => `<p>${esc(s.name)}: ${s.got}/${s.max} (${Math.round(s.got / s.max * 100)}%)</p>`).join('')}
  <h2>خطة إعادة التدريب</h2><ul>${retrainingPlan(att).map(p => `<li>${esc(p)}</li>`).join('')}</ul>
  <h2>تفاصيل الإجابات</h2>
  <table><thead><tr><th>#</th><th>السؤال</th><th>إجابة المتدرب</th><th>الإجابة النموذجية</th><th>الدرجة</th><th>التفسير</th></tr></thead><tbody>
  ${att.questions.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(q.prompt)}</td><td>${esc(answerSummary(q, att.answers[q.id]))}</td><td>${esc(modelAnswer(q))}</td><td>${att.score.perQ[i].score}/${q.points}</td><td>${esc(att.score.perQ[i].explanation)}</td></tr>`).join('')}
  </tbody></table>
  <p style="margin-top:20px;color:#667085;font-size:.85rem">أُعد هذا التقرير من لوحة مدير المنصة — البيانات محفوظة محليًا. قاعدة التسعير: لا سعر لعميل قبل المطلوب والعرض الرسمي والمستندات.</p>
  </body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 600);
}

/* ---------- init ---------- */
// Soft loading state while the question bank loads (static skeleton blocks,
// one 200ms fade-in — no spinner loop, no motion that could delay anything).
const _appEl = document.getElementById('app');
if (_appEl) _appEl.innerHTML = `<section class="card skel-wrap" aria-busy="true">
  <div class="skeleton skeleton-title"></div>
  <div class="skeleton skeleton-bar" style="width:82%"></div>
  <div class="skeleton skeleton-bar" style="width:64%"></div>
  <div class="skeleton skeleton-bar" style="width:74%"></div>
  <div class="skeleton skeleton-btn"></div>
  <p class="muted small">جارٍ تحميل بنك الأسئلة…</p></section>`;
loadData().then(() => { route(); }).catch(e => { console.error(e); route(); });
