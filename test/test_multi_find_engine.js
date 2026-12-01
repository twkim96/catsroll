"use strict";

const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const TrackEngine = require(
  "../lib/battle-cats-rolls/asset/track-engine.js").TrackEngine;
const FindEngine = require(
  "../lib/battle-cats-rolls/asset/multi-find-engine.js");

function pool(options) {
  const opts = options || {};
  const slots = opts.slots || {
    2: [1, 2, 1, 3],
    3: [10, 11],
    4: [100, 101, 102],
    5: [200]
  };
  const cats = {};
  Object.keys(slots).forEach((rarity) => {
    slots[rarity].forEach((id) => {
      cats[id] = cats[id] || {name: [`Cat ${id}`], rarity: Number(rarity)};
    });
  });
  return {
    exist: true,
    base: 10000,
    platinum: opts.platinum || false,
    rates: opts.rates || {rare: 7000, supa: 2000, uber: 900, legend: 100},
    guaranteed_rolls: opts.guaranteedRolls == null ? 11 : opts.guaranteedRolls,
    slots,
    cats
  };
}

function actualFirst(track, last) {
  const rolled = track.cats[0][0];
  if (last && rolled.id === last && rolled.rerolled) return rolled.rerolled;
  return rolled;
}

// The isolated transition engine must stay byte-for-byte aligned with the
// existing client Gacha implementation for ordinary, hidden-R, and G results.
[1, 42, 2390649859, 3671843074, 4275004160].forEach((seed) => {
  const eventPool = pool();
  const first = FindEngine.simulateRegular(eventPool, seed, 0, 0, 0);
  [0, first.originalId].forEach((last) => {
    const simulated = FindEngine.simulateRegular(eventPool, seed, 0, last, 0);
    const track = TrackEngine.buildTracks(eventPool, seed, {
      count: 40,
      last,
      guaranteedRolls: 11,
      findCat: false
    });
    const actual = actualFirst(track, last);
    assert.strictEqual(simulated.id, actual.id, `regular id seed=${seed} last=${last}`);
    assert.strictEqual(simulated.resultLabel, actual.number(),
      `regular label seed=${seed} last=${last}`);
    assert.strictEqual(simulated.next, actual.next.number().replace(/R/g, ""),
      `regular next seed=${seed} last=${last}`);

    const guaranteed = FindEngine.simulateGuaranteed(
      eventPool, seed, 0, last, 200, 0);
    assert(actual.guaranteed, `guaranteed exists seed=${seed} last=${last}`);
    assert.strictEqual(guaranteed.pulls[10].id, actual.guaranteed.id,
      `guaranteed id seed=${seed} last=${last}`);
    assert.strictEqual(guaranteed.guaranteedLabel, actual.guaranteed.number(),
      `guaranteed label seed=${seed} last=${last}`);
    assert.strictEqual(guaranteed.next, actual.guaranteed.next.number(),
      `guaranteed next seed=${seed} last=${last}`);
  });
});

[2, 7, 15].forEach((guaranteedRolls) => {
  const eventPool = pool({guaranteedRolls});
  const guaranteed = FindEngine.simulateGuaranteed(
    eventPool, 3671843074, 0, 0, 200, 0);
  const track = TrackEngine.buildTracks(eventPool, 3671843074, {
    count: 40,
    guaranteedRolls,
    findCat: false
  });
  const actual = track.cats[0][0].guaranteed;
  assert(actual, `guaranteed exists for simulated ${guaranteedRolls}`);
  assert.strictEqual(guaranteed.pulls.length, guaranteedRolls,
    `simulated ${guaranteedRolls} uses the selected pull count`);
  assert.strictEqual(guaranteed.pulls[guaranteed.pulls.length - 1].id, actual.id,
    `simulated ${guaranteedRolls} matches TrackEngine`);
  assert.strictEqual(guaranteed.guaranteedLabel, actual.number(),
    `simulated ${guaranteedRolls} keeps the guaranteed label`);
});

const eventUber = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [100], 5: []}
});
const platinum = pool({
  platinum: "platinum",
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [100, 200], 5: []}
});

function search(overrides) {
  return FindEngine.search(Object.assign({
    seed: 1,
    count: 50,
    last: 0,
    optimization: "distance",
    maxPlatinum: 3,
    maxGuaranteed: 0,
    events: [{lang: "kr", event: "event", label: "Event", pool: eventUber}],
    ticket: {event: "platinum", label: "Platinum", pool: platinum},
    targets: [{cat_id: 100, allow_ticket: true}]
  }, overrides || {}));
}

const multiFindSource = fs.readFileSync(require.resolve(
  "../lib/battle-cats-rolls/asset/multi-find.js"), "utf8");
const ticketPolicy = {
  data: {
    regions: {
      kr: {events: []},
      jp: {events: []}
    }
  }
};
const eventInfoStart = multiFindSource.indexOf("  function eventInfo(");
const eventInfoEnd = multiFindSource.indexOf("  function seriesInfo(",
  eventInfoStart);
const ticketPolicyStart = multiFindSource.indexOf("  function selectedTicketPools(");
const ticketPolicyEnd = multiFindSource.indexOf("  function startSearch(",
  ticketPolicyStart);
assert(eventInfoStart >= 0 && eventInfoEnd > eventInfoStart);
assert(ticketPolicyStart >= 0 && ticketPolicyEnd > ticketPolicyStart);
vm.runInNewContext(multiFindSource.slice(eventInfoStart, eventInfoEnd) +
  multiFindSource.slice(ticketPolicyStart, ticketPolicyEnd), ticketPolicy);

function ticketRow(lang, event, kind, title) {
  ticketPolicy.data.regions[lang].events.push({event});
  return {
    lang,
    event,
    title,
    pool: {exist: true, platinum: kind}
  };
}

