'use strict';
const VERSION = 'comum_app v3.0';
/* config.js — v6.1 parameters ([N]/[G] values, boundaries, countable-works table).
   Mirrors simulacao/motor/config.py in substance; names are English here (traceability
   is by Constitution article number in each comment, not by matching the Python spelling). */

const CONFIG = {
  // 2.3 — slow door: a late declaration counts if made within this many days of opening
  SLOW_DOOR_DAYS: 14,
  // 3.4 — nobody accumulates, by vote delegation, more than this share of a domain's weight
  DELEGATION_CAP: 1 / 3,
  // 3.3 / 10.9 — minimum proven contribution to receive a whole-domain delegation or trade without history
  TRUST_THRESHOLD: 2,
  // 3.8 — nobody pays more than this fraction of what their contribution is worth today
  APPORTIONMENT_CAP: 0.10,
  // 6.2 — common-path amendments
  COMMON_SUPERMAJORITY: 2 / 3, COMMON_AMENDMENT_BASE_DAYS: 30,
  // 6.3 — core-path amendments (touches the six non-negotiable properties)
  CORE_SUPERMAJORITY: 4 / 5, CORE_AMENDMENT_BASE_DAYS: 90,
  // 4.3 — silence needed for an end-of-membership record to take effect
  MEMBERSHIP_SILENCE_DAYS: 180, CATASTROPHE_SILENCE_DAYS: 14,
  // 7.13 — catastrophe: a fraction of a place's people unserved for this many days
  CATASTROPHE_FRACTION: 1 / 3, CATASTROPHE_DAYS: 7,
  // 3.7 — non-objection fast track for small, reversible acts
  OBJECTION_WINDOW_DAYS: 7, OBJECTION_COST_CAP: 0.05,
  // 10.6 / 10.7 — credit base, equal for anyone who has ever contributed, capped in aggregate
  BASE_FRACTION: 0.10, BASE_POOL_CAP_MIN: 0.10, BASE_POOL_CAP_MAX: 0.20,
  // A perda de valor do dinheiro parado saiu na v6.1 (04/08): com ela foram-se DEMURRAGE_RATE,
  // DEMURRAGE_CADENCE_DAYS, EXEMPT_CONTRIBUTION e a fronteira que lhes correspondia.
  // 9.2 / 9.3 — reserve for the minimum + reinforced mode
  RESERVE_BASE_DAYS: 30, RESERVE_ALERT_TRIGGER: 0.80, REINFORCED_MODE_DAYS: 180,
  PERCENTILE_MARGIN: 1.25, PERCENTILE_WINDOW_DAYS: 365,
  // 8.1 — the tap's safety margin above the minimum's cost (the rate formula itself is fixed, see commons.js:tapRate)
  TAP_MARGIN: 0.10, PERIOD_REVENUE: 200,
  // 7.8 — price the commons accepts rises while a need has no supplier
  SUPPLY_PREMIUM_STEP: 0.50, SUPPLY_PREMIUM_MAX: 5, SUPPLY_PREMIUM_CADENCE_DAYS: 7,
  // 14.3 — fault ladder: warning -> combined consequence -> suspension of surplus at this grade
  SUSPENSION_GRADE: 3,
  // 11.1 — one-off founding endowment
  GENESIS_ENDOWMENT: 200,
  // App-only: needs renew after this many days (demo UX choice, see main.js notes; the test
  // engine in simulacao/ keeps this off by default so historical measurements stay comparable)
  NEED_RENEWAL_DAYS: 30,
  // App-only physics: producing costs time, caps how much work one person can log per day
  WORK_PER_DAY_CAP: 200,

  // 7.1 — the seven needs of the minimum, in capacitation order (content AND order are [N])
  NEEDS_ORDER: ['water_food', 'shelter', 'health', 'energy', 'education', 'communication', 'transport'],

  // 9.4 — the table of countable contributions ("the ruler"); structural, core-only to change
  WORKS: { meal_served: 1, table_repaired: 2, class_taught: 3, concert: 10, commons_service: 1 },

  // 6.3 — parameters that belong to the core (their own thresholds included, so the core can't
  // be captured in two steps by first loosening the common path)
  CORE_PARAMETERS: new Set([
    'NEEDS_ORDER', 'MEMBERSHIP_SILENCE_DAYS', 'CATASTROPHE_FRACTION', 'CATASTROPHE_DAYS',
    'CATASTROPHE_SILENCE_DAYS', 'APPORTIONMENT_CAP', 'SLOW_DOOR_DAYS', 'DELEGATION_CAP',
    'COMMON_SUPERMAJORITY', 'COMMON_AMENDMENT_BASE_DAYS',
    'CORE_SUPERMAJORITY', 'CORE_AMENDMENT_BASE_DAYS',
  ]),

  // Anexo A.2 — admissible interval for each [G] value; 'structural' = the ruler itself, always core
  BOUNDARIES: {
    OBJECTION_COST_CAP: [0.01, 0.10], OBJECTION_WINDOW_DAYS: [3, 30],
    WORKS: 'structural',
    BASE_FRACTION: [0.01, 0.5], BASE_POOL_CAP_MIN: [0.01, 0.5], BASE_POOL_CAP_MAX: [0.01, 0.5],
    TAP_MARGIN: [0.01, 0.5],
    RESERVE_BASE_DAYS: [7, 365], RESERVE_ALERT_TRIGGER: [0.5, 0.99], REINFORCED_MODE_DAYS: [30, 720],
    TRUST_THRESHOLD: [1, null], SUSPENSION_GRADE: [2, 5],
    SUPPLY_PREMIUM_STEP: [0.01, 1], SUPPLY_PREMIUM_MAX: [1, 10], SUPPLY_PREMIUM_CADENCE_DAYS: [1, 90],
  },
};

// Special account ids (start with the shared prefix so isCollectiveAccount() recognizes them)
const COMMONS_ACCOUNT = '__commons__';
const BRIDGE_ACCOUNT = '__bridge__';
const UNCOLLECTIBLE_ACCOUNT = '__uncollectible__';
const ROOT_BIOME = 'commons';

const revenueAccountForBiome = name => '__revenue_' + name + '__';
const collabAccountFor = name => '__collab_' + name + '__';
const isCollectiveAccount = id => id.startsWith('__');

class RejectedAction extends Error {}
