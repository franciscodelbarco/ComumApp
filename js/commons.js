'use strict';
/* commons.js — the guaranteed minimum, the tap, the supply premium, the reserve.
   Mirrors simulacao/motor/chao.py (art. 3, 4, 5.2-5.3). */

function economicBiomes(state){
  const populated = Object.keys(state.biomes).filter(name => state.biomes[name].members.size);
  return populated.length >= 2 ? populated : [];
}

function dailyCommonsCost(state){
  let total = 0;
  unmetNeeds(state).forEach(([, need]) => { const o = cheapestOfferFor(state, need); if(o) total += o.price; });
  return total;
}
// THE FORMULA — the un-amendable fixed point (closes exploit #2): rate = need/base + margin.
// Only the OUTPUT (the rate) floats; the function itself is never amended.
function tapRate(state){
  const need = dailyCommonsCost(state), base = state.config.PERIOD_REVENUE || 200;
  if(base <= 0) return need > 0 ? 1 : 0;
  return need / base + state.config.TAP_MARGIN;
}
function collectiveRevenueInflow(state, periodAmount){
  const econ = economicBiomes(state);
  const v = periodAmount != null ? periodAmount : (state.config.PERIOD_REVENUE || 200);
  if(!econ.length){
    if(v > 0){ state.accounts[COMMONS_ACCOUNT] += v; state.accounts[BRIDGE_ACCOUNT] -= v; recordEvent(state, 'collective_revenue', { amount: v }); }
    return;
  }
  const rate = tapRate(state);
  econ.forEach(name => {
    const b = state.biomes[name];
    const amount = b.collectiveRevenue != null ? b.collectiveRevenue : v;
    if(amount <= 0) return;
    const commonsShare = Math.min(amount, rate * amount);
    state.accounts[BRIDGE_ACCOUNT] -= amount;
    state.accounts[COMMONS_ACCOUNT] += commonsShare;
    state.accounts[revenueAccountForBiome(name)] = (state.accounts[revenueAccountForBiome(name)] || 0) + (amount - commonsShare);
    recordEvent(state, 'collective_revenue', { biome: name, amount, commonsShare });
  });
}

// App-only UX choice (off by default in the test engine, see config.js note): needs renew so
// catastrophe/the supply premium stay demonstrable in a short session.
function renewNeeds(state){
  const period = state.config.NEED_RENEWAL_DAYS || 0;
  if(period <= 0 || state.tick % period) return;
  Object.values(state.people).forEach(p => { if(p.commonsServedNeeds.size) p.commonsServedNeeds.clear(); });
  recordEvent(state, 'needs_renewed', { tick: state.tick });
}

// 3.8: the commons never forces anyone to supply — instead, the price it accepts rises while
// nobody does, until supplying becomes attractive on its own. Resets to 1x once served again.
function supplyPremiumFor(state, need){
  const since = state.unsuppliedSince[need];
  if(since == null) return 1;
  const steps = Math.floor((state.tick - since) / state.config.SUPPLY_PREMIUM_CADENCE_DAYS);
  return Math.min(state.config.SUPPLY_PREMIUM_MAX, 1 + state.config.SUPPLY_PREMIUM_STEP * steps);
}

