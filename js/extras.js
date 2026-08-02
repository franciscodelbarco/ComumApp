'use strict';
/* extras.js — surplus distribution (art. 5.4-5.7, 9.4-9.5 hook). Mirrors motor/extras.py. */

// A verified fact: "did one of the pre-listed contributions happen?" — the work is countable;
// how long it took is irrelevant (productivity is rewarded, never judged).
// `house` (v5.2, 5.4): WHERE the work was done. Since one can belong to several houses, the
// share has to know which one it came from, or it goes back to being paid by all of them.
// With a single house it is derived — that is the mono-house world, and there is no ambiguity
// to settle. With several, saying it is required: guessing would be the engine inventing a
// fact, and a share's origin is exactly the kind of fact 16.2 puts on the record instead of
// presuming.
function registerWork(state, personId, type, house){
  if(!(type in state.config.WORKS)) throw new RejectedAction('work is not in the table fixed in advance');
  const p = state.people[personId];
  const mine = directHousesOf(state, personId);
  if(house == null){
    if(mine.length > 1) throw new RejectedAction('belongs to several houses — say which one the work was done in (5.4)');
    house = mine.length ? mine[0] : null;
  } else if(mine.indexOf(house) < 0) throw new RejectedAction('not a direct member of that house');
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
  if(house != null) p.sharesByHouse[house] = (p.sharesByHouse[house] || 0) + state.config.WORKS[type];
  p.hasContributed = true;
  recordEvent(state, 'work_done', { person: personId, work: type, shares: state.config.WORKS[type], house: house || '' });
}

// What this person added since the last distribution — in this house, if there is one (5.4),
// or in total, in the mono-house world where there is only one pool.
function periodDelta(state, p, name){
  if(name == null) return p.shares - p.sharesAtLastDistribution;
  return sharesInHouse(state, p, name) - (p.lastDistSharesByHouse[name] || 0);
}

/* Splits `pool` (from `account`) by the shares-DELTA of `members` EARNED IN THIS HOUSE. Does
   not close the period — the caller does that, house by house, once every house has split.

   Until v5.2 the delta was a single number with no origin, so it went whole into every pool
   the person belonged to: 10 shares earned 150 in one house and 300 in two. Reading the delta
   per house is what makes the same work paid once — and what makes it pointless to join a
   rich house you never worked in. */
function splitPool(state, account, pool, members, name){
  const total = members.reduce((s, p) => s + periodDelta(state, p, name), 0);
  if(total <= 0) return false;
  // What the commons has paid, and over how many shares — this is where a share's value comes
  // from (currency.js:shareValue), the ruler that converts contribution into capacity.
  state.surplusDistributed += pool; state.sharesPaid += total;
  members.forEach(p => {
    const delta = periodDelta(state, p, name);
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
// its own effective members — a person receives from every house they belong to, but only for
// what they ADDED THERE (5.4). A world with no house running its own economy (pre-multi-biome)
// falls back to splitting one shared pool.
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
  // The stock stays; the delta closes the period (once). It closes in EVERY house, not only
  // the ones that paid: a house with no revenue this period does not bank an unsettled delta
  // for the next one — that would be paying twice for the same work, just delayed.
  Object.values(state.people).forEach(p => {
    p.sharesAtLastDistribution = p.shares;
    Object.keys(state.biomes).forEach(name => { p.lastDistSharesByHouse[name] = sharesInHouse(state, p, name); });
  });
  Object.keys(state.sanctions).forEach(personId => { if(state.people[personId]) serveSanction(state, personId); }); // distribution is when a sanction gets served
}
