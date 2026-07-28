'use strict';
/* faults.js — irreversible acts and the fault ladder (art. 9). Mirrors motor/atos.py.
   - An irreversible act EXECUTES even without authorization — nothing physically stops it, same
     as in real life. What the system does is record it and sanction it.
   - Ladder within the same episode: 1 public warning · 2 combined consequence · 3+ suspension
     of surplus.
   - REHABILITATION: once served, the person returns to a neutral position — the counter resets,
     no permanent mark. The ladder exists to deter, not to brand people. */

function isAuthorized(state, domain, authorizationId){
  if(!authorizationId) return false;
  const a = state.matters[authorizationId];
  return !!a && !a.open && a.result === 'approved' && a.domain === domain;
}
function irreversibleAct(state, personId, domain, description, authorizationId){
  if(!state.domains[domain]) throw new RejectedAction('domain does not exist');
  advanceClock(state);
  const ok = isAuthorized(state, domain, authorizationId);
  recordEvent(state, 'irreversible_act', { person: personId, domain, description, authorized: ok, authorization: authorizationId || '' });
  if(ok) return true;
  escalateFault(state, personId, 'irreversible act without prior authorization');
  return false;
}
// The fault ladder without going through an irreversible act — used when the combined fact
// itself IS the fault (e.g. recording someone else's end of membership while having a direct
// interest in the count at that moment).
function escalateFault(state, personId, reason){
  const grade = (state.faults[personId] || 0) + 1;
  state.faults[personId] = grade;
  const kind = grade === 1 ? 'warning' : grade === 2 ? 'consequence' : 'surplus_suspended';
  state.sanctions[personId] = { grade, kind };
  recordEvent(state, 'serious_fault', { person: personId, grade, sanction: kind, reason });
  return grade;
}
// Called at surplus distribution time. Returns the kind served ('' if none). Serving the
// sanction is rehabilitation: counter to zero, neutral position.
function serveSanction(state, personId){
  const s = state.sanctions[personId]; if(!s) return '';
  const kind = s.kind;
  delete state.sanctions[personId]; state.faults[personId] = 0;
  recordEvent(state, 'rehabilitated', { person: personId, sanctionServed: kind });
  return kind;
}
function isSuspended(state, personId){ const s = state.sanctions[personId]; return !!s && s.kind === 'surplus_suspended'; }
