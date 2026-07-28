'use strict';
/* extras.js — surplus distribution (art. 5.4-5.7, 9.4-9.5 hook). Mirrors motor/extras.py. */

// A verified fact: "did one of the pre-listed contributions happen?" — the work is countable;
// how long it took is irrelevant (productivity is rewarded, never judged).
function registerWork(state, personId, type){
  if(!(type in state.config.WORKS)) throw new RejectedAction('work is not in the table fixed in advance');
  const p = state.people[personId];
  // App-only physics (27/07): producing costs time. Not a constitutional rule — it's the physics
  // the engine was missing: without it, declaring a thousand pieces of work in an instant was
  // possible and it distorted every measurement.
  const cap = state.config.WORK_PER_DAY_CAP;
  if(cap){
    if(p.workDay !== state.tick){ p.workDay = state.tick; p.workDoneToday = 0; }
    if(p.workDoneToday + state.config.WORKS[type] > cap) throw new RejectedAction('no time left today — the work carries over to tomorrow');
    p.workDoneToday += state.config.WORKS[type];
  }
  p.shares += state.config.WORKS[type];
  p.hasContributed = true;
  recordEvent(state, 'work_done', { person: personId, work: type, shares: state.config.WORKS[type] });
}

// Splits `pool` (from `account`) by the shares-DELTA of `members`. Does not close the period
// (sharesAtLastDistribution) — the caller does that once, so the delta holds across every house.
function splitPool(state, account, pool, members, name){
  const total = members.reduce((s, p) => s + (p.shares - p.sharesAtLastDistribution), 0);
  if(total <= 0) return false;
  // What the commons has paid, and over how many shares — this is where a share's value comes
  // from (currency.js:shareValue), the ruler that converts contribution into capacity.
  state.surplusDistributed += pool; state.sharesPaid += total;
  members.forEach(p => {
    const delta = p.shares - p.sharesAtLastDistribution;
    const share = pool * delta / total;
    if(share > 0 && !isSuspended(state, p.id)){
      touchAccount(state, p.id);
      state.accounts[account] -= share; state.accounts[p.id] = (state.accounts[p.id] || 0) + share;
      recordInflow(state, p.id, share, 'surplus');
    }
  });
  recordEvent(state, 'surplus_distributed', { pool, biome: name || '' });
  return true;
}

// Commons first (I2); keeps the current reserve aside (5.2-5.3); pays pro rata off the
// shares-delta and CONSUMES it. Per-biome economies: each house splits ITS OWN revenue among
// its own effective members — a person receives from every house they belong to. A world with
// no house running its own economy (pre-multi-biome) falls back to splitting one shared pool.
function distributeSurplus(state){
  if(!commonsOk(state)){ recordEvent(state, 'surplus_withheld', { reason: 'commons_unmet' }); return; }
  const econ = economicBiomes(state);
  if(!econ.length){
    const pool = balanceOf(state, COMMONS_ACCOUNT) - currentReserve(state);
    if(pool <= 0) return;
    advanceClock(state);
    splitPool(state, COMMONS_ACCOUNT, pool, Object.values(state.people));
  } else {
    const pools = econ.map(name => [name, balanceOf(state, revenueAccountForBiome(name))]).filter(([, p]) => p > 0);
    if(!pools.length) return;
    advanceClock(state);
    pools.forEach(([name, pool]) => {
      const members = [...effectiveMembers(state, name)].filter(pid => state.people[pid]).map(pid => state.people[pid]);
      splitPool(state, revenueAccountForBiome(name), pool, members, name);
    });
  }
  Object.values(state.people).forEach(p => { p.sharesAtLastDistribution = p.shares; }); // the stock stays; the delta closes the period (once)
  Object.keys(state.sanctions).forEach(personId => { if(state.people[personId]) serveSanction(state, personId); }); // distribution is when a sanction gets served
}