const fallbackTickets = {
  platinum: {event: "kr-fallback-pt", label: "KR PT", pool: platinum},
  legend: {event: "kr-fallback-lt", label: "KR LT",
    pool: pool({platinum: "legend"})}
};
const firstTicketRows = [ticketRow("kr", "kr-event", null, "KR"),
  ticketRow("jp", "jp-pt", "platinum", "JP PT"),
  ticketRow("kr", "kr-pt", "platinum", "KR PT"),
  ticketRow("jp", "jp-lt", "legend", "JP LT"),
  ticketRow("kr", "kr-lt", "legend", "KR LT")];
let selectedTickets = ticketPolicy.selectedTicketPools(
  {rows: firstTicketRows},
  {tickets: fallbackTickets}, "kr");
assert.deepStrictEqual(Array.from(selectedTickets, (ticket) => ticket.event),
  ["jp-pt", "jp-lt"],
  "the first selected ticket pool wins independently for each ticket type");
assert.strictEqual(selectedTickets[0].pool, firstTicketRows[1].pool,
  "a selected ticket uses its actual pool instead of a regional fallback");
assert.strictEqual(selectedTickets[1].pool, firstTicketRows[3].pool);
selectedTickets = ticketPolicy.selectedTicketPools(
  {rows: firstTicketRows.slice().reverse()}, {tickets: fallbackTickets}, "kr");
assert.deepStrictEqual(Array.from(selectedTickets, (ticket) => ticket.event),
  ["kr-pt", "kr-lt"], "reordering rows changes the selected ticket pools");
selectedTickets = ticketPolicy.selectedTicketPools(
  {rows: [firstTicketRows[0], firstTicketRows[1]]},
  {tickets: fallbackTickets}, "kr");
assert.deepStrictEqual(Array.from(selectedTickets, (ticket) => ticket.event),
  ["jp-pt", "kr-fallback-lt"],
  "a directly selected ticket overrides only its own type's fallback");
selectedTickets = ticketPolicy.selectedTicketPools(
  {rows: [firstTicketRows[0]]},
  {tickets: fallbackTickets}, "kr");
assert.deepStrictEqual(Array.from(selectedTickets, (ticket) => ticket.event),
  ["kr-fallback-pt", "kr-fallback-lt"],
  "ticket fallbacks use the first selected region");
assert(selectedTickets.every((ticket) => ticket.lang === "kr"));
assert.strictEqual(selectedTickets[0].pool, fallbackTickets.platinum.pool);
assert.strictEqual(selectedTickets[1].pool, fallbackTickets.legend.pool);

const markedRegions = [];
const routeCells = ["kr", "jp"].map((lang) => ({
  dataset: {routeEvent: "shared-event", routePosition: "1A", routeLang: lang},
  classList: {add() {}},
  appendChild() { markedRegions.push(lang); }
}));
const markPolicy = {
  clearRouteMarks() {},
  routeScheduleValid() { return true; },
  basePosition(position) { return position; },
  acquiredNames() { return ["Target"]; },
  pawHtml() { return "marker"; },
  doc: {
    createElement() {
      return {childNodes: [], insertAdjacentHTML() { this.childNodes.push({}); }};
    }
  }
};
const markPolicyStart = multiFindSource.indexOf("  function applyRouteMarks(");
const markPolicyEnd = multiFindSource.indexOf("  function routeIsDrawn(",
  markPolicyStart);
assert(markPolicyStart >= 0 && markPolicyEnd > markPolicyStart);
vm.runInNewContext(multiFindSource.slice(markPolicyStart, markPolicyEnd), markPolicy);
markPolicy.applyRouteMarks([
  {type: "roll", lang: "jp", event: "shared-event", start: "1A"}
], {
  querySelectorAll(selector) {
    return selector === "[data-route-event][data-route-position]" ? routeCells : [];
  }
});
assert.deepStrictEqual(markedRegions, ["jp"],
  "route markers distinguish regions even when event IDs match");

// A platinum-allowed target is still satisfied by an event result first; the
// ticket result costs +1 and only wins when the primary destination improves.
let result = search();
assert.strictEqual(result.status, "success");
assert.strictEqual(result.cost, 0.02);
assert.strictEqual(result.regularUses, 1);
assert.strictEqual(result.ticketUses, 0);
assert.strictEqual(result.actions[0].type, "roll");

