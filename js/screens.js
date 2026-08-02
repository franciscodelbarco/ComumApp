'use strict';
/* screens.js — one render function per screen. Each is a pure (S) => htmlString, so it maps
   cleanly onto a future component if the app ever migrates off vanilla JS. */

function wallFeed(scopeBiome){
  const me = S.people[S.me] || { initials: '?' };
  let h = '';
  const posts = (S.posts || []).filter(p => scopeBiome ? p.biome === scopeBiome : true);
  h += '<div class="card"><div class="row" style="gap:8px;align-items:flex-start"><div class="av sm">' + escapeHtml(me.initials) + '</div>' +
       '<textarea id="compose" placeholder="' + escapeHtml(t('compose_ph')) + '" oninput="composeText=this.value" style="flex:1;border:none;resize:vertical;font-family:inherit;font-size:14px;min-height:36px;outline:none;background:transparent">' + escapeHtml(composeText) + '</textarea></div>' +
       '<div class="between" style="margin-top:6px"><span></span><button class="btn pri" data-act="publish" data-id="' + (scopeBiome || '') + '">' + t('btn_publish') + '</button></div></div>';
  if(!posts.length && !scopeBiome) h += '<p class="tiny">' + t('wall_empty') + '</p>';
  posts.slice().sort((a, b) => b.ts - a.ts).forEach(p => {
    h += '<div class="card"><div class="row" style="gap:8px"><div class="av sm">' + escapeHtml(personInitials(p.by)) + '</div><div><strong style="font-size:13px">' + escapeHtml(personName(p.by)) + '</strong><div class="tiny">' + relativeTime(p.ts) + '</div></div></div>' +
         '<div style="margin-top:6px;font-size:14px;white-space:pre-wrap">' + escapeHtml(p.text) + '</div></div>';
  });
  if(!scopeBiome) S.log.slice(0, 15).forEach(it => {
    h += '<div class="row" style="gap:8px;padding:7px 4px;border-bottom:1px solid #efeee8"><div class="av sm" style="background:#eceae3;color:var(--muted)">&middot;</div><div style="flex:1;font-size:12px">' + escapeHtml(it.text) + ' <span class="tiny">&middot; ' + relativeTime(it.ts) + '</span></div></div>';
  });
  return h;
}
function pendingBox(){
  const pending = pendingItems(); if(!pending.length) return '';
  let h = '<div class="card" style="border-color:#efd9a8;background:var(--warn-bg)"><strong style="font-size:13px">' + capitalize(t('need_you')) + ' (' + pending.length + ')</strong>';
  pending.forEach(it => {
    if(it.kind === 'matter') h += '<div class="between" style="margin-top:6px"><span class="tiny"><strong>' + escapeHtml(matterTitle(it.m.id)) + '</strong> &middot; ' + escapeHtml(it.m.domain) + '</span><button class="btn mini pri" data-act="openMatter" data-id="' + it.m.id + '">' + t('btn_vote') + '</button></div>';
    else h += '<div class="between" style="margin-top:6px"><span class="tiny"><strong>' + escapeHtml(it.a.parameter) + ' &rarr; ' + escapeHtml(it.a.value) + '</strong> ' + (it.a.core ? '<span class="pill bad">' + t('core_pill') + '</span>' : '<span class="pill mut">' + t('common_pill') + '</span>') + '</span><button class="btn mini pri" data-act="openAmendment" data-id="' + it.a.id + '">' + t('btn_vote') + '</button></div>';
  });
  return h + '</div>';
}
function capitalize(s){ return s.charAt(0).toUpperCase() + s.slice(1); }

