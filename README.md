# Cookie Clicker 自动点击与智能购买

给 [Cookie Clicker 网页版](https://orteil.dashnet.org/cookieclicker/) 的商店加上两个按钮。点 **MAX** 花掉当前预算，点 **AUTO MAX** 则会在你攒到更多饼干后继续买。

**加载后立即开始自动点击大饼干，并收集黄金饼干、愤怒饼干和驯鹿。自动购买默认关闭。** 如果想保留当前进度，建议先在游戏设置里导出存档。

## 快速开始

1. 打开游戏，等右侧商店加载完成。
2. 按 `F12`，切换到 **Console（控制台）**，粘贴下面的命令并回车。
3. 在商店切到「购买」，就能在 `1 / 10 / 100` 旁边看到 **MAX** 和 **AUTO MAX**。

```js
fetch('https://raw.githubusercontent.com/Iwctwbh/cookie-clicker-script/main/cookie-max.js?t=' + Date.now())
  .then(r => {
    if (!r.ok) throw new Error('加载失败 HTTP ' + r.status);
    return r.text();
  })
  .then(code => new Function(code)())
  .catch(console.error);
```

这条命令会下载并执行本仓库 `main` 分支的最新版。运行前可以先查看 [cookie-max.js](./cookie-max.js)。如果直连 GitHub 失败，也可以把该文件的完整内容复制到游戏控制台运行。

刷新页面后需要重新加载。在同一页面重复运行会替换旧脚本，自动购买会重置为关闭。

## 购买与日志

| 操作 | 效果 |
| --- | --- |
| 点 **MAX** | 以点击时的余额为预算，连续购买建筑和升级，直到买不起或没有能立即增产的选项。购买期间点「停止」可中断本轮。 |
| 点 **AUTO MAX** | 按钮变绿，立即执行一轮，之后每秒检查一次。上一轮没结束时会跳过本次检查。再点一次关闭。 |
| 切换到「出售」 | 暂停自动购买，保留游戏原有的「全部」出售按钮。切回「购买」后，已开启的 AUTO MAX 会恢复。 |

在控制台查看每轮的购买明细，表格按名称汇总数量。手动 MAX 还会在游戏内提示购买总数。AUTO MAX 只在买到东西时输出表格，不弹窗。

### MAX 怎么选

脚本试算每个买得起的建筑和普通升级，按 **新增每秒产量（CpS）÷ 价格** 排序。每买一件就重新计算，优先选每块饼干带来产量提升最多的项目。

试算使用游戏的 `unbuffedCps`，不计临时增益和手动点击收益。脚本会跳过保险库中的升级、消耗糖块的项目、开关和需要额外选择的升级。这个贪心策略不保证全局最优，也不会主动为昂贵项目攒钱。

## 停止脚本

**只停自动购买**，再点一次绿色的 **AUTO MAX**。

**只停大饼干和特殊事件的自动点击**，在控制台运行

```js
clearInterval(window.autoCookie);
```

**停止全部功能并移除按钮**，刷新页面，或在控制台运行

```js
window.cookieCpsMax?.remove();
```

停止脚本不会撤销已经完成的购买。
