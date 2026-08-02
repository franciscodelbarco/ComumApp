'use strict';
/* biomes.js — nested groups and collaborations (art. 11). Mirrors simulacao/motor/biomas.py.
   - A biome can nest other biomes without limit; a sub-biome's members are the parent's too.
   - "The house belongs to the house": a domain belongs to one biome; outsiders don't decide it.
   - A collaboration is a matter shared by two or more biomes. Joining is each biome's OWN
     internal decision (needs its own approved matter) — no biome is dragged in by another's deal.
   - Double majority for everything (11.1): a joint decision needs the majority of all affected
     AND the majority within EACH participating biome — this is what stops the giant swallowing
     the small one. Free exit (11.3): any biome leaves whenever it wants, taking its share —
     nobody can be held hostage by a veto. */

function createBiome(state, name, parent, entryCondition){
  if(state.biomes[name]) throw new RejectedAction('biome already exists');
  if(parent && !state.biomes[parent]) throw new RejectedAction('parent biome does not exist');
  advanceClock(state);
  // 16.2 — the observable fact that defines who belongs here. Not an opinion about the
  // person and not an invitation: whoever meets it enters by their own act, and the
  // declaration goes on the public record (lying is a fault, like any other invented fact).
  state.biomes[name] = { name, members: new Set(), subBiomes: [], parent: parent || '',
                         collectiveRevenue: null, entryCondition: entryCondition || '' };
  state.accounts[revenueAccountForBiome(name)] = state.accounts[revenueAccountForBiome(name)] || 0;
  if(parent) state.biomes[parent].subBiomes.push(name);
  recordEvent(state, 'biome_created', { biome: name, parent: parent || '', entryCondition: entryCondition || '' });
}
// 16.4 — the houses a person is a DIRECT member of; there may be several. Sorted, so the
// engine stays deterministic when something asks "and if there were only one?".
function directHousesOf(state, personId){
  return Object.keys(state.biomes).filter(name => state.biomes[name].members.has(personId)).sort();
}
/* 5.4 — how many of `p`'s shares were earned in this house, and in the houses it contains.
   The upward cascade is 4.5 ("where there are groups inside groups, the part each house sets
   aside joins a single fund"): nesting merges the economies, so work done in the lower house
   also counts in the upper house's pool. That is NOT the double payment v5.2 closed — that one
   was between sibling or unrelated houses, which share no economy at all, and where the same
   share was paid twice without anyone having decided to join them. Nesting takes the internal
   decision of both houses (11.6); being a sibling takes nothing. */
function sharesInHouse(state, p, house){
  let total = p.sharesByHouse[house] || 0;
  descendantsOf(state, house).forEach(sub => { total += p.sharesByHouse[sub] || 0; });
  return total;
}
/* 16.2 + 16.4 — entering is the PERSON'S OWN act, by meeting the entry condition, and one
   belongs to as many houses as one likes.
   Nobody enters by invitation or by vote (16.2: the condition is "an observable fact, never
   an opinion about the person"; 10.2: "nobody is excluded by a vote"). Nobody adds another
   person to a house: that would be asserting a fact about them — and it was the hole that
   let someone pack a house with allies.

   Why several houses are safe (v5.2). Banning them was tried first — one house at a time —
   because the same work was paid by every economy one belonged to: measured, 10 shares earned
   150 in one house and 300 in two. But the cause was not belonging to two houses: it was the
   share-delta being a single number with no origin, which went whole into every pool. Now each
   share counts in the house it was earned in (5.4, sharesByHouse) and the double payment
   disappears on its own — as does the other hole, joining a rich house you never worked in:
   the delta there is zero, so the slice is zero. Banning stopped being necessary, and working
   on different things with different people stopped forcing a choice. */
function joinBiome(state, personId, biome){
  const b = state.biomes[biome]; if(!b) throw new RejectedAction('biome does not exist');
  if(b.members.has(personId)) throw new RejectedAction('already a member of this biome');
  advanceClock(state); b.members.add(personId);
  recordEvent(state, 'joined_biome', { person: personId, biome, entryCondition: b.entryCondition });
}
/* 16.4 — leaving a house is free and needs nobody's authorization (0.2: a person "enters and
   leaves freely"; core property #5).
   There is NO settlement here, unlike leaving the commons (13.1) or detaching a house (11.7),
   and that is deliberate: shares are lifelong and follow the person. The ones earned in this
   house stay marked with it — leaving does not erase the history, and coming back does not
   duplicate it. Paying a pro-rata share of the house's pool on the way out would create the
   opposite incentive: join a house the day before distribution, leave with the slice, repeat. */
