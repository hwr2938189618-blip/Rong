# 星渊回响 · AETHER ECHO — 交接文档（v2.0.0）

> 本文件面向接手的开发者 / AI 代理：读完这一份即可独立运行、修改、验证、发布本项目。
> 项目状态：**v2.0.0 正式版**（`js/data.js` 中 `D.VERSION` 为唯一版本源），远端仓库最新提交见文末。

---

## 0. 一句话概览

纯前端、零依赖的暗黑科幻 Roguelite 生存弹幕游戏：**HTML5 Canvas 2D 程序化绘制 + WebAudio 实时合成音频**，没有任何图片 / 音频素材文件，**没有构建步骤**，双击 `index.html` 就能玩。

玩法骨架：自动开火 + 手动走位/闪避 + 升级三选一构筑；15 把武器（8 级进化）、14 种被动、16 种敌人、6 名首领（无尽轮追加词缀）、10 名角色（各自专属星核化身）、27 件遗物、10 组武器共鸣、每日挑战（11 种扰动抽 2）、深渊试炼（首领战前代价三选一）、深渊契约（开局自选难度换回响）。

当前内容量：

| 维度 | 数量 | 数据位置 |
|---|---|---|
| 武器（含 8 级进化） | 15 | `D.WEAPONS` |
| 被动（各 5 级） | 14 | `D.PASSIVES` |
| 敌人 / 精英词缀 | 16 / 3 | `D.ENEMIES` / `D.ELITE_MODS` |
| 首领 / 首领词缀 | 6 / 7 | `D.BOSSES` / `D.BOSS_AFFIXES` |
| 角色 / 星核化身 | 10 / 10 | `D.CHARS` / `D.AVATARS` |
| 遗物 / 武器共鸣 | 27 / 10 | `D.RELICS` / `D.RESONANCES` |
| 每日扰动 / 星象事件 | 11 / 7 | `D.ANOMALIES` / `D.EVENTS` |
| 深渊试炼 / 深渊契约 | 6 / 4 | `D.TRIALS` / `D.PACTS` |
| 成就 / 永久强化 | 46 / 9 | `D.ACHIEVEMENTS` / `D.META` |

---

## 1. 立刻运行

```
双击 index.html
```

- Chrome / Edge / Firefox 均可；无需服务器、无需联网、无需安装依赖。
- 若浏览器限制本地文件（极少见）：`python -m http.server 8080` 后访问 <http://127.0.0.1:8080>。
- 存档在 `localStorage`（键 `aether-echo-save-v1`），设置页可导出/导入 JSON 备份。

操作：`WASD` 移动，`空格`/`Shift` 闪避，`E` 星核爆发，`ESC` 暂停，`M` 静音；升级 `1/2/3` 选择、`R` 重掷；手机上左半屏摇杆 + 右下「闪」「爆」。

---

## 2. 目录地图

```
.
├─ index.html             入口：DOM 骨架 + 固定脚本加载顺序（data→core→audio→fx→player→weapons→enemies→world→ui→game）
├─ css/style.css          全部界面样式（DOM 覆盖层 + 移动端断点 + 可访问性类）
├─ js/
│  ├─ data.js             ★ 唯一数值源：版本号、常量、武器/被动/敌人/BOSS/词缀/角色/遗物/共鸣/扰动/事件/试炼/成就/强化/每日种子表
│  ├─ core.js             工具函数、存档（Save.normalize/exportText/importText）、输入（键盘/鼠标/触屏/手柄）、相机、日期种子
│  ├─ audio.js            原生 WebAudio 合成：音效库 + 自适应配乐层
│  ├─ fx.js               粒子/残影/震屏/闪白/伤害数字/背景星云与天体（低画质降级路径）
│  ├─ player.js           玩家：属性、移动/冲刺、受伤、化身、傀儡（织星者）、绘制
│  ├─ weapons.js          全部武器开火逻辑、进化取值、共鸣乘区、命中判定
│  ├─ enemies.js          敌人生成/行为 AI/BOSS AI/词缀实现/受击与死亡/回响烙印/共生链接/绘制
│  ├─ world.js            子弹、敌方弹幕、区域（蛛网/灯塔/引力井）、经验球、拾取、碰撞与绘制
│  ├─ ui.js               DOM 覆盖层：主菜单/选卡/暂停/结算/强化/图鉴/档案/设置/试炼/悬赏
│  └─ game.js             主循环与状态机、波次导演、首领编排、升级池、连杀、悬赏、统计、HUD、结算、上传存档
├─ shots/                 README 用截图（发布包只带 README 引用的）
├─ README.md              玩法/内容/构建/测试说明（面向玩家与开发者）
└─ tools/                 开发与验证工具（本次交接包含）
   ├─ check.cjs           语法检查（new Function 编译 10 个 js）
   ├─ selftest.html       ★ 351 项真实浏览器断言（DOM + 游戏逻辑 + 存档 + 移动端）
   ├─ cdp-selftest.cjs    用 Chrome CDP 打开 selftest.html 并把结果写 txt
   ├─ cdp-shot.cjs        用 Chrome CDP 截图（支持 CDP_EVAL 在截图前执行脚本）
   ├─ sim.cjs             ★ 无头模拟器：真实游戏逻辑跑长时间对局，输出 txt
   ├─ bench.cjs           武器 DPS 木桩基准
   ├─ package_release.py  生成发布 zip（排除 tools/ 与调试截图）
   └─ verify_zip.py       校验发布 zip 内容与版本
```

