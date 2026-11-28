/* ============================================================
 * game.js — 主循环 / 状态机 / 波次导演 / 升级 / HUD / 结算
 * ============================================================ */
(function (g) {
  'use strict';
  const AE = (g.AE = g.AE || {});
  const U = AE.U;
  const STEP = 1 / 60;

  const G = {
    state: 'menu',
    time: 0, loop: 0, t: 0, frame: 0,
    player: null, enemies: null, boss: null,
    kills: 0, bossKills: 0, combo: 0, comboT: 0, maxCombo: 0, lastRank: 0,
    xp: 0, level: 1, xpNeed: 0, pending: 0,
    spawnT: 0, eliteT: 50, bossIdx: 0, bossWarnT: 0, bossWarned: false,
    draft: null, anns: [], timers: [], echoBonus: 0, winning: false,
    slowT: 0, daily: null, mod: null,
    rush: false, rushIndex: 0, rushGap: 0,
    relicLock: false,
    event: null, eventT: 0, eventLeft: 0, meteorT: 0, stormT: 0,
    eventCount: 0, burnKills: 0, ultCasts: 0, abyssKilled: false, stage: 1,
    affixKills: 0, dailyWin: false, dailyEvents: null, dailyEventsDone: 0,
    bossWait: 0,
    trialOffer: null, trial: null, trialActive: false, trialCount: 0, trialWins: 0,
    trialFor: -1, trialBuffs: null,
    trialDmgMul: 1, trialDmgTaken: 1, trialSpdMul: 1, trialXpMul: 1,
    trialSpawnMul: 1, trialDashLock: false, trialBossHp: 1,
    droneKills: 0, echoBoomKills: 0, linkBreaks: 0, lowHpBossKills: 0, siphonBossKills: 0,
    stats: { damage: 0 }, result: null
  };
  AE.G = G;

  const Game = {
    canvas: null, ctx: null, W: 1280, H: 720, dpr: 1,
    acc: 0, last: 0, headless: false, pausedByBlur: false,
    safe: { l: 0, r: 0, t: 0, b: 0 },

    init: function (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.headless = !!AE.HEADLESS;
      AE.Save.load();
      AE.Audio.muted = !!AE.Save.data.muted;
      this.applySettings();
      this.detectSafe();
      G.enemies = AE.Enemies.list;
      this.resize();
      if (!this.headless) {
        AE.Input.init(canvas);
        const self = this;
        g.addEventListener('resize', function () { self.resize(); });
        g.addEventListener('visibilitychange', function () {
          if (document.hidden && G.state === 'playing' && self.shouldAutoPause()) self.pause(true);
        });
        g.addEventListener('keydown', function (e) {
          if (e.code === 'KeyM' && G.state !== 'menu') {
            const m = AE.Audio.toggle();
            AE.UI.toast(m ? '已静音' : '声音开启', '#7df9ff');
          }
          if (e.code === 'Escape' || e.code === 'KeyP') {
            if (G.state === 'playing') self.pause();
            else if (G.state === 'paused') self.resume();
          }
        });
        AE.UI.init();
        this.startMenu();
        this.last = performance.now();
        const loop = function (now) { self.frame(now); };
        if (typeof g.requestAnimationFrame === 'function') g.requestAnimationFrame(loop);
      }
    },

    detectSafe: function () {
      if (typeof document === 'undefined' || !document.body) return;
      try {
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
          'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.appendChild(d);
        const cs = getComputedStyle(d);
        this.safe = {
          t: parseFloat(cs.paddingTop) || 0,
          r: parseFloat(cs.paddingRight) || 0,
          b: parseFloat(cs.paddingBottom) || 0,
          l: parseFloat(cs.paddingLeft) || 0
        };
        d.remove();
      } catch (e) { /* 忽略 */ }
    },

    resize: function () {
      const w = Math.max(320, g.innerWidth || 1280);
      const h = Math.max(240, g.innerHeight || 720);
      this.W = w; this.H = h;
      this.dpr = Math.min(2, g.devicePixelRatio || 1);
      if (this.canvas) {
        this.canvas.width = Math.floor(w * this.dpr);
        this.canvas.height = Math.floor(h * this.dpr);
        this.canvas.style.width = w + 'px';
        this.canvas.style.height = h + 'px';
      }
      AE.Cam.init(w, h);
      AE.FX.init(w, h, this.dpr);
    },

    applySettings: function () {
      const s = (AE.Save.data && AE.Save.data.settings) || {};
      AE.Audio.setMusicVolume(s.music === undefined ? 0.7 : s.music);
      AE.Audio.setSfxVolume(s.sfx === undefined ? 0.85 : s.sfx);
      AE.FX.shakeMul = s.shake === undefined ? 1 : s.shake;
      AE.FX.dmgText = s.dmgText !== false;
      AE.FX.quality = s.quality || 1;
      AE.FX.motion = s.motion !== false;
      AE.FX.contrast = !!s.contrast;
      if (typeof document !== 'undefined' && document.body && document.body.classList &&
          document.body.classList.toggle) {
        document.body.classList.toggle('high-contrast', !!s.contrast);
        document.body.classList.toggle('reduce-motion', s.motion === false);
        document.body.classList.toggle('left-hand', !!s.leftHand);
        document.body.classList.toggle('big-touch', !!s.bigTouch);
      }
    },

    shouldAutoPause: function () {
      const s = (AE.Save.data && AE.Save.data.settings) || {};
      return s.autoPause !== false;
    },

    /* 自适应画质：根据最近 3 秒平均帧时间给出下一档画质 */
    qualityStep: function (avg, q) {      if (avg > 0.045) return 0.6;
      if (avg > 0.028) return Math.max(0.6, q - 0.2);
      if (avg > 0.0235) return Math.max(0.6, q - 0.15);
      if (avg < 0.0185 && q < 1.4) return Math.min(1.4, q + 0.15);
      return q;
    },

    dailyInfo: function () {
      const key = AE.dateKey();
      if (this._dailyKey === key && this._dailyInfo) return this._dailyInfo;
      const seed = AE.hashSeed('aether-echo-' + key);
      const rng = AE.mulberry32(seed ^ 0x9e3779b9);
      const pool = AE.Data.ANOMALIES.slice();
      const picked = [];
      for (let i = 0; i < 2 && pool.length; i++) {
        const idx = Math.floor(rng() * pool.length) % pool.length;
        picked.push(pool.splice(idx, 1)[0]);
      }
      this._dailyKey = key;
      const epool = AE.Data.EVENTS.slice();
      const pev = [];
      for (let i = 0; i < 2 && epool.length; i++) {
        const idx = Math.floor(rng() * epool.length) % epool.length;
        pev.push(epool.splice(idx, 1)[0].id);
      }
      this._dailyInfo = { key: key, seed: seed, anomalies: picked, events: pev };
      return this._dailyInfo;
    },

    modFrom: function (list) {
      const m = {
        enemySpeed: 1, enemyDmg: 1, enemyHp: 1,
        xpMul: 1, echoMul: 1, spawnMul: 1, armor: 0, speedMul: 1,
        dmgMul: 1, hpMul: 1, ultGain: 0, dashCdMul: 1, refractMul: 1
      };
      (list || []).forEach(function (a) {
        if (a.id === 'swift') { m.enemySpeed *= 1.2; m.xpMul *= 1.15; }
        else if (a.id === 'frenzy') { m.enemyDmg *= 1.25; m.echoMul *= 1.2; }
        else if (a.id === 'greed') { m.xpMul *= 1.35; }
        else if (a.id === 'void') { m.enemyHp *= 0.9; m.spawnMul *= 1.2; }
        else if (a.id === 'iron') { m.armor += 3; m.speedMul *= 0.94; }
        else if (a.id === 'overload') { m.ultGain += 0.6; m.enemyDmg *= 1.15; }
        else if (a.id === 'glass') { m.dmgMul *= 1.25; m.hpMul *= 0.8; }
        else if (a.id === 'swarm') { m.spawnMul *= 1.2; m.xpMul *= 1.1; }
        else if (a.id === 'tempo') { m.dashCdMul *= 0.7; m.enemySpeed *= 1.1; }
        else if (a.id === 'prismtide') { m.enemySpeed *= 0.92; m.enemyHp *= 1.12; m.refractMul *= 1.25; }
        else if (a.id === 'coretide') { m.ultGain += 0.70; m.dmgMul *= 0.88; }
      });
      return m;
    },

    checkAchievements: function (final) {
      const S = AE.Save.data;
      if (!S || !AE.Data.ACHIEVEMENTS) return;
      if (!Array.isArray(S.achievements)) S.achievements = [];
      if (!S.stats) S.stats = { kills: 0, time: 0, damage: 0, bosses: 0, wins: 0, evolves: 0, runs: 0, healed: 0, ults: 0, relics: 0, maxCombo: 0 };
      const st = S.stats;
      const runActive = !!G.player && (G.state === 'playing' || G.state === 'levelup' || G.state === 'paused' || G.state === 'gameover' || G.state === 'victory');
      const runKills = runActive ? G.kills : 0;
      const runBosses = runActive ? G.bossKills : 0;
      const runLevel = runActive ? G.level : 0;
      const runTime = runActive ? G.time : 0;
      const totalKills = (st.kills || 0) + (final ? 0 : runKills);
      const totalBosses = (st.bosses || 0) + (final ? 0 : runBosses);
      const list = AE.Data.ACHIEVEMENTS;
      const unlock = function (id) {
        if (S.achievements.indexOf(id) >= 0) return;
        S.achievements.push(id);
        const a = list.filter(function (x) { return x.id === id; })[0];
        const reward = 10;
        S.echoes = (S.echoes || 0) + reward;
        S.totalEchoes = (S.totalEchoes || 0) + reward;
        AE.Save.save();
        if (AE.UI && AE.UI.toast) {
          AE.UI.toast('成就解锁 · ' + (a ? a.name : id) + ' · +' + reward + ' 回响',
            (a && a.color) || '#ffd479');
        }
        if (AE.Audio) AE.Audio.sfx('evolve');
      };
      if (totalKills >= 1) unlock('first_blood');
      if (totalKills >= 100) unlock('kills_100');
      if (totalKills >= 1000) unlock('kills_1000');
      if (totalKills >= 10000) unlock('kills_10000');
      if (runKills >= 300) unlock('run_300');
      if (runKills >= 600) unlock('run_600');
      if (runLevel >= 20) unlock('lv20');
      if (runLevel >= 40) unlock('lv40');
      if (runLevel >= AE.Data.CONST.LEVEL_MAX) unlock('lv60');
      if (totalBosses >= 1) unlock('boss1');
      if (totalBosses >= 10) unlock('boss10');
      if ((st.evolves || 0) >= 1) unlock('evolve1');
      if ((st.evolves || 0) >= 6) unlock('evolve6');
      if (runTime >= 600) unlock('time10');
      if ((st.wins || 0) >= 1) unlock('win1');
      if (runTime >= 900) unlock('time15');
      if ((st.runs || 0) >= 10) unlock('runs10');
      if (runActive && G.player.relics && G.player.relics.length >= 4) unlock('relic4');
      if (runActive && G.player.relics && G.player.relics.length >= 5) unlock('relic5');
      if (S.bestRush && S.bestRush.time > 0) unlock('rush_win');
      if ((G.pactWinTier || 0) >= 2) unlock('pact2');
      if ((G.pactWinTier || 0) >= 4) unlock('pact4');
      if (G.abyssKilled) unlock('abyss_kill');
      if ((G.eventCount || 0) >= 5) unlock('event5');
      if ((G.burnKills || 0) >= 300) unlock('burn300');
      if ((G.ultCasts || 0) >= 20) unlock('ult20');
      if ((G.affixKills || 0) >= 3) unlock('affix3');
      if ((G.affixKills || 0) >= 5) unlock('affix5');
      if ((G.bountyHistory || []).length >= 3) unlock('bounty_chain');
      if ((G.refractCount || 0) >= 100) unlock('refract100');
      if ((G.prismBossKills || 0) >= 1) unlock('prism_hunter');
      if ((G.trialCount || 0) >= 1) unlock('trial_first');
      if ((G.trialWins || 0) >= 1) unlock('trial_boss');
      if ((G.trialCount || 0) >= 3) unlock('trial_triple');
      if ((G.droneKills || 0) >= 200) unlock('drone200');
      if ((G.echoBoomKills || 0) >= 120) unlock('echo_chain');
      if ((G.linkBreaks || 0) >= 40) unlock('unlink40');
      if ((G.lowHpBossKills || 0) >= 1) unlock('lowboss');
      if ((G.siphonBossKills || 0) >= 1) unlock('siphon_kill');
      if (G.dailyWin) unlock('daily_win');
      if (final && (G.lastRank || 0) === 1) unlock('top1');
      if (runActive && G.player.weapons && AE.Data.RESONANCES) {
        let rc = 0;
        AE.Data.RESONANCES.forEach(function (r) {
          if (r.weapons.every(function (id) {
            return G.player.weapons.some(function (w) { return w.id === id; });
          })) rc++;
        });
        if (rc >= 2) unlock('resonance2');
        if (rc >= 3) unlock('resonance3');
      }
      if (S.chars.length >= AE.Data.CHARS.length) unlock('allchar');
      if ((S.evolvedSeen || []).length >= AE.Data.WEAPONS.length) unlock('evolve12');
      if ((S.relicsSeen || []).length >= AE.Data.RELICS.length) unlock('relic26');
    },

    /* ---------- 场景 ---------- */
    startMenu: function () {
      G.state = 'menu';
      G.time = 0; G.loop = 0;
      G.daily = null; G.mod = null;
      G.rush = false; G.rushIndex = 0; G.rushGap = 0;
      AE.RNG.restore();
      G.enemies = AE.Enemies.list;
      if (!G.player) {
        AE.Cam.x = AE.Data.CONST.WORLD_W / 2;
        AE.Cam.y = AE.Data.CONST.WORLD_H / 2;
      }
      AE.FX.reset();
      AE.Audio.setIntensity(0.14);
      AE.UI.showMenu();
    },

    startRun: function (charId, daily, rush, pacts) {
      if (G.state === 'playing') return;
      AE.Audio.init();
      const S = AE.Save.data;
      if (charId && AE.Data.CHAR_MAP[charId] && S.chars.indexOf(charId) >= 0) S.char = charId;
      charId = S.char || 'echo';
      const isDaily = !!daily;
      const isRush = !!rush;
      G.daily = isDaily ? this.dailyInfo() : null;
      G.mod = this.modFrom(G.daily ? G.daily.anomalies : []);
      G.pacts = Array.isArray(pacts) ? pacts.filter(function (id) {
        return AE.Data.PACT_MAP && AE.Data.PACT_MAP[id];
      }).slice(0, 4) : [];
      G.pactMult = 1 + G.pacts.reduce(function (s, id) {
        return s + (AE.Data.PACT_MAP[id].mult || 0.2);
      }, 0);
      if (G.pacts.indexOf('horde') >= 0) G.mod.spawnMul *= 1.35;
      if (G.pacts.indexOf('frenzy') >= 0) G.mod.enemyDmg *= 1.3;
      if (G.pacts.indexOf('swift') >= 0) G.mod.enemySpeed *= 1.25;
      if (isDaily) AE.RNG.set(G.daily.seed); else AE.RNG.restore();
      AE.Enemies.reset();
      AE.World.reset();
      AE.FX.reset();
      G.timers.length = 0;
      G.anns.length = 0;
      G.state = 'playing';
      G.time = 0; G.loop = 0; G.frame = 0; this.acc = 0;
      G.kills = 0; G.bossKills = 0; G.combo = 0; G.comboT = 0;
      G.maxCombo = 0; G.lastRank = 0;
      G.orbsPicked = 0; G.dashes = 0; G.eliteKills = 0; G.runEvolves = 0;
      G.bounty = null; G.bountyHistory = []; G.bountyChoice = null; G.bountyQueue = null;
      G.bossRewardLock = false;
      G.comboAwarded = {};
      G.trialOffer = null; G.trial = null; G.trialActive = false;
      G.trialCount = 0; G.trialWins = 0; G.trialFor = -1; G.trialBuffs = null;
      G.trialDmgMul = 1; G.trialDmgTaken = 1; G.trialSpdMul = 1; G.trialXpMul = 1;
      G.trialSpawnMul = 1; G.trialDashLock = false; G.trialBossHp = 1;
      G.droneKills = 0; G.echoBoomKills = 0; G.linkBreaks = 0; G.lowHpBossKills = 0; G.siphonBossKills = 0;
      G.level = 1; G.xp = 0; G.xpNeed = AE.Data.xpNeed(1);
      G.pending = 0; G.draft = null;
      G.spawnT = 0.6;
      G.eliteT = (G.pacts.indexOf('elite') >= 0 ? 27 : 55);
      G.bossIdx = 0; G.boss = null;
      G.bossWait = 0;
      G.bossWarnT = 0; G.bossWarned = false; G.winning = false;
      G.slowT = 0;
      G.rush = isRush; G.rushIndex = 0; G.rushGap = 1.2;
      G.relicLock = false;
      G.echoBonus = 0; G.stats = { damage: 0 }; G.result = null;
      G.pactWinTier = 0;
      G.event = null; G.eventLeft = 0; G.meteorT = 0; G.stormT = 0;
      G.eventCount = 0; G.burnKills = 0; G.ultCasts = 0; G.abyssKilled = false;
      G.affixKills = 0; G.prismBossKills = 0; G.refractCount = 0;
      G.dailyWin = false;
      G.dailyEvents = G.daily && G.daily.events ? G.daily.events.slice() : null;
      G.dailyEventsDone = 0;
      G.stage = 1;
      G.eventT = 55 + Math.random() * 25;
      G.player = AE.Player.create(charId);
      G.player.level = 1;
      G.player.armor += G.mod.armor || 0;
      G.player.speed *= G.mod.speedMul || 1;
      G.player.maxHp = Math.max(1, Math.round(G.player.maxHp * (G.mod.hpMul || 1)));
      G.player.hp = G.player.maxHp;
      G.player.dmgMul *= G.mod.dmgMul || 1;
      G.player.refractMul *= G.mod.refractMul || 1;
      G.player.ultGain += G.mod.ultGain || 0;
      G.player.dashCdMul *= G.mod.dashCdMul || 1;
      if (isRush) {
        if (G.player.weapons[0]) G.player.weapons[0].level = 3;
        const pool = AE.Data.WEAPONS.map(function (w) { return w.id; }).filter(function (id) {
          return !G.player.weapons.some(function (w) { return w.id === id; });
        });
        if (pool.length) {
          AE.Player.addWeapon(G.player, pool[Math.floor(Math.random() * pool.length)], 2);
        }
        AE.Player.addPassive(G.player, 'power');
        AE.Player.addPassive(G.player, 'power');
        AE.Player.addPassive(G.player, 'vitality');
      }
      AE.Cam.resize(this.W, this.H);
      AE.Cam.snap(G.player);
      AE.Cam.trauma = 0;
      AE.UI.hideAll();
      this.assignBounty();
      if (G.bounty && AE.UI.toast) {
        AE.UI.toast('悬赏 · ' + G.bounty.def.name + ' · ' + G.bounty.desc, G.bounty.def.color);
      }
      AE.Audio.setIntensity(0.24);
      AE.Audio.sfx('ui');
      AE.Player.setAim(G.player, G.player.x + 120, G.player.y);
      AE.FX.flash(0.35, '#ffffff');
      AE.FX.ring(G.player.x, G.player.y, '#7df9ff', 10, 220, 0.8, 3);
      this.announce(isRush ? '首领连战 · 六连战' : '第 1 层 · 苏醒', isRush ? '#ffd479' : '#7df9ff', 2.0);
      if (isDaily) {
        this.announce('每日挑战 · ' + G.daily.key, '#ffd479', 3.0);
        G.daily.anomalies.forEach(function (a) {
          this.announce('今日扰动 · ' + a.name, a.color, 2.6);
        }, this);
      }
      this.pausedByBlur = false;
    },

    /* ---------- 深渊悬赏 ---------- */
    bountyMode: function () {
      if (G.rush) return 'rush';
      if (G.daily) return 'daily';
      return 'normal';
    },

    assignBounty: function (id, tier) {
      const D = AE.Data;
      tier = tier || 1;
      let def = id ? D.BOUNTY_MAP[id] : null;
      if (!def) {
        const mode = this.bountyMode();
        const pool = D.BOUNTIES.filter(function (b) {
          return !b.modes || b.modes.indexOf(mode) >= 0;
        });
        const src = pool.length ? pool : D.BOUNTIES;
        def = src[Math.floor(Math.random() * src.length)];
      }
      G.bounty = {
        def: def, done: false, tier: tier,
        target: (G.rush && def.rushTarget) ? def.rushTarget : def.target,
        desc: (G.rush && def.rushTarget) ? ('存活 ' + def.rushTarget + ' 秒') : def.desc,
        startTime: G.time || 0, startKills: G.kills || 0, startBoss: G.bossKills || 0,
        startOrbs: G.orbsPicked || 0, startDashes: G.dashes || 0,
        startElites: G.eliteKills || 0, startEvolves: G.runEvolves || 0,
        startCombo: G.maxCombo || 0
      };
      return G.bounty;
    },

    bountyReward: function (def, tier) {
      tier = tier || 1;
      return Math.round(def.echo * (1 + (tier - 1) * 0.5));
    },

    bountyChoices: function (excludeId) {
      const D = AE.Data;
      const mode = this.bountyMode();
      const pool = D.BOUNTIES.filter(function (b) {
        return (!b.modes || b.modes.indexOf(mode) >= 0) && b.id !== excludeId;
      });
      // 洗牌后取 3 个，保证同一条悬赏链不连续重复
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      const out = pool.slice(0, 3);
      if (out.length < 3) {
        for (let i = 0; i < D.BOUNTIES.length && out.length < 3; i++) {
          const b = D.BOUNTIES[i];
          if (b.id === excludeId || out.indexOf(b) >= 0) continue;
          out.push(b);
        }
      }
      return out;
    },

    bountyProgress: function () {
      const b = G.bounty;
      if (!b) return null;
      const d = b.def;
      let cur = 0;
      if (d.id === 'slayer') cur = G.kills - b.startKills;
      else if (d.id === 'survivor') cur = G.time - b.startTime;
      else if (d.id === 'collector') cur = (G.orbsPicked || 0) - b.startOrbs;
      else if (d.id === 'dasher') cur = (G.dashes || 0) - b.startDashes;
      else if (d.id === 'boss') cur = G.bossKills - b.startBoss;
      else if (d.id === 'combo') cur = (G.maxCombo || 0) - b.startCombo;
      else if (d.id === 'elite') cur = (G.eliteKills || 0) - b.startElites;
      else if (d.id === 'evolve') cur = (G.runEvolves || 0) - b.startEvolves;
      cur = Math.max(0, cur);
      return {
        cur: Math.min(cur, b.target || d.target), target: b.target || d.target,
        done: !!b.done, def: d, tier: b.tier || 1,
        reward: this.bountyReward(d, b.tier || 1)
      };
    },

    canOpenBountyChain: function () {
      return G.state === 'playing' && !G.relicLock && !G.bossRewardLock &&
        !G.draft && !G.winning && (G.pending || 0) <= 0;
    },

    openBountyChain: function (options, tier) {
      if (!options || !options.length || !AE.UI || !AE.UI.showBountyChain) return false;
      G.bountyChoice = { options: options, tier: tier };
      G.state = 'bounty';
      G.bountyQueue = null;
      this.acc = 0;
      AE.UI.showBountyChain(options, tier);
      return true;
    },

    flushBountyChain: function () {
      if (!G.bountyQueue) return false;
      if (!this.canOpenBountyChain()) return false;
      const q = G.bountyQueue;
      G.bountyQueue = null;
      return this.openBountyChain(q.options, q.tier);
    },

    updateBounty: function () {
      const b = G.bounty;
      if (!b || b.done) return false;
      const pr = this.bountyProgress();
      if (!pr || pr.cur < pr.target) return false;
      const p = G.player;
      b.done = true;
      const reward = this.bountyReward(b.def, b.tier);
      G.echoBonus = (G.echoBonus || 0) + reward;
      G.bountyHistory = G.bountyHistory || [];
      G.bountyHistory.push({ id: b.def.id, name: b.def.name, tier: b.tier, echo: reward });
      if (p && p.alive) {
        AE.Player.heal(p, p.maxHp * 0.12);
        p.ult = Math.min(p.ultMax, p.ult + 20);
        AE.FX.ring(p.x, p.y, b.def.color, 8, 190, 0.6, 4);
        AE.FX.spark(p.x, p.y, b.def.color, 26, { spd: 300, life: 0.7, size: 3.2 });
        AE.FX.flash(0.06, b.def.color);
      }
      AE.Audio.sfx('levelup');
      this.announce('悬赏完成 · ' + b.def.name + ' · +' + reward + ' 回响', b.def.color, 2.8);
      if (b.tier >= 3) {
        G.echoBonus += 30;
        this.announce('悬赏链全破 · 额外 +30 回响', '#ffd479', 3.2);
        if (AE.UI && AE.UI.toast) AE.UI.toast('悬赏链全破 · 额外 +30 回响', '#ffd479');
      } else if (p && p.alive && !G.winning) {
        // 三选一延后到升级 / 首领遗物结算之后，避免同时触发导致遗物丢失
        G.bountyQueue = { options: this.bountyChoices(b.def.id), tier: b.tier + 1 };
        this.flushBountyChain();
        return true;
      }
      if (AE.UI && AE.UI.toast && b.tier < 3) AE.UI.toast('悬赏完成 · +' + reward + ' 回响', b.def.color);
      return true;
    },

    chooseBounty: function (i) {
      if (G.state !== 'bounty' || !G.bountyChoice) return false;
      const choice = G.bountyChoice;
      const def = choice.options[i];
      G.bountyChoice = null;
      G.state = 'playing';
      this.acc = 0;
      this.last = performance.now();
      if (AE.UI) AE.UI.hideAll();
      if (!def) {
        this.announce('悬赏链终止 · 已领取奖励', '#8affc1', 2.2);
        return true;
      }
      this.assignBounty(def.id, choice.tier);
      AE.Audio.sfx('ui');
      this.announce('悬赏链 ' + choice.tier + '/3 · ' + def.name + ' · ' + def.desc, def.color, 2.6);
      return true;
    },

    /* ---------- 深渊试炼（首领战前的代价三选一） ---------- */
    trialOptions: function (count) {
      const pool = AE.Data.TRIALS.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
      return pool.slice(0, count || 3);
    },

    canOpenTrial: function () {
      return G.state === 'playing' && !G.rush && !G.winning &&
        !G.draft && !G.relicLock && !G.bossRewardLock && (G.pending || 0) <= 0;
    },

    openTrialOffer: function (def, bossIdx) {
      if (!def || !AE.UI || !AE.UI.showTrial || !this.canOpenTrial()) return false;
      const idx = (bossIdx === undefined || bossIdx === null) ? G.bossIdx : bossIdx;
      G.trialOffer = { boss: def, options: this.trialOptions(3), bossIdx: idx };
      G.trialFor = idx;
      G.state = 'trial';
      this.acc = 0;
      AE.UI.showTrial(def, G.trialOffer.options);
      AE.Audio.sfx('warn');
      return true;
    },

    chooseTrial: function (i) {
      if (G.state !== 'trial' || !G.trialOffer) return false;
      const offer = G.trialOffer;
      const def = (i >= 0 && i < offer.options.length) ? offer.options[i] : null;
      G.trialOffer = null;
      G.state = 'playing';
      this.acc = 0;
      this.last = performance.now();
      if (AE.UI) AE.UI.hideAll();
      if (!def) {
        this.announce('放弃试炼 · ' + (offer.boss ? offer.boss.name : '首领') + ' 如期而至', '#9fb4ff', 2.2);
        return true;
      }
      this.applyTrial(def);
      return true;
    },

    applyTrial: function (def) {
      const p = G.player;
      if (!p || !def) return false;
      if (G.trialActive) this.endTrial();
      G.trial = def;
      G.trialActive = true;
      G.trialCount = (G.trialCount || 0) + 1;
      G.trialDmgMul = def.dmgMul || 1;
      G.trialDmgTaken = def.dmgTaken || 1;
      G.trialSpdMul = def.spdMul || 1;
      G.trialXpMul = def.xpMul || 1;
      G.trialSpawnMul = def.spawnMul || 1;
      G.trialDashLock = !!def.dashLock;
      G.trialBossHp = def.bossHp || 1;
      // 本场角色属性：记录增量，首领被击破后原样撤销
      const buffs = { atkSpd: 1, crit: 0, critDmg: 0 };
      if (def.atkSpd) { p.atkSpd *= def.atkSpd; buffs.atkSpd = def.atkSpd; }
      if (def.crit) { p.crit += def.crit; buffs.crit = def.crit; }
      if (def.critDmg) { p.critDmg += def.critDmg; buffs.critDmg = def.critDmg; }
      G.trialBuffs = buffs;
      // 立即奖励
      if (def.hpCost) p.hp = Math.max(1, Math.round(p.hp * (1 - def.hpCost)));
      if (def.echo) G.echoBonus = (G.echoBonus || 0) + def.echo;
      if (def.relic) {
        const cands = AE.Relics.roll(p, 3);
        if (cands.length) AE.Relics.apply(p, cands[0].id);
      }
      if (def.weaponLevel) {
        const up = p.weapons.filter(function (w) { return w.level < 8; });
        if (up.length) {
          const w = up[Math.floor(Math.random() * up.length)];
          AE.Player.addWeapon(p, w.id);
        } else {
          AE.Player.heal(p, p.maxHp * 0.15);
        }
      }
      AE.FX.ring(p.x, p.y, def.color, 8, 210, 0.7, 4);
      AE.FX.spark(p.x, p.y, def.color, 24, { spd: 280, life: 0.7, size: 3.2 });
      AE.FX.flash(0.08, def.color);
      AE.Audio.sfx('levelup');
      this.announce('试炼 · ' + def.name + ' · ' + def.curse, def.color, 3.0);
      if (AE.UI && AE.UI.toast) AE.UI.toast('试炼奖励 · ' + def.boon, def.color);
      this.checkAchievements(false);
      return true;
    },

    endTrial: function () {
      if (!G.trialActive) return false;
      const p = G.player;
      const b = G.trialBuffs;
      if (p && b) {
        if (b.atkSpd) p.atkSpd /= b.atkSpd;
        if (b.crit) p.crit -= b.crit;
        if (b.critDmg) p.critDmg -= b.critDmg;
      }
      const def = G.trial;
      G.trial = null;
      G.trialActive = false;
      G.trialBuffs = null;
      G.trialDmgMul = 1; G.trialDmgTaken = 1; G.trialSpdMul = 1; G.trialXpMul = 1;
      G.trialSpawnMul = 1; G.trialDashLock = false; G.trialBossHp = 1;
      if (def && AE.UI && AE.UI.toast) AE.UI.toast('试炼结束 · ' + def.name + ' 的代价已解除', def.color);
      return true;
    },

    scaleTrialBoss: function (b) {
      if (!b || !G.trialActive || !(G.trialBossHp > 1)) return b;
      b.maxHp = Math.round(b.maxHp * G.trialBossHp);
      b.hp = b.maxHp;
      return b;
    },

    pause: function (byBlur) {
      if (G.state !== 'playing') return;
      G.state = 'paused';
      this.pausedByBlur = !!byBlur;
      AE.UI.showPause(byBlur);
    },

    resume: function () {
      if (G.state !== 'paused') return;
      G.state = 'playing';
      this.acc = 0;
      this.last = performance.now();
      AE.UI.hidePause();
    },

    toMenu: function () {
      this.startMenu();
    },

    restart: function () {
      G.state = 'menu';
      this.startRun(AE.Save.data.char, !!G.daily, !!G.rush, (G.pacts || []).slice());
    },

    continueEndless: function () {
      G.loop = (G.loop || 0) + 1;
      G.time = 0;
      G.bossIdx = 0; G.boss = null; G.bossWarned = false;
      G.bossWait = 0;
      G.winning = false;
      G.spawnT = 0.5;
      // 无尽轮不再属于每日挑战：恢复全局 RNG，避免污染当日最佳、也避免“固定种子”假象
      G.daily = null;
      G.dailyEvents = null;
      G.dailyEventsDone = 0;
      G.event = null; G.eventLeft = 0;
      G.eventT = 60 + Math.random() * 25;
      G.stage = 1;
      AE.RNG.restore();
      G.state = 'playing';
      AE.UI.hideAll();
      AE.FX.flash(0.3, '#b388ff');
      this.announce('无尽回响 · 第 ' + (G.loop + 1) + ' 轮', '#b388ff', 2.4);
      AE.Audio.setIntensity(0.3);
    },

    /* ---------- 主循环 ---------- */
    frame: function (now) {
      const self = this;
      if (!this.last) this.last = now;
      let dt = (now - this.last) / 1000;
      this.last = now;
      if (dt > 0.08) dt = 0.08;
      if (dt < 0) dt = 0;
      if (G.slowT > 0) { G.slowT -= dt; dt *= 0.35; }
      AE.Input.pollGamepad(now);

      // 自适应画质：持续低于约 43fps 时自动降一档
      if (G.state === 'playing' && !this.headless) {
        this.perfT = (this.perfT || 0) + dt;
        this.perfSum = (this.perfSum || 0) + dt;
        this.perfN = (this.perfN || 0) + 1;
        if (this.perfT > 3) {
          const avg = this.perfSum / Math.max(1, this.perfN);
          const q = (AE.Save.data.settings && AE.Save.data.settings.quality) || 1;
          const nq = this.qualityStep(avg, q);
          if (Math.abs(nq - q) > 0.001) {
            AE.Save.data.settings.quality = Math.round(nq * 100) / 100;
            AE.Save.save();
            this.applySettings();
            if (AE.UI) AE.UI.toast(nq < q ? '已自动降低画质以保持流畅' : '已恢复更高画质', '#7df9ff');
          }
          this.perfT = 0; this.perfSum = 0; this.perfN = 0;
        }
      }

      G.t += dt;
      if (dt > 0) this.fps = this.fps ? this.fps * 0.9 + (1 / dt) * 0.1 : 1 / dt;
      if (G.state === 'playing') {
        this.acc += dt;
        let guard = 0;
        while (this.acc >= STEP && guard < 6) {
          this.step(STEP);
          this.acc -= STEP;
          guard++;
          if (G.state !== 'playing') break;
        }
        if (this.acc > STEP * 8) this.acc = 0;
      } else {
        AE.FX.update(dt * 0.55);
        if (G.state === 'menu') AE.Cam.followMenu(dt);
      }
      this.render();
      AE.Input.endFrame();
      if (typeof g.requestAnimationFrame === 'function') {
        g.requestAnimationFrame(function (n) { self.frame(n); });
      }
    },

    step: function (dt) {
      const p = G.player;
      if (!p) return;
      G.frame++;
      if (AE.FX.hitstop > 0) {
        AE.FX.hitstop -= dt;
        AE.FX.update(dt);
        return;
      }

      if (this.flushBountyChain()) return;

      G.time += dt;
      // 层级转场：每 150 秒切换星域背景与演出
      const stg = G.time >= 600 ? 5 : (G.time >= 450 ? 4 : (G.time >= 300 ? 3 : (G.time >= 150 ? 2 : 1)));
      if (stg !== G.stage) {
        G.stage = stg;
        const names = ['苏醒', '织巢', '裂隙', '回响', '终焉'];
        const cols = ['#7df9ff', '#b388ff', '#8affc1', '#ff5c7a', '#ffd479'];
        this.announce('第 ' + stg + ' 层 · ' + names[stg - 1], cols[stg - 1], 2.2);
        AE.FX.flash(0.07, cols[stg - 1]);
        AE.Audio.sfx('warn');
      }
      this.updateAim();
      AE.Player.update(p, dt);
      AE.Weapons.update(p, dt);
      const edt = (G.event && G.event.id === 'tide') ? dt * 0.55 : dt;
      AE.Enemies.update(edt);
      AE.World.grid.build(AE.Enemies.list);
      AE.World.update(dt, p);
      this.updateBounty();

      this.updateDirector(dt);
      this.updateEvents(dt);
      this.updateTimers(dt);
      this.updateAnns(dt);

      if (G.comboT > 0) {
        G.comboT -= dt;
        if (G.comboT <= 0) G.combo = 0;
      }
      if (G.bossWarnT > 0) G.bossWarnT -= dt;

      AE.FX.update(dt);
      AE.Cam.follow(p, dt, p.aimX, p.aimY);
      if (G.frame % 120 === 0) this.checkAchievements(false);

      if (G.frame % 30 === 0) {
        const density = AE.Enemies.list.length / 120;
        AE.Audio.setIntensity(U.clamp(0.18 + G.time / 900 + density * 0.5 + (G.boss ? 0.25 : 0), 0.1, 1));
      }

      p.level = G.level;
      // 死亡优先结算：避免死亡同帧升级把结算顶成选卡界面
      if (!p.alive && G.state === 'playing') {
        this.playerDown();
      }
      if (G.state === 'playing' && G.xp >= G.xpNeed && G.level < AE.Data.CONST.LEVEL_MAX) {
        this.levelUp();
      } else if (G.state === 'playing' && G.pending > 0 && !G.relicLock && !G.bossRewardLock) {
        this.openLevelUp(false);
      }
    },

    updateAim: function () {
      const p = G.player;
      if (!p) return;
      const Input = AE.Input;
      let ax = null, ay = null;
      if (Input.mouse.active && !Input.touch.on) {
        const w = AE.Cam.toWorld(Input.mouse.sx, Input.mouse.sy);
        ax = w.x; ay = w.y;
      } else {
        const mv = Input.moveVec();
        if (mv.x || mv.y) { ax = p.x + mv.x * 160; ay = p.y + mv.y * 160; }
        const n = AE.Enemies.nearestTo(p.x, p.y, 560);
        if (n) {
          const d = U.dist(p.x, p.y, n.x, n.y);
          if (!ax || d < 240) { ax = n.x; ay = n.y; }
        }
      }
      if (ax === null) { ax = p.x + Math.cos(p.aimAngle) * 120; ay = p.y + Math.sin(p.aimAngle) * 120; }
      AE.Player.setAim(p, ax, ay);
    },

    /* ---------- 波次导演 ---------- */
    spawnAtRing: function (defId, elite) {
      const p = G.player;
      const C = AE.Data.CONST;
      const vw = this.W / AE.Cam.zoom, vh = this.H / AE.Cam.zoom;
      const baseR = Math.hypot(vw, vh) / 2 + 60;
      let x = 0, y = 0;
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * U.TAU;
        const r = baseR * U.rnd(0.92, 1.12);
        x = p.x + Math.cos(a) * r;
        y = p.y + Math.sin(a) * r;
        const inside = x > p.x - vw / 2 - 20 && x < p.x + vw / 2 + 20 && y > p.y - vh / 2 - 20 && y < p.y + vh / 2 + 20;
        if (!inside || i === 9) break;
      }
      x = U.clamp(x, 30, C.WORLD_W - 30);
      y = U.clamp(y, 30, C.WORLD_H - 30);
      if (elite) {
        const e = AE.Enemies.spawn(defId, x, y, { elite: true });
        if (e && G.pacts && G.pacts.indexOf('elite') >= 0) {
          e.maxHp = Math.round(e.maxHp * 1.25);
          e.hp = e.maxHp;
        }
        return e;
      }
      return AE.Enemies.spawn(defId, x, y);
    },

    pickWeighted: function (weights) {
      let total = 0;
      for (const k in weights) total += weights[k];
      let r = Math.random() * total;
      for (const k in weights) {
        r -= weights[k];
        if (r <= 0) return k;
      }
      return Object.keys(weights)[0];
    },

    currentTable: function () {
      const t = G.time;
      const table = AE.Data.SPAWN_TABLE;
      let cur = table[0];
      for (let i = 0; i < table.length; i++) if (t >= table[i].t) cur = table[i];
      return cur.w;
    },

    updateRushDirector: function (dt) {
      if (G.boss) return;
      const order = AE.Data.RUSH_ORDER;
      if (G.rushIndex >= order.length) return;
      G.rushGap -= dt;
      if (G.rushGap > 0) return;
      const id = order[G.rushIndex];
      const def = AE.Data.BOSSES.filter(function (b) { return b.id === id; })[0];
      if (!def) return;
      const p = G.player, C = AE.Data.CONST;
      const a = Math.random() * U.TAU;
      const x = U.clamp(p.x + Math.cos(a) * 470, 80, C.WORLD_W - 80);
      const y = U.clamp(p.y + Math.sin(a) * 470, 80, C.WORLD_H - 80);
      const b = AE.Enemies.spawnBoss(def, x, y);
      G.boss = b;
      G.rushIndex++;
      G.rushGap = 2.4;
      if (AE.UI && AE.UI.bossIntro) AE.UI.bossIntro(def);
      this.announce('首领连战 · ' + G.rushIndex + ' / ' + order.length, '#ffd479', 2.0);
    },

    updateDirector: function (dt) {
      if (G.winning) return;
      if (G.rush) { this.updateRushDirector(dt); return; }
      // 无尽轮：六名首领全部击破后开启下一轮，避免长局没有首领的空转
      if (G.loop > 0 && !G.boss && G.bossIdx >= AE.Data.BOSSES.length) {
        G.loop++;
        G.bossIdx = 0;
        G.bossWarned = false;
        G.bossWarnT = 0;
        G.bossWait = 3;
        this.announce('深渊再临 · 第 ' + (G.loop + 1) + ' 轮', '#b388ff', 2.8);
        AE.FX.flash(0.16, '#b388ff');
        AE.FX.shake(0.5);
        AE.Audio.sfx('roar');
      }
      if (G.bossWait > 0) G.bossWait -= dt;
      const C = AE.Data.CONST;
      const count = AE.Enemies.list.length;
      const pressure = count / C.MAX_ENEMIES;
      const bossFactor = G.boss ? 2.4 : 1;

      G.spawnT -= dt;
      if (G.spawnT <= 0 && count < C.MAX_ENEMIES * 0.92) {
        const interval = Math.max(0.42, (1.35 - G.time * 0.0014)) * bossFactor * (1 + pressure * 0.9);
        G.spawnT = interval;
        const table = this.currentTable();
        const batch = Math.max(1, Math.round((2 + Math.min(4, Math.floor(G.time / 110)) + (G.loop ? 1 : 0)) * ((G.mod && G.mod.spawnMul) || 1) * (G.trialSpawnMul || 1)));
        for (let i = 0; i < batch; i++) {
          const id = this.pickWeighted(table);
          this.spawnAtRing(id, false);
        }
      }

      G.eliteT -= dt;
      if (G.eliteT <= 0 && !G.boss) {
        G.eliteT = (46 + Math.random() * 10) * (G.pacts && G.pacts.indexOf('elite') >= 0 ? 0.5 : 1);
        if (count < C.MAX_ENEMIES - 4) {
          const table = this.currentTable();
          const id = this.pickWeighted(table);
          const e = this.spawnAtRing(id, true);
          if (e) {
            this.announce('精英 · ' + AE.Data.ENEMIES[id].name, '#ffd479', 1.8);
            AE.Audio.sfx('warn');
          }
        }
      }

      if (!G.boss && G.bossWait <= 0 && G.bossIdx < AE.Data.BOSSES.length) {
        const def = AE.Data.BOSSES[G.bossIdx];
        // 首领降临前弹出「深渊试炼」：接受代价换取强化，也可以直接放弃
        if (!G.rush && G.trialFor !== G.bossIdx && G.time >= def.at - 1.6) {
          if (this.openTrialOffer(def, G.bossIdx)) return;
        }
        if (!G.bossWarned && G.time >= def.at - 3.5) {
          G.bossWarned = true;
          G.bossWarnT = 3.5;
          this.announce('⚠ 强敌接近 · ' + def.name, def.color, 3.2);
          AE.Audio.sfx('warn');
        }
        if (G.time >= def.at) {
          const p = G.player;
          const a = Math.random() * U.TAU;
          const r = 470;
          const x = U.clamp(p.x + Math.cos(a) * r, 80, C.WORLD_W - 80);
          const y = U.clamp(p.y + Math.sin(a) * r, 80, C.WORLD_H - 80);
          const b = AE.Enemies.spawnBoss(def, x, y);
          this.scaleTrialBoss(b);
          G.boss = b;
          G.bossIdx++;
          G.bossWarned = false;
          G.bossWarnT = 1.2;
          if (AE.UI && AE.UI.bossIntro) AE.UI.bossIntro(def);
          if (b.affix) {
            this.announce('首领词缀 · ' + b.affix.name + ' · ' + b.affix.desc, b.affix.color, 2.6);
          }
        }
      }
    },

    /* ---------- 星象事件 ---------- */
    updateEvents: function (dt) {
      if (G.rush) return;
      // 每日挑战：固定星象日程
      if (G.dailyEvents && G.dailyEventsDone < G.dailyEvents.length && !G.event) {
        const at = [90, 260];
        if (G.time >= at[G.dailyEventsDone]) {
          this.startEvent(G.dailyEvents[G.dailyEventsDone]);
          G.dailyEventsDone++;
        }
      }
      if (G.event) {
        G.eventLeft -= dt;
        if (G.event.id === 'meteor') {
          G.meteorT -= dt;
          if (G.meteorT <= 0) { G.meteorT = 0.72; this.dropMeteor(); }
        } else if (G.event.id === 'storm') {
          G.stormT -= dt;
          if (G.stormT <= 0) { G.stormT = 0.55; this.stormStrike(); }
        } else if (G.event.id === 'prismstorm') {
          G.prismAng = (G.prismAng || 0) + dt * 1.15;
          G.prismHitT = (G.prismHitT || 0) - dt;
          if (G.prismHitT <= 0) { G.prismHitT = 0.22; this.prismSweep(); }
        }
        if (G.eventLeft <= 0) {
          const p = G.player;
          const hasCompass = !!(p && p.relics && p.relics.indexOf('compass') >= 0);
          if (p) {
            AE.Player.heal(p, p.maxHp * (hasCompass ? 0.14 : 0.08));
            G.echoBonus += 5;
          }
          this.announce('星象平息 · 回复 ' + (hasCompass ? '14%' : '8%'), G.event.color, 1.8);
          G.event = null;
          G.eventT = (60 + Math.random() * 25) * (hasCompass ? 0.7 : 1);
        }
        return;
      }
      G.eventT -= dt;
      if (G.eventT <= 0 && G.time > 36 && !G.winning && !G.dailyEvents) this.startEvent();
    },

    startEvent: function (id) {
      let def = id ? AE.Data.EVENT_MAP[id] : null;
      if (!def) {
        const pool = AE.Data.EVENTS;
        let total = 0;
        for (let i = 0; i < pool.length; i++) total += pool[i].weight || 1;
        let r = Math.random() * total;
        for (let i = 0; i < pool.length; i++) {
          r -= pool[i].weight || 1;
          if (r <= 0) { def = pool[i]; break; }
        }
        if (!def) def = pool[0];
      }
      if (!def) return null;
      G.event = def;
      G.eventLeft = def.dur;
      G.meteorT = 0.45;
      G.stormT = 0.25;
      if (def.id === 'prismstorm') {
        G.prismAng = Math.random() * U.TAU;
        G.prismHitT = 0;
      }
      G.eventCount = (G.eventCount || 0) + 1;
      if (def.id === 'hunt') {
        const p = G.player;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * U.TAU;
          const x = U.clamp(p.x + Math.cos(a) * 330, 50, AE.Data.CONST.WORLD_W - 50);
          const y = U.clamp(p.y + Math.sin(a) * 330, 50, AE.Data.CONST.WORLD_H - 50);
          AE.Enemies.spawn('stalker', x, y, { elite: true });
        }
        AE.FX.shake(0.4);
      }
      this.announce('星象 · ' + def.name, def.color, 2.4);
      AE.Audio.sfx(def.id === 'meteor' ? 'warn' : 'evolve');
      AE.FX.flash(0.06, def.color);
      return def;
    },

    stormStrike: function () {
      const p = G.player;
      const alive = AE.Enemies.list.filter(function (e) {
        return e.alive && e.spawning <= 0;
      });
      if (!alive.length) return;
      const n = Math.min(3, alive.length);
      for (let i = 0; i < n; i++) {
        const idx = Math.floor(Math.random() * alive.length);
        const e = alive.splice(idx, 1)[0];
        const dmg = (55 + G.level * 9) * (p.dmgMul || 1);
        AE.FX.line(e.x, e.y - 420, e.x, e.y, '#ffd479', 0.5, 5, true);
        AE.FX.line(e.x, e.y - 420, e.x, e.y, '#ffffff', 0.3, 2, true);
        AE.FX.ring(e.x, e.y, '#ffd479', 6, 74, 0.4, 3);
        AE.FX.spark(e.x, e.y, '#ffd479', 12, { spd: 220, life: 0.4, size: 3 });
        AE.Enemies.damage(e, dmg, { crit: false, noSplash: true, noFrost: true });
      }
      AE.FX.shake(0.1);
      AE.Audio.sfx('arc', { pitch: 1.22 });
    },

    prismSweep: function () {
      const p = G.player;
      if (!p) return;
      const range = 620;
      const ang0 = G.prismAng || 0;
      let hits = 0;
      const list = AE.Enemies.list;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e.alive || e.spawning > 0) continue;
        const rx = e.x - p.x, ry = e.y - p.y;
        if (rx * rx + ry * ry > range * range) continue;
        let hit = false;
        for (let k = 0; k < 3; k++) {
          const a = ang0 + k * U.TAU / 3;
          const ca = Math.cos(a), sa = Math.sin(a);
          const proj = rx * ca + ry * sa;
          if (proj <= 0 || proj >= range) continue;
          if (Math.abs(-rx * sa + ry * ca) > 20 + e.r) continue;
          hit = true;
          break;
        }
        if (!hit) continue;
        AE.Enemies.damage(e, (26 + G.level * 4) * (p.dmgMul || 1), {
          crit: false, noSplash: true, noFrost: true, noRefract: true
        });
        AE.FX.spark(e.x, e.y, '#c9a6ff', 3, { spd: 120, life: 0.25, size: 2.2, add: true });
        hits++;
      }
      if (hits) AE.Audio.sfx('prism', { pitch: 1.18 });
    },

    drawPrismStorm: function (ctx) {
      const p = G.player;
      if (!p) return;
      const t = G.time || 0;
      const ang0 = G.prismAng || 0;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        ctx.save();
        ctx.rotate(ang0 + k * U.TAU / 3);
        const gp = ctx.createLinearGradient(0, 0, 620, 0);
        gp.addColorStop(0, AE.FX.alpha('#c9a6ff', 0.72));
        gp.addColorStop(0.7, AE.FX.alpha('#ff9fd0', 0.42));
        gp.addColorStop(1, AE.FX.alpha('#c9a6ff', 0));
        ctx.globalAlpha = 0.2 + Math.sin(t * 5 + k) * 0.04;
        ctx.strokeStyle = '#c9a6ff'; ctx.lineWidth = 22;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(620, 0); ctx.stroke();
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = gp; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(620, 0); ctx.stroke();
        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = '#fff2fb'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(620, 0); ctx.stroke();
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = '#c9a6ff';
        ctx.beginPath(); ctx.arc(620, 0, 4, 0, U.TAU); ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = '#c9a6ff';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(0, 0, 56 + Math.sin(t * 4) * 5, 0, U.TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    },

    dropMeteor: function (fx, fy) {      const p = G.player;
      const alive = AE.Enemies.list.filter(function (e) {
        return e.alive && e.spawning <= 0 && !e.boss;
      });
      let tx, ty;
      if (typeof fx === 'number' && typeof fy === 'number') {
        tx = fx; ty = fy;
      } else if (alive.length && Math.random() < 0.75) {
        const t = alive[Math.floor(Math.random() * alive.length)];
        tx = t.x; ty = t.y;
      } else {
        const a = Math.random() * U.TAU;
        const r = 120 + Math.random() * 460;
        tx = p.x + Math.cos(a) * r;
        ty = p.y + Math.sin(a) * r;
      }
      tx = U.clamp(tx, 40, AE.Data.CONST.WORLD_W - 40);
      ty = U.clamp(ty, 40, AE.Data.CONST.WORLD_H - 40);
      AE.FX.ring(tx, ty, '#ff9f68', 6, 34, 0.42, 2);
      const self = this;
      this.delay(0.42, function () {
        AE.FX.ring(tx, ty, '#ff9f68', 12, 155, 0.5, 4);
        AE.FX.ring(tx, ty, '#ffffff', 5, 70, 0.3, 2);
        AE.FX.spark(tx, ty, '#ff9f68', 18, { spd: 300, life: 0.6, size: 3 });
        AE.FX.shake(0.16);
        AE.Audio.sfx('explosion');
        const dmg = (90 + G.level * 10) * (p.dmgMul || 1);
        const near = AE.World.grid.query(tx, ty, 155);
        for (let i = 0; i < near.length; i++) {
          const e = near[i];
          if (!e.alive || e.spawning > 0) continue;
          if (U.d2(tx, ty, e.x, e.y) > 155 * 155) continue;
          AE.Enemies.damage(e, dmg, { crit: false, noSplash: true, noFrost: true });
        }
      });
    },

    /* ---------- 升级 ---------- */
    levelUp: function () {
      G.xp -= G.xpNeed;
      G.level++;
      const p = G.player;
      p.level = G.level;
      p.maxHp += 4;
      p.hp = Math.min(p.maxHp, p.hp + 4);
      if (G.level >= AE.Data.CONST.LEVEL_MAX) G.xp = 0;
      G.xpNeed = AE.Data.xpNeed(G.level);
      G.pending++;
      AE.FX.ring(p.x, p.y, '#ffd479', 6, 120, 0.6, 3);
      AE.FX.spark(p.x, p.y, '#ffd479', 20, { spd: 260, life: 0.7, size: 3 });
      AE.Audio.sfx('levelup');
      this.checkAchievements(false);
      if (G.state === 'playing') this.openLevelUp(false);
    },

    openLevelUp: function (forced) {
      if (!G.player) return;
      if (G.state !== 'playing') return;
      G.state = 'levelup';
      G.draft = {
        choices: AE.Upgrades.roll(3),
        rerolls: 1,
        forced: !!forced,
        level: G.level
      };
      AE.UI.showLevelUp(G.draft);
      AE.FX.flash(0.12, '#ffd479');
      AE.Audio.sfx('ui');
      AE.Cam.addShake(0.12);
      AE.Cam.pulse = 0.06;
    },

    openRelicDraft: function () {
      if (!G.player) return;
      if (G.state !== 'playing') return;
      const choices = AE.Relics.roll(G.player, 3);
      if (!choices.length) { G.relicLock = false; this.openLevelUp(true); return; }
      G.state = 'levelup';
      G.draft = { kind: 'relic', choices: choices, rerolls: 0, level: G.level };
      AE.UI.showLevelUp(G.draft);
      AE.FX.flash(0.10, '#ffd479');
      AE.Audio.sfx('ui');
      AE.Cam.pulse = 0.05;
    },

    chooseUpgrade: function (i) {
      if (!G.draft) return false;
      const c = G.draft.choices[i];
      if (!c) return false;
      const isRelic = G.draft.kind === 'relic';
      if (isRelic) {
        AE.Relics.apply(G.player, c.id);
        G.relicLock = false;
      } else {
        AE.Upgrades.apply(G.player, c);
        if (G.pending > 0) G.pending--;
      }
      G.draft = null;
      G.state = 'playing';
      AE.UI.hideLevelUp();
      AE.Input.pressed = {};
      this.acc = 0;
      this.last = performance.now();
      G.player.invuln = Math.max(G.player.invuln, 0.45);
      return true;
    },

    reroll: function () {
      if (!G.draft || G.draft.rerolls <= 0) return false;
      G.draft.rerolls--;
      G.draft.choices = AE.Upgrades.roll(3);
      AE.UI.showLevelUp(G.draft);
      AE.Audio.sfx('ui');
      return true;
    },

    /* ---------- 经验 / 回响 ---------- */
    gainXp: function (n) {
      const p = G.player;
      if (!p) return;
      const v = n * p.xpMul * ((G.mod && G.mod.xpMul) || 1) * (G.trialXpMul || 1);
      if (G.level >= AE.Data.CONST.LEVEL_MAX) {
        G.echoBonus += v * 0.02;
        if (n >= 6) AE.FX.text(p.x, p.y - 34, '+' + Math.round(v * 0.02) + ' 回响', '#ffd479', 13);
        return;
      }
      G.xp += v;
      if (n >= 6) AE.FX.text(p.x, p.y - 34, '+' + Math.round(v) + ' XP', '#9fd8ff', 13);
    },

    /* ---------- 事件 ---------- */
    announce: function (text, color, dur) {
      G.anns.push({ text: text, color: color || '#ffffff', life: dur || 2, max: dur || 2 });
      while (G.anns.length > 3) G.anns.shift();
    },

    /* ---------- 连杀里程碑 ---------- */
    addCombo: function (n, hold) {
      G.combo = Math.min(999, (G.combo || 0) + n);
      G.comboT = hold || 2.6;
      G.maxCombo = Math.max(G.maxCombo || 0, G.combo);
      this.rewardCombo();
    },

    rewardCombo: function () {
      const p = G.player;
      if (!p || !p.alive) return;
      if (!G.comboAwarded) G.comboAwarded = {};
      const tiers = [
        { n: 25, heal: 0.05, ult: 8 },
        { n: 50, heal: 0.07, ult: 10 },
        { n: 100, heal: 0.10, ult: 15 },
        { n: 200, heal: 0.14, ult: 20 }
      ];
      for (let i = 0; i < tiers.length; i++) {
        const t = tiers[i];
        if (G.combo < t.n || G.comboAwarded[t.n]) continue;
        G.comboAwarded[t.n] = true;
        AE.Player.heal(p, p.maxHp * t.heal);
        p.ult = Math.min(p.ultMax, p.ult + t.ult);
        AE.FX.ring(p.x, p.y, '#ffd479', 10, 150, 0.65, 4);
        AE.FX.spark(p.x, p.y, '#ffd479', 22, { spd: 260, life: 0.55, size: 3 });
        AE.Audio.sfx('evolve');
        this.announce('连杀 ' + t.n + ' · 星核回响', '#ffd479', 2.0);
      }
    },

    updateAnns: function (dt) {
      for (let i = G.anns.length - 1; i >= 0; i--) {
        G.anns[i].life -= dt;
        if (G.anns[i].life <= 0) G.anns.splice(i, 1);
      }
    },

    delay: function (t, fn) {
      G.timers.push({ t: t, fn: fn });
    },

    /* 首领奖励（遗物 / 强化）在升级、暂停或悬赏弹层之后补发，避免被状态检查吞掉 */
    queueBossReward: function (hasRelic) {
      const self = this;
      G.bossRewardLock = true;
      const tryOpen = function () {
        if (G.state === 'gameover' || G.state === 'victory') {
          G.bossRewardLock = false;
          G.relicLock = false;
          return;
        }
        if (G.state !== 'playing') {
          self.delay(0.25, tryOpen);
          return;
        }
        G.bossRewardLock = false;
        if (hasRelic) self.openRelicDraft();
        else self.openLevelUp(true);
      };
      tryOpen();
    },

    updateTimers: function (dt) {
      for (let i = G.timers.length - 1; i >= 0; i--) {
        const tm = G.timers[i];
        tm.t -= dt;
        if (tm.t <= 0) {
          G.timers.splice(i, 1);
          try { tm.fn(); } catch (e) { /* 隔离回调异常 */ }
        }
      }
    },

    onBossKilled: function (boss) {
      // 背水一战：残血击破首领在回血前记录
      if (G.player && G.player.maxHp > 0 && G.player.hp / G.player.maxHp <= 0.2) {
        G.lowHpBossKills = (G.lowHpBossKills || 0) + 1;
      }
      if (G.trialActive) {
        G.trialWins = (G.trialWins || 0) + 1;
        this.endTrial();
      }
      const def = boss.def;
      // 首领战绩：按首领单独累计
      const S0 = AE.Save.data;
      if (S0) {
        S0.bossKillsById = S0.bossKillsById || {};
        S0.bossKillsById[def.id] = (S0.bossKillsById[def.id] || 0) + 1;
        if (AE.Save.save) AE.Save.save();
      }
      G.boss = null;
      if (G.loop > 0 && !G.rush) G.bossWait = 4.5;
      if (def.id === 'abyss') G.abyssKilled = true;
      G.slowT = 0.85;
      G.echoBonus += def.echo || 20;
      AE.Player.heal(G.player, G.player.maxHp * 0.25);
      this.checkAchievements(false);
      if (G.rush) {
        AE.Player.heal(G.player, G.player.maxHp * 0.3);
        const self = this;
        if (G.rushIndex >= AE.Data.RUSH_ORDER.length) {
          G.winning = true;
          G.player.invuln = 6;
          this.announce('六连战 · 全破', '#ffd479', 3);
          this.delay(1.4, function () { self.endRun(true); });
        } else {
          G.pending += 3;
          const hasRelic = AE.Relics.roll(G.player, 1).length > 0;
          G.relicLock = hasRelic;
          G.bossRewardLock = true;
          this.announce('击破 ' + def.name + ' · 遗物 + 强化 ×3', '#ffd479', 2.4);
          this.delay(0.9, function () { self.queueBossReward(hasRelic); });
        }
        return;
      }
      if (def.id === 'final' && !G.loop) {
        G.winning = true;
        G.player.invuln = 6;
        this.announce('终焉回响 · 已消散', '#ffd479', 3);
        const self = this;
        this.delay(1.6, function () { self.endRun(true); });
      } else {
        const self = this;
        const hasRelic = AE.Relics.roll(G.player, 1).length > 0;
        G.relicLock = hasRelic;
        G.bossRewardLock = true;
        this.delay(1.0, function () {
          G.pending++;
          self.queueBossReward(hasRelic);
        });
        this.announce('击破 ' + def.name + ' · 遗物三选一', '#ffd479', 2.4);
      }
    },

    playerDown: function () {
      const p = G.player;
      if (p.revives > 0) {
        p.revives--;
        p.avatarT = 0;
        p.avatar = null;
        p.hp = Math.round(p.maxHp * 0.62);
        p.alive = true;
        p.invuln = 2.4;
        AE.FX.flash(0.4, '#8affc1');
        AE.FX.ring(p.x, p.y, '#8affc1', 10, 330, 1.1, 6);
        AE.FX.spark(p.x, p.y, '#8affc1', 50, { spd: 500, life: 1.1, size: 4 });
        AE.FX.shake(0.8);
        AE.Audio.sfx('revive');
        const list = AE.Enemies.list;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (U.d2(p.x, p.y, e.x, e.y) < 330 * 330) AE.Enemies.damage(e, 400, { crit: false });
        }
        this.announce('回响之种 · 复苏', '#8affc1', 2.2);
        return;
      }
      this.endRun(false);
    },

    endRun: function (victory) {
      if (G.state === 'gameover' || G.state === 'victory') return;
      G.bountyQueue = null;
      const p = G.player;
      const S = AE.Save.data;
      const base = G.kills * 0.35 + G.level * 3 + G.bossKills * 25 + G.time / 6;
      const echoes = Math.max(0, Math.floor((base + G.echoBonus) * p.echoMul *
        ((G.mod && G.mod.echoMul) || 1) * (G.pactMult || 1)));
      const echoesBefore = S.echoes || 0;
      S.echoes += echoes;
      S.totalEchoes += echoes;
      S.runs = (S.runs || 0) + 1;
      const st = S.stats || (S.stats = { kills: 0, time: 0, damage: 0, bosses: 0, wins: 0, evolves: 0, runs: 0, healed: 0, ults: 0, relics: 0, maxCombo: 0 });
      st.kills = (st.kills || 0) + G.kills;
      st.time = (st.time || 0) + G.time;
      st.damage = (st.damage || 0) + G.stats.damage;
      st.bosses = (st.bosses || 0) + G.bossKills;
      st.runs = (st.runs || 0) + 1;
      st.healed = (st.healed || 0) + (p.healed || 0);
      st.ults = (st.ults || 0) + (G.ultCasts || 0);
      st.relics = (st.relics || 0) + (p.relics || []).length;
      st.maxCombo = Math.max(st.maxCombo || 0, G.maxCombo || 0);
      if (victory) st.wins = (st.wins || 0) + 1;
      S.bestRuns = (S.bestRuns || []);
      S.bestRuns.push({
        time: Math.round(G.time), kills: G.kills, level: G.level,
        victory: !!victory, char: p.char.id, echo: echoes,
        mode: G.rush ? 'rush' : (G.daily ? 'daily' : 'normal'),
        date: new Date().toISOString().slice(0, 10)
      });
      S.bestRuns.sort(function (a, b) { return b.time - a.time; });
      S.bestRuns = S.bestRuns.slice(0, 8);
      const best = S.best || (S.best = { time: 0, kills: 0, level: 0 });
      let newBest = false;
      if (G.time > (best.time || 0)) { best.time = G.time; newBest = true; }
      if (G.kills > (best.kills || 0)) best.kills = G.kills;
      if (G.level > (best.level || 0)) best.level = G.level;
      // 每名角色的本地最佳记录
      S.charBest = S.charBest || {};
      const cb = S.charBest[p.char.id] || { time: 0, kills: 0, level: 0, wins: 0 };
      cb.time = Math.max(cb.time || 0, G.time);
      cb.kills = Math.max(cb.kills || 0, G.kills);
      cb.level = Math.max(cb.level || 0, G.level);
      if (victory) cb.wins = (cb.wins || 0) + 1;
      S.charBest[p.char.id] = cb;
      // 本局评分与本地排行榜
      const maxCombo = G.maxCombo || 0;
      const scoreRaw = G.kills * 10 + G.level * 60 + G.bossKills * 400 +
        Math.floor(G.time) * 4 + maxCombo * 15 + (victory ? 2000 : 0);
      const score = Math.round(scoreRaw * (G.pactMult || 1));
      const grade = score >= 38000 ? 'S' : (score >= 22000 ? 'A' : (score >= 9000 ? 'B' : 'C'));
      const mode = G.rush ? 'rush' : (G.daily ? 'daily' : 'normal');
      // 模式统计：分别记录普通 / 每日 / 连战的局数、通关与最久存活
      S.modeStats = S.modeStats || {};
      const ms = S.modeStats[mode] || (S.modeStats[mode] = { runs: 0, wins: 0, best: 0 });
      ms.runs = (ms.runs || 0) + 1;
      if (victory) ms.wins = (ms.wins || 0) + 1;
      ms.best = Math.max(ms.best || 0, Math.round(G.time));
      const runDps = Math.round(G.stats.damage / Math.max(1, G.time));
      const runKpm = Math.round(G.kills / Math.max(1, G.time / 60));
      const lbEntry = {
        score: score, grade: grade, time: Math.round(G.time), kills: G.kills,
        level: G.level, bossKills: G.bossKills, maxCombo: maxCombo,
        char: p.char.id, mode: mode, victory: !!victory, date: AE.dateKey()
      };
      S.leaderboard = Array.isArray(S.leaderboard) ? S.leaderboard : [];
      S.leaderboard.push(lbEntry);
      S.leaderboard.sort(function (a, b) {
        return (b.score || 0) - (a.score || 0) || (b.time || 0) - (a.time || 0);
      });
      S.leaderboard = S.leaderboard.slice(0, 8);
      const rank = S.leaderboard.indexOf(lbEntry) + 1;
      G.lastRank = rank;
      if (score > (best.score || 0)) best.score = score;
      S.seen = true;
      let dailyNew = false;
      let dailyBest = null;
      if (G.daily) {
        S.dailyBest = S.dailyBest || {};
        const rec = {
          time: Math.round(G.time), kills: G.kills, level: G.level,
          char: p.char.id, echoes: echoes, victory: !!victory
        };
        const prev = S.dailyBest[G.daily.key];
        const better = !prev ||
          (rec.victory && !prev.victory) ||
          (!!rec.victory === !!prev.victory && rec.time > prev.time);
        if (better) {
          S.dailyBest[G.daily.key] = rec;
          dailyNew = true;
        }
        dailyBest = S.dailyBest[G.daily.key];
        const keys = Object.keys(S.dailyBest).sort();
        while (keys.length > 14) delete S.dailyBest[keys.shift()];
      }
      let rushNew = false;
      let rushBest = null;
      if (G.rush) {
        S.bestRush = S.bestRush || { time: 0, char: '', date: '' };
        const rushLen = AE.Data.RUSH_ORDER.length;
        const validPrev = S.bestRush.time && S.bestRush.size === rushLen;
        if (victory && (!validPrev || G.time < S.bestRush.time)) {
          S.bestRush = { time: Math.round(G.time), char: p.char.id, date: AE.dateKey(), size: rushLen };
          rushNew = true;
        }
        rushBest = (S.bestRush.size === rushLen) ? S.bestRush : null;
      }
      let pactNew = false;
      let pactBest = null;
      if (victory && G.pacts && G.pacts.length) G.pactWinTier = G.pacts.length;
      if (victory && G.daily) G.dailyWin = true;
      if (victory && G.pacts && G.pacts.length) {
        S.bestPact = S.bestPact || { tier: 0, time: 0, char: '', date: '' };
        const tier = G.pacts.length;
        if (tier > (S.bestPact.tier || 0) ||
            (tier === (S.bestPact.tier || 0) && (!S.bestPact.time || G.time < S.bestPact.time))) {
          S.bestPact = { tier: tier, time: Math.round(G.time), char: p.char.id, date: AE.dateKey() };
          pactNew = true;
        }
        pactBest = S.bestPact;
      }
      AE.Save.save();
      this.checkAchievements(true);
      const achReward = Math.max(0, (S.echoes || 0) - echoesBefore - echoes);
      let bountyInfo = null;
      if (G.bounty) {
        const bpr = this.bountyProgress();
        const chain = G.bountyHistory || [];
        bountyInfo = {
          id: G.bounty.def.id, name: G.bounty.def.name,
          echo: this.bountyReward(G.bounty.def, G.bounty.tier),
          done: !!G.bounty.done, cur: bpr ? Math.floor(bpr.cur) : 0,
          target: G.bounty.target || G.bounty.def.target,
          tier: G.bounty.tier || 1,
          chain: G.bountyHistory ? G.bountyHistory.length : 0,
          chainEcho: chain.reduce(function (s, c) { return s + (c.echo || 0); }, 0)
        };
      }
      G.result = {
        victory: !!victory,
        time: G.time, kills: G.kills, level: G.level,
        damage: Math.floor(G.stats.damage),
        echoes: echoes + achReward, achReward: achReward, bossKills: G.bossKills,
        char: p.char, loop: G.loop, newBest: newBest,
        score: score, grade: grade, rank: rank, maxCombo: maxCombo,
        dps: runDps, kpm: runKpm,
        bounty: bountyInfo,
        build: {
          weapons: p.weapons.map(function (w) {
            return { id: w.id, level: w.level, evolved: !!w.evolved };
          }),
          passives: Object.keys(p.passives || {}).map(function (id) {
            return { id: id, level: p.passives[id] || 0 };
          }),
          relics: (p.relics || []).slice()
        },
        daily: G.daily ? G.daily.key : null,
        dailyNew: dailyNew,
        dailyBest: dailyBest,
        anomalies: G.daily ? G.daily.anomalies.map(function (a) { return a.name; }) : [],
        rush: !!G.rush, rushNew: rushNew, rushBest: rushBest,
        pacts: (G.pacts || []).map(function (id) {
          const d = AE.Data.PACT_MAP[id];
          return d ? d.name : id;
        }),
        pactMult: G.pactMult || 1, pactNew: pactNew, pactBest: pactBest,
        trials: { count: G.trialCount || 0, wins: G.trialWins || 0 },
        droneKills: G.droneKills || 0
      };
      G.state = victory ? 'victory' : 'gameover';
      AE.RNG.restore();
      AE.Audio.setIntensity(0.12);
      AE.Audio.sfx(victory ? 'victory' : 'roar');
      if (!victory) { AE.FX.flash(0.35, '#ff3355'); AE.FX.shake(0.7); }
      AE.UI.showResult(G.result);
      AE.Player.setAim(p, p.x + 100, p.y);
    },

    /* ---------- 渲染 ---------- */
    render: function () {
      const ctx = this.ctx;
      if (!ctx) return;
      const W = this.W, H = this.H;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      AE.FX.drawBackground(ctx, AE.Cam, W, H);

      if (G.state === 'menu') {
        AE.FX.drawScreen(ctx, AE.Cam, W, H);
        return;
      }

      ctx.save();
      AE.Cam.apply(ctx);
      AE.FX.drawWorldDecor(ctx, AE.Cam);
      AE.FX.drawRings(ctx);
      AE.Enemies.draw(ctx, G.time);
      AE.World.draw(ctx, G.time);
      if (G.event && G.event.id === 'prismstorm' && G.player) this.drawPrismStorm(ctx);
      if (G.player) {
        AE.Weapons.draw(ctx, G.player);
        AE.Player.draw(ctx, G.player);
      }
      AE.FX.drawWorld(ctx);
      ctx.restore();

      AE.FX.drawScreen(ctx, AE.Cam, W, H);
      if (G.state !== 'gameover' && G.state !== 'victory' && (!AE.UI || !AE.UI.mode)) this.drawHUD(ctx, W, H);
    },

    /* ---------- HUD ---------- */
    roundRect: function (ctx, x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    },

    bar: function (ctx, x, y, w, h, pct, color, back) {
      this.roundRect(ctx, x, y, w, h, h / 2);
      ctx.fillStyle = back || 'rgba(8,12,24,0.75)';
      ctx.fill();
      if (pct > 0) {
        this.roundRect(ctx, x, y, Math.max(h, w * U.clamp(pct, 0, 1)), h, h / 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    },

    drawHUD: function (ctx, W, H) {
      const p = G.player;
      if (!p) return;
      if (p.avatarT > 0) {
        ctx.fillStyle = 'rgba(255,180,80,0.045)';
        ctx.fillRect(0, 0, W, H);
      }
      const D = AE.Data;
      ctx.save();
      const sL = Math.max(this.safe.l || 0, this.safe.r || 0);
      const sT = this.safe.t || 0;
      const sB = this.safe.b || 0;
      if (sL || sT || sB) {
        ctx.translate(sL, sT);
        W = Math.max(160, W - sL * 2);
        H = Math.max(120, H - sT - sB);
      }
      ctx.textBaseline = 'middle';
      const head = '"Segoe UI", "Microsoft YaHei", system-ui, sans-serif';
      const shortH = H < 520;
      const statusY = shortH ? 104 : 112;
      const statusGap = shortH ? 14 : 16;

      const xpPct = U.clamp(G.xp / G.xpNeed, 0, 1);
      ctx.fillStyle = 'rgba(8,12,26,0.6)';
      ctx.fillRect(0, 0, W, 3);
      // 渐变只在宽度变化时重建，避免每帧分配
      if (!this._xpGrad || this._xpW !== W) {
        const gx = ctx.createLinearGradient(0, 0, W, 0);
        gx.addColorStop(0, '#4fd8ff');
        gx.addColorStop(0.6, '#7df9ff');
        gx.addColorStop(1, '#b388ff');
        this._xpGrad = gx; this._xpW = W;
      }
      ctx.fillStyle = this._xpGrad;
      ctx.fillRect(0, 0, W * xpPct, 3);

      ctx.save();
      ctx.translate(34, 36);
      ctx.beginPath(); ctx.arc(0, 0, 20, 0, U.TAU);
      ctx.fillStyle = 'rgba(9,14,30,0.82)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(125,249,255,0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e8f6ff';
      ctx.font = '800 19px ' + head;
      ctx.fillText(String(G.level), 0, 1);
      ctx.font = '600 8px ' + head;
      ctx.fillStyle = 'rgba(160,210,255,0.75)';
      ctx.fillText('LV', 0, 13);
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.font = '600 10px ' + head;
      ctx.fillStyle = G.level >= AE.Data.CONST.LEVEL_MAX ? '#ffd479' : 'rgba(150,190,235,0.65)';
      ctx.fillText(G.level >= AE.Data.CONST.LEVEL_MAX ? '满级 · 经验转回响' : (Math.floor(G.xp) + ' / ' + G.xpNeed), 62, 52);

      // 星核能量条 / 化身持续时间
      const uw = 118, ux = 62, uy = 63;
      const avatarOn = p.avatarT > 0;
      ctx.fillStyle = 'rgba(8,12,26,0.72)';
      ctx.fillRect(ux, uy, uw, 5);
      const upct = avatarOn ? U.clamp(p.avatarT / 10, 0, 1) : U.clamp(p.ult / p.ultMax, 0, 1);
      ctx.fillStyle = avatarOn ? '#ffd479' : (upct >= 1 ? (Math.sin(G.t * 8) > 0 ? '#ffd479' : '#7df9ff') : 'rgba(125,249,255,0.78)');
      ctx.fillRect(ux, uy, uw * upct, 5);
      ctx.strokeStyle = (avatarOn || upct >= 1) ? 'rgba(255,212,121,0.85)' : 'rgba(125,249,255,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ux + 0.5, uy + 0.5, uw - 1, 4);
      ctx.font = '600 8px ' + head;
      ctx.fillStyle = (avatarOn || upct >= 1) ? '#ffd479' : 'rgba(150,190,235,0.55)';
      ctx.fillText(avatarOn ? ((p.avatar && p.avatar.name) || '星核化身') + ' · ' + p.avatarT.toFixed(1) + 's' : (upct >= 1 ? '星核就绪 · E' : '星核'), ux + uw + 8, uy + 2);

      ctx.textAlign = 'center';
      ctx.font = '800 26px ' + head;
      ctx.fillStyle = 'rgba(232,242,255,0.95)';
      ctx.fillText(U.fmtTime(G.time), W / 2, 34);
      ctx.font = '600 10px ' + head;
      ctx.fillStyle = 'rgba(140,180,225,0.6)';
      let stage = '第 1 层';
      if (G.time >= 600) stage = '终焉之间';
      else if (G.time >= 450) stage = '第 4 层';
      else if (G.time >= 300) stage = '第 3 层';
      else if (G.time >= 150) stage = '第 2 层';
      if (G.rush) {
        ctx.fillText('首领连战 · ' + Math.min(G.rushIndex, AE.Data.RUSH_ORDER.length) + ' / ' +
          AE.Data.RUSH_ORDER.length + ' · 用时 ' + U.fmtTime(G.time), W / 2, 56);
      } else if (!G.boss) {
        ctx.fillText(stage + (G.loop ? ' · 无尽 ' + (G.loop + 1) : '') + ' · 击杀 ' + G.kills, W / 2, 56);
      }
      if (G.event) {
        ctx.textAlign = 'center';
        ctx.font = '700 11px ' + head;
        ctx.fillStyle = G.event.color;
        ctx.globalAlpha = 0.85 + Math.sin(G.t * 5) * 0.15;
        ctx.fillText('★ ' + G.event.name + ' · ' + Math.max(0, G.eventLeft).toFixed(1) + 's', W / 2, 74);
        ctx.globalAlpha = 1;
      }

      if (G.combo > 1 && G.comboT > 0) {
        const k = Math.min(1, G.comboT / 0.6);
        ctx.globalAlpha = k;
        ctx.textAlign = 'left';
        ctx.font = '800 20px ' + head;
        ctx.fillStyle = G.combo > 30 ? '#ffd479' : '#7df9ff';
        ctx.fillText('×' + G.combo, 28, shortH ? 74 : 82);
        ctx.font = '600 10px ' + head;
        ctx.fillStyle = 'rgba(160,200,240,0.6)';
        ctx.fillText('连杀 · +' + Math.round(Math.min(35, G.combo * 0.6)) + '%', 28, shortH ? 88 : 96);
        ctx.globalAlpha = 1;
      }

      if (G.daily) {
        ctx.textAlign = 'left';
        ctx.font = '600 10px ' + head;
        ctx.fillStyle = 'rgba(255,212,121,0.72)';
        ctx.fillText('每日 · ' + G.daily.anomalies.map(function (a) { return a.name; }).join(' / '), 28, statusY);
      }
      // 状态行从固定基线向下排，避免新增状态时手算偏移
      let sy = statusY;
      if (G.daily) sy += statusGap;
      if (G.trialActive && G.trial) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = G.trial.color;
        ctx.globalAlpha = 0.88 + Math.sin(G.t * 4) * 0.12;
        ctx.fillText('⟡ 试炼 · ' + G.trial.name + ' · ' + G.trial.curse, 28, sy);
        ctx.globalAlpha = 1;
        sy += statusGap;
      }
      if (p.drone && (p.drone.overT || 0) > 0) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = 'rgba(138,255,193,0.95)';
        ctx.fillText('星织傀儡超频 · ' + p.drone.overT.toFixed(1) + 's', 28, sy);
        sy += statusGap;
      }
      if (p.overdrive > 0 && p.maxHp > 0 && p.hp / p.maxHp <= 0.4) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = 'rgba(255,92,122,0.95)';
        ctx.fillText('临界过载 · 伤害 +' + Math.round(p.overdrive * 100) + '%', 28, sy);
        sy += statusGap;
      }
      if (p.killStack) {
        ctx.textAlign = 'left';
        ctx.font = '600 10px ' + head;
        ctx.fillStyle = 'rgba(255,127,176,0.82)';
        ctx.fillText('吞噬 +' + (p.stackBonus * 100).toFixed(1) + '% · ' + p.killStacks, 28, sy);
        sy += statusGap;
      }
      if (G.pacts && G.pacts.length) {
        ctx.textAlign = 'left';
        ctx.font = '600 10px ' + head;
        ctx.fillStyle = 'rgba(179,136,255,0.9)';
        ctx.fillText('深渊契约 ×' + G.pacts.length + ' · 回响 ×' + (G.pactMult || 1).toFixed(2), 28, sy);
        sy += statusGap;
      }
      if (p.tetherT > 0) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = 'rgba(201,166,255,0.95)';
        ctx.fillText('束缚 · 移速 -28%', 28, sy);
        sy += statusGap;
      }
      if (p.webT > 0) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = 'rgba(201,182,255,0.95)';
        ctx.fillText('蛛网 · 移速 -35%', 28, sy);
        sy += statusGap;
      }
      if (p.warpT > 0) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = 'rgba(217,198,255,0.95)';
        ctx.fillText('时隙超频 · 攻速 +30%', 28, sy);
        sy += statusGap;
      }
      if (p.shardT > 0 && p.shardMod) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        ctx.fillStyle = p.shardMod.color;
        ctx.globalAlpha = p.shardT < 2 ? 0.55 + Math.sin(G.t * 14) * 0.35 : 0.95;
        ctx.fillText('◈ ' + p.shardMod.shard + ' · ' + p.shardT.toFixed(1) + 's', 28, sy);
        ctx.globalAlpha = 1;
        sy += statusGap;
      }
      if (p.refractChance > 0) {
        ctx.textAlign = 'left';
        ctx.font = '700 10px ' + head;
        const boosted = (p.refractBoostT || 0) > 0;
        const pc = Math.min(75, Math.round(p.refractChance * (boosted ? 200 : 100)));
        ctx.fillStyle = boosted ? '#e8d9ff' : 'rgba(201,166,255,0.85)';
        ctx.fillText(boosted
          ? '全反射 · 折射率 ' + pc + '% · ' + p.refractBoostT.toFixed(1) + 's'
          : '折光 · 折射率 ' + pc + '%', 28, sy);
        sy += statusGap;
      }
      if (G.bounty) {
        const bpr = this.bountyProgress();
        if (bpr) {
          ctx.textAlign = 'left';
          ctx.font = '700 10px ' + head;
          const u = bpr.def.unit || '';
          ctx.fillStyle = bpr.done ? 'rgba(138,255,193,0.9)' : bpr.def.color;
          ctx.fillText(bpr.done
            ? '悬赏完成 · +' + bpr.reward + ' 回响'
            : '悬赏 ' + bpr.tier + '/3 · ' + bpr.def.name + ' ' + Math.floor(bpr.cur) + u +
              '/' + bpr.target + u + ' · +' + bpr.reward,
            28, sy);
        }
      }

      if (AE.Save.data.settings && AE.Save.data.settings.fps) {
        ctx.textAlign = 'left';
        ctx.font = '600 10px ' + head;
        ctx.fillStyle = 'rgba(140,180,220,0.72)';
        ctx.fillText('FPS ' + Math.round(this.fps || 0) + ' · 画质 ' +
          Math.round((AE.Save.data.settings.quality || 1) * 100) + '%', 28, H - 12);
      }

      const compactRail = H < 520;
      const railStep = compactRail ? 40 : 52;
      const railBox = compactRail ? 32 : 40;
      const railHalf = railBox / 2;
      const wx = W - (compactRail ? 28 : 34);
      let wy = H / 2 - p.weapons.length * railStep / 2 + (compactRail ? 10 : 16);
      wy = Math.max(railHalf + 4, wy);
      for (let i = 0; i < p.weapons.length; i++) {
        const w = p.weapons[i];
        const def = D.WEAPON_MAP[w.id];
        const y = wy + i * railStep;
        ctx.save();
        this.roundRect(ctx, wx - railHalf, y - railHalf, railBox, railBox, 8);
        ctx.fillStyle = 'rgba(11,18,36,0.86)';
        ctx.fill();
        ctx.strokeStyle = w.evolved ? '#ffd479' : AE.FX.alpha(def.color, 0.62);
        ctx.lineWidth = w.evolved ? 1.8 : 1.3;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = '700 ' + (compactRail ? 16 : 19) + 'px ' + head;
        ctx.fillStyle = w.evolved ? '#ffe9a8' : def.color;
        ctx.fillText(w.evolved ? (def.evolved.icon || def.icon) : def.icon, wx, y + 1);
        for (let k = 0; k < 8; k++) {
          ctx.beginPath();
          ctx.arc(wx - (compactRail ? 11 : 14) + k * (compactRail ? 3 : 4),
            y + railHalf - 4, compactRail ? 1.1 : 1.3, 0, U.TAU);
          ctx.fillStyle = k < w.level ? (w.evolved ? '#ffd479' : def.color) : 'rgba(255,255,255,0.15)';
          ctx.fill();
        }
        ctx.restore();
      }

      const hp = Math.max(0, p.hp), mx = p.maxHp;
      const hx = 28, hy = H - 54;
      ctx.textAlign = 'left';
      ctx.font = '700 13px ' + head;
      ctx.fillStyle = 'rgba(232,242,255,0.9)';
      ctx.fillText(Math.ceil(hp) + ' / ' + Math.round(mx), hx, hy - 10);
      this.bar(ctx, hx, hy, 250, 14, hp / mx, hp / mx < 0.3 ? '#ff5c7a' : '#ff7fa0');
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      this.roundRect(ctx, hx, hy, 250, 14, 7);
      ctx.stroke();
      ctx.font = '600 9px ' + head;
      ctx.fillStyle = 'rgba(170,200,235,0.55)';
      let extra = '';
      if (p.armor) extra += '护甲 ' + p.armor + '  ';
      if (p.regen) extra += '回复 ' + p.regen.toFixed(1) + '/s  ';
      if (p.revives) extra += '复活 ' + p.revives;
      if (extra) ctx.fillText(extra, hx, hy + 24);

      const dx = 292, dy = H - 47;
      const cdMax = AE.Data.CONST.DASH_CD * p.dashCdMul;
      const cdPct = 1 - U.clamp(p.dashCd / cdMax, 0, 1);
      ctx.beginPath();
      ctx.arc(dx, dy, 13, 0, U.TAU);
      ctx.fillStyle = 'rgba(9,14,30,0.75)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dx, dy, 13, -Math.PI / 2, -Math.PI / 2 + U.TAU * cdPct);
      ctx.strokeStyle = cdPct >= 1 ? '#7df9ff' : 'rgba(125,249,255,0.35)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = '700 9px ' + head;
      ctx.fillStyle = cdPct >= 1 ? '#d8fbff' : 'rgba(190,220,245,0.45)';
      ctx.fillText('闪', dx, dy + 1);

      if (G.boss && G.boss.alive) {
        const b = G.boss;
        const bw = Math.min(520, W * 0.52);
        const bx = W / 2 - bw / 2, by = shortH ? 84 : 96;
        ctx.textAlign = 'center';
        ctx.font = '800 ' + (shortH ? 13 : 15) + 'px ' + head;
        ctx.fillStyle = 'rgba(255,240,245,0.95)';
        ctx.fillText(b.bossName, W / 2, by - 9);
        ctx.font = '600 8px ' + head;
        ctx.fillStyle = 'rgba(220,170,190,0.55)';
        ctx.fillText(b.bossTitle, W / 2, by + (shortH ? 15 : 18));
        if (b.affix) {
          ctx.font = '700 9px ' + head;
          ctx.fillStyle = b.affix.color;
          ctx.fillText('词缀 · ' + b.affix.name, W / 2, by + (shortH ? 27 : 31));
        }
        this.bar(ctx, bx, by, bw, 10, b.hp / b.maxHp, '#ff5c7a', 'rgba(20,6,12,0.8)');
        ctx.strokeStyle = 'rgba(255,180,200,0.35)';
        ctx.lineWidth = 1;
        this.roundRect(ctx, bx, by, bw, 10, 5);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        for (let i = 1; i < 5; i++) {
          const sx = bx + bw * i / 5;
          ctx.beginPath(); ctx.moveTo(sx, by); ctx.lineTo(sx, by + 10); ctx.stroke();
        }
      }

      if (G.bossWarnT > 0) {
        const k = 0.55 + 0.45 * Math.sin(G.t * 12);
        ctx.globalAlpha = Math.min(1, G.bossWarnT) * k;
        ctx.textAlign = 'center';
        ctx.font = '800 22px ' + head;
        ctx.fillStyle = '#ff6b8a';
        ctx.fillText('⚠ 强敌接近', W / 2, H < 520 ? H * 0.58 : H * 0.3);
        ctx.globalAlpha = 1;
      }

      this.drawAnns(ctx, W, head, H);

      if (G.boss && G.boss.alive) {
        const s = AE.Cam.toScreen(G.boss.x, G.boss.y);
        const pad = 44;
        if (s.x < pad || s.x > W - pad || s.y < pad || s.y > H - pad) {
          const cx = W / 2, cy = H / 2;
          const a = Math.atan2(s.y - cy, s.x - cx);
          const ex = U.clamp(cx + Math.cos(a) * (W / 2 - 60), 50, W - 50);
          const ey = U.clamp(cy + Math.sin(a) * (H / 2 - 60), 50, H - 50);
          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(a);
          ctx.fillStyle = 'rgba(255,92,122,0.9)';
          ctx.beginPath();
          ctx.moveTo(14, 0); ctx.lineTo(-8, -8); ctx.lineTo(-4, 0); ctx.lineTo(-8, 8);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }

      if (!AE.Save.data.seen && G.time < 12) {
        const touchUI = AE.Input.touch.on || (AE.UI && AE.UI._touch);
        const padOn = AE.Input.pad && AE.Input.pad.connected;
        ctx.globalAlpha = U.clamp((12 - G.time) / 2, 0, 1);
        ctx.textAlign = 'center';
        ctx.font = '600 13px ' + head;
        ctx.fillStyle = 'rgba(190,225,255,0.85)';
        ctx.fillText(padOn
          ? '手柄 · 左摇杆移动 · A 闪避 · B 星核爆发 · Start 暂停'
          : (touchUI
            ? '左半屏拖动移动 · 右下角「闪」闪避 · 右上角暂停'
            : 'WASD 移动 · 武器自动攻击 · 空格 / Shift 闪避 · ESC 暂停'), W / 2, H - 26);
        ctx.globalAlpha = 1;
      }

      if (AE.Input.touch.on && AE.Input.joy.active) {
        const jx = AE.Input.touch.ox, jy = AE.Input.touch.oy;
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = '#7df9ff';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(jx, jy, 56, 0, U.TAU); ctx.stroke();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = 'rgba(125,249,255,0.5)';
        ctx.beginPath();
        ctx.arc(jx + AE.Input.joy.dx * 56, jy + AE.Input.joy.dy * 56, 22, 0, U.TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    },

    drawAnns: function (ctx, W, head, H) {
      const anns = G.anns;
      const shortH = (H || 720) < 520;
      const baseY = G.boss ? (shortH ? 132 : 152) : (shortH ? 108 : 126);
      for (let i = 0; i < anns.length; i++) {
        const a = anns[i];
        const y = baseY + i * (shortH ? 26 : 34);
        const k = Math.min(1, a.life / 0.5) * Math.min(1, (a.max - a.life) / 0.18);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.textAlign = 'center';
        ctx.font = '800 ' + (shortH ? 15 : 19) + 'px ' + head;
        ctx.shadowColor = a.color;
        ctx.shadowBlur = 16;
        ctx.fillStyle = a.color;
        ctx.fillText(a.text, W / 2, y);
        ctx.restore();
      }
    }
  };

  /* ============================================================
   * 升级池
   * ============================================================ */
  const Upgrades = {
    roll: function (n) {
      const D = AE.Data, p = G.player;
      const pool = [];
      const ownedW = {};
      for (let i = 0; i < p.weapons.length; i++) ownedW[p.weapons[i].id] = p.weapons[i];
      D.WEAPONS.forEach(function (def) {
        const w = ownedW[def.id];
        if (!w) {
          if (p.weapons.length < D.CONST.WEAPON_SLOTS) {
            pool.push({ kind: 'weapon', id: def.id, level: 1, weight: 2.3 });
          }
        } else if (w.level < 8) {
          pool.push({ kind: 'weapon', id: def.id, level: w.level + 1, weight: 3.4 });
        }
      });
      D.PASSIVES.forEach(function (def) {
        const lv = p.passives[def.id] || 0;
        if (lv >= 5) return;
        if (lv > 0) pool.push({ kind: 'passive', id: def.id, level: lv + 1, weight: 2.9 });
        else if (p.passiveCount < D.CONST.PASSIVE_SLOTS) {
          pool.push({ kind: 'passive', id: def.id, level: 1, weight: 2.0 });
        }
      });
      if (p.weapons.length < 2) {
        for (let i = 0; i < pool.length; i++) if (pool[i].kind === 'weapon') pool[i].weight += 2;
      }
      const choices = [];
      const used = {};
      let guard = 0;
      while (choices.length < n && guard < 80) {
        guard++;
        let total = 0;
        for (let i = 0; i < pool.length; i++) {
          const c = pool[i];
          if (used[c.kind + c.id]) continue;
          total += c.weight;
        }
        if (total <= 0) break;
        let r = Math.random() * total;
        let picked = null;
        for (let i = 0; i < pool.length; i++) {
          const c = pool[i];
          if (used[c.kind + c.id]) continue;
          r -= c.weight;
          if (r <= 0) { picked = c; break; }
        }
        if (!picked) picked = pool[0];
        used[picked.kind + picked.id] = true;
        choices.push({ kind: picked.kind, id: picked.id, level: picked.level });
      }
      while (choices.length < n) {
        choices.push(Math.random() < 0.6
          ? { kind: 'heal', id: 'heal', level: 1 }
          : { kind: 'echo', id: 'echo', level: 1 });
      }
      return choices;
    },

    describe: function (c) {
      const D = AE.Data;
      if (c.kind === 'weapon') {
        const def = D.WEAPON_MAP[c.id];
        const evolve = c.level >= 8;
        return {
          kind: 'weapon', tag: evolve ? '进化' : ('LV ' + c.level + ' / 8'),
          name: evolve ? def.evolved.name : def.name,
          icon: evolve ? (def.evolved.icon || def.icon) : def.icon,
          color: evolve ? '#ffd479' : def.color,
          desc: evolve ? def.evolved.note : def.intro,
          stats: evolve
            ? ('伤害 ' + def.evolved.dmg + (def.evolved.cd ? ' · 间隔 ' + def.evolved.cd + 's' : ' · 环绕'))
            : D.weaponDetail({ id: c.id, evolved: false }, c.level),
          evolved: evolve,
          level: c.level
        };
      }
      if (c.kind === 'passive') {
        const def = D.PASSIVE_MAP[c.id];
        return {
          kind: 'passive', tag: 'LV ' + c.level + ' / 5', name: def.name,
          icon: def.icon, color: def.color, desc: def.desc(c.level),
          stats: '被动 · 等级 ' + c.level + ' / 5', level: c.level
        };
      }
      if (c.kind === 'heal') {
        return {
          kind: 'heal', tag: '补给', name: '回响治疗', icon: '✚', color: '#8affc1',
          desc: '立即回复 35% 最大生命', stats: '生命 +', level: 1
        };
      }
      return {
        kind: 'echo', tag: '资源', name: '回响结晶', icon: '◈', color: '#7df9ff',
        desc: '本局结束时额外获得 40 回响', stats: '回响 +40', level: 1
      };
    },

    apply: function (p, c) {
      if (c.kind === 'weapon') {
        const D = AE.Data;
        const def = D.WEAPON_MAP[c.id];
        const before = p.weapons.length;
        const w = AE.Player.addWeapon(p, c.id, c.level);
        if (w) {
          if (c.level >= 8) AE.FX.flash(0.25, def.color);
          const info = Upgrades.describe(c);
          this.announce(info.name + (c.level >= 8 ? ' · 进化完成' : ''), info.color, 1.8);
          if (before !== p.weapons.length) this.announce('获得武器 · ' + def.name, def.color, 1.6);
        }
        AE.FX.ring(p.x, p.y, def.color, 8, 90, 0.45, 2.5);
        AE.Audio.sfx('ui');
      } else if (c.kind === 'passive') {
        const def = AE.Data.PASSIVE_MAP[c.id];
        const lv = AE.Player.addPassive(p, c.id);
        AE.FX.ring(p.x, p.y, def.color, 8, 80, 0.45, 2);
        AE.FX.spark(p.x, p.y, def.color, 14, { spd: 180, life: 0.5, size: 2.6 });
        this.announce(def.name + ' Lv' + lv, def.color, 1.4);
        AE.Audio.sfx('ui');
      } else if (c.kind === 'heal') {
        AE.Player.heal(p, p.maxHp * 0.35);
        AE.FX.ring(p.x, p.y, '#8affc1', 6, 0, 0.5, 3);
        AE.Audio.sfx('pickup', { pitch: 0.7 });
      } else if (c.kind === 'echo') {
        G.echoBonus += 40;
        AE.FX.spark(p.x, p.y, '#7df9ff', 16, { spd: 200, life: 0.6, size: 3 });
        AE.Audio.sfx('pickup', { pitch: 1.1 });
      }
    },

    announce: function (text, color, dur) {
      Game.announce(text, color, dur);
    }
  };
  AE.Upgrades = Upgrades;

  /* ============================================================
   * 遗物
   * ============================================================ */
  const Relics = {
    def: function (id) {
      return AE.Data.RELICS.filter(function (r) { return r.id === id; })[0] || null;
    },
    owned: function (p, id) { return p && p.relics && p.relics.indexOf(id) >= 0; },
    hasResonance: function (p) {
      if (!p || !p.weapons || !AE.Data.RESONANCES) return false;
      return AE.Data.RESONANCES.some(function (r) {
        return r.weapons.every(function (id) {
          return p.weapons.some(function (w) { return w.id === id; });
        });
      });
    },
    hasBurn: function (p) {
      if (!p) return false;
      if (p.burn || (p.igniteChance || 0) > 0) return true;
      return (p.weapons || []).some(function (w) { return w.id === 'flame'; });
    },
    roll: function (p, n) {
      if (!p) return [];
      const weapons = p.weapons || [];
      const hasRes = this.hasResonance(p);
      const hasBurn = this.hasBurn(p);
      const pool = AE.Data.RELICS.filter(function (r) {
        if (p.relics.indexOf(r.id) >= 0) return false;
        if (r.requires && !weapons.some(function (w) { return w.id === r.requires; })) return false;
        if (r.requiresResonance && !hasRes) return false;
        if (r.requiresBurn && !hasBurn) return false;
        return true;
      });
      AE.U.shuffle(pool);
      return pool.slice(0, n).map(function (r) { return { kind: 'relic', id: r.id }; });
    },
    apply: function (p, id) {
      const def = this.def(id);
      if (!def || !p || p.relics.indexOf(id) >= 0) return false;
      p.relics.push(id);
      const S = AE.Save && AE.Save.data;
      let isNew = false;
      if (S) {
        if (!Array.isArray(S.relicsSeen)) S.relicsSeen = [];
        if (S.relicsSeen.indexOf(id) < 0) {
          S.relicsSeen.push(id);
          isNew = true;
        }
        AE.Save.save();
      }
      if (def.apply) def.apply(p);
      if (AE.Game && AE.Game.checkAchievements) AE.Game.checkAchievements();
      if (isNew && AE.UI && AE.UI.toast) {
        AE.UI.toast('图鉴 +1 · 遗物 ' + def.name, def.color);
      }
      AE.FX.ring(p.x, p.y, def.color, 8, 120, 0.55, 3);
      AE.FX.spark(p.x, p.y, def.color, 20, { spd: 240, life: 0.6, size: 3 });
      AE.Audio.sfx('evolve');
      Game.announce('遗物 · ' + def.name, def.color, 2.0);
      return true;
    },
    describe: function (id) {
      const def = this.def(id);
      if (!def) return { name: id, desc: '', icon: '?', color: '#fff' };
      return def;
    }
  };
  AE.Relics = Relics;
  AE.Game = Game;

  AE.Cam.followMenu = function (dt) {
    this.t += dt;
    const C = AE.Data.CONST;
    const tx = C.WORLD_W / 2 + Math.sin(this.t * 0.06) * 220;
    const ty = C.WORLD_H / 2 + Math.cos(this.t * 0.045) * 150;
    this.x += (tx - this.x) * Math.min(1, dt * 0.5);
    this.y += (ty - this.y) * Math.min(1, dt * 0.5);
    this.zoom = this.baseZoom;
  };
})(typeof window !== 'undefined' ? window : globalThis);