function leaveBiome(state, personId, biome){
  const b = state.biomes[biome]; if(!b) throw new RejectedAction('biome does not exist');
  if(!b.members.has(personId)) throw new RejectedAction('not a direct member of this house');
  advanceClock(state); b.members.delete(personId);
  recordEvent(state, 'left_biome', { person: personId, biome });
}
function effectiveMembers(state, biome){
  const b = state.biomes[biome]; if(!b) return new Set();
  const out = new Set(b.members);
  b.subBiomes.forEach(sub => { effectiveMembers(state, sub).forEach(p => out.add(p)); });
  return out;
}
function biomeOf(state, personId){
  const direct = Object.keys(state.biomes).filter(name => state.biomes[name].members.has(personId));
  if(!direct.length) return null;
  for(const name of direct){
    const ownOnly = new Set([...effectiveMembers(state, name)].filter(p => !state.biomes[name].members.has(p)));
    if(!ownOnly.has(personId)) return name;
  }
  return direct[0];
}
function removeFromBiomes(state, personId){ Object.values(state.biomes).forEach(b => b.members.delete(personId)); }

/* --- nesting (art. 11.5-11.7, new in v5.1) ---
   The text assumed houses inside houses (0.2, 1.6, 4.5) without ever saying how one gets
   in or out — and both engines could only nest at birth. Nesting isn't tidying: the lower
   house's people start counting in the upper house's electorate (1.6) and the economies
   merge (4.5). It is STRONGER than a collaboration, so it can't be cheaper: 11.6 requires
   the internal decision of BOTH houses, the same way 11.2 does for the weaker relation.
   Leaving is free (11.7), otherwise nesting would be a roach motel. */

function descendantsOf(state, biome){
  const out = new Set();
  const b = state.biomes[biome];
  if(!b) return out;
  b.subBiomes.forEach(sub => { out.add(sub); descendantsOf(state, sub).forEach(x => out.add(x)); });
  return out;
}
// An internal decision: a matter of THIS biome, closed and approved (the 11.2 pattern).
function authorizedByBiome(state, biome, matterId){
  if(!matterId) return false;
  const m = state.matters[matterId];
  if(!m || m.open || m.result !== 'approved') return false;
  const d = state.domains[m.domain];
  return !!d && d.biome === biome;
}
// 11.6 — an existing house comes to sit inside another. If the upper house is empty there
// is nobody who could be dragged, so the entering house's decision alone is enough — that
// is the case of creating a new house purely to group existing ones ("upward").
function nestBiome(state, childName, parentName, authorizations){
  if(!state.biomes[childName] || !state.biomes[parentName]) throw new RejectedAction('biome does not exist');
  if(childName === parentName) throw new RejectedAction('a house cannot nest inside itself');
  const child = state.biomes[childName];
  if(child.parent) throw new RejectedAction('already inside another house — leave it first (11.7)');
  if(descendantsOf(state, childName).has(parentName)) throw new RejectedAction('cycle: the upper house is already inside the lower one');
  authorizations = authorizations || {};
  if(!authorizedByBiome(state, childName, authorizations.child)) throw new RejectedAction('missing the internal decision of the house that enters (11.6)');
  if(effectiveMembers(state, parentName).size && !authorizedByBiome(state, parentName, authorizations.parent))
    throw new RejectedAction('missing the internal decision of the house that receives (11.6)');
  advanceClock(state);
  child.parent = parentName;
  state.biomes[parentName].subBiomes.push(childName);
  recordEvent(state, 'biome_nested', { child: childName, parent: parentName,
    childAuthorization: authorizations.child || '', parentAuthorization: authorizations.parent || '' });
}
// 11.7 — leaving is free and unilateral, taking the share of what was built together
// (same formula as leaving a collaboration). Nobody authorises it: a house that cannot
// leave is captured, which is what 13.4 refuses for people and 11.3 for collaborations.
function detachBiome(state, childName){
  const child = state.biomes[childName];
  if(!child) throw new RejectedAction('biome does not exist');
  if(!child.parent) throw new RejectedAction('not inside any house');
  const parentName = child.parent;
  const parentAccount = revenueAccountForBiome(parentName);
  const estate = balanceOf(state, parentAccount);
  const mine = effectiveMembers(state, childName);
  const all = effectiveMembers(state, parentName);
  const total = [...all].reduce((s, p) => s + (state.people[p] ? state.people[p].shares : 0), 0);
  const mineTotal = [...mine].reduce((s, p) => s + (state.people[p] ? state.people[p].shares : 0), 0);
  let taken = 0;
  advanceClock(state);
  if(estate > 0 && total > 0 && mineTotal > 0){
    taken = estate * mineTotal / total;
    [...mine].sort().forEach(p => {
      if(state.people[p] && state.people[p].shares > 0){
        const share = taken * state.people[p].shares / mineTotal;
        touchAccount(state, p);
        state.accounts[parentAccount] -= share; state.accounts[p] += share;
        recordInflow(state, p, share, 'sale');
      }
    });
  }
  const siblings = state.biomes[parentName].subBiomes;
  siblings.splice(siblings.indexOf(childName), 1);
  child.parent = '';
  recordEvent(state, 'biome_detached', { child: childName, parent: parentName, taken });
  return taken;
}

