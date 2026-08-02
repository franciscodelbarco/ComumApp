'use strict';
/* actions.js — the single action surface + tick(). Mirrors simulacao/motor/acoes.py.
   Everything validates against the Constitution and logs to the public record; illegal actions
   raise RejectedAction (attempting is allowed). */

// 7.1/7.2: one-off founding endowment via the bridge. The bridge absorbs the counter-value — the
// clearing house still sums to zero.
function genesis(state, endowment){
  if(state.genesisDone) throw new RejectedAction('genesis has already happened');
  const amount = endowment != null ? endowment : state.config.GENESIS_ENDOWMENT;
  if(amount <= 0) throw new RejectedAction('endowment must be positive');
  state.accounts[BRIDGE_ACCOUNT] -= amount; state.accounts[COMMONS_ACCOUNT] += amount; state.genesisDone = true;
  recordEvent(state, 'genesis', { endowment: amount });
  createNeedDomains(state); // 3.7: they exist from day one
}
function enter(state, personId, biome){
  if(state.people[personId] || isCollectiveAccount(personId)) throw new RejectedAction('identity already exists or is reserved');
  if(!state.biomes[ROOT_BIOME]) createBiome(state, ROOT_BIOME);
  const destination = biome || ROOT_BIOME;
  if(!state.biomes[destination]) throw new RejectedAction('biome does not exist');
  state.people[personId] = createPerson(personId);
  // 13.1/S3-Q1: whoever left owing carries the debt — returning is reassuming it
  const debt = state.registeredDebts[personId] || 0; delete state.registeredDebts[personId];
  state.accounts[personId] = -debt;
  if(debt){ state.accounts[UNCOLLECTIBLE_ACCOUNT] += debt; recordEvent(state, 'debt_reassumed', { person: personId, amount: debt }); }
  state.lastTouch[personId] = state.clock;
  recordEvent(state, 'entered', { person: personId });
  joinBiome(state, personId, destination);
  createNeedDomains(state); // idempotent: exist as soon as there is a house
}
function declareCoverage(state, personId, need, covered){
  const p = state.people[personId];
  if(covered) p.selfCoveredNeeds.add(need);
  else { p.selfCoveredNeeds.delete(need); p.commonsServedNeeds.delete(need); }
  recordEvent(state, 'coverage_declared', { person: personId, need, covered });
}
// 3.4: ANY of the seven can be urgent, not just health — acute hunger is no less urgent than an
// illness. It still applies even if the item isn't active yet, but it only jumps the queue
// WITHIN its own level — never ahead of someone else's more essential need.
function declareUrgency(state, personId, need){
  if(!state.people[personId]) throw new RejectedAction('person does not exist');
  if(!state.config.NEEDS_ORDER.includes(need)) throw new RejectedAction('need is not on the minimum target list');
  didAct(state, personId);
  const pair = [personId, need];
  if(!state.urgencies.some(u => u[0] === personId && u[1] === need)) state.urgencies.push(pair);
  recordEvent(state, 'urgency_declared', { person: personId, need });
}

// -- counting for amendments (8.5-8.7, 9.7 equivalent): who counts, and for what --

