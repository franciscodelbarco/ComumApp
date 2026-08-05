'use strict';
/* state.js — engine state + public event log. Mirrors simulacao/motor/estado.py.
   "The count is public: anyone can check it" — every mutation goes through recordEvent(). */

function createState(config){
  return {
    config: Object.assign({}, config),
    tick: 0, clock: 0,
    people: {},                        // id -> Person
    accounts: {[COMMONS_ACCOUNT]:0, [BRIDGE_ACCOUNT]:0, [UNCOLLECTIBLE_ACCOUNT]:0},
    offers: [],                        // {supplier, need, price}
    log: [],                           // structured event log (public, auditable)
    inflows: {},                       // account -> [(tick,amount,kind)]
    surplusDistributed: 0, sharesPaid: 0,
    activeNeeds: ['water_food', 'shelter'],
    urgencies: [],                     // [(personId, need)]
    unsuppliedSince: {}, unservedSince: {},   // need -> tick ; "personId|need" -> tick
    commonsSpendThisMonth: 0, monthlySpendHistory: [], reinforcedUntil: 0,
    genesisDone: false,
    domains: {}, matters: {},
    biomes: {}, collaborations: {},
    amendments: {}, registeredDebts: {}, faults: {}, sanctions: {},
  };
}

function createPerson(id){
  return {
    id, shares: 0, sharesAtLastDistribution: 0, hasContributed: false,
    // 9.6 (v5.2) — the same contribution history, split by the HOUSE each share was earned
    // in. `shares` stays the lifetime total (the share-value ruler, the trust threshold and
    // leaving the commons all read the total); these two say how much of it was born where,
    // which is what lets a person belong to several houses without the same work being paid
    // by all of them.
    sharesByHouse: {}, lastDistSharesByHouse: {},
    workDoneToday: 0, workDay: -1,
    selfCoveredNeeds: new Set(), commonsServedNeeds: new Set(),
    // 4.1/4.4/4.5 — how this person counts toward amendments: 'full' | 'impeded' | 'out'
    // 'full' counts for both the threshold and the deadline; 'impeded' counts for the
    // threshold but not the deadline (nobody waits on someone who can't respond, but
    // marking them impeded never lowers the bar); 'out' doesn't count at all (self-exclusion).
    // Any action by the person themself resets them to 'full' — reappearing is the rebuttal.
    countStatus: 'full',
    endRequestedAt: null, lastActedAt: 0,
  };
}

function recordEvent(state, type, data){ state.log.push(Object.assign({ tick: state.tick, type }, data || {})); }
function balanceOf(state, accountId){ return state.accounts[accountId] || 0; }
function totalOfAccounts(state){ return Object.values(state.accounts).reduce((a, b) => a + b, 0); }
function recordInflow(state, accountId, amount, kind){
  if(state.people[accountId]) (state.inflows[accountId] = state.inflows[accountId] || []).push([state.tick, amount, kind]);
}

// Reappearance is the rebuttal: any action by the person resets them into the count (4.6 pattern).
function didAct(state, personId){
  const p = state.people[personId]; if(!p) return;
  p.lastActedAt = state.tick;
  if(p.endRequestedAt != null){ p.endRequestedAt = null; recordEvent(state, 'end_of_membership_denied', { person: personId }); }
  if(p.countStatus !== 'full'){ const was = p.countStatus; p.countStatus = 'full'; recordEvent(state, 'reappeared', { person: personId, was }); }
}

function isOutByEndOfMembership(state, personId, deadline){
  const p = state.people[personId];
  if(!p || p.endRequestedAt == null) return false;
  if(deadline == null) deadline = state.config.MEMBERSHIP_SILENCE_DAYS;
  return (state.tick - p.endRequestedAt) >= deadline;
}
function countsForThreshold(state, personId){
  if(!state.people[personId] || isOutByEndOfMembership(state, personId)) return false;
  return ['full', 'impeded'].includes(state.people[personId].countStatus);
}
function countsForDeadline(state, personId){
  if(!state.people[personId] || isOutByEndOfMembership(state, personId)) return false;
  return state.people[personId].countStatus === 'full';
}

function cheapestOfferFor(state, need){
  const candidates = state.offers.filter(o => o.need === need);
  if(!candidates.length) return null;
  return candidates.reduce((best, o) => o.price < best.price ? o : best);
}
function largestSupplierShare(state, need){
  const suppliers = state.offers.filter(o => o.need === need).map(o => o.supplier);
  if(!suppliers.length) return 1;
  const count = {}; suppliers.forEach(s => count[s] = (count[s] || 0) + 1);
  return Math.max(...Object.values(count)) / suppliers.length;
}

// 7.7: urgent items first, then every active need still unmet, ordered by 7.1's priority
// (with urgent declarations breaking ties within the same level — never jumping ahead of a
// more essential need belonging to someone else).
function unmetNeeds(state){
  const pending = state.urgencies.slice();
  const urgentSet = new Set(state.urgencies.map(u => u.join('|')));
  state.activeNeeds.forEach(need => {
    Object.values(state.people).forEach(p => {
      if(!p.selfCoveredNeeds.has(need) && !p.commonsServedNeeds.has(need)){
        const pair = [p.id, need];
        if(!pending.some(x => x[0] === pair[0] && x[1] === pair[1])) pending.push(pair);
      }
    });
  });
  const order = state.config.NEEDS_ORDER;
  // 03/08 (7.7): within a level, after urgency, whoever has waited longest is served first.
  // The tie-break used to fall through to people insertion order — arbitrary, and permanent
  // once a served need stays served. Mirrors motor/estado.py:chao_em_falta; `unservedSince`
  // was already recorded here and simply never used for ordering.
  const waited = pair => {
    const since = state.unservedSince[pair[0] + '|' + pair[1]];
    return since === undefined ? state.tick : since;
  };
  return pending.slice().sort((a, b) => {
    const na = order.indexOf(a[1]) < 0 ? order.length : order.indexOf(a[1]);
    const nb = order.indexOf(b[1]) < 0 ? order.length : order.indexOf(b[1]);
    if(na !== nb) return na - nb;
    const ua = urgentSet.has(a.join('|')) ? 0 : 1, ub = urgentSet.has(b.join('|')) ? 0 : 1;
    if(ua !== ub) return ua - ub;
    return waited(a) - waited(b);
  });
}
