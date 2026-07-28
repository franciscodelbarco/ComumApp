'use strict';
/* exit.js — leaving and forking (art. 13). Mirrors motor/saida.py.
   - The leaver's share reads from a FORMULA, never a negotiation at the door: lifetime shares /
     sum of all stocks x the distributable estate.
   - Distributable estate = revenue ABOVE the commons reserve: the minimum of whoever stays is
     never touched by whoever leaves (the minimum always comes first).
   - Netting: the share pays off any debt first. Left over in their favour -> converts out over
     the bridge. Left over in debt -> closes against the public UNCOLLECTIBLE account (the hole
     stays visible and auditable) and the debt STAYS ON RECORD, reopened if they come back.
     Never imprisonment for debt. */

function distributableEstate(state){ return Math.max(0, balanceOf(state, COMMONS_ACCOUNT) - currentReserve(state)); }
function exitShare(state, personId){
  const total = totalShares(state);
  if(total <= 0) return 0;
  return distributableEstate(state) * state.people[personId].shares / total;
}
function leaveCommon(state, personId){
  if(!state.people[personId]) throw new RejectedAction('not a member');
  const share = exitShare(state, personId);
  advanceClock(state);
  if(share > 0){ touchAccount(state, personId); state.accounts[COMMONS_ACCOUNT] -= share; state.accounts[personId] = (state.accounts[personId] || 0) + share;
    recordEvent(state, 'exit_share', { person: personId, amount: share }); }
  const net = balanceOf(state, personId);
  if(net >= 0) state.accounts[BRIDGE_ACCOUNT] += net;
  else { state.accounts[UNCOLLECTIBLE_ACCOUNT] += net; state.registeredDebts[personId] = (state.registeredDebts[personId] || 0) - net;
    recordEvent(state, 'debt_registered', { person: personId, amount: -net }); }
  delete state.accounts[personId]; delete state.people[personId];
  delete state.lastTouch[personId]; delete state.accrued[personId]; delete state.inflows[personId];
  Object.values(state.domains).forEach(d => { delete d.declarations[personId]; delete d.domainDelegates[personId]; });
  state.offers = state.offers.filter(o => o.supplier !== personId);
  state.urgencies = state.urgencies.filter(u => u[0] !== personId);
  removeFromBiomes(state, personId);
  // a pending sanction does NOT get erased — like debt, it follows the person if they return
  recordEvent(state, 'exited', { person: personId, share, net });
  return net;
}
function fork(state, personIds, name){
  let taken = 0; personIds.slice().forEach(personId => { taken += leaveCommon(state, personId); });
  recordEvent(state, 'fork', { name, people: personIds, taken });
  return taken;
}