result = search({
  events: [{lang: "kr", event: "event", label: "Event", pool: eventUber}],
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.cost, 1);
assert.strictEqual(result.ticketUses, 1);
assert.strictEqual(result.actions[0].type, "ticket");
assert.strictEqual(result.actions[0].cost, 1);

result = search({
  count: 1,
  maxPlatinum: 1,
  tickets: [{lang: "jp", event: "jp-platinum", label: "JP Platinum",
    kind: "platinum", pool: platinum}],
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "success",
  "a selected JP ticket can be used with a KR regular banner");
assert.strictEqual(result.actions[0].event, "jp-platinum");
assert.strictEqual(result.actions[0].lang, "jp");

result = search({
  targets: [{cat_id: 200, allow_ticket: false}]
});
assert.strictEqual(result.status, "impossible");

const limitedRare = pool({
  rates: {rare: 10000, supa: 0, uber: 0, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [777], 3: [], 4: [], 5: []}
});
result = search({
  maxPlatinum: 0,
  events: [{lang: "kr", event: "rare", label: "Rare", pool: limitedRare}],
  ticket: null,
  targets: [{cat_id: 777, allow_ticket: false}]
});
assert.strictEqual(result.status, "success",
  "non-regular rare targets pass preflight and can be found");
assert.strictEqual(result.actions[0].catId, 777);
assert.strictEqual(result.actions[0].rarity, FindEngine.RARE);

const rerolledRare = pool({
  rates: {rare: 10000, supa: 0, uber: 0, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [1, 2], 3: [], 4: [], 5: []}
});
const rerolledTarget = FindEngine.simulateRegular(rerolledRare, 2, 0, 1, 0);
assert.strictEqual(rerolledTarget.originalId, 1);
assert.strictEqual(rerolledTarget.id, 2);
assert.strictEqual(rerolledTarget.rerolled, true);
result = search({
  seed: 2,
  count: 1,
  last: 1,
  maxPlatinum: 0,
  events: [{lang: "kr", event: "rare-r", label: "Rare R", pool: rerolledRare}],
  ticket: null,
  targets: [{cat_id: 1, allow_ticket: false}]
});
assert.strictEqual(result.status, "impossible",
  "a duplicated rare target is not credited when the actual result rerolls away");

const earlySchedulePool = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [100, 900], 5: []}
});
const lateSchedulePool = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [901, 200], 5: []}
});
function scheduleSearch(scheduleAware, earlyEnd) {
  return search({
    seed: 4,
    count: 2,
    optimization: "distance",
    maxPlatinum: 0,
    maxLegendTicket: 0,
    maxGuaranteed: 0,
    scheduleAware: scheduleAware,
    events: [
      {lang: "kr", event: "early", label: "Early",
        start_on: "2026-09-14", end_on: earlyEnd, pool: earlySchedulePool},
      {lang: "kr", event: "late", label: "Late",
        start_on: "2026-09-18", end_on: "2026-09-22", pool: lateSchedulePool}
    ],
    ticket: null,
    targets: [
      {cat_id: 100, allow_ticket: false},
      {cat_id: 200, allow_ticket: false}
    ]
  });
}
result = scheduleSearch(false, "2026-09-18");
assert.strictEqual(result.status, "success");
assert.deepStrictEqual(result.actions.map((action) => action.event), ["late", "early"],
  "free schedule search may look at future and earlier banners in either order");
result = scheduleSearch(true, "2026-09-18");
assert.strictEqual(result.status, "impossible",
  "same-day end/start boundaries do not overlap in sequential schedule mode");
result = scheduleSearch(true, "2026-09-19");
assert.strictEqual(result.status, "success");
assert.deepStrictEqual(result.actions.map((action) => action.event), ["late", "early"],
  "banners with at least one real overlapping date may still be mixed");
assert(result.actions.every((action) => action.scheduleDay != null &&
  action.scheduleStartDay != null && action.scheduleEndDay != null),
"schedule-aware actions carry their resolved day and banner window for route drawing");
result = search({
  seed: 4,
  count: 2,
  optimization: "distance",
  maxPlatinum: 0,
  maxLegendTicket: 0,
  maxGuaranteed: 0,
  scheduleAware: true,
  events: [{lang: "kr", event: "undated", label: "Undated",
    pool: earlySchedulePool}],
  ticket: null,
  targets: [{cat_id: 100, allow_ticket: false}]
});
assert.strictEqual(result.status, "impossible",
  "schedule-aware search fails closed when a banner has no usable date window");