脚本之间**没有模块系统**：全部是经典 `<script>`，各自挂到全局 `window.AE`（数据在 `window.DATA`），加载顺序固定，见 `index.html` 尾部。

---

## 3. 架构要点

- **固定步长**：`game.js` 的 `frame()` 里累计 `acc`，以 `STEP = 1/60` 调 `step()`，最多补 6 帧。逻辑与渲染分离；渲染在 `render()`。
- **状态机**：`G.state ∈ {menu, playing, paused, levelup, trial, bounty, gameover, victory}`。非 `playing` 时逻辑帧暂停，覆盖层显示。新增弹层要同时处理：暂停入口、按键、`canOpen*` 守卫、与升级/首领奖励/悬赏/试炼的互斥或排队。
- **数据驱动**：数值与文案都在 `js/data.js`。爆炸半径、冷却、倍率、掉落权重都在数据里；代码只读 `D.*`。
- **空间哈希**：`AE.World.grid` 每帧 `build(AE.Enemies.list)`，子弹/光环/爆炸查询用它，避免 O(n²)。
- **对象上限**：`D.CONST.MAX_*` 限制敌人/子弹/粒子/经验球/飘字数量，超限时 `shift()` 最旧元素，保证低端机不爆内存。
- **画质分级**：`AE.FX.quality`（0.6 / 1 / 1.4）控制辉光、星空层数、粒子上限；`quality <= 0.6` 时敌人用简化剪影。帧率自适应：`Game.qualityStep(avg, q)` 双向调档（<18.5ms 升，>23.5ms 降）。
- **音频**：`audio.js` 全部合成，`init()` 需用户手势后调用（已在点击/按键入口触发）。
- **存档**：`core.js` 的 `Save`。新增字段必须同时改 `defaults()` 与 `normalize()`（对旧档补齐默认值），否则旧档可能读到 `undefined`。当前 schema 关键字段：`echoes/totalEchoes/runs/chars/char/meta/settings/stats/achievements/evolvedSeen/relicsSeen/bestRuns/leaderboard/dailyBest/bestRush/bestPact/charBest/bossKillsById/modeStats`。

---

## 4. 新增内容的标准流程

所有内容都遵循同一模式，改完后跑 §6 的验证流水线。

### 4.1 新武器（第 16 把）
1. `data.js` → `D.WEAPONS` 末尾加条目：`id/name/icon/color/tag/intro/levels[8]/evolved`。
2. `weapons.js` → `fire()` 的 `switch` 加 `case '<id>':`（参考 `echo` 的标记、`beacon` 的部署、`nova` 的范围）。
3. 若需要自定义渲染：`world.js` 的子弹绘制分支或 `weapons.js` 的 `draw()`。
4. `data.js` → 可选加一组 `D.RESONANCES`（成对武器）。
5. `data.js` → `evolve12` 成就描述里的数量、README 武器表、`selftest.html` 的「武器共 N 把」断言。
6. 升级池自动包含新武器（`game.js` 的 `Upgrades.roll` 读 `D.WEAPONS`），无需额外接线。