function excludeSelfFromCount(state, personId, out){
  if(!state.people[personId]) throw new RejectedAction('person does not exist');
  state.people[personId].countStatus = out ? 'out' : 'full';
  recordEvent(state, 'self_exclusion', { person: personId, out: !!out });
}
// Anyone can record that someone else is temporarily impeded (coma, isolation, catastrophe).
// It does NOT lower the threshold — the impeded person still counts toward it; it only stops the
// group waiting on them for the deadline. The person rebuts it by reappearing (didAct resets
// them). A false record is an act that affects others — the gravest fault (9.1).
function registerImpediment(state, who, target, reason){
  if(!state.people[who] || !state.people[target]) throw new RejectedAction('person does not exist');
  didAct(state, who);
  state.people[target].countStatus = 'impeded';
  recordEvent(state, 'impediment_registered', { person: target, by: who, reason });
}
// Membership ends when the entry condition stops being true — death is the extreme case.
// Anyone can record it publicly. But the record does NOT drop anyone from the denominator by
// itself (found, after measuring a 75% bloc removing whoever was missing and rewriting the core
// on the spot): it only takes effect after the person has been in verifiable silence for
// MEMBERSHIP_SILENCE_DAYS. The proof is the public record itself — nobody certifies it — and the
// person rebuts it simply by acting.
// Not a fault to be wrong: the system self-corrects when the person shows up. It IS a fault when
// whoever records it has, AT THAT MOMENT, a direct interest in the count — an open amendment
// they proposed or supported. This substitutes the impossible question ("was there bad faith?")
// with a fact anyone can check, the same way 9.3 already does for damages.
function registerEndOfMembership(state, who, target, reason){
  if(!state.people[who] || !state.people[target]) throw new RejectedAction('person does not exist');
  if(who === target) throw new RejectedAction('for yourself, that is self-exclusion');
  didAct(state, who);
  const interest = Object.values(state.amendments).filter(a => a.stage === 'open' && (a.proposer === who || a.votes[who] === true)).map(a => a.id);
  state.people[target].endRequestedAt = state.tick;
  recordEvent(state, 'end_of_membership_registered', { person: target, by: who, reason, withInterest: !!interest.length });
  if(interest.length) escalateFault(state, who, 'registered an end of membership with their own open amendment (' + interest.join(', ') + ')');
}
function offerNeed(state, personId, need, price){
  if(!state.config.NEEDS_ORDER.includes(need)) throw new RejectedAction('need is not on the minimum target list');
  if(price <= 0) throw new RejectedAction('price must be positive');
  if(!state.people[personId]) throw new RejectedAction('supplier is not a member');
  state.offers.push({ supplier: personId, need, price });
  didAct(state, personId);
  recordEvent(state, 'offer_made', { supplier: personId, need, price });
}
// Ceasing to supply (3.8: "nobody is obliged to supply anything"). Withdrawing stays free —
// forcing supply would be forced labour. But withdrawing WHILE a vote of one's own is under way
// in that place is a fault (26/07, same pattern as 9.10/10.7): measured — cutting supply shrank
// the electorate and passed what three in nine wouldn't have approved, at no cost to whoever cut
// it. Intent is never asked (14.2 closes that question) — a checkable coincidence in the public
// record is what catches the manoeuvre.
function withdrawOffer(state, personId, need){
  const before = state.offers.length;
  state.offers = state.offers.filter(o => !(o.supplier === personId && (need == null || o.need === need)));
  if(state.offers.length === before) throw new RejectedAction('there was no offer to withdraw');
  didAct(state, personId);
  const interest = Object.values(state.matters).filter(m => m.open && (m.proposer === personId || m.votes[personId] !== undefined)).map(m => m.id);
  recordEvent(state, 'offer_withdrawn', { supplier: personId, need: need || 'all', withInterest: !!interest.length });
  if(interest.length) escalateFault(state, personId, 'cut supply with their own matter open (' + interest.join(', ') + ')');
}
function work(state, personId, type, house){ registerWork(state, personId, type, house); didAct(state, personId); }
function trade(state, from, to, amount){ executeTrade(state, from, to, amount, true, true); didAct(state, from); didAct(state, to); }

// -- tick(): clock order --
// demurrage (on its cadence) -> fast tracks -> amendments -> (on the distribution cadence: close
// month / revenue in / phase needs in) -> renew needs -> serve the commons -> (on the
// distribution cadence: surplus + sanctions). The minimum always comes first.
function tick(state){
  state.tick += 1;
  if(state.tick % state.config.DEMURRAGE_CADENCE_DAYS === 0) applyDemurrage(state);
  processFastTracks(state);
  processAmendments(state);
  const onCadence = (state.tick % 30) === 0;
  if(onCadence){ closeCommonsMonth(state); collectiveRevenueInflow(state); phaseInNeeds(state); }
  renewNeeds(state);
  serveCommons(state);
  if(onCadence) distributeSurplus(state);
  recordEvent(state, 'tick', {});
}
