// Cookie Clicker 一键购买。粘贴到游戏页面的控制台，刷新页面即可移除。
(() => {
  const g = window.Game, button = () => document.getElementById('storeBulkMax');
  if (!g?.ready || !button()) throw Error('请等游戏和商店加载完成');
  window.cookieCpsMax?.remove();
  if (window.cookieMaxInstalled && g.buyMode === 1) g.storeBulkButton(2);
  let running = false, stopped = false;
  const original = g.storeBulkButton;
  let autoTimer = null, autoBuying = false;
  const auto = document.createElement('div');
  auto.className = 'storePreButton storeBulkAmount';
  auto.style.cssText = 'width:64px;font-size:11px;line-height:14px';
  auto.textContent = 'AUTO MAX';
  const css = document.createElement('style');
  css.textContent = '#storeBulk:has(#cookieAutoMax) .storeBulkAmount{width:44px}';
  auto.id = 'cookieAutoMax';
  document.head.append(css);
  function tick() {
    if (autoTimer === null || running || g.buyMode !== 1 || g.promptOn ||
        g.OnAscend || g.AscendTimer || window.Game !== g) return;
    buy(true).catch(err => { setAuto(false); console.error(err); });
  }
  function setAuto(on) {
    lastWait = null;
    if (autoTimer !== null) clearInterval(autoTimer);
    autoTimer = on ? setInterval(tick, 1000) : null;
    if (!on && autoBuying) stopped = true;
    auto.classList.toggle('selected', on);
    auto.style.color = on ? '#8fff8f' : '';
    auto.title = on ? '自动购买已开启，点击关闭' : '点击开启自动购买';
    if (on) tick();
  }
  auto.onclick = () => setAuto(autoTimer === null);
  let lastWait = null;
  setAuto(false);
  function paint() {
    const b = button();
    if (!b) return;
    if (g.buyMode !== 1) auto.remove();
    else if (b.nextElementSibling !== auto) b.after(auto);
    b.style.visibility = 'visible';
    b.textContent = g.buyMode === 1 ? (running ? '停止' : 'MAX') : '全部';
    b.title = g.buyMode === 1 ? '按生产和点击的综合收益购买建筑和升级' : '全部出售';
  }
  function bulk(id) {
    const result = original.call(g, id);
    if (g.buyMode !== 1) stopped = true;
    paint();
    return result;
  }
  // 只统计游戏接受的点击，忽略被限速的调用。
  let since = performance.now(), clicks = g.cookieClicks;
  const samples = [{at: since, clicks}];
  function clickRate() {
    const now = performance.now(), elapsed = now - since;
    const n = g.cookieClicks - clicks;
    if (!Number.isFinite(n)) return 0;
    if (elapsed >= 750 || n < 0) {
      if (n < 0 || elapsed > 15000 || (n === 0 && elapsed >= 1500)) samples.length = 0;
      since = now;
      clicks = g.cookieClicks;
      samples.push({at: now, clicks});
      while (samples.length > 1 && now - samples[0].at > 15000) samples.shift();
    }
    const first = samples[0];
    return Math.min(50, (g.cookieClicks - first.clicks) * 1000 / Math.max(20, now - first.at));
  }
  // 沿着增益过期时间线，求从 start 开始赚到 amount 的时刻。
  function reach(ends, rates, start, amount) {
    if (amount <= 0) return start;
    for (let i = 0; i < ends.length; i++) {
      if (ends[i] <= start) continue;
      if (rates[i] > 0) {
        const seconds = amount / rates[i];
        if (seconds <= ends[i] - start) return start + seconds;
        amount -= rates[i] * (ends[i] - start);
      }
      start = ends[i];
    }
    return Infinity;
  }
  let depthLimit = 30;
  function candidates(automatic, budget) {
    const options = [], seen = new Set();
    function addUpgrade(item, unlock) {
      if (!item || seen.has(item.id) || item.bought || !['', 'cookie'].includes(item.pool) ||
          item.priceLumps || item.lasting || item.clickFunction || item.choicesFunction ||
          item.toggleInto || item.isVaulted?.() || g.vault?.includes(item.id)) return;
      const price = item.getPrice();
      if (unlock) {
        if (item.unlocked || item.canBuyFunc) return;
      } else if (!item.unlocked || (!item.canBuy() && (!automatic || item.canBuyFunc || price <= budget))) return;
      seen.add(item.id);
      options.push({item, upgrade: true, price, unlock});
    }
    for (const item of g.ObjectsById) {
      if (item.locked) continue;
      options.push({item, upgrade: false, price: item.getPrice()});
      if (!automatic) continue;
      function upcoming(upgrade, count) {
        if (count > item.amount)
          addUpgrade(upgrade, {id: item.id, count});
      }
      for (const upgrade of Object.values(item.tieredUpgrades || {}))
        upcoming(upgrade, g.Tiers[upgrade.tier].unlock);
      if (item.name === 'Cursor') {
        upcoming(g.Upgrades['Reinforced index finger'], 1);
        upcoming(g.Upgrades['Carpal tunnel prevention cream'], 1);
        upcoming(g.Upgrades.Ambidextrous, 10);
      }
    }
    for (const item of g.UpgradesInStore) addUpgrade(item);
    return options;
  }
  // 比较同一时刻的净增余额。每笔新增收入从实际买到的时刻开始累计。
  function* plan(sim, options, ends, phases, income, base, budget, automatic) {
    const searchStart = performance.now();
    const deadline = searchStart + 1000;
    const maxDepth = depthLimit;
    function apply(step, sign) {
      if (step.upgrade) {
        if (sign > 0) sim.Upgrades[step.item.name] = Object.assign(Object.create(step.item), {bought: 1});
        else delete sim.Upgrades[step.item.name];
        sim.UpgradesOwned += sign;
      } else {
        sim.ObjectsById[step.item.id].amount += sign;
        sim.BuildingsOwned += sign;
      }
    }
    function value(step, horizon) {
      let total = -step.price;
      let start = step.wait;
      for (let i = 0; i < ends.length && start < horizon; i++) {
        if (ends[i] <= start) continue;
        const end = Math.min(ends[i], horizon);
        total += (end - start) * step.gains[i];
        start = end;
      }
      return total;
    }
    // 同一层内，购买集合相同的路线共享产量，余额和购买时刻仍各自计算。
    const rateCache = new Map();
    // 等到实际买得起时，限时折扣可能已结束。
    function quote(state, option, target) {
      let at = state.at, balance = state.balance;
      for (let i = ends.findIndex(end => end > at); i < ends.length; i++) {
        sim.buffs = phases[i];
        const price = !state.first && i === 0 ? option.price : target.getPrice();
        if (!Number.isFinite(price) || price < 0) return;
        if (price <= balance) return {price, wait: at, balance: balance - price};
        if (!automatic) return;
        const rate = state.rates[i];
        const wait = rate > 0 ? at + (price - balance) / rate : Infinity;
        if (wait < ends[i]) return {price, wait, balance: 0};
        if (!Number.isFinite(ends[i])) return;
        balance += rate * (ends[i] - at);
        at = ends[i];
      }
    }
    function expand(state, horizon, choicesToTest = options, allowZero = false) {
      const choices = [];
      for (const option of choicesToTest) {
        const {item, upgrade, unlock} = option;
        if (upgrade && sim.Has(item.name)) continue;
        if (unlock && sim.ObjectsById[unlock.id].amount < unlock.count) continue;
        const target = upgrade ? item : sim.ObjectsById[item.id];
        const offer = quote(state, option, target);
        if (!offer || offer.wait >= horizon) continue;
        const {price, wait, balance} = offer;
        const step = {item, upgrade, price, wait};
        const ids = [...state.ids, (upgrade ? 'u' : 'b') + item.id].sort();
        const key = ids.join(',');
        let rates = rateCache.get(key);
        if (!rates) {
          apply(step, 1);
          rates = income();
          apply(step, -1);
          rateCache.set(key, rates);
        }
        const gains = rates.map((rate, i) => rate - state.rates[i]);
        if (!allowZero && !gains.some((gain, i) => ends[i] > wait && gain > 0 && Number.isFinite(gain))) continue;
        const time = reach(ends, gains, wait, price);
        choices.push({ ...step, ids, key, parent: state, rates, gains, time, first: state.first || step,
          at: wait, balance });
      }
      return choices;
    }
    const initial = {at: 0, rates: base, balance: budget, ids: [], net: 0};
    const roots = expand(initial, Infinity);
    roots.sort((a, b) => a.time - b.time || b.gains.at(-1) - a.gains.at(-1));
    const fastest = roots.find(step => Number.isFinite(step.time));
    if (!automatic || !fastest) return fastest;
    const horizon = Math.max(120, 2 * fastest.time);
    let bestScore = 0, winner = fastest;
    // 把每种建筑的下一档升级直接送入首层。保留逐笔节点供计价、回放和日志使用。
    function* bundles() {
      const completed = [];
      for (const building of options) {
        if (building.upgrade) continue;
        const targets = options.filter(o => o.unlock?.id === building.item.id)
          .sort((a, b) => a.unlock.count - b.unlock.count);
        if (!targets.length) continue;
        const count = targets[0].unlock.count - building.item.amount;
        let state = initial, cost = 0;
        const applied = [];
        try {
          for (let i = 0; i < count; i++) {
            if (performance.now() >= deadline) return completed;
            const [next] = expand(state, horizon, [building], true);
            if (!next) break;
            next.net = state.net + value(next, horizon);
            cost += next.price;
            apply(next, 1);
            applied.push(next);
            state = next;
            yield;
          }
          if (applied.length !== count) continue;
          for (const upgrade of targets) {
            if (upgrade.unlock.count !== targets[0].unlock.count) break;
            const [last] = expand(state, horizon, [upgrade]);
            if (!last) continue;
            const gains = last.rates.map((rate, i) => rate - base[i]);
            const deficit = last.price - applied.reduce((sum, step) => sum + value(step, last.wait), 0);
            last.time = reach(ends, gains, last.wait, deficit);
            last.bundle = {building: building.item, count, cost: cost + last.price,
              gain: gains[ends.findIndex(end => end > last.wait)]};
            completed.push(last);
          }
        } finally {
          for (const step of applied) apply(step, -1);
        }
      }
      return completed;
    }
    const packages = yield* bundles();
    // 每层最多展开五条不同路线，避免搜索量随深度指数增长。
    let reason = '无可继续路线';
    let layer = roots.concat(packages), searched = 0;
    for (let level = 1; level <= maxDepth && layer.length; level++) {
      searched = level;
      const unique = new Map();
      for (const step of layer) {
        if (step.wait >= horizon) continue;
        step.net = step.parent.net + value(step, horizon);
        if (step.net > bestScore) {
          bestScore = step.net;
          winner = step;
        }
        const previous = unique.get(step.key);
        if (!previous || step.net > previous.net) unique.set(step.key, step);
      }
      if (level === maxDepth) {
        reason = '达到深度上限';
        break;
      }
      if (!unique.size) break;
      if (performance.now() >= deadline) {
        reason = '达到 1000ms 时限';
        break;
      }
      const viable = [...unique.values()].sort((a, b) => b.net - a.net);
      const paths = new Set(viable.slice(0, 2));
      paths.add(viable.reduce((a, b) => a.time <= b.time ? a : b));
      paths.add(viable.reduce((a, b) => a.price <= b.price ? a : b));
      const nearTier = viable.find(step => {
        if (step.upgrade) return false;
        const owned = step.item.amount + step.ids.filter(id => id === 'b' + step.item.id).length;
        return options.some(({unlock}) => unlock?.id === step.item.id &&
          unlock.count >= owned && unlock.count - owned < maxDepth - level);
      });
      if (nearTier) paths.add(nearTier);
      layer = [];
      rateCache.clear();
      for (const state of paths) {
        if (performance.now() >= deadline) {
          reason = '达到 1000ms 时限';
          layer = [];
          break;
        }
        const route = [];
        for (let node = state; node.parent; node = node.parent) route.push(node);
        for (const step of route) apply(step, 1);
        layer.push(...expand(state, horizon));
        for (const step of route) apply(step, -1);
        yield;
      }
    }
    const searchMs = performance.now() - searchStart;
    // 有限搜索可能漏掉一笔可以提前回本的低价投资。逐个检查能否更早买到目标。
    let shortcut;
    if (winner.first.wait > 0 && maxDepth >= 2) {
      const target = options.find(option => option.item === winner.first.item);
      const object = target.upgrade ? target.item : sim.ObjectsById[target.item.id];
      for (const step of roots) {
        if (step.wait > 0 || step.gains.some(gain => gain < 0)) continue;
        apply(step, 1);
        const offer = quote(step, target, object);
        apply(step, -1);
        if (offer && offer.wait < (shortcut?.wait ?? winner.first.wait)) {
          shortcut = {step, wait: offer.wait};
        }
      }
      if (shortcut) {
        const step = shortcut.step;
        apply(step, 1);
        rateCache.clear();
        const follow = expand(step, horizon).find(next => next.item === target.item);
        apply(step, -1);
        if (follow) {
          follow.net = step.net + value(follow, horizon);
          winner = follow;
        }
      }
    }
    return { ...winner.first, forecast: {winner, horizon, ends, searched, maxDepth, budget, base, reason, searchMs} };
  }
  const localTime = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  function timestamp(ms) {
    return Number.isFinite(new Date(ms).getTime()) ? localTime.format(ms) : '超出日期范围';
  }
  function logForecast(pick, frequency) {
    const {winner, horizon, ends, searched, maxDepth, budget, base, reason, searchMs} = pick.forecast;
    const route = [];
    for (let node = winner; node.parent; node = node.parent) route.push(node);
    route.reverse();
    const now = performance.now();
    const key = (pick.upgrade ? 'u' : 'b') + pick.item.id;
    if (pick.wait > 0 && lastWait?.key === key && now - lastWait.at < 10000) return;
    lastWait = pick.wait > 0 ? {key, at: now} : null;
    const name = pick.item.dname || pick.item.name;
    const combo = route.find(node => node.bundle);
    const generated = Date.now();
    const eta = seconds => timestamp(generated + Math.ceil(seconds) * 1000);
    const action = pick.wait > 0 ? `预计 ${Math.ceil(pick.wait)} 秒后购买` : '立即购买';
    const round = value => Number(value.toPrecision(6));
    console.groupCollapsed(
      `[AUTO MAX 预测] ${timestamp(generated)} · ${action} ${name} · 路线 ${route.length} 步 · 搜索 ${searched}/${maxDepth} 层 · ${reason}（${searchMs.toFixed(1)}ms）` +
      (combo ? ` · 补齐 ${combo.bundle.count} 座 → ${combo.item.dname || combo.item.name}` : '') +
      (pick.wait > 0 ? ` · 预计执行 ${eta(pick.wait)}` : '')
    );
    try {
      if (combo) {
        const {building, count, cost, gain} = combo.bundle;
        console.log('翻倍组合', {
          建筑: building.dname || building.name, 补齐数量: count, 升级: combo.item.dname || combo.item.name,
          总成本: round(cost), 完成后每秒新增收入: round(gain), 预计完成: eta(combo.wait),
          预计回本: Number.isFinite(combo.time) ? eta(combo.time) : '超出估算范围'
        });
      }
      console.log('预测依据', {
        本轮预算: budget, 首项目标价: pick.price, 还差: Math.max(0, pick.price - budget),
        每秒有效点击: round(frequency), 当前每秒收入: round(base[0]),
        增益结束后每秒收入: round(base.at(-1)), 估算窗口秒数: Math.round(horizon),
        相比全程攒钱预计净增: round(winner.net)
      });
      console.table(route.map((node, i) => {
        const phase = ends.findIndex(end => end > node.wait);
        return {
          步骤: i + 1,
          类型: node.upgrade ? '升级' : '建筑',
          项目: node.item.dname || node.item.name,
          预计购买时间: eta(node.wait),
          '距现在(秒)': round(node.wait),
          价格: round(node.price),
          购买后余额: round(node.balance),
          每秒新增收入: round(node.gains[phase]),
          每秒总收入: round(node.rates[phase])
        };
      }));
    } finally {
      console.groupEnd();
    }
  }
  // 每次让出主线程前先恢复真实 Game，游戏计时器始终使用真实存档。
  function* best(budget, automatic, frequency) {
    const sim = Object.assign(Object.create(g), {
      Objects: {}, Upgrades: Object.create(g.Upgrades),
      cookiesPsByType: {}, cookiesMultByType: {},
      Win() {}, computeLumpTimes() {},
      runModHookOnValue: (_, value) => value
    });
    sim.ObjectsById = g.ObjectsById.map(o => sim.Objects[o.name] = Object.create(o));
    for (const o of sim.ObjectsById) {
      o.synergies = Object.values(o.synergies || {}).map(s => ({
        name: s.name, buildingTie1: sim.Objects[s.buildingTie1.name],
        buildingTie2: sim.Objects[s.buildingTie2.name]
      }));
    }
    const options = candidates(automatic, budget);
    const buffs = Object.entries(g.buffs || {});
    const ends = automatic ? [...new Set(buffs.map(([, b]) => b.time / g.fps)
      .filter(t => t > 0 && Number.isFinite(t)))].sort((a,b) => a-b) : [];
    ends.push(Infinity);
    const phases = ends.map((_, i) => Object.fromEntries(buffs.filter(([, b]) =>
      automatic && (!i || b.time / g.fps > ends[i-1]))));
    const income = () => phases.map(phase => {
      sim.buffs = phase;
      sim.CalculateGains();
      return sim.cookiesPs * (1 - sim.cpsSucked) + sim.computedMouseCps * frequency;
    });
    let search;
    while (true) {
      const slice = performance.now();
      try {
        window.Game = sim;
        if (window.Game !== sim) throw Error('无法隔离游戏试算');
        search ??= plan(sim, options, ends, phases, income, income(), budget, automatic);
        do {
          const result = search.next();
          if (result.done) return result.value;
        } while (performance.now() - slice < 8);
      } finally { window.Game = g; }
      yield;
    }
  }
  async function buy(automatic = false) {
    if (running) { stopped = true; return; }
    running = true;
    autoBuying = automatic;
    stopped = false;
    paint();
    let budget = g.cookies, count = 0, start = performance.now();
    const log = new Map();
    const purchases = [];
    const frequency = clickRate();
    if (automatic) auto.title = '自动购买已开启，点击关闭';
    try {
      while (!stopped && g.buyMode === 1 && !g.promptOn &&
             !g.OnAscend && !g.AscendTimer && window.Game === g) {
        if (g.upgradesToRebuild) g.RebuildUpgrades();
        const search = best(Math.min(budget, g.cookies), automatic, frequency);
        const buildings = g.BuildingsOwned, upgrades = g.UpgradesOwned;
        const buffs = Object.keys(g.buffs || {}).join('|');
        let result = search.next();
        while (!result.done) {
          await new Promise(resolve => setTimeout(resolve, 0));
          if (stopped || window.Game !== g || g.buyMode !== 1 || g.promptOn || g.OnAscend ||
              g.AscendTimer || buildings !== g.BuildingsOwned || upgrades !== g.UpgradesOwned ||
              buffs !== Object.keys(g.buffs || {}).join('|')) return;
          result = search.next();
        }
        const pick = result.value;
        if (!pick) {
          if (automatic) lastWait = null;
          break;
        }
        if (automatic) logForecast(pick, frequency);
        if (pick.wait > 0) {
          auto.title = `攒钱购买 ${pick.item.dname || pick.item.name}，预计还需 ${Math.ceil(pick.wait)} 秒。点击关闭`;
          break;
        }
        const {item, upgrade, price} = pick;
        if (g.buyMode !== 1 || item.getPrice() !== price || price > g.cookies) break;
        if (upgrade) {
          if (!item.canBuy()) break;
          item.buy();
          if (!item.bought) break;
        } else {
          // 原版建筑 buy() 成功时也不返回值。
          const before = item.amount;
          item.buy(1);
          if (!(item.amount > before)) break;
        }
        budget -= price;
        count++;
        const label = item.dname || item.name;
        purchases.push({实际购买时间: timestamp(Date.now()), 项目: label, 价格: price});
        log.set(label, (log.get(label) || 0) + 1);
        if (performance.now() - start > (automatic ? 8 : 80)) {
          await new Promise(resolve => setTimeout(resolve, 0));
          start = performance.now();
        }
      }
    } finally {
      running = false;
      autoBuying = false;
      if (g.storeBulkButton === bulk) paint();
      if (!automatic || count > 0) {
        console.log(`[${automatic ? 'AUTO MAX' : 'MAX'} 执行] ${purchases.at(-1)?.实际购买时间 ?? timestamp(Date.now())} · 已购买 ${count} 件`);
        console.table(Object.fromEntries(log));
        if (count) {
          console.groupCollapsed('逐笔购买时间');
          console.table(purchases);
          console.groupEnd();
        }
      }
      if (!automatic) {
        g.Popup?.(count ? 'MAX 已购买 ' + count + ' 件' : '没有可购买的增产项目');
      }
    }
  }
  function click(e) {
    if (g.buyMode !== 1 || !button()?.contains(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    buy().catch(console.error);
  }
  g.storeBulkButton = bulk;
  document.addEventListener('click', click, true);
  clearInterval(window.autoCookie);
  const timer = window.autoCookie = setInterval(() => {
    for (let i = 0; i < 100; i++) Game.ClickCookie();
    if (performance.now() - since >= 750) clickRate();
    [...Game.shimmers].forEach(shimmer => shimmer.pop());
  }, 0);
  window.cookieCpsMax = {
    get depth() { return depthLimit; },
    set depth(value) {
      if (!Number.isInteger(value) || value < 1 || value > 30)
        throw new RangeError('预测步数应为 1 到 30 的整数');
      depthLimit = value;
    },
    remove() {
      stopped = true;
      setAuto(false);
      auto.remove();
      css.remove();
      clearInterval(timer);
      document.removeEventListener('click', click, true);
      if (g.storeBulkButton === bulk) g.storeBulkButton = original;
      button().textContent = '全部';
      button().title = '';
      original.call(g, -1);
      delete window.cookieCpsMax;
    }
  };
  paint();
})();