### 4.2 新敌人
1. `data.js` → `D.ENEMIES` 加定义（`hp/speed/dmg/r/xp/color/shape/behavior`），必要时加 `D.SPAWN_TABLE` 权重。
2. `enemies.js` → `updateMob()` 加 `behavior` 分支；`drawMob()` 加 `shape` 绘制分支；如死亡有特殊逻辑，改 `kill()`。
3. 图鉴自动收录（`ui.js` 图鉴遍历 `D.ENEMIES`）。
4. 更新「敌群 N 种」断言与 README。

### 4.3 新首领 / 首领词缀
- 首领：`D.BOSSES` + `D.RUSH_ORDER`（连战顺序）+ `enemies.js` 的 `updateBoss()` 分支 + `drawBoss()` + `data.js` 的 `at` 时间。注意 6 名首领全部击破后进入下一轮（`updateDirector`）。
- 词缀：`D.BOSS_AFFIXES` 加条目；在 `spawnBoss()` 里做初始化；在 `updateBoss()` 末尾按 `affix.id` 分支（参考 `siphon`/`prism`/`gravity`）；若有击杀成就，在 `kill()` 的 BOSS 分支计数。

### 4.4 新角色
`D.CHARS` 加条目（`hp/speed/dmgMul/armor/crit/xpMul/start/color/intro/perk` + 可选机制开关），`D.AVATARS` 加化身；`player.js` 的 `create()` 里初始化专属状态并在 `update()` 里驱动。角色卡与档案自动读取。

### 4.5 新被动 / 遗物 / 成就 / 扰动 / 事件 / 试炼
- 被动：`D.PASSIVES`（`desc(l)` + `apply(p,l)`），注意**多级是绝对赋值**还是**累加**（如 `overdrive` 用 `= l*0.06`，`power` 用 `+=`）。
- 遗物：`D.RELICS`，`apply(p)` 即时属性或 `hook` 由战斗代码读取；有前置条件时在 `game.js` 的 `Relics.roll` 过滤。
- 成就：`D.ACHIEVEMENTS` + `game.js` 的 `checkAchievements()` 里加判定；每项解锁自动 +10 回响。
- 扰动：`D.ANOMALIES` + `game.js` 的 `modFrom()` 映射（每日抽 2 条）。
- 事件：`D.EVENTS` + `game.js` 的 `updateEvents()` / `startEvent()`。
- 试炼：`D.TRIALS` + `game.js` 的 `applyTrial()` / `endTrial()` / `scaleTrialBoss()`（代价字段在数据里声明，战斗代码读取）。

---

## 5. 存档与兼容

- 存档键：`aether-echo-save-v1`（`core.js`）。
- 读取流程：`JSON.parse` → `Save.normalize()` 逐字段修补 → 写回内存；`Save.save()` 落盘。
- **新增存档字段的强制动作**：`defaults()` 加默认值 + `normalize()` 补旧档。`selftest.html` 有「旧档补齐统计」「损坏存档修复」断言，必须保持通过。
- 导入导出：`Save.exportText()` 输出 `{game, version, exportedAt, save}`；`Save.importText()` 校验结构后 normalize 再写入，坏档返回 `false` 不污染当前进度。
- 统计字段：`stats`（生涯累计）、`bossKillsById`（各首领击破数，击破时即落盘）、`modeStats`（普通/每日/连战各自 runs/wins/best）、`charBest`（分角色最佳）、`leaderboard`（Top 8 评分）。

---

## 6. 验证流水线（每次改动必跑）

### 6.1 语法（10 个文件）
```bash
node tools/check.cjs        # 结果：tools/check-result.txt，末行应为 ALL SYNTAX OK
```
本机没有 `node` 在 PATH 时，用 Electron 当 Node：
```powershell
$env:ELECTRON_RUN_AS_NODE='1'
Start-Process -FilePath 'D:\DSH-Desktop\DSH Desktop.exe' `
  -ArgumentList 'E:\DSH\workspace\games\aether-echo\tools\check.cjs' `
  -WorkingDirectory 'E:\DSH\workspace\games\aether-echo' -NoNewWindow -Wait
```

