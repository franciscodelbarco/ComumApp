'use strict';
/* catastrophe.js — catastrophe as a derived fact (art. 3.11, 2.6). Mirrors motor/catastrofe.py.
   Nobody declares it and nobody lifts it — it reads straight off the supply-failure record. */

function peopleInFailure(state, members){
  const limit = state.config.CATASTROPHE_DAYS, count = {};
  Object.entries(state.unservedSince).forEach(([key, since]) => {
    const [personId, need] = key.split('|');
    if(members.has(personId) && (state.tick - since) >= limit) count[need] = (count[need] || 0) + 1;
  });
  return count;
}

// A biome is in catastrophe if >= CATASTROPHE_FRACTION of its effective members are unserved on
// the SAME essential; it also propagates upward — two sibling biomes in catastrophe put the
// parent in catastrophe too, mirroring the same unlimited nesting used everywhere else.
function biomesInCatastrophe(state){
  const hit = new Set();
  Object.keys(state.biomes).forEach(name => {
    const members = effectiveMembers(state, name);
    if(!members.size) return;
    const needed = members.size * state.config.CATASTROPHE_FRACTION;
    const failures = peopleInFailure(state, members);
    if(Object.values(failures).some(n => n >= needed)) hit.add(name);
  });
  let changed = true;
  while(changed){
    changed = false;
    Object.entries(state.biomes).forEach(([name, b]) => {
      if(hit.has(name)) return;
      if(b.subBiomes.filter(s => hit.has(s)).length >= 2){ hit.add(name); changed = true; }
    });
  }
  return hit;
}
function isInCatastrophe(state, biome){ return !!biome && biomesInCatastrophe(state).has(biome); }

// Outside a catastrophe, the long deadline of 10.3 applies; inside one, the short deadline —
// the group stops waiting on someone who can no longer respond. Either way, the person undoes
// the record by reappearing (9.9/10.6).
function registrationDeadline(state, biome){
  return isInCatastrophe(state, biome) ? state.config.CATASTROPHE_SILENCE_DAYS : state.config.MEMBERSHIP_SILENCE_DAYS;
}
function countsInElectorate(state, personId, biome){ return !isOutByEndOfMembership(state, personId, registrationDeadline(state, biome)); }
