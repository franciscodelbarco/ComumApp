'use strict';
/* main.js — action dispatch, render loop, navigation, startup. The only file that touches `document`. */

let composeText = '';
function attempt(fn){ try { fn(); } catch(err){ if(err instanceof RejectedAction) alert(t('alert_rejected', err.message)); else throw err; } }

function dispatch(action, id, x){
  if(action === 'go') return go(id);
  if(action === 'biomeTab'){ S.biomeTab = id; return render(); }
  if(action === 'biome'){ S.biomeTab = 'wall'; return go('biome', id); }
  if(action === 'setUser'){ S.me = id; return render(); }
  if(action === 'setLang'){ return setLang(id); }
  if(action === 'setTheme'){ S.theme = id; applyTheme(); return render(); }

  if(action === 'advance') return attempt(() => { tick(S.engine); pushLog(S, t('ev_day_advanced', S.engine.tick)); render(); });
  if(action === 'reset'){ if(confirm(t('test_reset') + '?')){ S = defaultAppState(); saveState(); applyTheme(); render(); } return; }
  if(action === 'clear'){ if(confirm(t('test_clear') + '?')){ S = emptyAppState(); saveState(); applyTheme(); render(); } return; }
  if(action === 'exportData'){ const blob = new Blob([JSON.stringify(S, (k, v) => v instanceof Set ? [...v] : v, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'comum.json'; a.click(); URL.revokeObjectURL(a.href); return; }

  if(action === 'declareCoverage') return attempt(() => { const p = person(S.me); const on = !(p.selfCoveredNeeds.has(id)); declareCoverage(S.engine, S.me, id, on); pushLog(S, t('ev_declared_need', personName(S.me), needLabel(id), on)); render(); });
  if(action === 'urgency') return attempt(() => { declareUrgency(S.engine, S.me, id); pushLog(S, t('ev_urgency', personName(S.me), needLabel(id))); render(); });
  // 5.4: a obra conta na casa onde foi feita. Com uma casa só, deriva-se; com várias, é
  // preciso dizer — o motor recusa-se a adivinhar a origem de uma parte.
  if(action === 'doWork') return attempt(() => {
    const houses = directHousesOf(S.engine, S.me);
    let house;
    if(houses.length > 1){
      const pick = prompt(t('ask_work_house', houses.map((n, i) => (i + 1) + '. ' + biomeName(n)).join('\n')));
      const i = parseInt(pick, 10) - 1; if(isNaN(i) || !houses[i]) return;
      house = houses[i];
    }
    work(S.engine, S.me, id, house);
    pushLog(S, t('ev_work', personName(S.me), workLabel(id), CONFIG.WORKS[id]) + (house ? t('ev_work_house', biomeName(house)) : ''));
    render();
  });
  if(action === 'trade') return attempt(() => {
    const others = Object.keys(S.engine.people).filter(p => p !== S.me);
    if(!others.length) return alert(t('alert_no_counterparty'));
    const pick = prompt(t('ask_trade_who') + '\n' + others.map((p, i) => (i + 1) + '. ' + personName(p) + ' (' + balanceOf(S.engine, p).toFixed(1) + ')').join('\n'));
    const i = parseInt(pick, 10) - 1; if(isNaN(i) || !others[i]) return;
    const amount = parseFloat(prompt(t('ask_trade_price'), '10')) || 0; if(amount <= 0) return;
    trade(S.engine, S.me, others[i], amount);
    pushLog(S, t('ev_trade', personName(S.me), personName(others[i]), amount)); render();
  });
  if(action === 'exitCommon') return attempt(() => {
    const share = exitShare(S.engine, id);
    if(!confirm(t('confirm_exit', share))) return;
    const net = leaveCommon(S.engine, id);
    pushLog(S, t('ev_exit', personName(id), net));
    if(id === S.me) S.me = Object.keys(S.engine.people)[0] || 'u1';
    go('biomes');
  });

  if(action === 'offer') return attempt(() => { const price = parseFloat(prompt(t('ask_offer_price', needLabel(id)), '5')) || 0; if(price <= 0) return; offerNeed(S.engine, S.me, id, price); pushLog(S, t('ev_offer', personName(S.me), needLabel(id), price)); render(); });
  if(action === 'withdrawOffer') return attempt(() => { withdrawOffer(S.engine, S.me, id); pushLog(S, t('ev_withdraw_offer', personName(S.me), needLabel(id))); render(); });
  if(action === 'addRevenue') return attempt(() => { const v = parseFloat(prompt(t('ask_revenue'), '200')) || 0; if(v > 0){ collectiveRevenueInflow(S.engine, v); pushLog(S, t('ev_revenue', v)); } render(); });

  if(action === 'newDomain') return attempt(() => { const n = prompt(t('ask_new_domain')); if(!n) return; createDomain(S.engine, n, id); pushLog(S, t('ev_new_domain', personName(S.me), n)); render(); });
  if(action === 'declareDomain') return attempt(() => { declareAffected(S.engine, S.me, id); pushLog(S, t('ev_declared_domain', personName(S.me), id)); render(); });
  if(action === 'withdrawDeclaration') return attempt(() => { withdrawDeclaration(S.engine, S.me, id); pushLog(S, t('ev_withdrew_declaration', personName(S.me), id)); render(); });
  if(action === 'delegateDomain') return attempt(() => {
    if(x === ''){ revokeInDomain(S.engine, S.me, id); pushLog(S, t('ev_revoked_domain_delegation', personName(S.me))); }
    else { delegateInDomain(S.engine, S.me, id, x); pushLog(S, t('ev_delegated_domain', personName(S.me), id, personName(x))); }
    render();
  });
  if(action === 'redesignDomain') return attempt(() => {
    const names = Object.values(S.engine.domains).filter(d => d.active && d.biome === id && !d.permanent).map(d => d.name);
    const fromInput = prompt(t('ask_redesign_from', names.join(', '))); if(!fromInput) return;
    const origins = fromInput.split(',').map(s => s.trim()).filter(Boolean);
    const toInput = prompt(t('ask_redesign_to')); if(!toInput) return;
    const destinations = toInput.split(',').map(s => s.trim()).filter(Boolean);
    redesignDomain(S.engine, S.me, origins, destinations, {});
    pushLog(S, t('ev_redesigned_domain', personName(S.me), origins.join('+'), destinations.join('+')));
    render();
  });
  if(action === 'newDomainMatter') return attempt(() => {
    const title = prompt(t('ask_new_matter', id)); if(!title) return;
    const domain = S.engine.domains[id];
    if(!(S.me in domain.declarations)) declareAffected(S.engine, S.me, id);
    const matterId = uid('m');
    const fast = confirm(t('confirm_fasttrack'));
    if(fast){ const reverse = prompt(t('ask_reverse_action'), 'revert'); openFastTrack(S.engine, id, matterId, S.me, 0, reverse || 'revert'); }
    else openMatter(S.engine, id, matterId, S.me, 0);
    pushLog(S, t('ev_opened_matter', personName(S.me), title, id));
    S.matterTitles[matterId] = title;
    go('matter', S.current, matterId);
  });
  if(action === 'object') return attempt(() => { objectToFastTrack(S.engine, S.me, id); pushLog(S, t('ev_objected', personName(S.me))); render(); });
  if(action === 'vote') return attempt(() => { vote(S.engine, S.me, id, x === '1'); pushLog(S, t('ev_voted', personName(S.me), t(x === '1' ? 'yes' : 'no'), matterTitle(id))); render(); });
  if(action === 'delegateMatter') return attempt(() => { if(x) delegateOnMatter(S.engine, S.me, id, x); else revokeOnMatter(S.engine, S.me, id); render(); });
  if(action === 'closeMatter') return attempt(() => { const r = closeMatter(S.engine, id); pushLog(S, t('ev_matter_closed', matterTitle(id), t(r))); render(); });
  if(action === 'openMatter') return go('matter', S.current, id);
  if(action === 'openAmendment'){ return go('biome', S.current || Object.keys(S.engine.biomes)[0], null, 'amendments'); }

  if(action === 'newAmendment') return attempt(() => {
    const editable = [...new Set(Object.keys(CONFIG.BOUNDARIES).filter(k => CONFIG.BOUNDARIES[k] !== 'structural').concat(Object.keys(CONFIG).filter(k => CONFIG.CORE_PARAMETERS.has(k) && typeof CONFIG[k] === 'number')))];
    const param = prompt(t('ask_amendment_param', editable.join(', ')));
    if(!param || !(param in S.engine.config)) return alert(t('alert_invalid_param'));
    const current = S.engine.config[param];
    const value = parseFloat(prompt(t('ask_amendment_value', param, current), '' + current));
    if(isNaN(value)) return;
    const amendmentId = uid('e');
    proposeAmendment(S.engine, S.me, amendmentId, param, value);
    pushLog(S, t('ev_amendment_proposed', personName(S.me), param, value, t(S.engine.amendments[amendmentId].core ? 'core_word' : 'common_word')));
    render();
  });
  if(action === 'voteAmendment') return attempt(() => { voteOnAmendment(S.engine, S.me, id, x === '1'); pushLog(S, t('ev_voted_amendment', personName(S.me), t(x === '1' ? 'yes' : 'no'))); render(); });

  if(action === 'registerEnd') return attempt(() => { const reason = prompt(t('ask_reason_observable'), 'no longer meets the entry condition'); if(reason == null) return; registerEndOfMembership(S.engine, S.me, id, reason); pushLog(S, t('ev_registered_end', personName(S.me), personName(id))); render(); });
  if(action === 'registerImpediment') return attempt(() => { const reason = prompt(t('ask_reason'), 'temporarily impeded'); if(reason == null) return; registerImpediment(S.engine, S.me, id, reason); pushLog(S, t('ev_registered_impediment', personName(S.me), personName(id))); render(); });
  if(action === 'selfExclude') return attempt(() => { excludeSelfFromCount(S.engine, S.me, id === '1'); pushLog(S, id === '1' ? t('ev_selfout', personName(S.me)) : t('ev_selfin', personName(S.me))); render(); });
  // 16.2 — entrar e sair são atos de quem entra e sai. Só agem sobre S.me: não há forma, na
  // app, de meter ou tirar outra pessoa de uma casa.
  if(action === 'joinBiome') return attempt(() => {
    const b = S.engine.biomes[id];
    if(b && b.entryCondition && !confirm(t('ask_confirm_entry_condition', b.entryCondition))) return;
    joinBiome(S.engine, S.me, id); pushLog(S, t('ev_joined_biome', personName(S.me), id)); render();
  });
  if(action === 'leaveBiome') return attempt(() => { leaveBiome(S.engine, S.me, id); pushLog(S, t('ev_left_biome', personName(S.me), id)); render(); });

  if(action === 'group'){ S.draft = { name: '', condition: '' }; return go('builder'); }
  if(action === 'newPerson') return attempt(() => {
    const name = prompt(t('ask_person_name')); if(!name) return;
    const personId = uid('p'); S.people[personId] = { name: name.trim(), initials: (name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toUpperCase() };
    enter(S.engine, personId, id && S.engine.biomes[id] ? id : undefined);
    pushLog(S, t('ev_new_person', name.trim())); render();
  });
  // 16.2 — a casa nasce com a sua condição pública, e só entra quem cria. Antes da v5.2 este
  // ecrã deixava escolher pessoas e metia-as lá dentro: era afirmar um facto sobre elas, e
  // dava para encher uma casa de aliados antes de uma votação. Os outros entram por ato deles.
  if(action === 'createBiomeFromDraft') return attempt(() => {
    const d = S.draft; if(!d.name) return alert(t('alert_name_biome'));
    if(!d.condition || !d.condition.trim()) return alert(t('alert_need_entry_condition'));
    const name = d.name;
    createBiome(S.engine, name, S.current && S.engine.biomes[S.current] ? S.current : '', d.condition.trim());
    joinBiome(S.engine, S.me, name);
    pushLog(S, t('ev_grouped', personName(S.me), name, d.condition.trim()));
    S.draft = null; go('biome', name);
  });

  // --- casas dentro de casas (11.5-11.7) ---
  if(action === 'newSubBiome') return attempt(() => {
    const name = prompt(t('ask_subbiome_name')); if(!name) return;
    const condition = prompt(t('ask_entry_condition')); if(condition == null || !condition.trim()) return;
    createBiome(S.engine, name.trim(), id, condition.trim());   // 11.5: vazia, livre, sem autorização
    pushLog(S, t('ev_subbiome_created', personName(S.me), name.trim(), id));
    go('biome', name.trim());
  });
  if(action === 'nestExisting') return attempt(() => {
    const parentName = id;
    // só casas livres: 11.6 proíbe estar dentro de duas, e proíbe o ciclo
    const forbidden = descendantsOf(S.engine, parentName);
    const candidates = Object.keys(S.engine.biomes).filter(n =>
      n !== parentName && !S.engine.biomes[n].parent && !forbidden.has(n));
    if(!candidates.length) return alert(t('alert_no_nestable'));
    const pick = prompt(t('ask_nest_which', candidates.map((n, i) => (i + 1) + '. ' + n).join('\n')));
    const i = parseInt(pick, 10) - 1; if(isNaN(i) || !candidates[i]) return;
    const childName = candidates[i];
    approveNesting(childName, parentName);
  });
  if(action === 'detachBiome') return attempt(() => {
    const child = S.engine.biomes[id];
    if(!confirm(t('confirm_detach', id, child.parent))) return;
    const parentName = child.parent;
    const taken = detachBiome(S.engine, id);          // 11.7: livre, ninguém autoriza
    pushLog(S, t('ev_detached', id, parentName, taken));
    render();
  });

  if(action === 'newCollab') return attempt(() => {
    const others = Object.keys(S.engine.biomes).filter(n => n !== S.current);
    if(others.length < 1) return alert(t('alert_need_other_biome'));
    const pick = prompt(t('ask_which_biome', others.map((n, i) => (i + 1) + '. ' + n).join('\n')));
    const i = parseInt(pick, 10) - 1; if(isNaN(i) || !others[i]) return;
    const name = uid('collab');
    createCollaboration(S.engine, name, [...new Set([S.current || others[i], others[i]])]);
    pushLog(S, t('ev_proposed_collab', personName(S.me), S.current, others[i]));
    render();
  });
  if(action === 'joinCollab') return attempt(() => {
    const biomeName_ = x, collabName = id;
    const internalDomain = 'collab-join:' + collabName + ':' + biomeName_;
    if(!S.engine.domains[internalDomain]) createDomain(S.engine, internalDomain, biomeName_);
    if(!(S.me in S.engine.domains[internalDomain].declarations)) declareAffected(S.engine, S.me, internalDomain);
    const matterId = uid('join');
    openMatter(S.engine, internalDomain, matterId, S.me, 0);
    vote(S.engine, S.me, matterId, true);
    const result = closeMatter(S.engine, matterId);
    if(result !== 'approved') return alert(t('alert_collab_not_approved'));
    joinCollaboration(S.engine, biomeName_, collabName, matterId);
    pushLog(S, t('ev_joined_collab', biomeName_, collabName));
    render();
  });
  if(action === 'leaveCollab') return attempt(() => { const taken = leaveCollaboration(S.engine, x, id); pushLog(S, t('ev_left_collab', x, id, taken)); render(); });

  if(action === 'publish') return attempt(() => {
    const text = (composeText || '').trim(); if(!text) return alert(t('alert_write_something'));
    S.posts.unshift({ id: uid('post'), biome: id || '', by: S.me, text, ts: Date.now() });
    composeText = ''; render();
  });
}

/* 11.6 — aninhar exige a decisão interna das DUAS casas. Cada pessoa só pode aprovar pela
   casa a que pertence, por isso o pedido fica pendente até os dois lados terem votado: se o
   utilizador não pertencer aos dois, muda de pessoa nos controlos de teste e aprova o outro
   lado. A casa de cima vazia dispensa a sua parte (não há quem seja arrastado). O que decide
   é sempre o motor — isto aqui só recolhe as autorizações. */
function approveNesting(childName, parentName){
  const key = childName + '>' + parentName;
  S.pendingNesting = S.pendingNesting || {};
  const pending = S.pendingNesting[key] || {};
  const sideOf = biomeName_ => effectiveMembers(S.engine, biomeName_).has(S.me) ? biomeName_ : null;
  const side = sideOf(childName) || sideOf(parentName);
  if(!side) return alert(t('alert_rejected', 'não pertences a nenhuma das duas casas'));
  // decisão interna dessa casa: assunto próprio, votado e aprovado (padrão de 11.2)
  const internalDomain = 'nesting:' + key + ':' + side;
  if(!S.engine.domains[internalDomain]) createDomain(S.engine, internalDomain, side);
  if(!(S.me in S.engine.domains[internalDomain].declarations)) declareAffected(S.engine, S.me, internalDomain);
  const matterId = uid('nest');
  openMatter(S.engine, internalDomain, matterId, S.me, 0);
  vote(S.engine, S.me, matterId, true);
  if(closeMatter(S.engine, matterId) !== 'approved') return alert(t('alert_collab_not_approved'));
  pending[side === childName ? 'child' : 'parent'] = matterId;
  S.pendingNesting[key] = pending;
  pushLog(S, t('ev_nest_approved_side', personName(S.me), side));
  const parentEmpty = effectiveMembers(S.engine, parentName).size === 0;
  if(pending.child && (pending.parent || parentEmpty)){
    nestBiome(S.engine, childName, parentName, pending);
    delete S.pendingNesting[key];
    pushLog(S, t('ev_nested', childName, parentName));
    return go('biome', parentName);
  }
  alert(pending.child ? t('nesting_pending_child') : t('nesting_pending_parent'));
  render();
}

function go(screen, a, b, tab){ S.screen = screen; if(a !== undefined) S.current = a; if(b !== undefined) S.currentMatter = b; if(tab) S.biomeTab = tab; render(); }
function applyTheme(){ document.documentElement.dataset.theme = S.theme === 'dark' ? 'dark' : 'light'; }

const NAV = [['me', () => t('nav_me'), '&#9679;'], ['biomes', () => t('nav_biomes'), '&#9783;'], ['log', () => t('nav_log'), '&#9636;']];

function render(){
  applyTheme();
  const who = document.getElementById('who');
  if(who) who.innerHTML = Object.keys(S.engine.people).map(personId => '<option value="' + personId + '"' + (personId === S.me ? ' selected' : '') + '>' + escapeHtml(personName(personId)) + '</option>').join('');
  const clock = document.getElementById('clock');
  if(clock) clock.textContent = t('test_day', S.engine.tick);
  const langSel = document.getElementById('langSel'); if(langSel) langSel.value = S.lang;
  const themeSel = document.getElementById('themeSel'); if(themeSel) themeSel.value = S.theme;
  const map = { me: screenMe, biomes: screenBiomes, biome: screenBiome, builder: screenBuilder, matter: screenMatter, log: screenLog };
  document.getElementById('screen').innerHTML = (map[S.screen] || screenMe)();
  const navScreen = ({ biome: 'biomes', builder: 'me', matter: 'biomes' })[S.screen] || S.screen;
  const pendingCount = pendingItems().length;
  document.getElementById('nav').innerHTML = NAV.map(n => {
    const badge = (n[0] === 'me' && pendingCount) ? ' <span style="background:var(--info);color:#fff;border-radius:999px;font-size:9px;padding:0 5px">' + pendingCount + '</span>' : '';
    return '<button class="' + (navScreen === n[0] ? 'on' : '') + '" data-act="go" data-id="' + n[0] + '"><span class="ic">' + n[2] + '</span>' + n[1]() + badge + '</button>';
  }).join('');
  const testLabel = document.getElementById('testBarLabel'); if(testLabel) testLabel.textContent = t('test_bar_label');
  const advanceBtn = document.getElementById('advanceBtn'); if(advanceBtn) advanceBtn.textContent = t('test_advance');
  const resetBtn = document.getElementById('resetBtn'); if(resetBtn) resetBtn.textContent = t('test_reset');
  const clearBtn = document.getElementById('clearBtn'); if(clearBtn) clearBtn.textContent = t('test_clear');
  saveState();
}
document.body.addEventListener('click', function(e){
  const el = e.target.closest('[data-act]'); if(!el) return;
  dispatch(el.dataset.act, el.dataset.id, el.dataset.x);
});
render();