### 6.2 浏览器断言（351 项）
```bash
node tools/cdp-selftest.cjs "file:///<项目绝对路径>/tools/selftest.html" "tools/selftest-result.txt"
```
- 需要 Chrome；可用 `CDP_BROWSER` 指向 Edge/Chromium。
- 结果 txt 首行 `TITLE: PASS`、`PASS: 351 FAIL: 0 ERRORS: 0` 为通过。
- 也可以直接在浏览器打开 `tools/selftest.html`，页面标题变为 `PASS`，`<pre>` 内是 JSON 结果。
- 新增功能时**必须**往 `selftest.html` 补断言（成功路径 + 失败/边界路径），并同步 README 里的断言数。

### 6.3 无头长局模拟（真实游戏逻辑）
```bash
node tools/sim.cjs <tag> <局数> <秒数> <起始种子> <模式> <角色>
# 模式：normal / daily / rush / eclipse / abyss / god；角色如 echo / weaver / blade
# 例子：node tools/sim.cjs r1 1 900 1 normal weaver
```
- 输出 `tools/sim-result-<tag>.txt`；`state=playing/victory/gameover`、`ERROR:` 出现即需排查。
- 环境变量：`TRIAL_PICK=skip` 可跳过深渊试炼；`EXTRA_WEAPON=echo EXTRA_LEVEL=5` 强制加武器；`EXTRA_PASSIVE=overdrive` 强制加被动，便于定点验证新内容。
- 模拟器是纯 Node（`vm` + DOM 桩），不依赖浏览器。

### 6.4 截图（视觉回归）
```bash
# CDP_SIZE 控制窗口，CDP_EVAL 可在截图前执行 JS（如打开某个界面）
CDP_SIZE=1600,900 node tools/cdp-shot.cjs "file:///<绝对路径>/index.html" "shots/check.png" 3000
```
Windows 下用 `$env:CDP_SIZE='1600,900'`。

### 6.5 发布包
```bash
python tools/package_release.py   # 生成上一级目录的 aether-echo-<版本>.zip
python tools/verify_zip.py        # 校验版本号/关键文件/截图数量
```
改版本号时需同步：`js/data.js` 的 `D.VERSION`、`tools/package_release.py` 的 `ZIP` 文件名、README 版本记录与断言数、`tools/verify_zip.py` 的检查项。

---

## 7. 本次交接的验证结果（v2.0.0 实测）

- 语法：10/10 `ALL SYNTAX OK`
- 浏览器断言：**351 / 351 PASS，0 错误**（`evidence/selftest-result.txt`）
- 无头长局（`evidence/` 内附结果文件）：
  - 普通模式（织星者）：603 秒、49 级、3092 击杀、3 首领、4 次试炼、520 傀儡击杀，无崩溃；
  - 无尽模式（abyss，1696 秒）：29 名首领、15,232 击杀、739 次共生破链、4 次虹吸词缀首领，无崩溃；
  - 每日挑战：307 秒、775 击杀，无崩溃；
  - 首领连战：31 秒六连破通关。
- 截图：桌面 1600×1000、横屏 1280×720、竖屏 430×880 均已实测（`shots/`）。
- 发布包：`aether-echo-2.0.0.zip`（44 文件，31 张截图）已生成并校验。

---

## 8. 代码约定与踩坑记录

1. **无构建、无依赖、无素材**：不要引入 npm/打包器/图片音频文件；新增视觉用 Canvas 绘制，新增音效用 WebAudio 合成。
2. **中文源码编辑**：在 Windows PowerShell 里用 shell 重定向/here-doc 改中文会写坏编码。**一律用编辑器/文件 API 写入 UTF-8**（本机交接时用的是文件读写工具）。
3. **改代码前先跑一遍 §6.1/6.2**，确认基线是绿的；改完再跑，避免把旧失败当新 bug。
4. **HUD 文本不要随便加到左上状态栈**：`sy` 会被部分状态行推进、部分不推进，容易重叠。FPS 等调试信息建议放左下角（`H/ -12`）。
5. **加色混合（`globalCompositeOperation='lighter'`）下深色填充等于不填充**：需要遮挡时先切回 `source-over` 再画（傀儡模型踩过这个坑）。
6. **对象上限**：任何新的持续生成物（子弹/粒子/区域/球）都要检查 `MAX_*`，并在 `reset()` 里清空数组。
7. **状态互斥**：升级三选一、首领遗物、悬赏链、深渊试炼、暂停共用覆盖层。新增弹层时必须处理「已有弹层时的排队/守卫」，否则会吞奖励（历史上修过）。
8. **伤害来源标记**：`AE.Enemies.damage(e, dmg, opts)` 的 `opts` 支持 `crit / noSplash / noFrost / noCombo / src / echoDepth` 等；需要统计归属（傀儡、烙印）时用它，不要在调用点各自实现。
9. **`repo/` 目录**是发布打包的 staging（脚本会清空重建），**不要手写内容**；调试截图不要进发布包（`SHOT_KEEP` 白名单控制）。
10. **随机数**：每日挑战会临时替换 `Math.random` 为种子 RNG（`AE.RNG.set`），跑完 `AE.RNG.restore()`；新代码不要在模块加载期缓存 `Math.random` 引用。
11. **手柄/触屏**：新增输入要同时在 `core.js` 的 `Input` 与 `ui.js` 的触屏按钮里接线；`Input.endFrame()` 会清理边沿状态。

