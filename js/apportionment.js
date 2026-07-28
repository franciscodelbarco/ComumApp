'use strict';
/* apportionment.js — domain cost sharing (art. 2.8). Mirrors motor/rateio.py.
   - 100% of an approved expense falls on the domain's declared, per capita.
   - Individual cap: nobody pays more than APPORTIONMENT_CAP of what their capacity is worth
     today. Whoever contributed nothing pays 0 — the poor's voice stays free BY CONSTRUCTION,
     with built-in progressivity.
   - Cascade: what the capped can't pay redistributes among those with slack; only the final
     excess goes uncollected (revenue absorbs it in practice).
   - Collection does NOT go through the credit limit — apportionment is an obligation, not a
     trade; it can push a balance below the limit, and the ratchet already guarantees that isn't
     a fault, just a closed door to new credit. Voice is NEVER suspended for an apportionment debt. */

function apportionCost(state, domainName, amount){
  const d = state.domains[domainName];
  const declared = d ? Object.keys(d.declarations).sort() : [];
  if(!declared.length || amount <= 0) return 0;
  const cap = {}; declared.forEach(personId => cap[personId] = capacity(state, personId) * state.config.APPORTIONMENT_CAP);
  const share = {}; declared.forEach(personId => share[personId] = 0);
  let remaining = amount;
  let withSlack = declared.filter(personId => cap[personId] > 0);
  while(remaining > 0 && withSlack.length){
    const slice = remaining / withSlack.length;
    const stillWithSlack = [];
    withSlack.forEach(personId => {
      const slack = cap[personId] - share[personId];
      const paid = Math.min(slice, slack);
      share[personId] += paid; remaining -= paid;
      if(share[personId] < cap[personId]) stillWithSlack.push(personId);
    });
    if(stillWithSlack.length === withSlack.length && slice > 0 && remaining > 0) break; // numerical safety: nothing left to squeeze
    withSlack = stillWithSlack;
  }
  advanceClock(state);
  let collected = 0;
  declared.forEach(personId => {
    const q = share[personId];
    if(q > 0){ touchAccount(state, personId); state.accounts[personId] -= q; state.accounts[COMMONS_ACCOUNT] += q; collected += q;
      recordEvent(state, 'apportionment_share', { domain: domainName, person: personId, amount: q }); }
  });
  recordEvent(state, 'apportionment', { domain: domainName, expense: amount, collected, uncollected: amount - collected });
  return collected;
}