function screenMe(){
  const me = person(S.me), info = S.people[S.me] || { initials: '?', name: S.me };
  let h = '<div class="row" style="gap:10px"><div class="av big">' + escapeHtml(info.initials) + '</div><div><h2 style="margin:0">' + escapeHtml(info.name) + '</h2><div class="tiny">' + t('me_subtitle') + '</div></div></div>';
  const shareVal = shareValue(S.engine), cap = capacity(S.engine, S.me), base = entryBase(S.engine, S.me), limit = creditLimit(S.engine, S.me), balance = balanceOf(S.engine, S.me);
  h += '<div class="card" style="background:#eef5fd;border-color:#b9d6f2;margin-top:8px"><div class="between"><span><span class="pill info">' + t('wallet_pill') + '</span> ' + t('wallet_title') + '</span><strong style="font-size:15px">' + t('wallet_parts', balance) + '</strong></div>';
  h += '<div class="tiny" style="margin-top:4px">' + t('wallet_credit', limit, shareVal, me.shares, cap, base) + '</div>';
  h += '<div class="tiny" style="margin-top:2px">' + t('wallet_help') + '</div>';
  h += '<div class="seg" style="margin-top:6px"><button class="btn pri" data-act="trade">' + t('btn_trade') + '</button><button class="btn" data-act="advance">' + t('test_advance') + '</button><button class="btn" data-act="exitCommon" data-id="' + S.me + '">' + t('btn_exit') + '</button></div></div>';
  const done = CONFIG.NEEDS_ORDER.filter(n => me.selfCoveredNeeds.has(n) || me.commonsServedNeeds.has(n)).length;
  h += '<div class="card"><div class="between"><span><span class="pill ' + (done === 7 ? 'ok' : 'info') + '">' + t('minimum_pill') + '</span> ' + t('minimum_title') + '</span><span class="tiny">' + t('fraction_done', done, 7) + '</span></div>';
  h += '<div class="seg" style="margin-top:6px">' + CONFIG.NEEDS_ORDER.map(need => {
    const ok = me.selfCoveredNeeds.has(need) || me.commonsServedNeeds.has(need);
    return '<button class="btn' + (ok ? ' pri' : '') + '" data-act="declareCoverage" data-id="' + need + '">' + (ok ? '&check; ' : '') + escapeHtml(needLabel(need)) + '</button>';
  }).join('') + '</div></div>';
  h += pendingBox();
  h += wallFeed(null);
  return h;
}

function screenBiomes(){
  let h = '<div class="between"><h2>' + t('biomes_title', Object.keys(S.engine.biomes).length) + '</h2><button class="btn pri" data-act="group">' + t('btn_new_biome') + '</button></div>';
  Object.values(S.engine.biomes).forEach(b => {
    const eff = effectiveMembers(S.engine, b.name);
    const cat = isInCatastrophe(S.engine, b.name);
    h += '<div class="card tap" data-act="biome" data-id="' + escapeHtml(b.name) + '"><div class="between"><strong style="font-size:14px">' + escapeHtml(biomeName(b)) + '</strong>' + (cat ? '<span class="pill bad">' + t('catastrophe_pill') + '</span>' : '') + '</div>' +
         '<div class="tiny">' + t('biome_summary', eff.size, b.subBiomes.length) + (b.parent ? t('biome_inside', escapeHtml(b.parent)) : '') + '</div></div>';
  });
  if(Object.keys(S.engine.collaborations).length) h += '<h2 style="margin-top:14px">' + t('collaborations_title') + '</h2>';
  Object.values(S.engine.collaborations).forEach(c => {
    h += '<div class="card"><div class="between"><strong style="font-size:14px">' + escapeHtml(c.name) + '</strong><span class="tiny">' + t('collab_joined', c.biomes.length, c.invited.length) + '</span></div>' +
         '<div class="tiny">' + escapeHtml(c.invited.join(' + ')) + '</div>' +
         c.invited.filter(bn => !c.biomes.includes(bn)).map(bn => effectiveMembers(S.engine, bn).has(S.me) ? '<button class="btn mini" data-act="joinCollab" data-id="' + escapeHtml(c.name) + '" data-x="' + escapeHtml(bn) + '">' + t('btn_join_by', escapeHtml(bn)) + '</button>' : '').join('') +
         c.biomes.map(bn => effectiveMembers(S.engine, bn).has(S.me) ? '<button class="btn mini" data-act="leaveCollab" data-id="' + escapeHtml(c.name) + '" data-x="' + escapeHtml(bn) + '">' + t('btn_leave_by', escapeHtml(bn)) + '</button>' : '').join('') +
         '</div>';
  });
  h += '<button class="btn full" data-act="newCollab" style="margin-top:8px">' + t('btn_new_collab') + '</button>';
  return h;
}

