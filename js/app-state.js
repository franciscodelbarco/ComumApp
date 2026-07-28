'use strict';
/* app-state.js — app-level wrapper state, seeding, persistence, small display helpers.
   `S.engine` is the constitutional State (state.js); `S.people` holds display metadata
   (name/initials) that isn't part of the rules, just product data. */

function defaultAppState(){
  const engine = createState(CONFIG);
  const S = { me: 'u1', people: {}, log: [], posts: [], screen: 'me', current: null, currentMatter: null,
              draft: null, engine, matterTitles: {}, lang: 'pt', theme: 'light' };
  ['u1', 'an', 'ru', 'sa'].forEach((id, i) => {
    S.people[id] = { name: ['Tu', 'Ana', 'Rui', 'Sara'][i], initials: ['EU', 'AN', 'RU', 'SA'][i] };
  });
  enter(engine, 'u1'); if(!engine.genesisDone) genesis(engine);
  enter(engine, 'an'); enter(engine, 'ru'); enter(engine, 'sa');
  work(engine, 'an', 'concert'); work(engine, 'ru', 'meal_served');
  offerNeed(engine, 'sa', 'water_food', 4);
  offerNeed(engine, 'an', 'shelter', 6);
  declareAffected(engine, 'u1', 'water_food');
  pushLog(S, t('ev_seed'));
  return S;
}
function emptyAppState(){
  const engine = createState(CONFIG);
  const S = { me: 'u1', people: { u1: { name: 'Tu', initials: 'EU' } }, log: [], posts: [], screen: 'me',
              current: null, currentMatter: null, draft: null, engine, matterTitles: {}, lang: 'pt', theme: 'light' };
  enter(engine, 'u1'); genesis(engine);
  return S;
}

let S;
function saveState(){
  try {
    const dump = Object.assign({}, S, { engine: Object.assign({}, S.engine, {
      people: Object.fromEntries(Object.entries(S.engine.people).map(([k, p]) => [k, Object.assign({}, p, { selfCoveredNeeds: [...p.selfCoveredNeeds], commonsServedNeeds: [...p.commonsServedNeeds] })])),
      biomes: Object.fromEntries(Object.entries(S.engine.biomes).map(([k, b]) => [k, Object.assign({}, b, { members: [...b.members] })])),
    }) });
    localStorage.setItem('comumbu_v3_modular', JSON.stringify(dump));
  } catch(e){}
}
function loadState(){
  try {
    const raw = localStorage.getItem('comumbu_v3_modular'); if(!raw) return null;
    const loaded = JSON.parse(raw);
    if(!loaded.engine || !loaded.engine.people) return null; // foreign/older schema (e.g. the pre-modular single-file save) — start fresh instead of crashing
    Object.values(loaded.engine.people).forEach(p => { p.selfCoveredNeeds = new Set(p.selfCoveredNeeds); p.commonsServedNeeds = new Set(p.commonsServedNeeds); });
    Object.values(loaded.engine.biomes).forEach(b => { b.members = new Set(b.members); });
    if(!loaded.lang) loaded.lang = 'pt';
    if(!loaded.theme) loaded.theme = 'light';
    if(!loaded.matterTitles) loaded.matterTitles = {};
    return loaded;
  } catch(e){ return null; }
}
S = loadState() || defaultAppState();

function uid(prefix){ return prefix + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36); }
function escapeHtml(s){ return ('' + s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function pushLog(S, text){ S.log.unshift({ ts: Date.now(), text }); }
function relativeTime(ts){ const s = (Date.now() - ts) / 1000; if(s < 60) return 'now'; if(s < 3600) return Math.floor(s / 60) + 'm'; if(s < 86400) return Math.floor(s / 3600) + 'h'; return Math.floor(s / 86400) + 'd'; }
const personName = id => (S.people[id] || {}).name || id;
const personInitials = id => (S.people[id] || {}).initials || '?';
const person = id => S.engine.people[id];
const biome = id => S.engine.biomes[id];
const biomeName = b => b.name === ROOT_BIOME ? t('biome_root') : b.name;
const matterTitle = matterId => S.matterTitles[matterId] || matterId;

function pendingItems(){
  const out = [];
  Object.values(S.engine.matters).forEach(m => {
    if(!m.open) return;
    const declared = declarationsForMatter(S.engine, m);
    if(!(S.me in declared)) return;
    const acted = m.votes[S.me] != null || m.delegations[S.me];
    if(!acted) out.push({ kind: 'matter', m });
  });
  Object.values(S.engine.amendments).forEach(a => {
    if(a.stage !== 'open') return;
    if(!countsForThreshold(S.engine, S.me)) return;
    if(a.votes[S.me] != null) return;
    out.push({ kind: 'amendment', a });
  });
  return out;
}