// Financed by the tap. Serves urgencies first (humanitarian clause), then active needs in
// priority order. Under scarcity (the base doesn't cover it all) it recedes BY ORDER, least to
// most essential — a derived retreat from the fact, never a silent failure or an emergency vote.
function serveCommons(state){
  unmetNeeds(state).forEach(([personId, need]) => {
    const offer = cheapestOfferFor(state, need);
    const key = personId + '|' + need;
    if(!offer){
      if(!(need in state.unsuppliedSince)) state.unsuppliedSince[need] = state.tick;
      // 3.11: the fact of supply failure is what catastrophe derives from — recorded per person/need
      if(!(key in state.unservedSince)) state.unservedSince[key] = state.tick;
      recordEvent(state, 'commons_unsupplied', { person: personId, need, premium: supplyPremiumFor(state, need) });
      return;
    }
    const price = offer.price * supplyPremiumFor(state, need);
    if(balanceOf(state, COMMONS_ACCOUNT) < price){
      if(!(key in state.unservedSince)) state.unservedSince[key] = state.tick;
      recordEvent(state, 'commons_receded', { person: personId, need });
      state.reinforcedUntil = state.tick + state.config.REINFORCED_MODE_DAYS;
      return;
    }
    delete state.unsuppliedSince[need]; delete state.unservedSince[key];
    advanceClock(state); touchAccount(state, offer.supplier);
    state.accounts[COMMONS_ACCOUNT] -= price; state.accounts[offer.supplier] = (state.accounts[offer.supplier] || 0) + price;
    recordInflow(state, offer.supplier, price, 'commons');
    // 26/07: serving the minimum is countable work — gives capacity to whoever supplies the
    // essentials, now that credit reads contribution rather than flow.
    // 5.4 — the work has to know where it was born, and nobody can declare it here: the
    // engine records it on its own. It lands in the supplier's LEAF house, the same one the
    // credit median was already read from. KNOWN LIMIT: with a supplier in two unrelated
    // houses the choice is deterministic but arbitrary — serving the minimum is work for the
    // global fund (4.5), not for one house.
    if('commons_service' in state.config.WORKS) registerWork(state, offer.supplier, 'commons_service', biomeOf(state, offer.supplier));
    state.commonsSpendThisMonth += price;
    const p = state.people[personId];
    p.commonsServedNeeds.add(need);
    state.urgencies = state.urgencies.filter(u => !(u[0] === personId && u[1] === need));
    recordEvent(state, 'commons_served', { person: personId, need, supplier: offer.supplier, price: offer.price });
  });
}

function commonsOk(state){
  return !unmetNeeds(state).some(([, need]) => { const o = cheapestOfferFor(state, need); return o && balanceOf(state, COMMONS_ACCOUNT) >= o.price; });
}

// 5.2/5.3 — composite reserve (per active need: daily cost x 30d x (1 + biggest supplier's
// share)) and the reinforced mode that widens it after a real incident.
function compositeReserve(state){
  let total = 0;
  state.activeNeeds.forEach(need => {
    const unmet = unmetNeeds(state).filter(([, n]) => n === need);
    if(!unmet.length) return;
    const o = cheapestOfferFor(state, need);
    if(o) total += o.price * state.config.RESERVE_BASE_DAYS * (1 + largestSupplierShare(state, need));
  });
  return total;
}
function rollingPercentile(state){
  const cutoff = state.tick - state.config.PERCENTILE_WINDOW_DAYS;
  const values = state.monthlySpendHistory.filter(([t]) => t > cutoff).map(([, g]) => g);
  return values.length ? Math.max(...values) : 0;
}
function currentReserve(state){
  const composite = compositeReserve(state);
  if(state.tick < state.reinforcedUntil) return Math.max(composite, rollingPercentile(state) * state.config.PERCENTILE_MARGIN);
  return composite;
}
function closeCommonsMonth(state){
  state.monthlySpendHistory.push([state.tick, state.commonsSpendThisMonth]);
  const reserve = currentReserve(state);
  if(reserve > 0 && state.commonsSpendThisMonth >= reserve * state.config.RESERVE_ALERT_TRIGGER){
    state.reinforcedUntil = state.tick + state.config.REINFORCED_MODE_DAYS;
    recordEvent(state, 'reserve_reinforced', { until: state.reinforcedUntil });
  }
  state.commonsSpendThisMonth = 0;
}
// 3.5/4.4: the next target need activates once there is an internal offer AND revenue covers
// the projected cost of serving everyone currently missing it — a fact of the record, never a promise.
function phaseInNeeds(state){
  for(const need of state.config.NEEDS_ORDER){
    if(state.activeNeeds.includes(need)) continue;
    const offer = cheapestOfferFor(state, need);
    if(!offer) break;
    const unmetCount = Object.values(state.people).filter(p => !p.selfCoveredNeeds.has(need) && !p.commonsServedNeeds.has(need)).length;
    const projectedCost = offer.price * unmetCount;
    if(balanceOf(state, COMMONS_ACCOUNT) >= projectedCost + currentReserve(state)){
      state.activeNeeds.push(need);
      recordEvent(state, 'need_activated', { need });
    }
    break; // at most one activation per period, in target order
  }
}
