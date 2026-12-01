(function (root, factory) {
  "use strict";

  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.MultiFindEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var RARE = 2;
  var SUPA = 3;
  var UBER = 4;
  var LEGEND = 5;
  var DEFAULT_STATE_LIMIT = 400000;
  var PARETO_STATE_LIMIT = 400000;
  var MAX_TARGETS = 30;
  var COST_SCALE = 1000;
  var REGULAR_COST = 20;
  var REGULAR_COST_40 = 27;
  var REGULAR_COST_50 = 33;
  var GUARANTEED_COST = 1000;
  var PLATINUM_TICKET_COST = 1000;
  var LEGEND_TICKET_COST = 2000;
  var UBER_CREDIT = 140;
  var LEGEND_CREDIT = 140;

  function shiftL(base, bits) {
    return (base ^ ((base << bits) >>> 0)) >>> 0;
  }

  function shiftR(base, bits) {
    return (base ^ (base >>> bits)) >>> 0;
  }

  function advanceSeed(base) {
    base = shiftL(base >>> 0, 13);
    base = shiftR(base, 17);
    base = shiftL(base, 15);
    return base >>> 0;
  }

  function SeedStream(seed) {
    this.values = [advanceSeed(seed >>> 0)];
  }

  SeedStream.prototype.at = function (offset) {
    while (this.values.length <= offset) {
      this.values.push(advanceSeed(this.values[this.values.length - 1]));
    }
    return this.values[offset];
  };

  function slotList(pool, rarity) {
    if (!pool || !pool.slots) return [];
    return pool.slots[rarity] || pool.slots[String(rarity)] || [];
  }

  function catInfo(pool, id) {
    if (!pool || !pool.cats) return null;
    return pool.cats[id] || pool.cats[String(id)] || null;
  }

  function pickedName(info, formIndex) {
    if (!info || !Array.isArray(info.name)) return null;
    for (var index = formIndex; index >= 0; index -= 1) {
      if (info.name[index]) return info.name[index];
    }
    return info.name[0] || null;
  }

  function catName(pool, id, formIndex) {
    return pickedName(catInfo(pool, id), formIndex || 0) || String(id);
  }

  function rarityFor(pool, raritySeed) {
    var rates = pool.rates || {};
    var rare = Number(rates.rare) || 0;
    var supa = Number(rates.supa) || 0;
    var uber = Number(rates.uber) || 0;
    var score = raritySeed % (Number(pool.base) || 10000);

    if (score < rare) return { rarity: RARE, score: score };
    if (score < rare + supa) return { rarity: SUPA, score: score };
    if (score < rare + supa + uber) return { rarity: UBER, score: score };
    return { rarity: LEGEND, score: score };
  }

  function positionLabel(offset) {
    var row = Math.floor(offset / 2) + 1;
    return row + (offset % 2 ? "B" : "A");
  }

  function rollRegular(pool, stream, offset, lastRareId, formIndex) {
    var raritySeed = stream.at(offset);
    var rarityResult = rarityFor(pool, raritySeed);
    var rarity = rarityResult.rarity;
    var slots = slotList(pool, rarity);
    var slotSeed = stream.at(offset + 1);
    var slot = slots.length ? slotSeed % slots.length : null;
    var originalId = slot == null ? -1 : slots[slot];
    var resultId = originalId;
    var rerolled = rarity === RARE && originalId > 0 &&
      originalId === lastRareId;
    var rerollSteps = 0;

    if (rerolled) {
      var rerolling = slots.slice();
      var duplicateCount = 0;
      for (var countIndex = 0; countIndex < rerolling.length; countIndex += 1) {
        if (rerolling[countIndex] === originalId) duplicateCount += 1;
      }

      resultId = -1;
      for (var step = 1; step <= duplicateCount; step += 1) {
        rerolling.splice(slot, 1);
        if (!rerolling.length) break;
        var nextSeed = stream.at(offset + 1 + step);
        slot = nextSeed % rerolling.length;
        resultId = rerolling[slot];
        if (resultId !== originalId) {
          rerollSteps = step;
          break;
        }
      }
    }

    var nextOffset = offset + 2 + rerollSteps;
    return {
      startOffset: offset,
      nextOffset: nextOffset,
      start: positionLabel(offset),
      next: positionLabel(nextOffset),
      resultLabel: positionLabel(offset) + (rerolled ? "R" : ""),
      id: resultId,
      name: catName(pool, resultId, formIndex),
      rarity: rarity,
      score: rarityResult.score,
      originalId: originalId,
      originalName: catName(pool, originalId, formIndex),
      rerolled: rerolled,
      rerollSteps: rerollSteps,
      lastRareId: rarity === RARE && resultId > 0 ? resultId : 0
    };
  }

  function guaranteedRollCount(pool, override) {
    var value = parseInt(override == null ? pool && pool.guaranteed_rolls :
      override, 10);
    return [2, 7, 11, 15].indexOf(value) !== -1 ? value : 0;
  }

  function rollGuaranteed(pool, stream, offset, lastRareId, maxStartOffset,
    formIndex, guaranteedRolls) {
    guaranteedRolls = guaranteedRollCount(pool, guaranteedRolls);
    if (!guaranteedRolls) return null;
    var startOffset = offset;
    var pulls = [];
    var firstRerolled = false;
    var currentLast = lastRareId;

    for (var index = 0; index < guaranteedRolls - 1; index += 1) {
      if (offset > maxStartOffset) return null;
      var regular = rollRegular(pool, stream, offset, currentLast, formIndex);
      if (index === 0) firstRerolled = regular.rerolled;
      pulls.push(regular);
      offset = regular.nextOffset;
      currentLast = regular.lastRareId;
    }

    if (offset > maxStartOffset) return null;
    var slots = slotList(pool, UBER);
    var guaranteedSeed = stream.at(offset);
    var guaranteedId = slots.length ? slots[guaranteedSeed % slots.length] : -1;
    var guaranteedLabel = positionLabel(startOffset) +
      (firstRerolled ? "RG" : "G");
    pulls.push({
      startOffset: offset,
      nextOffset: offset + 1,
      start: guaranteedLabel,
      next: positionLabel(offset + 1),
      resultLabel: guaranteedLabel,
      id: guaranteedId,
      name: catName(pool, guaranteedId, formIndex),
      rarity: UBER,
      guaranteed: true,
      rerolled: false,
      rerollSteps: 0,
      lastRareId: 0
    });

    return {
      startOffset: startOffset,
      nextOffset: offset + 1,
      start: positionLabel(startOffset),
      guaranteedLabel: guaranteedLabel,
      next: positionLabel(offset + 1),
      pulls: pulls,
      lastRareId: 0
    };
  }

  function simulateRegular(pool, seed, offset, lastRareId, formIndex) {
    return rollRegular(pool, new SeedStream(seed), offset || 0,
      lastRareId || 0, formIndex || 0);
  }

  function simulateGuaranteed(pool, seed, offset, lastRareId, maxStartOffset,
    formIndex, guaranteedRolls) {
    return rollGuaranteed(pool, new SeedStream(seed), offset || 0,
      lastRareId || 0,
      maxStartOffset == null ? Number.MAX_SAFE_INTEGER : maxStartOffset,
      formIndex || 0, guaranteedRolls);
  }

  // Merge reachable histories by offset and last rare. At a given pool/offset
  // only equality with the original rare changes a draw, so simulate at most
  // two transitions instead of enumerating banner combinations.
  function buildTrackAlternatives(pools, seed, options) {
    options = options || {};
    var limit = Math.max(1, Number(options.count) || 1) * 2 - 1;
    var stream = new SeedStream(seed);
    var buckets = [];
    var result = pools.map(function () { return Object.create(null); });
    buckets[0] = Object.create(null);
    buckets[0][options.last || 0] = null;

    function arrive(offset, last, source) {
      if (offset > limit) return;
      var bucket = buckets[offset] || (buckets[offset] = Object.create(null));
      if (!Object.prototype.hasOwnProperty.call(bucket, last)) bucket[last] = source;
    }

    for (var offset = 0; offset <= limit; offset += 1) {
      var bucket = buckets[offset];
      if (!bucket) continue;
      var states = Object.keys(bucket).map(Number);
      pools.forEach(function (pool, column) {
        if (!pool || pool.exist === false || pool.platinum) return;
        var base = rollRegular(pool, stream, offset, 0, options.formIndex || 0);
        var match = base.rarity === RARE && base.originalId > 0 &&
          Object.prototype.hasOwnProperty.call(bucket, base.originalId);
        var other = states.find(function (last) {
          return base.rarity !== RARE || last !== base.originalId;
        });
        var variants = [];
        if (other !== undefined) variants.push(other);
        if (match) variants.push(base.originalId);
        var entries = [];
        variants.forEach(function (last) {
          var regular = last === base.originalId && match ?
            rollRegular(pool, stream, offset, last, options.formIndex || 0) : base;
          var kind = regular.rerolled ? "reroll" : "regular";
          var source = { column: column, position: regular.start,
            name: regular.name, kind: kind };
          entries.push({ kind: kind, pull: regular, next: regular.next,
            prerequisite: bucket[last], lastRareId: last });
          if (regular.id > 0) arrive(regular.nextOffset, regular.lastRareId, source);
          var guaranteedRolls = guaranteedRollCount(pool);
          if (!guaranteedRolls) return;
          var guaranteed = rollGuaranteed(pool, stream, offset, last, limit,
            options.formIndex || 0, guaranteedRolls);
          if (!guaranteed) return;
          var pull = guaranteed.pulls[guaranteed.pulls.length - 1];
          entries.push({ kind: "guaranteed",
            variant: regular.rerolled ? "rerolled" : "base", pull: pull,
            next: guaranteed.next, prerequisite: bucket[last], lastRareId: last });
          arrive(guaranteed.nextOffset, 0, { column: column,
            position: guaranteed.guaranteedLabel, name: pull.name,
            kind: "guaranteed" });
        });
        result[column][positionLabel(offset)] = entries;
      });
    }
    return result;
  }

  function targetBit(index) {
    return (1 << index) >>> 0;
  }

  function popcount(value) {
    value >>>= 0;
    value = value - ((value >>> 1) & 0x55555555);
    value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
    return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function maskHas(mask, required) {
    return ((mask & required) >>> 0) === (required >>> 0);
  }

  function poolIds(pool) {
    var result = Object.create(null);
    [RARE, SUPA, UBER, LEGEND].forEach(function (rarity) {
      slotList(pool, rarity).forEach(function (id) { result[id] = true; });
    });
    return result;
  }

  function targetIndexes(targets, allowTarget) {
    var result = Object.create(null);
    targets.forEach(function (target, index) {
      if (!allowTarget(target)) return;
      result[target.cat_id] = index;
    });
    return result;
  }

  function addPullTargets(mask, pulls, indexes) {
    var nextMask = mask >>> 0;
    var acquired = [];
    for (var index = 0; index < pulls.length; index += 1) {
      var targetIndex = indexes[pulls[index].id];
      if (targetIndex == null) continue;
      var bit = targetBit(targetIndex);
      if ((nextMask & bit) === 0) {
        acquired.push({
          targetIndex: targetIndex,
          catId: pulls[index].id,
          catName: pulls[index].name,
          resultLabel: pulls[index].resultLabel
        });
      }
      nextMask = (nextMask | bit) >>> 0;
    }
    return { mask: nextMask, acquired: acquired };
  }

  function rarityCounts(pulls) {
    var result = { uber: 0, legend: 0 };
    pulls.forEach(function (pull) {
      if (pull.rarity === UBER) result.uber += 1;
      else if (pull.rarity === LEGEND) result.legend += 1;
    });
    return result;
  }

  function regularCostUnits(optimization) {
    if (optimization === "cost40") return REGULAR_COST_40;
    if (optimization === "cost50") return REGULAR_COST_50;
    return REGULAR_COST;
  }

  function actionCost(baseCost, counts, optimization) {
    if (optimization !== "balance") return baseCost;
    return baseCost - counts.uber * UBER_CREDIT -
      counts.legend * LEGEND_CREDIT;
  }

  function normalizeTargets(targets) {
    var seen = Object.create(null);
    return (Array.isArray(targets) ? targets : []).map(function (target) {
      return {
        cat_id: parseInt(target.cat_id, 10),
        allow_ticket: target.allow_ticket === true ||
          target.source_policy === "ticket"
      };
    }).filter(function (target) {
      if (!(target.cat_id > 0) || seen[target.cat_id]) return false;
      seen[target.cat_id] = true;
      return true;
    });
  }

  function dateDay(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
    if (!match) return null;
    var year = parseInt(match[1], 10);
    var month = parseInt(match[2], 10) - 1;
    var day = parseInt(match[3], 10);
    var time = Date.UTC(year, month, day);
    var date = new Date(time);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month ||
        date.getUTCDate() !== day) return null;
    return Math.floor(time / 86400000);
  }

  function scheduleDayFor(source, currentDay, enabled) {
    if (!enabled) return currentDay;
    var startDay = source && source.startDay;
    var endDay = source && source.endDay;
    if (startDay == null || endDay == null || endDay <= startDay) return null;
    var nextDay = Math.max(currentDay, startDay);
    return nextDay < endDay ? nextDay : null;
  }

  function ticketKind(ticket) {
    var kind = ticket && (ticket.kind || (ticket.pool && ticket.pool.platinum));
    return kind === "legend" ? "legend" : "platinum";
  }

  function ticketCost(kind) {
    return kind === "legend" ? LEGEND_TICKET_COST : PLATINUM_TICKET_COST;
  }

  function normalizeTickets(input) {
    var source = Array.isArray(input.tickets) ? input.tickets :
      (input.ticket ? [input.ticket] : []);
    return source.filter(function (ticket) {
      return ticket && ticket.pool && ticket.pool.exist !== false;
    }).map(function (ticket) {
      return {
        event: ticket.event,
        label: ticket.label,
        lang: ticket.lang,
        kind: ticketKind(ticket),
        startDay: dateDay(ticket.start_on),
        endDay: dateDay(ticket.end_on),
        pool: ticket.pool
      };
    });
  }

  function preflight(events, tickets, targets, maxTickets) {
    var usableTickets = tickets.filter(function (ticket) {
      return maxTickets[ticket.kind] > 0;
    });
    if (!events.length && !usableTickets.length) {
      return {
        status: "impossible",
        message: "일반 이벤트 또는 사용 가능한 특수 티켓 데이터가 없습니다."
      };
    }
    if (targets.length > MAX_TARGETS) {
      return {
        status: "limit",
        message: "목표 캐릭터는 최대 " + MAX_TARGETS + "명까지 계산할 수 있습니다."
      };
    }

    var eventIds = Object.create(null);
    events.forEach(function (event) {
      var ids = poolIds(event.pool);
      Object.keys(ids).forEach(function (id) { eventIds[id] = true; });
    });
    var ticketIds = Object.create(null);
    usableTickets.forEach(function (ticket) {
      var ids = poolIds(ticket.pool);
      Object.keys(ids).forEach(function (id) { ticketIds[id] = true; });
    });

    for (var index = 0; index < targets.length; index += 1) {
      var target = targets[index];
      var availableFromEvent = !!eventIds[target.cat_id];
      var availableFromTicket = target.allow_ticket && ticketIds[target.cat_id];
      if (!availableFromEvent && !availableFromTicket) {
        return {
          status: "impossible",
          message: target.allow_ticket && !usableTickets.length ?
            "선택 이벤트에 없는 목표가 있고 특수 티켓 최대 횟수도 0입니다." :
            "허용된 획득처에 없는 목표가 있습니다."
        };
      }
    }
    return null;
  }

  function reconstruct(nodes, nodeId) {
    var actions = [];
    var current = nodes[nodeId];
    while (current && current.parent != null) {
      actions.push(current.action);
      current = nodes[current.parent];
    }
    actions.reverse();
    return actions;
  }

  function betterGoal(candidate, best, optimization) {
    if (!best) return true;
    var candidateScore = optimization === "balance" ?
      Math.max(0, candidate.costUnits) : candidate.costUnits;
    if (optimization === "distance" && candidate.offset !== best.offset) {
      return candidate.offset < best.offset;
    }
    if (optimization !== "distance" && candidateScore !== best.scoreUnits) {
      return candidateScore < best.scoreUnits;
    }
    if (optimization !== "balance" && candidate.uberDraws !== best.uberDraws) {
      return candidate.uberDraws > best.uberDraws;
    }
    if (candidate.offset !== best.offset) return candidate.offset < best.offset;
    if (candidateScore !== best.scoreUnits) {
      return candidateScore < best.scoreUnits;
    }
    return candidate.order < best.order;
  }

  function paretoAllowanceUnits(costUnits) {
    return Math.max(200, Math.ceil(costUnits * 0.15));
  }

  function continuedCallbacks(callbacks, explored, phase) {
    if (!callbacks.progress) return callbacks;
    return {
      aborted: callbacks.aborted,
      progress: function (progress) {
        callbacks.progress({
          explored: explored + progress.explored,
          offset: progress.offset,
          phase: phase
        });
      }
    };
  }

  function betterExtraGoal(candidate, best) {
    return !best || (best.uberDraws - candidate.uberDraws ||
      candidate.totalDraws - best.totalDraws ||
      candidate.costUnits - best.costUnits ||
      candidate.offset - best.offset || candidate.order - best.order) < 0;
  }

  function searchExtra(input, callbacks, startedAt) {
    var baseline = search(Object.assign({}, input, { optimization: "cost" }),
      callbacks);
    if (baseline.status !== "success") return baseline;

    var requested = parseInt(input.maxExtraDraws, 10);
    var maxExtraDraws = Number.isNaN(requested) ? 5 :
      Math.max(0, Math.min(30, requested));
    var extra = {
      maxExtraDraws: maxExtraDraws,
      baselineDraws: baseline.totalDraws,
      baselineUberDraws: baseline.uberDraws
    };
    var boundedInput = Object.assign({}, input, {
      maxGuaranteed: baseline.guaranteedUses,
      maxPlatinum: baseline.platinumUses,
      maxLegendTicket: baseline.legendTicketUses
    });
    var result = search(boundedInput,
      continuedCallbacks(callbacks, baseline.explored, "extra"), extra);
    result.explored += baseline.explored;
    result.elapsedMs = Date.now() - startedAt;
    return result;
  }

  function search(rawInput, callbacks, extra) {
    callbacks = callbacks || {};
    var startedAt = Date.now();
    var input = rawInput || {};
    if (input.optimization === "extra" && !extra) {
      return searchExtra(input, callbacks, startedAt);
    }
    if (input.optimization === "pareto" && input._paretoBudgetUnits == null) {
      var costInput = Object.assign({}, input, { optimization: "cost" });
      var costResult = search(costInput, callbacks);
      if (costResult.status !== "success") {
        costResult.elapsedMs = Date.now() - startedAt;
        return costResult;
      }

      var baseCostUnits = Number(costResult.costUnits) || 0;
      var allowanceUnits = paretoAllowanceUnits(baseCostUnits);
      var budgetUnits = baseCostUnits + allowanceUnits;
      var firstPassExplored = Number(costResult.explored) || 0;
      var requestedStateLimit = Math.max(1000,
        parseInt(input.stateLimit, 10) || DEFAULT_STATE_LIMIT);
      var paretoInput = Object.assign({}, input, {
        stateLimit: Math.min(requestedStateLimit, PARETO_STATE_LIMIT),
        _paretoBaseCostUnits: baseCostUnits,
        _paretoAllowanceUnits: allowanceUnits,
        _paretoBudgetUnits: budgetUnits
      });
      var paretoResult = search(paretoInput,
        continuedCallbacks(callbacks, firstPassExplored, "pareto"));
      var secondPassExplored = Number(paretoResult.explored) || 0;
      paretoResult.paretoFirstPassExplored = firstPassExplored;
      paretoResult.paretoSecondPassExplored = secondPassExplored;
      paretoResult.explored = firstPassExplored + secondPassExplored;
      paretoResult.elapsedMs = Date.now() - startedAt;
      return paretoResult;
    }
    var targets = normalizeTargets(input.targets);
    var events = (Array.isArray(input.events) ? input.events : []).filter(function (event) {
      return event && event.pool && event.pool.exist !== false &&
        !event.pool.platinum;
    }).map(function (event) {
      return {
        event: event.event,
        label: event.label,
        lang: event.lang,
        startDay: dateDay(event.start_on),
        endDay: dateDay(event.end_on),
        pool: event.pool
      };
    });
    var tickets = normalizeTickets(input);
    var optimization = extra ? "extra" : input.optimization === "distance" ? "distance" :
      (input.optimization === "balance" ? "balance" :
        (input.optimization === "pareto" ? "pareto" :
          (input.optimization === "cost40" ? "cost40" :
            (input.optimization === "cost50" ? "cost50" : "cost"))));
    var costFirst = optimization === "cost" || optimization === "cost40" ||
      optimization === "cost50";
    var preferUbers = costFirst || optimization === "distance" || !!extra;
    var regularCost = regularCostUnits(optimization);
    var scheduleAware = input.scheduleAware === true;
    var maxPlatinum = Math.max(0, parseInt(input.maxPlatinum, 10) || 0);
    var maxLegendTicket = Math.max(0,
      parseInt(input.maxLegendTicket, 10) || 0);
    var maxTickets = {
      platinum: maxPlatinum,
      legend: maxLegendTicket
    };
    var preflightResult = preflight(events, tickets, targets, maxTickets);
    if (preflightResult) {
      preflightResult.explored = 0;
      preflightResult.elapsedMs = Date.now() - startedAt;
      return preflightResult;
    }

    var targetMask = 0;
    var targetCatIds = Object.create(null);
    targets.forEach(function (target, index) {
      targetMask = (targetMask | targetBit(index)) >>> 0;
      targetCatIds[target.cat_id] = true;
    });

    var targetMinCostUnits = [];
    if (optimization === "pareto") {
      var eventTargetIds = Object.create(null);
      events.forEach(function (event) {
        var ids = poolIds(event.pool);
        Object.keys(ids).forEach(function (id) { eventTargetIds[id] = true; });
      });
      var ticketTargetMinCosts = Object.create(null);
      tickets.forEach(function (ticket) {
        if (maxTickets[ticket.kind] <= 0) return;
        var cost = ticketCost(ticket.kind);
        var ids = poolIds(ticket.pool);
        Object.keys(ids).forEach(function (id) {
          if (ticketTargetMinCosts[id] == null || cost < ticketTargetMinCosts[id]) {
            ticketTargetMinCosts[id] = cost;
          }
        });
      });
      targetMinCostUnits = targets.map(function (target) {
        if (eventTargetIds[target.cat_id]) return REGULAR_COST;
        if (target.allow_ticket && ticketTargetMinCosts[target.cat_id] != null) {
          return ticketTargetMinCosts[target.cat_id];
        }
        return REGULAR_COST;
      });
    }

    if (!targets.length) {
      return {
        status: "idle",
        message: "목표 캐릭터를 선택하세요.",
        explored: 0,
        elapsedMs: Date.now() - startedAt
      };
    }

    var count = Math.max(1, parseInt(input.count, 10) || 1);
    var maxStartOffset = count * 2 - 1;
    var maxGuaranteed = Math.max(0, parseInt(input.maxGuaranteed, 10) || 0);
    var stateLimit = Math.max(1000, parseInt(input.stateLimit, 10) ||
      DEFAULT_STATE_LIMIT);
    var stream = new SeedStream(Number(input.seed) >>> 0);
    var formIndex = Math.max(0, parseInt(input.formIndex, 10) || 0);
    var eventTargetIndexes = targetIndexes(targets, function () { return true; });
    var ticketTargetIndexes = targetIndexes(targets, function (target) {
      return target.allow_ticket;
    });
    var nodes = [];
    var buckets = [];
    var frontier = Object.create(null);
    var explored = 0;
    var order = 0;
    var best = null;
    var extraDrawLimit = extra ? extra.baselineDraws + extra.maxExtraDraws : 0;
    var extraGoals = extra ? [] : null;
    var paretoBaseCostUnits = optimization === "pareto" ?
      Math.max(0, Number(input._paretoBaseCostUnits) || 0) : null;
    var paretoAllowance = optimization === "pareto" ?
      Math.max(0, Number(input._paretoAllowanceUnits) || 0) : null;
    var paretoBudgetUnits = optimization === "pareto" ?
      Math.max(0, Number(input._paretoBudgetUnits) || 0) : null;
    var limitHit = false;
    var paretoPrunedTargetCost = 0;
    var paretoPrunedTargetCapacity = 0;
    var paretoPrunedHarvestBound = 0;

    function harvestCount(pulls) {
      return (pulls || []).reduce(function (count, pull) {
        return count + ((pull.rarity === UBER || pull.rarity === LEGEND) &&
          !targetCatIds[pull.id] ? 1 : 0);
      }, 0);
    }

    function missingTargetCount(mask) {
      return popcount((targetMask & (~mask >>> 0)) >>> 0);
    }

    function remainingTargetCostLowerBound(mask) {
      var units = 0;
      for (var index = 0; index < targets.length; index += 1) {
        var bit = targetBit(index);
        if ((mask & bit) === bit) continue;
        units += targetMinCostUnits[index];
      }
      return units;
    }

    function remainingPullCapacity(state) {
      if (state.offset > maxStartOffset) return 0;
      var guaranteedSavings = Math.max(0,
        maxGuaranteed - state.guaranteedUsed);
      return Math.floor((maxStartOffset - state.offset + guaranteedSavings) / 2) + 1;
    }

    function paretoStatePruned(state) {
      var missingTargets = missingTargetCount(state.mask);
      var remainingCapacity = remainingPullCapacity(state);
      if (missingTargets > remainingCapacity) {
        paretoPrunedTargetCapacity += 1;
        return true;
      }
      var minRemainingCost = remainingTargetCostLowerBound(state.mask);
      if (state.costUnits + minRemainingCost > paretoBudgetUnits) {
        paretoPrunedTargetCost += 1;
        return true;
      }
      if (!best) return false;

      var spareBudget = paretoBudgetUnits - state.costUnits - minRemainingCost;
      var maxHarvestByBudget = Math.max(0,
        Math.floor(spareBudget / REGULAR_COST));
      var maxHarvestByDistance = Math.max(0,
        remainingCapacity - missingTargets);
      var maxFutureHarvest = Math.min(maxHarvestByBudget,
        maxHarvestByDistance);
      if (state.harvestDraws + maxFutureHarvest < best.harvestDraws) {
        paretoPrunedHarvestBound += 1;
        return true;
      }
      return false;
    }

    function dominates(lhs, rhs) {
      if (!lhs.alive || lhs.guaranteedUsed > rhs.guaranteedUsed ||
          lhs.platinumUsed > rhs.platinumUsed ||
          lhs.legendTicketUsed > rhs.legendTicketUsed ||
          lhs.scheduleDay > rhs.scheduleDay || !maskHas(lhs.mask, rhs.mask)) {
        return false;
      }
      if (extra) {
        // A larger mask could finish earlier and miss later Uber pulls.
        return lhs.mask === rhs.mask && lhs.totalDraws <= rhs.totalDraws &&
          lhs.uberDraws >= rhs.uberDraws &&
          (lhs.totalDraws < rhs.totalDraws || lhs.uberDraws > rhs.uberDraws ||
            lhs.costUnits <= rhs.costUnits);
      }
      // The frontier key already fixes the position and the last rare.
      if (preferUbers && lhs.uberDraws !== rhs.uberDraws &&
          (optimization === "distance" || lhs.costUnits === rhs.costUnits)) {
        return lhs.uberDraws > rhs.uberDraws;
      }
      return lhs.costUnits <= rhs.costUnits &&
        (optimization !== "pareto" || lhs.harvestDraws >= rhs.harvestDraws);
    }

    function addNode(attrs) {
      var baseKey = attrs.offset + "|" + attrs.lastRareId;
      var candidates = frontier[baseKey] || [];
      for (var index = 0; index < candidates.length; index += 1) {
        var existing = nodes[candidates[index]];
        if (dominates(existing, attrs)) return null;
      }

      var node = {
        offset: attrs.offset,
        lastRareId: attrs.lastRareId,
        mask: attrs.mask >>> 0,
        guaranteedUsed: attrs.guaranteedUsed,
        platinumUsed: attrs.platinumUsed,
        legendTicketUsed: attrs.legendTicketUsed,
        scheduleDay: attrs.scheduleDay,
        harvestDraws: attrs.harvestDraws,
        uberDraws: attrs.uberDraws,
        totalDraws: attrs.totalDraws,
        costUnits: attrs.costUnits,
        parent: attrs.parent,
        action: attrs.action || null,
        alive: true,
        order: order++
      };
      var nodeId = nodes.length;
      nodes.push(node);

      var kept = [];
      for (var keepIndex = 0; keepIndex < candidates.length; keepIndex += 1) {
        var checking = nodes[candidates[keepIndex]];
        if (dominates(node, checking)) checking.alive = false;
        else if (checking.alive) kept.push(candidates[keepIndex]);
      }
      kept.push(nodeId);
      frontier[baseKey] = kept;
      if (node.offset <= maxStartOffset) {
        if (!buckets[node.offset]) buckets[node.offset] = [];
        buckets[node.offset].push(nodeId);
      }
      return nodeId;
    }

    function consider(nodeId) {
      if (nodeId == null) return;
      var node = nodes[nodeId];
      if (!maskHas(node.mask, targetMask)) return;
      if (optimization === "pareto") {
        if (node.costUnits > paretoBudgetUnits) return;
        if (!best || node.harvestDraws > best.harvestDraws ||
            (node.harvestDraws === best.harvestDraws &&
              (node.costUnits < best.costUnits ||
                (node.costUnits === best.costUnits &&
                  (node.offset < best.offset ||
                    (node.offset === best.offset && node.order < best.order)))))) {
          best = {
            nodeId: nodeId,
            offset: node.offset,
            scoreUnits: node.costUnits,
            costUnits: node.costUnits,
            mask: node.mask,
            guaranteedUsed: node.guaranteedUsed,
            platinumUsed: node.platinumUsed,
            legendTicketUsed: node.legendTicketUsed,
            harvestDraws: node.harvestDraws,
            paretoBaseCostUnits: paretoBaseCostUnits,
            paretoAllowanceUnits: paretoAllowance,
            paretoBudgetUnits: paretoBudgetUnits,
            order: node.order
          };
        }
        return;
      }
      if (extra && betterExtraGoal(node, extraGoals[node.totalDraws])) {
        extraGoals[node.totalDraws] = node;
      }
      if (extra ? betterExtraGoal(node, best) : betterGoal(node, best, optimization)) {
        best = {
          nodeId: nodeId,
          offset: node.offset,
          scoreUnits: optimization === "balance" ?
            Math.max(0, node.costUnits) : node.costUnits,
          costUnits: node.costUnits,
          mask: node.mask,
          guaranteedUsed: node.guaranteedUsed,
          platinumUsed: node.platinumUsed,
          legendTicketUsed: node.legendTicketUsed,
          uberDraws: node.uberDraws,
          totalDraws: node.totalDraws,
          order: node.order
        };
      }
    }

    function transition(stateId, state, attrs) {
      if (best && ((costFirst && attrs.costUnits > best.costUnits) ||
          (optimization === "distance" && attrs.offset > best.offset))) return;
      if (optimization === "pareto" && paretoStatePruned(attrs)) return;
      attrs.totalDraws = state.totalDraws + (attrs.action.pulls || 1);
      if (extra && attrs.totalDraws + missingTargetCount(attrs.mask) > extraDrawLimit) {
        return;
      }
      attrs.uberDraws = state.uberDraws + attrs.action.uberDraws;
      attrs.parent = stateId;
      consider(addNode(attrs));
    }

    addNode({
      offset: 0,
      lastRareId: Math.max(0, parseInt(input.last, 10) || 0),
      mask: 0,
      guaranteedUsed: 0,
      platinumUsed: 0,
      legendTicketUsed: 0,
      scheduleDay: 0,
      harvestDraws: 0,
      uberDraws: 0,
      totalDraws: 0,
      costUnits: 0,
      parent: null
    });

    for (var offset = 0; offset <= maxStartOffset; offset += 1) {
      if (optimization === "distance" && best && offset >= best.offset) break;
      var bucket = buckets[offset] || [];
      for (var bucketIndex = 0; bucketIndex < bucket.length; bucketIndex += 1) {
        var stateId = bucket[bucketIndex];
        var state = nodes[stateId];
        if (!state.alive || state.offset !== offset) continue;
        explored += 1;
        if (explored > stateLimit) {
          limitHit = true;
          break;
        }
        if (callbacks.aborted && callbacks.aborted()) {
          return {
            status: "cancelled",
            explored: explored,
            elapsedMs: Date.now() - startedAt
          };
        }
        if (callbacks.progress && explored % 5000 === 0) {
          callbacks.progress({ explored: explored, offset: offset });
        }
        if (maskHas(state.mask, targetMask)) continue;
        if (costFirst && best && state.costUnits >= best.costUnits) continue;
        if (optimization === "pareto" && paretoStatePruned(state)) continue;

        var normalTransitions = [];
        var normalSeen = Object.create(null);
        events.forEach(function (event) {
          var nextScheduleDay = scheduleDayFor(
            event, state.scheduleDay, scheduleAware);
          if (nextScheduleDay == null) return;
          var rolled = rollRegular(event.pool, stream, offset,
            state.lastRareId, formIndex);
          var targetResult = addPullTargets(state.mask, [rolled],
            eventTargetIndexes);
          var counts = rarityCounts([rolled]);
          var harvestGain = harvestCount([rolled]);
          var balanceDelta = optimization === "balance" ?
            actionCost(regularCost, counts, optimization) : 0;
          var dedupeKey = [rolled.nextOffset, rolled.lastRareId,
            targetResult.mask, nextScheduleDay,
            optimization === "pareto" ? harvestGain : 0,
            preferUbers ? counts.uber : 0,
            balanceDelta].join("|");
          if (normalSeen[dedupeKey]) return;
          normalSeen[dedupeKey] = true;
          normalTransitions.push({
            event: event,
            rolled: rolled,
            targetResult: targetResult,
            scheduleDay: nextScheduleDay,
            counts: counts,
            harvestGain: harvestGain
          });
        });
        var hasRerollAlternative = normalTransitions.length > 1 &&
          normalTransitions.some(function (item) { return item.rolled.rerolled; });
        normalTransitions.forEach(function (item) {
          var event = item.event;
          var rolled = item.rolled;
          var targetResult = item.targetResult;
          var counts = item.counts;
          transition(stateId, state, {
            offset: rolled.nextOffset,
            lastRareId: rolled.lastRareId,
            mask: targetResult.mask,
            guaranteedUsed: state.guaranteedUsed,
            platinumUsed: state.platinumUsed,
            legendTicketUsed: state.legendTicketUsed,
            scheduleDay: item.scheduleDay,
            harvestDraws: state.harvestDraws + item.harvestGain,
            costUnits: state.costUnits + actionCost(regularCost, counts,
              optimization),
            action: {
              type: "roll",
              lang: event.lang,
              event: event.event,
              eventLabel: event.label,
              scheduleDay: item.scheduleDay,
              scheduleStartDay: event.startDay,
              scheduleEndDay: event.endDay,
              start: rolled.start,
              resultLabel: rolled.resultLabel,
              next: rolled.next,
              catId: rolled.id,
              catName: rolled.name,
              rarity: rolled.rarity,
              rerolled: rolled.rerolled,
              rerollSteps: rolled.rerollSteps,
              originalCatId: rolled.originalId,
              originalCatName: rolled.originalName,
              avoidedR: hasRerollAlternative && !rolled.rerolled,
              uberDraws: counts.uber,
              legendDraws: counts.legend,
              harvestDraws: item.harvestGain,
              acquired: targetResult.acquired
            }
          });
        });

        var needsTicketDefense = normalTransitions.some(function (item) {
          return item.rolled.rerolled;
        });
        var proactiveTicketDefense = normalTransitions.some(function (item) {
          var rolled = item.rolled;
          if (rolled.rerolled || !(rolled.lastRareId > 0) ||
              rolled.nextOffset > maxStartOffset) return false;
          return events.some(function (nextEvent) {
            if (scheduleDayFor(nextEvent, item.scheduleDay, scheduleAware) == null) {
              return false;
            }
            return rollRegular(nextEvent.pool, stream, rolled.nextOffset,
              rolled.lastRareId, formIndex).rerolled;
          });
        });
        tickets.forEach(function (ticket) {
          var used = ticket.kind === "legend" ? state.legendTicketUsed :
            state.platinumUsed;
          if (used >= maxTickets[ticket.kind]) return;
          var ticketScheduleDay = scheduleDayFor(
            ticket, state.scheduleDay, scheduleAware);
          if (ticketScheduleDay == null) return;

          var baseTicketCost = ticketCost(ticket.kind);

          var ticketRoll = rollRegular(ticket.pool, stream, offset,
            state.lastRareId, formIndex);
          var ticketCounts = rarityCounts([ticketRoll]);
          var ticketTargets = addPullTargets(state.mask, [ticketRoll],
            ticketTargetIndexes);
          var ticketHarvestGain = harvestCount([ticketRoll]);
          if (preferUbers || needsTicketDefense || proactiveTicketDefense ||
              ticketTargets.mask !== state.mask || !normalTransitions.length ||
              (optimization === "pareto" && ticketHarvestGain > 0)) {
            var nextPlatinumUsed = state.platinumUsed +
              (ticket.kind === "platinum" ? 1 : 0);
            var nextLegendTicketUsed = state.legendTicketUsed +
              (ticket.kind === "legend" ? 1 : 0);
            transition(stateId, state, {
              offset: ticketRoll.nextOffset,
              lastRareId: ticketRoll.lastRareId,
              mask: ticketTargets.mask,
              guaranteedUsed: state.guaranteedUsed,
              platinumUsed: nextPlatinumUsed,
              legendTicketUsed: nextLegendTicketUsed,
              scheduleDay: ticketScheduleDay,
              harvestDraws: state.harvestDraws + ticketHarvestGain,
              costUnits: state.costUnits + actionCost(baseTicketCost,
                ticketCounts, optimization),
              action: {
                type: "ticket",
                ticketKind: ticket.kind,
                lang: ticket.lang,
                event: ticket.event,
                eventLabel: ticket.label,
                scheduleDay: ticketScheduleDay,
                scheduleStartDay: ticket.startDay,
                scheduleEndDay: ticket.endDay,
                start: ticketRoll.start,
                resultLabel: ticketRoll.resultLabel,
                next: ticketRoll.next,
                catId: ticketRoll.id,
                catName: ticketRoll.name,
                rarity: ticketRoll.rarity,
                defense: needsTicketDefense || proactiveTicketDefense,
                uberDraws: ticketCounts.uber,
                legendDraws: ticketCounts.legend,
                harvestDraws: ticketHarvestGain,
                acquired: ticketTargets.acquired,
                cost: baseTicketCost / COST_SCALE
              }
            });
          }
        });

        if (state.guaranteedUsed < maxGuaranteed) {
          var guaranteedSeen = Object.create(null);
          events.forEach(function (event) {
            var guaranteedRolls = guaranteedRollCount(event.pool);
            if (!guaranteedRolls) return;
            var guaranteedScheduleDay = scheduleDayFor(
              event, state.scheduleDay, scheduleAware);
            if (guaranteedScheduleDay == null) return;
            var guaranteed = rollGuaranteed(event.pool, stream, offset,
              state.lastRareId, maxStartOffset, formIndex, guaranteedRolls);
            if (!guaranteed) return;
            var guaranteedTargets = addPullTargets(state.mask,
              guaranteed.pulls, eventTargetIndexes);
            var guaranteedCounts = rarityCounts(guaranteed.pulls);
            var guaranteedHarvestGain = harvestCount(guaranteed.pulls);
            var guaranteedBalanceDelta = optimization === "balance" ?
              actionCost(GUARANTEED_COST, guaranteedCounts, optimization) : 0;
            var guaranteedKey = [guaranteed.nextOffset,
              guaranteed.lastRareId, guaranteedTargets.mask,
              guaranteedScheduleDay,
              extra ? guaranteed.pulls.length : 0,
              optimization === "pareto" ? guaranteedHarvestGain : 0,
              preferUbers ? guaranteedCounts.uber : 0,
              guaranteedBalanceDelta].join("|");
            if (guaranteedSeen[guaranteedKey]) return;
            guaranteedSeen[guaranteedKey] = true;
            transition(stateId, state, {
              offset: guaranteed.nextOffset,
              lastRareId: guaranteed.lastRareId,
              mask: guaranteedTargets.mask,
              guaranteedUsed: state.guaranteedUsed + 1,
              platinumUsed: state.platinumUsed,
              legendTicketUsed: state.legendTicketUsed,
              scheduleDay: guaranteedScheduleDay,
              harvestDraws: state.harvestDraws + guaranteedHarvestGain,
              costUnits: state.costUnits + actionCost(GUARANTEED_COST,
                guaranteedCounts, optimization),
              action: {
                type: "guaranteed",
                lang: event.lang,
                event: event.event,
                eventLabel: event.label,
                scheduleDay: guaranteedScheduleDay,
                scheduleStartDay: event.startDay,
                scheduleEndDay: event.endDay,
                start: guaranteed.start,
                guaranteedLabel: guaranteed.guaranteedLabel,
                next: guaranteed.next,
                pulls: guaranteed.pulls.length,
                routePulls: guaranteed.pulls.map(function (pull) {
                  return {
                    resultLabel: pull.resultLabel,
                    rerolled: !!pull.rerolled,
                    guaranteed: !!pull.guaranteed
                  };
                }),
                uberDraws: guaranteedCounts.uber,
                legendDraws: guaranteedCounts.legend,
                harvestDraws: guaranteedHarvestGain,
                acquired: guaranteedTargets.acquired,
                cost: 1
              }
            });
          });
        }
      }
      if (limitHit) break;
    }

    var elapsedMs = Date.now() - startedAt;
    var partial = limitHit && optimization === "pareto" && !!best;
    if (limitHit && !partial) {
      return {
        status: "limit",
        message: "정확 탐색 상태 한도를 넘어 계산을 중단했습니다.",
        explored: explored,
        stateLimit: stateLimit,
        elapsedMs: elapsedMs
      };
    }
    if (!best) {
      return {
        status: "impossible",
        message: "지정한 count와 자원 제한 안에서 가능한 경로가 없습니다.",
        explored: explored,
        elapsedMs: elapsedMs
      };
    }

    var actions = reconstruct(nodes, best.nodeId);
    var regularUses = actions.filter(function (action) {
      return action.type === "roll";
    }).length;
    var uberDraws = nodes[best.nodeId].uberDraws;
    var legendDraws = 0;
    actions.forEach(function (action) {
      legendDraws += Number(action.legendDraws) || 0;
    });
    var ticketUses = best.platinumUsed + best.legendTicketUsed;
    var baseCostUnits = regularUses * regularCost +
      best.platinumUsed * PLATINUM_TICKET_COST +
      best.legendTicketUsed * LEGEND_TICKET_COST +
      best.guaranteedUsed * GUARANTEED_COST;
    var balanceCreditUnits = optimization === "balance" ?
      uberDraws * UBER_CREDIT + legendDraws * LEGEND_CREDIT : 0;
    var result = {
      status: partial ? "partial" : "success",
      message: partial ?
        "상태 한도에 도달해 현재까지 찾은 최선 경로를 표시합니다. 최적성은 보장되지 않습니다." :
        null,
      destination: positionLabel(best.offset),
      nextOffset: best.offset,
      optimization: optimization,
      cost: best.scoreUnits / COST_SCALE,
      scoreUnits: best.scoreUnits,
      costUnits: best.costUnits,
      rawCost: best.costUnits / COST_SCALE,
      baseCost: baseCostUnits / COST_SCALE,
      regularUnitCost: regularCost / COST_SCALE,
      balanceCredit: balanceCreditUnits / COST_SCALE,
      harvestDraws: best.harvestDraws || 0,
      paretoBaseCost: best.paretoBaseCostUnits == null ? null :
        best.paretoBaseCostUnits / COST_SCALE,
      paretoAllowance: best.paretoAllowanceUnits == null ? null :
        best.paretoAllowanceUnits / COST_SCALE,
      paretoBudget: best.paretoBudgetUnits == null ? null :
        best.paretoBudgetUnits / COST_SCALE,
      paretoPrunedTargetCost: paretoPrunedTargetCost,
      paretoPrunedTargetCapacity: paretoPrunedTargetCapacity,
      paretoPrunedHarvestBound: paretoPrunedHarvestBound,
      uberDraws: uberDraws,
      totalDraws: nodes[best.nodeId].totalDraws,
      legendDraws: legendDraws,
      regularUses: regularUses,
      ticketUses: ticketUses,
      platinumUses: best.platinumUsed,
      legendTicketUses: best.legendTicketUsed,
      guaranteedUses: best.guaranteedUsed,
      targetAcquired: popcount(best.mask & targetMask),
      targetTotal: popcount(targetMask),
      acquiredMask: best.mask,
      actions: actions,
      explored: explored,
      elapsedMs: elapsedMs,
      ticketEvents: tickets.map(function (ticket) { return ticket.event; })
    };
    if (extra) {
      var extraMilestones = [];
      var mostUbers = extra.baselineUberDraws;
      for (var draws = 1; draws <= extraDrawLimit; draws += 1) {
        var goal = extraGoals[draws];
        if (!goal || goal.uberDraws <= mostUbers) continue;
        mostUbers = goal.uberDraws;
        extraMilestones.push({ totalDraws: draws, uberDraws: mostUbers });
      }
      Object.assign(result, extra, { extraMilestones: extraMilestones });
    }
    return result;
  }

  return {
    RARE: RARE,
    SUPA: SUPA,
    UBER: UBER,
    LEGEND: LEGEND,
    MAX_TARGETS: MAX_TARGETS,
    advanceSeed: advanceSeed,
    positionLabel: positionLabel,
    simulateRegular: simulateRegular,
    simulateGuaranteed: simulateGuaranteed,
    buildTrackAlternatives: buildTrackAlternatives,
    search: search
  };
});
