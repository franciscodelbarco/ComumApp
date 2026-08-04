'use strict';
/* voting.js — matters, voting, delegation, non-objection (art. 2). Mirrors motor/votacao.py.
   - Direct vote; delegation BY MATTER and BY DOMAIN (2.2/2.3), both revocable immediately, no
     chains, no decay. Precedence: direct vote > matter delegation > domain delegation > silence.
   - SILENCE PROTECTS: only passes with YES > half of the eligible affected.
   - FAST TRACK by non-objection: only for small (cost <= 5% of revenue) and reversible acts
     (a declared reverse action); one objection from a declared person converts it to a normal
     vote; no objection within the window -> approved.
   - An approved matter with a cost gets apportioned across the declared (2.8, apportionment.js). */

function openMatter(state, domain, matterId, proposer, cost, forFuture){
  const d = state.domains[domain];
  if(!d || !d.active) throw new RejectedAction('domain does not exist or has been redesigned');
  if(state.matters[matterId]) throw new RejectedAction('matter already exists');
  if(!(proposer in d.declarations)) throw new RejectedAction('the proposer must be declared in the domain');
  if(cost < 0) throw new RejectedAction('cost cannot be negative');
  advanceClock(state);
  state.matters[matterId] = { id: matterId, domain, proposer, openingClock: state.clock, openingTick: state.tick,
    cost: cost || 0, votes: {}, delegations: {}, open: true, result: '', electorateSnapshot: null,
    fastTrack: false, reverseAction: '', objected: false, forFuture: !!forFuture };
  recordEvent(state, 'matter_opened', { matter: matterId, domain, proposer, clock: state.clock, cost: cost || 0 });
}
function openFastTrack(state, domain, matterId, proposer, cost, reverseAction){
  if(!reverseAction) throw new RejectedAction('a fast track needs a declared reverse action (reversible = a fact)');
  const cap = balanceOf(state, COMMONS_ACCOUNT) * state.config.OBJECTION_COST_CAP;
  if(cost > cap) throw new RejectedAction('cost above the fast-track cap — goes to a normal vote');
  openMatter(state, domain, matterId, proposer, cost);
  const m = state.matters[matterId];
  m.fastTrack = true; m.reverseAction = reverseAction;
  recordEvent(state, 'fasttrack_opened', { matter: matterId, reverseAction, cost });
}
function objectToFastTrack(state, personId, matterId){
  const m = requireOpenMatter(state, matterId);
  if(!m.fastTrack || m.objected) throw new RejectedAction('there is no fast track to object to');
  if(!(personId in declarationsForMatter(state, m))) throw new RejectedAction('only someone declared in the domain can object');
  advanceClock(state); m.objected = true;
  recordEvent(state, 'objected', { matter: matterId, person: personId });
}
function processFastTracks(state){
  Object.values(state.matters).forEach(m => {
    if(m.open && m.fastTrack && !m.objected && (state.tick - m.openingTick) >= state.config.OBJECTION_WINDOW_DAYS){
      advanceClock(state); m.open = false; m.result = 'approved';
      recordEvent(state, 'fasttrack_approved', { matter: m.id, closingTick: state.tick });
      if(m.cost > 0) apportionCost(state, m.domain, m.cost);
    }
  });
}
function requireOpenMatter(state, matterId){
  const m = state.matters[matterId];
  if(!m || !m.open) throw new RejectedAction('matter does not exist or is closed');
  return m;
}
function vote(state, personId, matterId, inFavour){
  const m = requireOpenMatter(state, matterId);
  advanceClock(state); m.votes[personId] = inFavour; delete m.delegations[personId];
  recordEvent(state, 'voted', { matter: matterId, person: personId, inFavour });
}
function delegateOnMatter(state, personId, matterId, delegateId){
  const m = requireOpenMatter(state, matterId);
  if(delegateId === personId) throw new RejectedAction('delegating to yourself is not delegating');
  advanceClock(state); m.delegations[personId] = delegateId; delete m.votes[personId];
  recordEvent(state, 'delegated', { matter: matterId, delegator: personId, delegate: delegateId });
}
function revokeOnMatter(state, personId, matterId){
  const m = requireOpenMatter(state, matterId);
  if(!(personId in m.delegations)) throw new RejectedAction('no delegation to revoke');
  advanceClock(state); delete m.delegations[personId];
  recordEvent(state, 'revoked', { matter: matterId, person: personId });
}
function effectiveVote(matter, personId, domainDelegates){
  if(personId in matter.votes) return matter.votes[personId];
  const d = matter.delegations[personId];
  if(d != null) return matter.votes[d] !== undefined ? matter.votes[d] : null;
  const dd = domainDelegates[personId];
  if(dd != null) return matter.votes[dd] !== undefined ? matter.votes[dd] : null;
  return null;
}
// SIM > half of the eligible affected at closing time. Silence = no. If the matter belongs to a
// COLLABORATION, it also needs the majority within EACH participating biome (12.1: double
// majority for everything — the giant cannot swallow the small one).
function closeMatter(state, matterId){
  const m = requireOpenMatter(state, matterId);
  advanceClock(state);
  const domain = state.domains[m.domain];
  const domainDelegates = domain ? domain.domainDelegates : {};
  const domainBiome = domain ? domain.biome : '';
  const declared = declarationsForMatter(state, m);
  const electorate = Object.keys(declared).filter(personId => isEligible(state, m, personId, state.tick) && (m.forFuture || countsInElectorate(state, personId, domainBiome)));
  const inFavour = electorate.filter(personId => effectiveVote(m, personId, domainDelegates) === true).length;
  let passes = inFavour * 2 > electorate.length;
  const byBiome = {};
  if(domain && domain.collaboration){
    const c = state.collaborations[domain.collaboration];
    (c ? c.biomes : []).forEach(bn => {
      const members = effectiveMembers(state, bn);
      const localElectorate = electorate.filter(personId => members.has(personId));
      const localInFavour = localElectorate.filter(personId => effectiveVote(m, personId, domainDelegates) === true).length;
      byBiome[bn] = [localInFavour, localElectorate.length];
      if(localElectorate.length && localInFavour * 2 <= localElectorate.length) passes = false; // one biome in the minority is enough to block
    });
  }
  m.open = false; m.result = passes ? 'approved' : 'rejected';
  recordEvent(state, 'matter_closed', { matter: matterId, result: m.result, inFavour, electorate: electorate.length, closingTick: state.tick, byBiome });
  if(m.result === 'approved' && m.cost > 0) apportionCost(state, m.domain, m.cost);
  return m.result;
}