const eventLater = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [100, 200], 5: []}
});
const ticketNow = pool({
  platinum: "platinum",
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [200], 5: []}
});
let closerSeed = 1;
for (; closerSeed < 100000; closerSeed += 1) {
  const first = FindEngine.simulateRegular(eventLater, closerSeed, 0, 0, 0);
  const second = FindEngine.simulateRegular(
    eventLater, closerSeed, first.nextOffset, first.lastRareId, 0);
  if (first.id !== 200 && second.id === 200) break;
}
result = search({
  seed: closerSeed,
  events: [{lang: "kr", event: "later", label: "Later", pool: eventLater}],
  ticket: {event: "ticket", label: "Ticket", pool: ticketNow},
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.actions[0].type, "ticket");
assert.strictEqual(result.cost, 1,
  "a closer platinum result beats a farther low-cost event result");

result = search({
  seed: closerSeed,
  optimization: "cost",
  events: [{lang: "kr", event: "later", label: "Later", pool: eventLater}],
  ticket: {event: "ticket", label: "Ticket", pool: ticketNow},
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.actions[0].type, "roll");
assert.strictEqual(result.ticketUses, 0);
assert.strictEqual(result.regularUses, 2);
assert.strictEqual(result.cost, 0.04,
  "minimum-cost mode prefers a farther event result over platinum");
assert.strictEqual(result.regularUnitCost, 0.02);

result = search({
  seed: closerSeed,
  optimization: "cost40",
  events: [{lang: "kr", event: "later", label: "Later", pool: eventLater}],
  ticket: {event: "ticket", label: "Ticket", pool: ticketNow},
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.regularUses, 2);
assert.strictEqual(result.regularUnitCost, 0.027);
assert.strictEqual(result.cost, 0.054,
  "minimum-cost(40) values each rare ticket at 0.027");

result = search({
  seed: closerSeed,
  optimization: "cost50",
  events: [{lang: "kr", event: "later", label: "Later", pool: eventLater}],
  ticket: {event: "ticket", label: "Ticket", pool: ticketNow},
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.regularUses, 2);
assert.strictEqual(result.regularUnitCost, 0.033);
assert.strictEqual(result.cost, 0.066,
  "minimum-cost(50) values each rare ticket at 0.033");

result = search({
  seed: closerSeed,
  optimization: undefined,
  events: [{lang: "kr", event: "later", label: "Later", pool: eventLater}],
  ticket: {event: "ticket", label: "Ticket", pool: ticketNow},
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.actions[0].type, "roll",
  "minimum cost is the engine default");

result = search({
  maxPlatinum: 0,
  events: [{lang: "kr", event: "event", label: "Event", pool: eventUber}],
  targets: [{cat_id: 200, allow_ticket: true}]
});
assert.strictEqual(result.status, "impossible",
  "the platinum maximum is an actual usage limit");

// Platinum and legend-ticket banners are separate paid resources. Neither can
// masquerade as an ordinary rare-ticket event; platinum costs +1, legend +2.
const legendTicket = pool({
  platinum: "legend",
  rates: {rare: 0, supa: 0, uber: 0, legend: 10000},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [], 5: [400]}
});
result = search({
  maxPlatinum: 0,
  maxLegendTicket: 0,
  events: [{lang: "kr", event: "pt-as-event", label: "PT", pool: platinum}],
  ticket: null,
  targets: [{cat_id: 100, allow_ticket: false}]
});
assert.strictEqual(result.status, "impossible",
  "a platinum banner is never treated as a regular rare-ticket event");

result = search({
  maxPlatinum: 0,
  maxLegendTicket: 1,
  tickets: [{
    lang: "kr", event: "legend-ticket", kind: "legend",
    label: "Legend Ticket", pool: legendTicket
  }],
  targets: [{cat_id: 400, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.cost, 2);
assert.strictEqual(result.platinumUses, 0);
assert.strictEqual(result.legendTicketUses, 1);
assert.strictEqual(result.actions[0].ticketKind, "legend");
assert.strictEqual(result.actions[0].cost, 2);

result = search({
  maxPlatinum: 1,
  maxLegendTicket: 1,
  tickets: [
    {lang: "kr", event: "pt", kind: "platinum", label: "PT", pool: platinum},
    {lang: "kr", event: "lt", kind: "legend", label: "LT", pool: legendTicket}
  ],
  targets: [
    {cat_id: 200, allow_ticket: true},
    {cat_id: 400, allow_ticket: true}
  ]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.cost, 3);
assert.strictEqual(result.baseCost, 3);
assert.strictEqual(result.ticketUses, 2);
assert.strictEqual(result.platinumUses, 1);
assert.strictEqual(result.legendTicketUses, 1);

const guaranteedPool = pool({
  rates: {rare: 10000, supa: 0, uber: 0, legend: 0},
  guaranteedRolls: 11,
  slots: {2: [1, 2, 3], 3: [], 4: [300], 5: []}
});
result = search({
  count: 30,
  maxPlatinum: 0,
  maxGuaranteed: 1,
  events: [{lang: "kr", event: "g", label: "Guaranteed", pool: guaranteedPool}],
  ticket: null,
  targets: [{cat_id: 300, allow_ticket: false}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.cost, 1);
assert.strictEqual(result.guaranteedUses, 1);
assert(result.actions.some((action) => action.type === "guaranteed"));
const guaranteedAction = result.actions.find((action) => action.type === "guaranteed");
assert.strictEqual(guaranteedAction.routePulls.length, 11);
assert.strictEqual(guaranteedAction.routePulls[10].guaranteed, true);
assert.strictEqual(guaranteedAction.routePulls[10].resultLabel,
  guaranteedAction.guaranteedLabel);

[2, 7, 15].forEach((guaranteedRolls) => {
  result = search({
    count: 30,
    maxPlatinum: 0,
    maxGuaranteed: 1,
    events: [{lang: "kr", event: "g", label: "Guaranteed", pool: Object.assign(
      {}, guaranteedPool, {guaranteed_rolls: guaranteedRolls})}],
    ticket: null,
    targets: [{cat_id: 300, allow_ticket: false}]
  });
  assert.strictEqual(result.status, "success",
    `search supports simulated ${guaranteedRolls}`);
  const action = result.actions.find((candidate) =>
    candidate.type === "guaranteed");
  assert(action, `search returns simulated ${guaranteedRolls}`);
  assert.strictEqual(action.routePulls.length, guaranteedRolls,
    `search keeps the simulated ${guaranteedRolls} pull count`);
});

result = search({
  count: 30,
  optimization: "balance",
  maxPlatinum: 0,
  maxGuaranteed: 1,
  events: [{lang: "kr", event: "g", label: "Guaranteed", pool: guaranteedPool}],
  ticket: null,
  targets: [{cat_id: 300, allow_ticket: false}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.baseCost, 1);
assert.strictEqual(result.uberDraws, 1);
assert.strictEqual(result.balanceCredit, 0.14);
assert.strictEqual(result.cost, 0.86);

const legendTargetPool = pool({
  rates: {rare: 0, supa: 0, uber: 0, legend: 10000},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [], 5: [400]}
});
result = search({
  optimization: "balance",
  maxPlatinum: 0,
  events: [{lang: "kr", event: "legend", label: "Legend", pool: legendTargetPool}],
  ticket: null,
  targets: [{cat_id: 400, allow_ticket: false}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.legendDraws, 1);
assert.strictEqual(result.balanceCredit, 0.14,
  "legend rares use the same greedy credit as ubers");
assert.strictEqual(result.rawCost, -0.12);
assert.strictEqual(result.cost, 0,
  "balanced score is floored at zero to avoid farming negative cost");

const balanceSupaPool = pool({
  rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [700], 4: [], 5: []}
});
const balanceUberPool = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [800], 5: []}
});
const balanceDelayedTargetPool = pool({
  rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [500, 501], 4: [], 5: []}
});
const balanceBase = {
  seed: 5,
  count: 5,
  optimization: "balance",
  maxPlatinum: 0,
  maxLegendTicket: 0,
  maxGuaranteed: 0,
  ticket: null,
  targets: [{cat_id: 501, allow_ticket: false}]
};
const balanceSupaFirst = search(Object.assign({}, balanceBase, {
  events: [
    {lang: "kr", event: "supa", label: "Supa", pool: balanceSupaPool},
    {lang: "kr", event: "uber", label: "Uber", pool: balanceUberPool},
    {lang: "kr", event: "target", label: "Target", pool: balanceDelayedTargetPool}
  ]
}));
const balanceUberFirst = search(Object.assign({}, balanceBase, {
  events: [
    {lang: "kr", event: "uber", label: "Uber", pool: balanceUberPool},
    {lang: "kr", event: "supa", label: "Supa", pool: balanceSupaPool},
    {lang: "kr", event: "target", label: "Target", pool: balanceDelayedTargetPool}
  ]
}));
assert.strictEqual(balanceSupaFirst.status, "success");
assert.strictEqual(balanceUberFirst.status, "success");
assert.strictEqual(balanceSupaFirst.rawCost, -0.1);
assert.strictEqual(balanceUberFirst.rawCost, -0.1,
  "greedy equivalent-state dedupe must not depend on banner order");
assert.strictEqual(balanceSupaFirst.actions[0].event, "uber");
assert.strictEqual(balanceUberFirst.actions[0].event, "uber");

const balanceGuaranteedUberIds = Array.from({length: 20}, (_, index) => 900 + index);
const balanceGuaranteedSupaPool = pool({
  rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
  guaranteedRolls: 11,
  slots: {2: [], 3: [700], 4: balanceGuaranteedUberIds, 5: []}
});
const balanceGuaranteedUberPool = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 11,
  slots: {2: [], 3: [], 4: balanceGuaranteedUberIds, 5: []}
});
const balanceGuaranteedBase = {
  seed: 5,
  count: 11,
  optimization: "balance",
  maxPlatinum: 0,
  maxLegendTicket: 0,
  maxGuaranteed: 1,
  ticket: null,
  targets: [{cat_id: 900, allow_ticket: false}]
};
const balanceGuaranteedSupaFirst = search(Object.assign({}, balanceGuaranteedBase, {
  events: [
    {lang: "kr", event: "g-supa", label: "G Supa", pool: balanceGuaranteedSupaPool},
    {lang: "kr", event: "g-uber", label: "G Uber", pool: balanceGuaranteedUberPool}
  ]
}));
const balanceGuaranteedUberFirst = search(Object.assign({}, balanceGuaranteedBase, {
  events: [
    {lang: "kr", event: "g-uber", label: "G Uber", pool: balanceGuaranteedUberPool},
    {lang: "kr", event: "g-supa", label: "G Supa", pool: balanceGuaranteedSupaPool}
  ]
}));
assert.strictEqual(balanceGuaranteedSupaFirst.status, "success");
assert.strictEqual(balanceGuaranteedUberFirst.status, "success");
assert.strictEqual(balanceGuaranteedSupaFirst.actions[0].event, "g-uber");
assert.strictEqual(balanceGuaranteedUberFirst.actions[0].event, "g-uber",
  "greedy guaranteed dedupe must not depend on banner order");
assert.strictEqual(balanceGuaranteedSupaFirst.uberDraws, 11);
assert.strictEqual(balanceGuaranteedUberFirst.rawCost, -0.54);

const tieBreakTarget = {
  lang: "kr", event: "target", pool: balanceDelayedTargetPool
};
const tieBreakInput = {
  seed: 8,
  count: 3,
  targets: [{cat_id: 501, allow_ticket: false}],
  events: [
    {lang: "kr", event: "legend", pool: {...legendTicket, platinum: false}},
    {lang: "kr", event: "uber", pool: balanceUberPool},
    tieBreakTarget
  ],
  ticket: null,
  maxPlatinum: 0
};
for (const [optimization, expectedCost] of [
  ["cost", 60], ["cost40", 81], ["cost50", 99], ["distance", 60]
]) {
  const route = search({...tieBreakInput, optimization});
  assert.strictEqual(route.status, "success");
  assert.strictEqual(route.nextOffset, 6);
  assert.strictEqual(route.costUnits, expectedCost);
  assert.strictEqual(route.uberDraws, 2, `${optimization} counts both copies`);
  assert.deepStrictEqual(route.actions.map(action => action.catId), [800, 800, 501]);
}

const ticketTieBreak = {
  ...tieBreakInput,
  events: [tieBreakTarget],
  maxPlatinum: 1,
  ticket: {event: "pt", pool: platinum}
};
const shortestWithTicket = search({...ticketTieBreak, optimization: "distance"});
const cheapestWithoutTicket = search({...ticketTieBreak, optimization: "cost"});
assert.strictEqual(shortestWithTicket.nextOffset, 6);
assert.strictEqual(shortestWithTicket.platinumUses, 1,
  "an allowed ticket can improve the Uber count at the same distance");
assert.strictEqual(shortestWithTicket.uberDraws, 1);
assert.strictEqual(cheapestWithoutTicket.nextOffset, 6);
assert.strictEqual(cheapestWithoutTicket.costUnits, 60);
assert.strictEqual(cheapestWithoutTicket.platinumUses, 0,
  "a higher Uber count cannot increase the minimum cost");

const guaranteedTieBreak = {
  seed: 75,
  count: 7,
  maxGuaranteed: 1,
  maxPlatinum: 0,
  ticket: null,
  targets: [{cat_id: 909, allow_ticket: false}],
  events: [
    {event: "short", pool: {...balanceGuaranteedSupaPool, guaranteed_rolls: 2}},
    {event: "long-supa", pool: {...balanceGuaranteedSupaPool, guaranteed_rolls: 7}},
    {event: "long-uber", pool: {...balanceGuaranteedUberPool, guaranteed_rolls: 7}}
  ]
};
for (const optimization of ["cost", "cost40", "cost50", "distance"]) {
  const route = search({...guaranteedTieBreak, optimization});
  assert.strictEqual(route.status, "success");
  assert.strictEqual(route.costUnits, 1000);
  if (optimization === "distance") {
    assert.strictEqual(route.nextOffset, 3, "more Ubers cannot extend the shortest route");
    assert.strictEqual(route.uberDraws, 1);
  } else {
    assert.strictEqual(route.nextOffset, 13, "equal-cost routes can end farther away");
    assert.strictEqual(route.uberDraws, 7);
    assert.strictEqual(route.actions[0].event, "long-uber");
  }
}

const extraInput = {
  ...tieBreakInput,
  optimization: "extra",
  count: 14
};
const extra = search(extraInput);
assert.strictEqual(extra.status, "success");
assert.strictEqual(extra.baselineDraws, 3);
assert.strictEqual(extra.baselineUberDraws, 2);
assert.strictEqual(extra.maxExtraDraws, 5);
assert.strictEqual(extra.totalDraws, 8);
assert.strictEqual(extra.uberDraws, 7);
assert.deepStrictEqual(extra.extraMilestones, [
  {totalDraws: 6, uberDraws: 5},
  {totalDraws: 8, uberDraws: 7}
]);
assert.strictEqual(extra.actions.at(-1).catId, 501,
  "the route ends at the action that finishes the targets");

const lowerExtra = search({...extraInput, maxExtraDraws: 4});
assert.strictEqual(lowerExtra.totalDraws, 6);
assert.strictEqual(lowerExtra.uberDraws, 5);
assert.deepStrictEqual(lowerExtra.extraMilestones, [{totalDraws: 6, uberDraws: 5}]);
const noExtra = search({...extraInput, maxExtraDraws: 0});
assert.strictEqual(noExtra.totalDraws, 3);
assert.strictEqual(noExtra.uberDraws, 2);
assert.deepStrictEqual(noExtra.extraMilestones, []);

const boundedPremium = search({
  ...extraInput,
  events: [
    tieBreakTarget,
    {event: "g", pool: {...balanceGuaranteedSupaPool, guaranteed_rolls: 2}}
  ],
  tickets: [
    {event: "pt", pool: platinum},
    {event: "lt", pool: {...platinum, platinum: "legend"}}
  ],
  maxGuaranteed: 1,
  maxPlatinum: 1,
  maxLegendTicket: 1
});
assert.strictEqual(boundedPremium.status, "success");
assert.strictEqual(boundedPremium.totalDraws, 3);
assert.strictEqual(boundedPremium.uberDraws, 0);
assert.strictEqual(boundedPremium.guaranteedUses, 0);
assert.strictEqual(boundedPremium.platinumUses, 0);
assert.strictEqual(boundedPremium.legendTicketUses, 0);

const guaranteedExtra = search({...guaranteedTieBreak, optimization: "extra"});
assert.strictEqual(guaranteedExtra.baselineDraws, 7);
assert.strictEqual(guaranteedExtra.totalDraws, 7,
  "guaranteed bundles count each pull through the guaranteed result");
assert.strictEqual(guaranteedExtra.guaranteedUses, 1);

const sameDestinationGuarantees = [
  {event: "fifteen", pool: pool({
    rates: {supa: 10000},
    guaranteedRolls: 15,
    slots: {3: [10], 4: [99]}
  })},
  {event: "eleven", pool: pool({
    rates: {rare: 10000},
    guaranteedRolls: 11,
    slots: {2: [1, 2], 4: [99]}
  })}
];
for (const events of [sameDestinationGuarantees, sameDestinationGuarantees.slice().reverse()]) {
  const route = search({
    seed: 136, count: 15, optimization: "extra", maxExtraDraws: 0,
    maxGuaranteed: 1, maxPlatinum: 0, targets: [{cat_id: 99}], events
  });
  assert.strictEqual(route.status, "success");
  assert.strictEqual(route.nextOffset, 29);
  assert.strictEqual(route.totalDraws, 11,
    "11 pulls with rerolls beat 15 pulls to the same destination in either order");
  assert.strictEqual(route.costUnits, 1000);
  assert.strictEqual(route.actions[0].event, "eleven");
}

const routeLinesStart = multiFindSource.indexOf("  function routeLines(");
const routeLinesEnd = multiFindSource.indexOf("  function formatCost(", routeLinesStart);
const routeLines = vm.runInNewContext(
  "(" + multiFindSource.slice(routeLinesStart, routeLinesEnd).trim() + ")",
  {positionHtml: String, h: String}
);
const groupedRolls = routeLines([
  {type: "roll", lang: "kr", event: "A", eventLabel: "배너 A",
    start: "1A", resultLabel: "1A", next: "2A"},
  {type: "roll", lang: "kr", event: "B", eventLabel: "배너 B",
    start: "2A", resultLabel: "2A", next: "3A"},
  {type: "roll", lang: "kr", event: "B", eventLabel: "배너 B",
    start: "3A", resultLabel: "3A", next: "4A"}
], "extra");
assert.strictEqual(groupedRolls.length, 2);
assert.match(groupedRolls[0], /배너 A · 레어티켓 1회/);
assert.match(groupedRolls[1], /배너 B · 레어티켓 2회/);

const paretoTargetPool = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [500], 5: []}
});
const paretoHarvestPool = pool({
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [900], 5: []}
});
result = search({
  count: 20,
  optimization: "pareto",
  maxPlatinum: 0,
  maxLegendTicket: 0,
  maxGuaranteed: 0,
  events: [
    {lang: "kr", event: "target", label: "Target", pool: paretoTargetPool},
    {lang: "kr", event: "harvest", label: "Harvest", pool: paretoHarvestPool}
  ],
  ticket: null,
  targets: [{cat_id: 500, allow_ticket: false}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.optimization, "pareto");
assert.strictEqual(result.paretoBaseCost, 0.02);
assert.strictEqual(result.paretoAllowance, 0.2);
assert.strictEqual(result.paretoBudget, 0.22);
assert.strictEqual(result.cost, 0.22);
assert(result.paretoPrunedTargetCost > 0,
  "pareto prunes states that cannot finish remaining targets within budget");
assert(result.paretoFirstPassExplored > 0,
  "pareto first computes the minimum-cost baseline");
assert(result.paretoSecondPassExplored > 0,
  "pareto then runs a budget-constrained harvest pass");
assert.strictEqual(result.explored,
  result.paretoFirstPassExplored + result.paretoSecondPassExplored,
  "pareto reports the combined work of both passes");
assert.strictEqual(result.harvestDraws, 10,
  "pareto spends only its allowed budget to maximize non-target high-rarity pulls");
assert.strictEqual(result.actions[result.actions.length - 1].catId, 500,
  "the target pull completes the route and is excluded from harvest scoring");
assert.strictEqual(result.actions.filter((action) => action.harvestDraws).length, 10);

const paretoLegendTarget = pool({
  platinum: "legend",
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [501], 5: []}
});
result = search({
  count: 30,
  optimization: "pareto",
  maxPlatinum: 0,
  maxLegendTicket: 1,
  maxGuaranteed: 0,
  events: [{lang: "kr", event: "harvest", label: "Harvest",
    pool: paretoHarvestPool}],
  tickets: [{event: "legend-target", label: "Legend target", kind: "legend",
    pool: paretoLegendTarget}],
  targets: [{cat_id: 501, allow_ticket: true}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.paretoBaseCost, 2);
assert.strictEqual(result.paretoAllowance, 0.3,
  "pareto uses 15% once it exceeds the 0.2 minimum allowance");
assert.strictEqual(result.paretoBudget, 2.3);
assert.strictEqual(result.cost, 2.3);
assert(result.paretoPrunedTargetCost > 0,
  "ticket-only targets reserve their minimum special-ticket cost in the lower bound");
assert(result.paretoSecondPassExplored <= 400000,
  "pareto harvest pass stays under its dedicated safety limit");
assert.strictEqual(result.harvestDraws, 15);

const partialParetoEvents = [];
const partialParetoTargets = [];
for (let index = 0; index < 7; index += 1) {
  const targetId = 600 + index;
  const harvestId = 700 + index;
  partialParetoEvents.push({
    lang: "kr",
    event: "partial-target-" + index,
    label: "Partial target " + index,
    pool: pool({
      rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
      guaranteedRolls: 0,
      slots: {2: [], 3: [targetId], 4: [], 5: []}
    })
  });
  partialParetoEvents.push({
    lang: "kr",
    event: "partial-harvest-" + index,
    label: "Partial harvest " + index,
    pool: pool({
      rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
      guaranteedRolls: 0,
      slots: {2: [], 3: [], 4: [harvestId], 5: []}
    })
  });
  partialParetoTargets.push({cat_id: targetId, allow_ticket: false});
}
result = search({
  seed: 5,
  count: 35,
  optimization: "pareto",
  stateLimit: 1000,
  maxPlatinum: 0,
  maxLegendTicket: 0,
  maxGuaranteed: 0,
  events: partialParetoEvents,
  tickets: [],
  targets: partialParetoTargets
});
assert.strictEqual(result.status, "partial",
  "pareto returns the best completed route found before the state limit");
assert.strictEqual(result.targetAcquired, result.targetTotal);
assert(result.actions.length > 0);
assert(result.message.includes("최적성은 보장되지 않습니다"));
assert(result.paretoSecondPassExplored >= 1000);

const duplicateRarePool = pool({
  rates: {rare: 10000, supa: 0, uber: 0, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [1], 3: [], 4: [], 5: []}
});
const safeSupaPool = pool({
  rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [10], 4: [], 5: []}
});
result = search({
  count: 4,
  last: 1,
  maxPlatinum: 0,
  events: [
    {lang: "kr", event: "risk", label: "Risk", pool: duplicateRarePool},
    {lang: "kr", event: "safe", label: "Safe", pool: safeSupaPool}
  ],
  ticket: null,
  targets: [{cat_id: 10, allow_ticket: false}]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.actions[0].event, "safe");
assert.strictEqual(result.actions[0].avoidedR, true,
  "a safe banner is marked when another selected banner would trigger R");

result = search({
  count: 4,
  last: 1,
  maxPlatinum: 0,
  events: [{lang: "kr", event: "safe", label: "Safe", pool: safeSupaPool}],
  ticket: null,
  targets: [{cat_id: 10, allow_ticket: false}]
});
assert.strictEqual(result.actions[0].avoidedR, false,
  "a single banner does not show a comparison-based R defense");

const targetA = pool({
  rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
  guaranteedRolls: 11,
  slots: {2: [], 3: [10], 4: [100], 5: []}
});
const targetB = pool({
  rates: {rare: 0, supa: 10000, uber: 0, legend: 0},
  guaranteedRolls: 11,
  slots: {2: [], 3: [200], 4: [100], 5: []}
});
result = search({
  count: 30,
  maxPlatinum: 0,
  maxGuaranteed: 1,
  events: [
    {lang: "kr", event: "a", label: "A", pool: targetA},
    {lang: "kr", event: "b", label: "B", pool: targetB}
  ],
  ticket: null,
  targets: [
    {cat_id: 100, allow_ticket: false},
    {cat_id: 200, allow_ticket: false}
  ]
});
assert.strictEqual(result.status, "success");
assert.strictEqual(result.actions[0].event, "b",
  "all selected cats are required and the route must collect both");

result = search({
  events: [
    {lang: "kr", event: "kr", label: "KR", pool: eventUber},
    {lang: "jp", event: "jp", label: "JP", pool: eventUber}
  ],
  maxPlatinum: 0,
  ticket: null
});
assert.strictEqual(result.status, "success",
  "KR and JP banners can be mixed for future-banner planning");

result = search({
  seed: 4,
  count: 2,
  scheduleAware: true,
  maxPlatinum: 0,
  maxLegendTicket: 0,
  events: [
    {lang: "kr", event: "early", label: "KR Early",
      start_on: "2026-09-14", end_on: "2026-09-19", pool: earlySchedulePool},
    {lang: "jp", event: "late", label: "JP Late",
      start_on: "2026-09-18", end_on: "2026-09-22", pool: lateSchedulePool}
  ],
  ticket: null,
  targets: [
    {cat_id: 100, allow_ticket: false},
    {cat_id: 200, allow_ticket: false}
  ]
});
assert.strictEqual(result.status, "success",
  "mixed KR and JP banners keep schedule-aware planning available");
assert.deepStrictEqual(result.actions.map((action) => action.event),
  ["late", "early"], "the mixed route actually uses both regions' pools");
assert.deepStrictEqual(result.actions.map((action) => action.lang), ["jp", "kr"],
  "route actions retain each banner's region for plan drawing");

// Compare the optimized search with every legal regular/ticket path to check
// primary optimality and the Uber tie-break across rerolls and ticket limits.
const exhaustiveEventA = pool({
  guaranteedRolls: 0,
  slots: {2: [1, 2, 1, 3], 3: [10, 11], 4: [100, 101], 5: []}
});
const exhaustiveEventB = pool({
  guaranteedRolls: 0,
  slots: {2: [3, 1, 2, 1], 3: [11, 10], 4: [101, 100], 5: []}
});
const exhaustiveTicket = pool({
  platinum: "platinum",
  rates: {rare: 0, supa: 0, uber: 10000, legend: 0},
  guaranteedRolls: 0,
  slots: {2: [], 3: [], 4: [100, 101], 5: []}
});

function exhaustive(seed, count, last, optimization, budget = {}) {
  const {maxPlatinum = 2, drawLimit = Infinity} = budget;
  const stack = [{
    offset: 0, last, mask: 0, costUnits: 0, ticketUsed: 0, uberDraws: 0, totalDraws: 0
  }];
  let best = null;
  let bestRank = null;
  const maxStart = count * 2 - 1;
  function consider(state) {
    if ((state.mask & 3) !== 3) return false;
    const {costUnits, uberDraws, offset, totalDraws} = state;
    const rank = {
      cost: [costUnits, -uberDraws, offset],
      distance: [offset, -uberDraws, costUnits],
      extra: [-uberDraws, totalDraws, costUnits, offset]
    }[optimization];
    const firstDifference = rank.findIndex((value, index) =>
      !bestRank || value !== bestRank[index]);
    if (!bestRank || (firstDifference >= 0 &&
        rank[firstDifference] < bestRank[firstDifference])) {
      bestRank = rank;
      best = state;
    }
    return true;
  }
  function eventMask(mask, id) {
    if (id === 100) mask |= 1;
    if (id === 10) mask |= 2;
    return mask;
  }
  while (stack.length) {
    const state = stack.pop();
    if (consider(state) || state.offset > maxStart || state.totalDraws === drawLimit) continue;
    [exhaustiveEventA, exhaustiveEventB].forEach((eventPool) => {
      const rolled = FindEngine.simulateRegular(
        eventPool, seed, state.offset, state.last, 0);
      stack.push({
        offset: rolled.nextOffset,
        last: rolled.lastRareId,
        mask: eventMask(state.mask, rolled.id),
        costUnits: state.costUnits + 20,
        ticketUsed: state.ticketUsed,
        uberDraws: state.uberDraws + Number(rolled.rarity === FindEngine.UBER),
        totalDraws: state.totalDraws + 1
      });
    });
    if (state.ticketUsed < maxPlatinum) {
      const ticketRoll = FindEngine.simulateRegular(
        exhaustiveTicket, seed, state.offset, state.last, 0);
      stack.push({
        offset: ticketRoll.nextOffset,
        last: 0,
        mask: ticketRoll.id === 100 ? state.mask | 1 : state.mask,
        costUnits: state.costUnits + 1000,
        ticketUsed: state.ticketUsed + 1,
        uberDraws: state.uberDraws + 1,
        totalDraws: state.totalDraws + 1
      });
    }
  }
  return best;
}

["distance", "cost"].forEach((optimization) => {
  for (let seed = 1; seed <= 120; seed += 1) {
    const last = seed % 2 ? 0 : 1;
    const expected = exhaustive(seed, 8, last, optimization);
    const inputs = {
      seed,
      count: 8,
      last,
      optimization,
      maxPlatinum: 2,
      maxGuaranteed: 0,
      events: [
        {lang: "kr", event: "a", label: "A", pool: exhaustiveEventA},
        {lang: "kr", event: "b", label: "B", pool: exhaustiveEventB}
      ],
      ticket: {event: "pt", label: "PT", pool: exhaustiveTicket},
      targets: [
        {cat_id: 100, allow_ticket: true},
        {cat_id: 10, allow_ticket: false}
      ]
    };
    const optimized = FindEngine.search(inputs);
    if (!expected) {
      assert.strictEqual(optimized.status, "impossible",
        `no-path parity mode=${optimization} seed=${seed}`);
      continue;
    }
    assert.strictEqual(optimized.status, "success",
      `optimized mode=${optimization} seed=${seed}`);
    assert.strictEqual(optimized.nextOffset, expected.offset,
      `destination parity mode=${optimization} seed=${seed}`);
    assert.strictEqual(optimized.costUnits, expected.costUnits,
      `cost parity mode=${optimization} seed=${seed}`);
    assert.strictEqual(optimized.uberDraws, expected.uberDraws,
      `Uber count parity mode=${optimization} seed=${seed}`);
    if (optimization === "cost") {
      const maxExtraDraws = 3;
      const fuller = FindEngine.search({...inputs, optimization: "extra", maxExtraDraws});
      const expectedExtra = exhaustive(seed, 8, last, "extra", {
        maxPlatinum: expected.ticketUsed,
        drawLimit: expected.totalDraws + maxExtraDraws
      });
      assert.strictEqual(fuller.status, "success", `extra status seed=${seed}`);
      assert.strictEqual(fuller.baselineDraws, expected.totalDraws);
      assert.strictEqual(fuller.platinumUses <= expected.ticketUsed, true);
      assert.deepStrictEqual(
        [fuller.uberDraws, fuller.totalDraws, fuller.costUnits, fuller.nextOffset],
        [expectedExtra.uberDraws, expectedExtra.totalDraws,
          expectedExtra.costUnits, expectedExtra.offset],
        `extra route parity seed=${seed}`);
    }
  }
});

console.log("multi-find-engine: ok");
