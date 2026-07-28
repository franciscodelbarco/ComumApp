'use strict';
/* domains.js — affectation by domain (art. 1, 2.3-2.4). Mirrors simulacao/motor/dominios.py.
   - Self-declaration on the clock, no gatekeepers.
   - CAUSAL ORDER: a declaration counts for matters opened AFTER it.
   - SLOW DOOR: a declaration made after a matter opens counts for it after 14 days (a genuine
     latecomer still gets in; an ambush does not).
   - ANTI-GERRYMANDERING: redesigning a domain (merge/split) never drops anyone already in —
     declarations migrate to the successors with their original seniority; open matters freeze
     their electorate at redesign time (a snapshot).
   - Withdrawing a declaration only works with no open matters (otherwise: vote, then dodge the bill). */

function createDomain(state, name, biome, collaboration, permanent){
  if(state.domains[name]) throw new RejectedAction('domain already exists');
  if(!collaboration){ biome = biome || ROOT_BIOME; if(!state.biomes[biome]) throw new RejectedAction('biome does not exist'); }
  advanceClock(state);
  state.domains[name] = { name, biome: biome || '', collaboration: collaboration || '', declarations: {}, domainDelegates: {}, active: true, permanent: !!permanent };
  recordEvent(state, 'domain_created', { domain: name, biome: biome || '', collaboration: collaboration || '', permanent: !!permanent });
}
// 3.7: each of the seven needs is a permanent domain — exists even before anyone supplies it.
function createNeedDomains(state){
  if(!state.biomes[ROOT_BIOME]) return;
  state.config.NEEDS_ORDER.forEach(need => { if(!state.domains[need]) createDomain(state, need, '', '', true); });
}
function canDeclare(state, personId, domain){
  if(domain.collaboration){
    const c = state.collaborations[domain.collaboration]; if(!c) return false;
    return c.biomes.some(bn => effectiveMembers(state, bn).has(personId));
  }
  return effectiveMembers(state, domain.biome).has(personId);
}
function declareAffected(state, personId, domainName){
  const d = state.domains[domainName];
  if(!d || !d.active) throw new RejectedAction('domain does not exist or has been redesigned');
  if(personId in d.declarations) throw new RejectedAction('already declared in this domain');
  if(!d.forFuture && !canDeclare(state, personId, d)) throw new RejectedAction("does not belong to this domain's biome/collaboration");
  advanceClock(state);
  d.declarations[personId] = [state.clock, state.tick];
  recordEvent(state, 'declared_affected', { person: personId, domain: domainName, clock: state.clock, declaredTick: state.tick });
}
// 2.3/2.4: a domain-wide delegation covers all its matters (unless overridden by a direct vote
// or a per-matter delegation). Cap (revisited 22/07): nobody accumulates, via delegation, more
// than DELEGATION_CAP of the domain's declared weight — without it a single delegate could
// determine most decisions (measured in Phase 1: 39% at 70% canvassed). It is a cap, not decay
// — delegating doesn't lose weight just because time passes.
// Proven standing (Phase 2, closes the Sybil fragmentation of the cap): the delegate needs
// shares >= TRUST_THRESHOLD — joining is free, so without this one actor could split canvassing
// across many facades, each under the cap, and recover the full total.
function delegateInDomain(state, personId, domainName, delegateId){
  const d = state.domains[domainName];
  if(!d || !d.active) throw new RejectedAction('domain does not exist or has been redesigned');
  if(!(personId in d.declarations)) throw new RejectedAction('only someone declared can delegate in the domain');
  if(delegateId === personId || !state.people[delegateId]) throw new RejectedAction('invalid delegate');
  if(state.people[delegateId].shares < state.config.TRUST_THRESHOLD) throw new RejectedAction('delegate has not yet proven enough standing');
  const current = Object.values(d.domainDelegates).filter(x => x === delegateId).length;
  const cap = state.config.DELEGATION_CAP * Object.keys(d.declarations).length;
  if(current + 1 > cap) throw new RejectedAction('delegate has already hit this domain\'s canvassing cap');
  advanceClock(state); d.domainDelegates[personId] = delegateId;
  recordEvent(state, 'domain_delegated', { domain: domainName, delegator: personId, delegate: delegateId });
}
function revokeInDomain(state, personId, domainName){
  const d = state.domains[domainName];
  if(!d || !(personId in d.domainDelegates)) throw new RejectedAction('no domain delegation to revoke');
  advanceClock(state); delete d.domainDelegates[personId];
  recordEvent(state, 'domain_delegation_revoked', { domain: domainName, person: personId });
}
function withdrawDeclaration(state, personId, domainName){
  const d = state.domains[domainName];
  if(!d || !(personId in d.declarations)) throw new RejectedAction('no such declaration');
  const open = Object.values(state.matters).some(m => m.domain === domainName && m.open);
  if(open) throw new RejectedAction('there are open matters — the declaration holds until they close');
  advanceClock(state); delete d.declarations[personId];
  recordEvent(state, 'declaration_withdrawn', { person: personId, domain: domainName });
}
function declarationsForMatter(state, matter){
  if(matter.electorateSnapshot) return matter.electorateSnapshot;
  const d = state.domains[matter.domain];
  return d ? d.declarations : {};
}
// 1.3: causal order OR inside the slow-door window measured FROM OPENING — one deadline does
// both jobs: whoever declares after opening must do so within the first 14 days, AND the matter
// cannot close before those 14 days pass for them to count.
function isEligible(state, matter, personId, referenceTick){
  const decl = declarationsForMatter(state, matter)[personId];
  if(!decl) return false;
  const [declClock, declTick] = decl;
  if(declClock < matter.openingClock) return true; // causal: arrived first
  const window = state.config.SLOW_DOOR_DAYS;
  const withinWindow = (declTick - matter.openingTick) <= window;
  const windowClosed = (referenceTick - matter.openingTick) >= window;
  return withinWindow && windowClosed;
}
function redesignDomain(state, personId, origins, destinations, authorizations){
  if(!origins.length || !destinations.length) throw new RejectedAction('a redesign needs origins and destinations');
  const originDomains = origins.map(name => {
    const d = state.domains[name];
    if(!d || !d.active) throw new RejectedAction('invalid origin domain: ' + name);
    if(d.permanent) throw new RejectedAction('a permanent domain cannot be redesigned: ' + name);
    return d;
  });
  destinations.forEach(name => { if(state.domains[name] && state.domains[name].active && !origins.includes(name)) throw new RejectedAction('destination already exists: ' + name); });
  authorizations = authorizations || {};
  const description = 'redesign ' + origins + ' -> ' + destinations;
  origins.forEach(name => irreversibleAct(state, personId, name, description, authorizations[name]));
  advanceClock(state);
  const migrated = {};
  originDomains.forEach(d => Object.entries(d.declarations).forEach(([pid, [clock, tick]]) => {
    if(!(pid in migrated) || clock < migrated[pid][0]) migrated[pid] = [clock, tick];
  }));
  Object.values(state.matters).forEach(m => {
    if(m.open && origins.includes(m.domain) && !m.electorateSnapshot) m.electorateSnapshot = Object.assign({}, state.domains[m.domain].declarations);
  });
  const migratedDelegates = {};
  originDomains.forEach(d => Object.assign(migratedDelegates, d.domainDelegates));
  originDomains.forEach(d => d.active = false);
  destinations.forEach(name => {
    state.domains[name] = { name, biome: originDomains[0].biome, collaboration: originDomains[0].collaboration,
      declarations: Object.assign({}, migrated), domainDelegates: Object.assign({}, migratedDelegates), active: true, permanent: false };
  });
  recordEvent(state, 'domain_redesigned', { origins, destinations, migrated: Object.keys(migrated).length });
}