function biomeTabs(){ return [['wall', t('tab_wall')], ['domains', t('tab_domains')], ['constitution', t('tab_constitution')], ['amendments', t('tab_amendments')], ['members', t('tab_members')]]; }

function screenBiome(){
  const b = biome(S.current); if(!b){ S.current = null; return screenBiomes(); }
  const tab = S.biomeTab || 'wall';
  let h = '<div class="row" style="margin-bottom:4px"><button class="btn" data-act="go" data-id="biomes">&lsaquo;</button><h2 style="margin:0">' + escapeHtml(biomeName(b)) + '</h2>' + (isInCatastrophe(S.engine, b.name) ? '<span class="pill bad">' + t('catastrophe_pill') + '</span>' : '') + '</div>';
  // hierarchy, navigable in both directions (11.5-11.7)
  if(b.parent) h += '<div class="tags"><span class="chip" data-act="biome" data-id="' + escapeHtml(b.parent) + '">&uarr; ' + t('inside_of', escapeHtml(biomeName(biome(b.parent)))) + '</span></div>';
  if(b.subBiomes.length) h += '<div class="tags">' + b.subBiomes.map(sub => '<span class="chip" data-act="biome" data-id="' + escapeHtml(sub) + '">&darr; ' + escapeHtml(biomeName(biome(sub))) + '</span>').join('') + '</div>';
  h += '<div class="seg" style="margin-bottom:6px">' + biomeTabs().map(x => '<button class="btn' + (tab === x[0] ? ' pri' : '') + '" data-act="biomeTab" data-id="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
  if(tab === 'wall') return h + wallFeed(b.name);
  if(tab === 'domains') return h + screenDomains(b);
  if(tab === 'constitution') return h + screenConstitution(b);
  if(tab === 'amendments') return h + screenAmendments(b);
  return h + screenMembers(b);
}

function screenMembers(b){
  const eff = [...effectiveMembers(S.engine, b.name)];
  let h = '<p class="k">' + t('members_summary', eff.length) + '</p>';
  eff.forEach(personId => {
    const p = person(personId); if(!p) return;
    const statusPill = p.countStatus === 'full' ? '' : p.countStatus === 'impeded' ? '<span class="pill info">' + t('impeded_pill') + '</span>' : '<span class="pill mut">' + t('selfout_pill') + '</span>';
    const endTag = p.endRequestedAt != null ? '<span class="pill bad">' + t('endmembership_pill', S.engine.tick - p.endRequestedAt, registrationDeadline(S.engine, b.name)) + '</span>' : '';
    h += '<div class="card"><div class="between"><span><span class="av sm" style="display:inline-flex;vertical-align:middle">' + escapeHtml(personInitials(personId)) + '</span> ' + escapeHtml(personName(personId)) + ' ' + statusPill + ' ' + endTag + '</span><span class="tiny">' + balanceOf(S.engine, personId).toFixed(1) + 'p &middot; ' + p.shares.toFixed(1) + '</span></div>';
    if(personId !== S.me) h += '<div class="seg" style="margin-top:6px"><button class="btn mini" data-act="registerEnd" data-id="' + personId + '">' + t('btn_reg_endmembership') + '</button><button class="btn mini" data-act="registerImpediment" data-id="' + personId + '">' + t('btn_reg_impediment') + '</button></div>';
    else h += '<div class="seg" style="margin-top:6px"><button class="btn mini" data-act="selfExclude" data-id="' + (p.countStatus === 'out' ? '0' : '1') + '">' + (p.countStatus === 'out' ? t('btn_selfin') : t('btn_selfout')) + '</button></div>';
    h += '</div>';
  });
  h += '<p class="tiny" style="margin-top:8px">' + t('members_help', CONFIG.MEMBERSHIP_SILENCE_DAYS, CONFIG.CATASTROPHE_SILENCE_DAYS) + '</p>';
  // 16.2/16.4 — a condição é pública, e entrar ou sair é ato de quem entra e sai. Até à v5.2
  // havia aqui um <select> que metia QUALQUER pessoa nesta casa: era afirmar um facto sobre
  // ela, e dava para encher a casa de aliados. Só se age sobre si próprio.
  h += '<div class="card" style="margin-top:12px"><span class="pill pur">' + t('entry_condition_title') + '</span>';
  h += '<div class="tiny" style="margin-top:4px">' + (b.entryCondition ? escapeHtml(b.entryCondition) : t('entry_condition_none')) + '</div>';
  h += '<div class="tiny" style="margin-top:4px">' + t('entry_is_own_act_help') + '</div>';
  h += '<div class="seg" style="margin-top:6px">' +
       (b.members.has(S.me)
         ? '<button class="btn mini" data-act="leaveBiome" data-id="' + escapeHtml(b.name) + '">' + t('btn_leave_biome') + '</button>'
         : '<button class="btn mini" data-act="joinBiome" data-id="' + escapeHtml(b.name) + '">' + t('btn_join_biome') + '</button>') +
       '</div></div>';
  h += '<button class="btn full" data-act="newPerson" style="margin-top:6px">' + t('btn_new_person') + '</button>';

  // --- casas dentro de casas (11.5-11.7) ---
  h += '<div class="card" style="margin-top:12px"><span class="pill pur">' + t('subbiomes_title') + '</span>';
  h += '<div class="tiny" style="margin-top:4px">' + t('nesting_help') + '</div>';
  if(b.subBiomes.length) h += '<div class="tags" style="margin-top:6px">' + b.subBiomes.map(sub => '<span class="chip" data-act="biome" data-id="' + escapeHtml(sub) + '">' + escapeHtml(biomeName(biome(sub))) + ' &darr;</span>').join('') + '</div>';
  h += '<div class="seg" style="margin-top:6px">' +
       '<button class="btn mini" data-act="newSubBiome" data-id="' + escapeHtml(b.name) + '">' + t('btn_new_subbiome') + '</button>' +
       '<button class="btn mini" data-act="nestExisting" data-id="' + escapeHtml(b.name) + '">' + t('btn_nest_existing') + '</button>' +
       (b.parent ? '<button class="btn mini" data-act="detachBiome" data-id="' + escapeHtml(b.name) + '">' + t('btn_detach') + '</button>' : '') +
       '</div></div>';
  return h;
}

function screenDomains(b){
  let h = '<p class="k">' + t('domains_help') + '</p>';
  const domains = Object.values(S.engine.domains).filter(d => d.active && d.biome === b.name);
  domains.sort((x, y) => (y.permanent - x.permanent));
  domains.forEach(d => {
    const declared = S.me in d.declarations;
    const count = Object.keys(d.declarations).length;
    h += '<div class="card"><div class="between"><strong style="font-size:14px">' + escapeHtml(d.permanent ? needLabel(d.name) : d.name) + '</strong>' + (d.permanent ? '<span class="pill pur">' + t('permanent_pill') + '</span>' : '') + '</div>';
    h += '<div class="tiny">' + t('domain_declared', count) + (d.forFuture ? ' &middot; <span class="pill mut">' + t('domain_public_tag') + '</span>' : '') + '</div>';
    if(!declared) h += '<div class="seg" style="margin-top:6px"><button class="btn mini pri" data-act="declareDomain" data-id="' + escapeHtml(d.name) + '">' + t('btn_declare_domain') + '</button></div>';
    else {
      const delegatedTo = d.domainDelegates[S.me];
      const others = Object.keys(d.declarations).filter(p => p !== S.me);
      h += '<div class="seg" style="margin-top:6px">' +
           '<button class="btn mini" data-act="newDomainMatter" data-id="' + escapeHtml(d.name) + '">' + t('btn_new_matter') + '</button>' +
           (!d.permanent ? '<button class="btn mini" data-act="withdrawDeclaration" data-id="' + escapeHtml(d.name) + '">' + t('btn_withdraw_declaration') + '</button>' : '') +
           '</div>';
      if(others.length) h += '<select class="sel" onchange="dispatch(\'delegateDomain\',\'' + escapeHtml(d.name) + '\',this.value)"><option value="">' + (delegatedTo ? t('select_delegate_change', escapeHtml(personName(delegatedTo))) : t('select_delegate_domain')) + '</option>' + others.map(p => '<option value="' + p + '">' + escapeHtml(personName(p)) + '</option>').join('') + '<option value="">' + t('select_vote_self') + '</option></select>';
    }
    Object.values(S.engine.matters).filter(m => m.domain === d.name).forEach(m => {
      h += '<div class="logitem tap" data-act="openMatter" data-id="' + m.id + '"><div>' + escapeHtml(matterTitle(m.id)) + ' ' + (m.open ? '<span class="pill info">' + t('open') + '</span>' : m.result === 'approved' ? '<span class="pill ok">' + t('approved') + '</span>' : '<span class="pill mut">' + t('rejected') + '</span>') + (m.fastTrack ? ' <span class="pill pur">' + t('fasttrack_pill') + '</span>' : '') + '</div></div>';
    });
    h += '</div>';
  });
  h += '<button class="btn full" data-act="newDomain" data-id="' + escapeHtml(b.name) + '">' + t('btn_new_domain') + '</button>';
  if(domains.filter(d => !d.permanent).length > 1) h += '<button class="btn full" data-act="redesignDomain" data-id="' + escapeHtml(b.name) + '" style="margin-top:6px">' + t('btn_redesign') + '</button>';
  return h;
}

function screenConstitution(b){
  const cat = isInCatastrophe(S.engine, b.name);
  let h = '';
  if(cat) h += '<div class="card" style="background:var(--bad-bg);border-color:#f0b8ba"><span class="pill bad">' + t('catastrophe_pill') + '</span> <span class="tiny">1/3 &ge; ' + CONFIG.CATASTROPHE_DAYS + 'd. 2.6.</span></div>';
  const reserve = currentReserve(S.engine), reinforced = S.engine.tick < S.engine.reinforcedUntil;
  h += '<div class="card"><div class="between"><span><span class="pill ' + (reinforced ? 'bad' : 'info') + '">' + t('reserve_pill') + '</span> ' + t('reserve_title') + '</span><strong>' + reserve.toFixed(1) + '</strong></div>';
  h += '<div class="tiny" style="margin-top:4px">' + t('reserve_spent', S.engine.commonsSpendThisMonth, Math.round(CONFIG.RESERVE_ALERT_TRIGGER * 100)) + (reinforced ? t('reinforced_until', S.engine.reinforcedUntil) : '') + '</div>';
  h += '<div class="tiny" style="margin-top:2px">' + t('tap_line', tapRate(S.engine), balanceOf(S.engine, COMMONS_ACCOUNT)) + '</div>';
  h += '<div class="seg" style="margin-top:6px"><button class="btn" data-act="addRevenue" data-id="' + escapeHtml(b.name) + '">' + t('btn_add_revenue') + '</button></div></div>';

  h += '<div class="card"><span class="pill ok">' + t('minimum_pill') + '</span> ' + t('minimum_order_title');
  CONFIG.NEEDS_ORDER.forEach(need => {
    const active = S.engine.activeNeeds.includes(need);
    const served = [...effectiveMembers(S.engine, b.name)].filter(personId => person(personId) && (person(personId).selfCoveredNeeds.has(need) || person(personId).commonsServedNeeds.has(need))).length;
    const total = effectiveMembers(S.engine, b.name).size;
    const offer = cheapestOfferFor(S.engine, need);
    const premium = supplyPremiumFor(S.engine, need);
    h += '<div class="logitem" style="margin:6px 0"><div class="between"><strong style="font-size:13px">' + escapeHtml(needLabel(need)) + '</strong>' + (active ? '' : '<span class="pill mut">' + t('inactive_pill') + '</span>') + '</div>';
    h += '<div class="tiny">' + t('served_line', served, total) + (offer ? t('best_offer', offer.price, escapeHtml(personName(offer.supplier))) + (premium > 1 ? t('premium_applied', premium) : '') : t('no_offer', premium, CONFIG.SUPPLY_PREMIUM_MAX)) + '</div>';
    h += '<div class="seg" style="margin-top:4px"><button class="btn mini" data-act="offer" data-id="' + need + '">' + t('btn_offer') + '</button>' +
         (S.engine.offers.some(o => o.supplier === S.me && o.need === need) ? '<button class="btn mini" data-act="withdrawOffer" data-id="' + need + '">' + t('btn_withdraw_offer') + '</button>' : '') +
         (!(person(S.me).selfCoveredNeeds.has(need)) ? '<button class="btn mini" data-act="urgency" data-id="' + need + '">' + t('btn_urgency') + '</button>' : '') +
         '</div></div>';
  });
  h += '</div>';

  h += '<div class="card"><span class="pill pur">' + t('ruler_pill') + '</span> ' + t('ruler_title');
  Object.entries(CONFIG.WORKS).forEach(([type, value]) => {
    h += '<div class="logitem" style="margin:4px 0;font-size:12px"><div>' + escapeHtml(workLabel(type)) + ' &mdash; <strong>' + value + '</strong> <button class="btn mini" data-act="doWork" data-id="' + type + '" style="margin-left:6px">' + t('btn_do_work') + '</button></div></div>';
  });
  h += '<div class="tiny" style="margin-top:6px">' + t('share_value_line', shareValue(S.engine), entryBase(S.engine, S.me)) + '</div></div>';
  return h;
}

function screenAmendments(b){
  let h = '<p class="k">' + t('amendments_help') + '</p>';
  const amendments = Object.values(S.engine.amendments);
  amendments.forEach(a => {
    const [supermajority] = amendmentRules(S.engine, a.core);
    const electorate = amendmentElectorate(S.engine);
    const inFavour = Object.entries(a.votes).filter(([personId, v]) => v && countsForThreshold(S.engine, personId)).length;
    const pct = electorate ? Math.round(100 * inFavour / electorate) : 0;
    const myVote = a.votes[S.me];
    h += '<div class="card"><div class="between"><strong style="font-size:13px">' + escapeHtml(a.parameter) + ' &rarr; ' + escapeHtml(a.value) + '</strong>' + (a.core ? '<span class="pill bad">' + t('core_pill') + '</span>' : '<span class="pill mut">' + t('common_pill') + '</span>') + '</div>';
    h += '<div class="bar"><i style="width:' + Math.min(100, Math.round(100 * pct / (supermajority * 100))) + '%"></i></div>';
    h += '<div class="tiny">' + t('amendment_progress', inFavour, electorate, pct, peopleLeftToConvince(S.engine, a)) + (a.stage === 'open' ? t('amendment_deadline', Math.max(0, Math.ceil(currentDeadline(S.engine, a) - (S.engine.tick - a.stageTick)))) : '') + '</div>';
    if(a.stage === 'open') h += '<div class="seg" style="margin-top:6px"><button class="btn mini' + (myVote === true ? ' pri' : '') + '" data-act="voteAmendment" data-id="' + a.id + '" data-x="1">' + t('yes') + '</button><button class="btn mini' + (myVote === false ? ' pri' : '') + '" data-act="voteAmendment" data-id="' + a.id + '" data-x="0">' + t('no') + '</button></div>';
    else h += '<span class="pill ' + (a.stage === 'approved' ? 'ok' : 'mut') + '">' + t(a.stage === 'approved' ? 'approved' : 'rejected') + '</span>';
    h += '</div>';
  });
  h += '<button class="btn full" data-act="newAmendment" style="margin-top:6px">' + t('btn_new_amendment') + '</button>';
  const list = Object.keys(CONFIG.BOUNDARIES).filter(k => CONFIG.BOUNDARIES[k] !== 'structural').map(k => k + ' [' + CONFIG.BOUNDARIES[k][0] + '–' + (CONFIG.BOUNDARIES[k][1] == null ? '∞' : CONFIG.BOUNDARIES[k][1]) + ']').join(' &middot; ');
  h += '<p class="tiny" style="margin-top:8px">' + t('boundaries_line', list) + '</p>';
  return h;
}

function screenMatter(){
  const m = S.engine.matters[S.currentMatter]; if(!m) return screenMe();
  const d = S.engine.domains[m.domain];
  const declared = declarationsForMatter(S.engine, m);
  const iAmDeclared = S.me in declared;
  const iAmEligible = iAmDeclared && isEligible(S.engine, m, S.me, S.engine.tick) && (m.forFuture || countsInElectorate(S.engine, S.me, d ? d.biome : ''));
  let h = '<div class="row" style="margin-bottom:4px"><button class="btn" data-act="go" data-id="biomes">&lsaquo;</button><h2 style="margin:0">' + escapeHtml(matterTitle(m.id)) + '</h2></div>';
  h += '<div class="tags"><span class="pill info">' + t('domain_tag', escapeHtml(m.domain)) + '</span>' + (m.fastTrack ? '<span class="pill pur">' + t('fasttrack_pill') + '</span>' : '') + (m.cost > 0 ? '<span class="pill mut">' + t('cost_tag', m.cost) + '</span>' : '') + (m.forFuture ? '<span class="pill mut">' + t('domain_public_tag') + '</span>' : '') + '</div>';
  if(m.fastTrack){
    h += '<div class="card" style="background:var(--pur-bg);border-color:#d9d7f6"><span class="pill pur">' + t('fasttrack_pill') + '</span> <span class="tiny">' + t('fasttrack_card', escapeHtml(m.reverseAction)) + '</span>';
    if(m.open && !m.objected && iAmDeclared) h += '<div class="seg"><button class="btn mini" data-act="object" data-id="' + m.id + '">' + t('btn_object') + '</button></div>';
    if(m.objected) h += '<div class="tiny" style="margin-top:4px">' + t('objected_note') + '</div>';
    h += '</div>';
  }
  if(!m.open){
    h += '<div class="card" style="background:' + (m.result === 'approved' ? 'var(--ok-bg)' : '#f3f2ee') + '"><span class="pill ' + (m.result === 'approved' ? 'ok' : 'mut') + '">' + t(m.result) + '</span></div>';
  } else if(!iAmDeclared){
    h += '<div class="card" style="background:var(--warn-bg);border-color:#efd9a8"><span class="tiny">' + t('not_declared_note') + '</span>' +
         ((m.forFuture || canDeclare(S.engine, S.me, d)) ? '<div class="seg"><button class="btn" data-act="declareDomain" data-id="' + m.domain + '">' + t('btn_declare_domain') + '</button></div>' : '') + '</div>';
  } else if(!iAmEligible){
    h += '<p class="tiny">' + t('outside_slowdoor_note', CONFIG.SLOW_DOOR_DAYS) + '</p>';
  } else {
    const domainDelegates = d ? d.domainDelegates : {};
    const status = m.votes[S.me] != null ? t('status_voted') : m.delegations[S.me] ? t('status_delegated_matter', escapeHtml(personName(m.delegations[S.me]))) : domainDelegates[S.me] ? t('status_delegated_domain', escapeHtml(personName(domainDelegates[S.me]))) : t('status_pending');
    h += '<p class="k">' + t('my_status', status) + '</p>';
    h += '<div class="seg"><button class="btn' + (m.votes[S.me] === true ? ' pri' : '') + '" data-act="vote" data-id="' + m.id + '" data-x="1">' + t('yes') + '</button><button class="btn' + (m.votes[S.me] === false ? ' pri' : '') + '" data-act="vote" data-id="' + m.id + '" data-x="0">' + t('no') + '</button></div>';
    const others = Object.keys(declared).filter(p => p !== S.me);
    if(others.length) h += '<select class="sel" onchange="dispatch(\'delegateMatter\',\'' + m.id + '\',this.value)"><option value="">' + t('select_delegate_matter') + '</option>' + others.map(p => '<option value="' + p + '">' + escapeHtml(personName(p)) + '</option>').join('') + '</select>';
    if(m.open) h += '<button class="btn full" data-act="closeMatter" data-id="' + m.id + '" style="margin-top:8px">' + t('btn_close_matter') + '</button>';
  }
  if(m.open){
    h += '<p class="k" style="margin-top:10px">' + t('who_decides_title') + '</p>';
    Object.keys(declared).forEach(personId => {
      const domainDelegates = d ? d.domainDelegates : {};
      const v = effectiveVote(m, personId, domainDelegates);
      const voteLabel = v == null ? '<span class="tiny">' + t('pending') + '</span>' : t(v ? 'yes' : 'no');
      h += '<div class="logitem"><div>' + t('voter_line', escapeHtml(personName(personId)), voteLabel, isEligible(S.engine, m, personId, S.engine.tick) ? '' : t('outside_window_tag')) + '</div></div>';
    });
  }
  return h;
}

function screenBuilder(){
  const d = S.draft; if(!d) return screenMe();
  let h = '<div class="row" style="margin-bottom:4px"><button class="btn" data-act="go" data-id="me">&lsaquo;</button><h2 style="margin:0">' + t('builder_title') + '</h2></div>';
  h += '<input class="tin" placeholder="' + t('builder_name_ph') + '" value="' + escapeHtml(d.name) + '" oninput="S.draft.name=this.value">';
  // 16.2 — a casa declara a condição, e é contra ela que cada um entra por ato próprio. Este
  // ecrã escolhia pessoas e metia-as lá dentro até à v5.2; agora não escolhe ninguém.
  h += '<p class="k" style="margin-top:10px">' + t('entry_condition_title') + '</p>';
  h += '<input class="tin" placeholder="' + t('builder_condition_ph') + '" value="' + escapeHtml(d.condition || '') + '" oninput="S.draft.condition=this.value">';
  h += '<p class="tiny" style="margin-top:6px">' + t('builder_condition_help') + '</p>';
  h += '<button class="btn pri full" data-act="createBiomeFromDraft" style="margin-top:8px">' + t('btn_create_biome') + '</button>';
  return h;
}

function screenLog(){
  let h = '<h2>' + t('log_title') + '</h2><p class="k">' + t('log_intro', VERSION) + '</p>';
  S.log.slice(0, 40).forEach(it => { h += '<div class="logitem"><div>' + escapeHtml(it.text) + '</div><div class="t">' + new Date(it.ts).toLocaleString(getLang() === 'pt' ? 'pt-PT' : 'en-GB') + '</div></div>'; });
  h += '<button class="btn full" data-act="exportData">' + t('btn_export') + '</button>';
  return h;
}
