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
    if (autoTimer !== null) clearInterval(autoTimer);
    autoTimer = on ? setInterval(tick, 1000) : null;
    if (!on && autoBuying) stopped = true;
    auto.classList.toggle('selected', on);
    auto.style.color = on ? '#8fff8f' : '';
    auto.title = on ? '自动购买已开启，点击关闭' : '点击开启自动购买';
    if (on) tick();
  }
  auto.onclick = () => setAuto(autoTimer === null);
  setAuto(false);
  function paint() {
    const b = button();
    if (!b) return;
    if (g.buyMode !== 1) auto.remove();
    else if (b.nextElementSibling !== auto) b.after(auto);
    b.style.visibility = 'visible';
    b.textContent = g.buyMode === 1 ? (running ? '停止' : 'MAX') : '全部';
    b.title = g.buyMode === 1 ? '按每块饼干带来的新增 CpS 自动购买建筑和升级' : '全部出售';
  }
  function bulk(id) {
    const result = original.call(g, id);
    if (g.buyMode !== 1) stopped = true;
    paint();
    return result;
  }
  // 同步试算。使用建筑副本，禁用试算中的成就、模组回调和糖块计时。
  function best(budget) {
    const sim = Object.assign(Object.create(g), {
      Objects: {}, Upgrades: Object.create(g.Upgrades),
      cookiesPsByType: {}, cookiesMultByType: {},
      Win() {}, computeLumpTimes() {}, mouseCps: () => 0,
      runModHookOnValue: (_, value) => value
    });
    sim.ObjectsById = g.ObjectsById.map(o => sim.Objects[o.name] = Object.create(o));
    for (const o of sim.ObjectsById) {
      o.synergies = Object.values(o.synergies || {}).map(s => ({
        name: s.name, buildingTie1: sim.Objects[s.buildingTie1.name],
        buildingTie2: sim.Objects[s.buildingTie2.name]
      }));
    }
    const options = [];
    for (const o of g.ObjectsById) {
      if (!o.locked) options.push([o, false, o.getPrice()]);
    }
    for (const u of g.UpgradesInStore) {
      if (!u.unlocked || u.bought || !['','cookie'].includes(u.pool) ||
          u.priceLumps || u.lasting || u.clickFunction || u.choicesFunction ||
          u.toggleInto || u.isVaulted?.() || g.vault?.includes(u.id) ||
          !u.canBuy()) continue;
      options.push([u, true, u.getPrice()]);
    }
    let winner;
    try {
      window.Game = sim;
      if (window.Game !== sim) throw Error('无法隔离游戏试算');
      const cps = () => { sim.CalculateGains(); return sim.unbuffedCps; };
      const base = cps();
      for (const [item, upgrade, price] of options) {
        if (!(price >= 0 && price <= budget)) continue;
        const obj = sim.ObjectsById[item.id];
        if (upgrade) {
          sim.Upgrades[item.name] = Object.assign(Object.create(item), {bought: 1});
          sim.UpgradesOwned++;
        } else {
          obj.amount++;
          sim.BuildingsOwned++;
        }
        const gain = cps() - base;
        if (upgrade) {
          delete sim.Upgrades[item.name];
          sim.UpgradesOwned--;
        } else {
          obj.amount--;
          sim.BuildingsOwned--;
        }
        if (!Number.isFinite(gain) || gain <= 0) continue;
        const score = price ? gain / price : Infinity;
        if (!winner || score > winner.score || (score === winner.score && gain > winner.gain))
          winner = {item, upgrade, price, score, gain};
      }
    } finally { window.Game = g; }
    return winner;
  }
  async function buy(automatic = false) {
    if (running) { stopped = true; return; }
    running = true;
    autoBuying = automatic;
    stopped = false;
    paint();
    let budget = g.cookies, count = 0, start = performance.now();
    const log = new Map();
    try {
      while (!stopped && g.buyMode === 1 && !g.promptOn &&
             !g.OnAscend && !g.AscendTimer && window.Game === g) {
        if (g.upgradesToRebuild) g.RebuildUpgrades();
        const pick = best(Math.min(budget, g.cookies));
        if (!pick) break;
        const {item, upgrade, price} = pick;
        if (g.buyMode !== 1 || item.getPrice() !== price || price > g.cookies) break;
        if (upgrade) {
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
        log.set(label, (log.get(label) || 0) + 1);
        if (performance.now() - start > 80) {
          await new Promise(resolve => setTimeout(resolve, 0));
          start = performance.now();
        }
      }
    } finally {
      running = false;
      autoBuying = false;
      if (g.storeBulkButton === bulk) paint();
      if (!automatic || count > 0) console.table(Object.fromEntries(log));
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
    [...Game.shimmers].forEach(shimmer => shimmer.pop());
  }, 0);
  window.cookieCpsMax = {remove() {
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
  }};
  paint();
})();