function createCollaboration(state, name, invited){
  if(state.collaborations[name]) throw new RejectedAction('collaboration already exists');
  if(invited.length < 2) throw new RejectedAction('a collaboration needs at least two biomes');
  invited.forEach(bn => { if(!state.biomes[bn]) throw new RejectedAction('biome does not exist: ' + bn); });
  const domain = 'collab:' + name;
  state.collaborations[name] = { name, biomes: [], invited: invited.slice(), domain };
  state.accounts[collabAccountFor(name)] = state.accounts[collabAccountFor(name)] || 0;
  createDomain(state, domain, '', name);
  recordEvent(state, 'collaboration_created', { collaboration: name, invited });
}
function joinCollaboration(state, biome, name, authorizationId){
  const c = state.collaborations[name]; if(!c) throw new RejectedAction('collaboration does not exist');
  if(!c.invited.includes(biome)) throw new RejectedAction('biome not invited');
  if(c.biomes.includes(biome)) throw new RejectedAction('already joined');
  const a = state.matters[authorizationId];
  const d = a ? state.domains[a.domain] : null;
  if(!(a && !a.open && a.result === 'approved' && d && d.biome === biome)) throw new RejectedAction("joining needs the biome's own approved internal matter");
  advanceClock(state); c.biomes.push(biome);
  recordEvent(state, 'joined_collaboration', { collaboration: name, biome, authorization: authorizationId });
}
function contributeToCollaboration(state, personId, name, amount){
  const c = state.collaborations[name]; if(!c) throw new RejectedAction('collaboration does not exist');
  if(amount <= 0) throw new RejectedAction('amount must be positive');
  advanceClock(state); touchAccount(state, personId);
  state.accounts[personId] -= amount; state.accounts[collabAccountFor(name)] = (state.accounts[collabAccountFor(name)] || 0) + amount;
  recordEvent(state, 'contributed_to_collaboration', { collaboration: name, person: personId, amount });
}
// 11.3: leaves whenever it wants, taking its share of the joint commons — pro rata across the
// shares of its own members, distributed to them. The veto loses its power to take hostages.
function leaveCollaboration(state, biome, name){
  const c = state.collaborations[name];
  if(!c || !c.biomes.includes(biome)) throw new RejectedAction('this biome is not in the collaboration');
  const account = collabAccountFor(name), estate = balanceOf(state, account);
  const mine = effectiveMembers(state, biome);
  const participants = new Set();
  c.biomes.forEach(bn => effectiveMembers(state, bn).forEach(p => participants.add(p)));
  const total = [...participants].reduce((s, p) => s + (state.people[p] ? state.people[p].shares : 0), 0);
  const mineTotal = [...mine].reduce((s, p) => s + (state.people[p] ? state.people[p].shares : 0), 0);
  let taken = 0;
  advanceClock(state);
  if(estate > 0 && total > 0 && mineTotal > 0){
    taken = estate * mineTotal / total;
    [...mine].sort().forEach(p => {
      if(state.people[p] && state.people[p].shares > 0){
        const share = taken * state.people[p].shares / mineTotal;
        touchAccount(state, p); state.accounts[account] -= share; state.accounts[p] += share;
        recordInflow(state, p, share, 'sale'); // returning one's own estate, not a commons surplus
      }
    });
  }
  c.biomes = c.biomes.filter(b => b !== biome);
  const d = state.domains[c.domain];
  if(d) mine.forEach(p => { delete d.declarations[p]; delete d.domainDelegates[p]; });
  recordEvent(state, 'left_collaboration', { collaboration: name, biome, taken });
  return taken;
}