---

## 9. 已知限制与建议路线

**已知限制**
- 只有本地单机；无云存档、无排行榜服务端（排行榜是本地 Top 8）。
- 无多语言（界面为简体中文）。
- 性能瓶颈主要在原生 Canvas 光栅填充率（软件渲染下 130 敌人约 13fps）；进一步优化需要更激进的抽稀或 WebGL。
- 音效为合成音色，偏氛围而非高保真。

**建议下一步（按收益排序）**
1. 成就进度条：给每项成就加 `progress(save)`，档案页显示 `x / y`（如击杀 1234/10000）。
2. 新武器 / 新角色继续扩池（数据驱动，按 §4 流程；建议先做「召唤/阵地」与「持续引导」两类缺失手感）。
3. 结算页伤害来源占比（武器击杀/伤害贡献），需要在 `damage()` 里按 `opts.src` 归类。
4. 移动端手势与按键自定义（摇杆死区、按钮位置拖拽）。
5. 音效分层与动态混音（BOSS 层、低血量层）。
6. 云同步（WebDAV/Git）与存档版本迁移框架。

---

## 10. 接手检查清单

- [ ] 双击 `index.html` 能进主菜单，开始一局能正常战斗到结算。
- [ ] `node tools/check.cjs` → `ALL SYNTAX OK`。
- [ ] `node tools/cdp-selftest.cjs ...` → `PASS: 351 FAIL: 0`。
- [ ] `node tools/sim.cjs r1 1 600 1 normal echo` → `state` 正常、无 `ERROR:`。
- [ ] `python tools/package_release.py` 能生成 zip，`python tools/verify_zip.py` 通过。
- [ ] 读一遍 `README.md`（玩家向）与本文件 §3/§4，再做第一次改动。

---

## 11. 仓库与发布

- 仓库：`hwr2938189618-blip/Rong`，游戏在 `projects/aether-echo/`；默认分支 `main`。
- 本机 `gh` 未登录、`github.com` 主站不通，推送走 REST API（`api.github.com`）；令牌从环境变量 `GITHUB_PAT_TOKEN` 读取，**不要打印、不要写入文件、不要提交**。
- 推送流程（参考 `tools/push_v200.py`）：读远端 HEAD → 断言未变 → 建 blob（校验 sha）→ 建 tree → commit → 更新 ref → 逐个回读校验 base64 与 blob sha 一致。
- 一次版本一个原子提交，提交信息格式：`项目: 《星渊回响》v<版本> —— <主题>`。
- 发布包不提交进仓库（仓库只放源码 + README + 截图）。

---

## 12. 文件校验

本交接包内的 `MANIFEST.txt` 列出每个文件的相对路径、字节数、行数与 SHA-256，可用它校验完整性；`MANIFEST.sha256` 为标准 `sha256sum` 清单（`<hash>  <path>`，路径相对包根）。

```bash
# Linux / macOS / Git Bash
sha256sum -c MANIFEST.sha256
```

```powershell
# Windows PowerShell（在解包目录执行）
Get-Content MANIFEST.sha256 | ForEach-Object {
  $h, $p = $_ -split '  ', 2
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLower() -ne $h) { "FAIL $p" }
}
"done"
```

---

*交接愉快。这个项目的所有内容都在 `js/data.js` 里可以调，改完记得跑测试和模拟。*
