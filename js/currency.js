'use strict';
/* currency.js — clearing house and credit (art. 6). Mirrors simulacao/motor/moeda.py.
   Sum of all accounts is always zero (I1); the bridge represents the outside world. */

function advanceClock(state){ state.clock += 1; }

function touchAccount(state, accountId){
  if(isCollectiveAccount(accountId)) return;
  const last = state.lastTouch[accountId] == null ? state.clock : state.lastTouch[accountId];
  const dt = state.clock - last;
  if(dt > 0){
    const balance = state.accounts[accountId] || 0;
    if(balance > 0) state.accrued[accountId] = (state.accrued[accountId] || 0) + balance * dt;
  }
  state.lastTouch[accountId] = state.clock;
}

function totalShares(state){ return Object.values(state.people).reduce((s, p) => s + p.shares, 0); }

// 6.5: what a share is worth, read from what the commons has already paid per share.
// Immediate denominator (27/07 fix, EXPLOIT-005): divides by shares that exist NOW, not the
// ones already paid out — that slack used to let a flood of cheap work catch the old, higher rate.
function shareValue(state){
  const total = totalShares(state);
  if(total <= 0 || state.surplusDistributed <= 0) return 1;
  return state.surplusDistributed / total;
}
// 6.4/6.5: the system's only measure of capacity — no floor (reverted 27/07: a floor measured
// against the group's total shares, which grows both from real accumulation and from new
// people joining — rewarded seniority 15x/6x/2x depending on how the group grew; see Justificacao_v5.md).
function capacity(state, personId){ return shareValue(state) * state.people[personId].shares; }

function rollingInflow(state, accountId){
  const cutoff = state.tick - 365;
  const list = (state.inflows[accountId] || []).filter(([t]) => t > cutoff);
  state.inflows[accountId] = list;
  return list.reduce((s, [, v]) => s + v, 0);
}

// 6.6/6.7: base equal for anyone eligible, 10% of the MEDIAN capacity, aggregate cap 10-20%.
function entryBase(state, personId){
  const members = Object.values(state.people);
  if(!members.length) return 0;
  if(personId != null && !state.people[personId].hasContributed) return 0;
  const values = members.map(p => shareValue(state) * p.shares).sort((a, b) => a - b);
  const n = values.length;
  const median = n % 2 ? values[(n - 1) / 2] : (values[n / 2 - 1] + values[n / 2]) / 2;
  let base = median * state.config.BASE_FRACTION;
  if(base <= 0) return 0;
  const verified = members.filter(p => p.hasContributed).length;
  const verifiedFraction = verified / n;
  const capFraction = state.config.BASE_POOL_CAP_MIN + (state.config.BASE_POOL_CAP_MAX - state.config.BASE_POOL_CAP_MIN) * verifiedFraction;
  const totalCap = balanceOf(state, COMMONS_ACCOUNT) * capFraction;
  if(totalCap <= 0) return 0;
  if(verified === 0) return 0;
  if(base * verified > totalCap) base = totalCap / verified;
  return base;
}

// 6.4: debt limit = what one already contributed, converted, plus the base. RATCHET (6.8):
// debt above this is not a fault, it just closes the door to new credit — never forced-corrected.
function creditLimit(state, personId){ return capacity(state, personId) + entryBase(state, personId); }

function executeTrade(state, from, to, amount, consentFrom, consentTo){
  if(amount <= 0) throw new RejectedAction('amount must be positive');
  if(!(consentFrom && consentTo)) throw new RejectedAction('price is a fact of consent — one side is missing');
  if(from === to) throw new RejectedAction('trading with yourself moves no value');
  if(!(from in state.accounts) || !(to in state.accounts)) throw new RejectedAction('account does not exist');
  if(isCollectiveAccount(from) || isCollectiveAccount(to)) throw new RejectedAction('collective/external accounts do not enter free trades');
  // 6.10: no history (shares below the table's cheapest entry) needs the payer to have already
  // proven they contribute — same proof required in 2.3 for a whole-domain delegation.
  const cheapest = Math.min(...Object.values(state.config.WORKS));
  if(state.people[to] && state.people[to].shares < cheapest && state.people[from].shares < state.config.TRUST_THRESHOLD)
    throw new RejectedAction('receiving with no history requires the payer to already have proven contribution (6.10)');
  if(balanceOf(state, from) - amount < -creditLimit(state, from)) throw new RejectedAction('exceeds the read debt limit (ratchet: no slack, no new credit)');
  advanceClock(state); touchAccount(state, from); touchAccount(state, to);
  state.accounts[from] -= amount; state.accounts[to] += amount;
  recordInflow(state, to, amount, 'sale');
  recordEvent(state, 'trade', { from, to, amount });
}

// 6.9: measured over the whole time actually held, never a snapshot — otherwise parking it in
// an accomplice's debt at the right moment would dodge it.
function applyDemurrage(state){
  advanceClock(state);
  const window = state.clock - state.lastDemurrageClock;
  if(window <= 0) return;
  const rate = state.config.DEMURRAGE_RATE;
  Object.keys(state.accounts).forEach(accountId => {
    if(isCollectiveAccount(accountId)) return;
    touchAccount(state, accountId);
    const accrued = state.accrued[accountId] || 0;
    if(accrued > 0){
      const amount = accrued * rate;
      state.accounts[accountId] -= amount;
      state.accounts[COMMONS_ACCOUNT] += amount;
      recordEvent(state, 'demurrage', { account: accountId, amount });
    }
    state.accrued[accountId] = 0;
  });
  state.lastDemurrageClock = state.clock;
}
