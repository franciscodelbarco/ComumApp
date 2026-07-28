'use strict';
/* amendments.js — escalating rigidity, boundaries, formula deadline (art. 8). Mirrors motor/emendas.py.
   - Escalating rigidity: everything is amendable — no level sits above the rules — but the cost
     grows with depth: common rules 2/3; CORE parameters (the minimum, voice, affectation, and
     the amendment thresholds THEMSELVES) 4/5. That self-reference is what stops a two-step
     capture: you can't lower the threshold via the common path and then change everything else.
   - The deadline is not fixed: deadline = (people still left to convince) x (base days / maximum
     tolerated opposition). Proportional to how much reversal work is still possible — once
     nobody is left to convince, waiting adds no information: unanimity is immediate. At the
     threshold it reproduces the old fixed deadlines exactly, which become the special case m = threshold.
   - Votes are revocable until closing, and the deadline recalculates continuously — changing
     your mind grows the people-left-to-convince and stretches the deadline. An amendment only
     closes when the majority still holds at that instant.
   - Boundaries (closes exploit #3): a [G] value that the common path could push to any extreme
     is a capture of the core through a peripheral parameter. Each value now has an admissible
     interval — inside it, the common path; outside it, only the core path. */

function amendmentRules(state, core){
  return core ? [state.config.CORE_SUPERMAJORITY, state.config.CORE_AMENDMENT_BASE_DAYS]
              : [state.config.COMMON_SUPERMAJORITY, state.config.COMMON_AMENDMENT_BASE_DAYS];
}
function amendmentElectorate(state){ return Object.keys(state.people).filter(personId => countsForThreshold(state, personId)).length; }
function peopleLeftToConvince(state, amendment){ return Object.keys(state.people).filter(personId => countsForDeadline(state, personId) && !amendment.votes[personId]).length; }
function currentDeadline(state, amendment){
  const [supermajority, baseDays] = amendmentRules(state, amendment.core);
  const tolerated = (1 - supermajority) * amendmentElectorate(state);
  if(tolerated <= 0) return baseDays; // a 100% supermajority leaves no slack at all
  return peopleLeftToConvince(state, amendment) * baseDays / tolerated;
}
function withinBoundary(state, parameter, value){
  const interval = (state.config.BOUNDARIES || {})[parameter];
  if(interval == null) return true;
  if(interval === 'structural') return false; // not a number with an interval: it's the ruler itself
  const [min, max] = interval;
  if(typeof value !== 'number') return false; // tables/lists have no interval: touching them is core
  return (min == null || value >= min) && (max == null || value <= max);
}
function proposeAmendment(state, personId, amendmentId, parameter, value){
  if(state.amendments[amendmentId]) throw new RejectedAction('amendment already exists');
  if(!(parameter in state.config)) throw new RejectedAction('parameter does not exist — the amendment must say what it changes');
  if(typeof value !== 'number' || value <= 0) throw new RejectedAction('invalid value for this parameter');
  const core = state.config.CORE_PARAMETERS.has(parameter) || !withinBoundary(state, parameter, value);
  advanceClock(state);
  state.amendments[amendmentId] = { id: amendmentId, parameter, value, proposer: personId, core, stage: 'open', stageTick: state.tick, votes: {} };
  recordEvent(state, 'amendment_proposed', { amendment: amendmentId, parameter, value, core, proposer: personId });
}
function voteOnAmendment(state, personId, amendmentId, inFavour){
  const a = state.amendments[amendmentId];
  if(!a || a.stage !== 'open') throw new RejectedAction('amendment does not exist or is already decided');
  advanceClock(state); a.votes[personId] = inFavour; didAct(state, personId); // voting is acting: reinstates someone marked impeded or out
  recordEvent(state, 'amendment_voted', { amendment: amendmentId, person: personId, inFavour });
}
// On the clock: approves once the majority holds NOW and the deadline that majority requires has
// elapsed. One single vote — the majority has to hold until closing, since losing support grows
// the people-left-to-convince and stretches the deadline.
function processAmendments(state){
  Object.values(state.amendments).forEach(a => {
    if(a.stage !== 'open') return;
    const [supermajority, base] = amendmentRules(state, a.core);
    const electorate = amendmentElectorate(state);
    const inFavour = Object.entries(a.votes).filter(([personId, v]) => v && countsForThreshold(state, personId)).length;
    if(electorate <= 0 || inFavour < supermajority * electorate){
      // Expires if the majority doesn't show up within the base deadline. Without this, a
      // proposal with no support would stay open forever and wake up alone the day the
      // electorate shrank (a catastrophe would suddenly approve every dormant amendment on record).
      if((state.tick - a.stageTick) >= base){ advanceClock(state); a.stage = 'rejected'; recordEvent(state, 'amendment_rejected', { amendment: a.id, inFavour, electorate }); }
      return;
    }
    if((state.tick - a.stageTick) < currentDeadline(state, a)) return; // majority exists, still waiting out the deadline it requires
    advanceClock(state); a.stage = 'approved'; state.config[a.parameter] = a.value; // "even the program is a rule"
    recordEvent(state, 'amendment_approved', { amendment: a.id, parameter: a.parameter, value: a.value, inFavour, electorate });
  });
}
