(function (global) {
  'use strict';

  var canvas = null;
  var ctx = null;
  var miniCanvas = null;
  var miniCtx = null;
  var rafId = 0;
  var running = false;
  var paused = false;
  var tickCount = 0;
  var lastTime = 0;

  var state = null;
  var callbacks = {};
  var keysDown = new Set();
  var touchState = { joyX: 0, joyY: 0, joyId: null, acts: new Set() };
  var controlScheme = 'original';
  var quickCds = { q: 0, w: 0, e: 0 };
  var dpr = 1;

  function init(opts) {
    canvas = opts.canvas;
    ctx = canvas.getContext('2d');
    miniCanvas = opts.miniCanvas;
    miniCtx = miniCanvas ? miniCanvas.getContext('2d') : null;
    callbacks = opts;
    bindControls();
  }

  function resizeCanvas() {
    if (!canvas) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = window.innerWidth || 960;
    var h = window.innerHeight || 540;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  function bindControls() {
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('keydown', function (e) {
      global.SPAudio.unlock();
      if (!running || paused) return;
      var code = e.code;
      keysDown.add(code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(code) !== -1) {
        e.preventDefault();
      }
      if (e.repeat) return;
      if (controlScheme === 'wasd') {
        if (code === 'KeyJ') triggerPlayerAction('melee');
        else if (code === 'KeyK') triggerPlayerAction('ranged');
        else if (code === 'KeyL' || code === 'KeyR') triggerPlayerAction('magic');
        else if (code === 'Digit1') triggerQuickSkill('q');
        else if (code === 'Digit2') triggerQuickSkill('w');
        else if (code === 'Digit3') triggerQuickSkill('e');
      } else {
        if (code === 'KeyS' || code === 'KeyZ') triggerPlayerAction('melee');
        else if (code === 'KeyD' || code === 'KeyX') triggerPlayerAction('ranged');
        else if (code === 'KeyR' || code === 'KeyC') triggerPlayerAction('magic');
        else if (code === 'KeyQ') triggerQuickSkill('q');
        else if (code === 'KeyW') triggerQuickSkill('w');
        else if (code === 'KeyE') triggerQuickSkill('e');
      }
    });
    window.addEventListener('keyup', function (e) {
      keysDown.delete(e.code);
    });
    window.addEventListener('blur', function () {
      keysDown.clear();
      touchState.acts.clear();
    });

    // Q / W / E bottom-center quick skill buttons
    ['q', 'w', 'e'].forEach(function (qKey) {
      var btn = document.getElementById('sp-qwe-' + qKey);
      if (!btn) return;
      btn.addEventListener('pointerdown', function (ev) {
        global.SPAudio.unlock();
        ev.preventDefault();
        if (running && !paused) triggerQuickSkill(qKey);
      });
    });

    // Multi-touch virtual joystick (pointerdown / pointermove / pointerup)
    var joyZone = document.getElementById('sp-joy-zone');
    var joyKnob = document.getElementById('sp-joy-knob');
    if (joyZone && joyKnob) {
      var updateJoy = function (ev) {
        var rect = joyZone.getBoundingClientRect();
        var cx = rect.left + rect.width * 0.5;
        var cy = rect.top + rect.height * 0.5;
        var dx = ev.clientX - cx;
        var dy = ev.clientY - cy;
        var maxR = 44;
        var dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        touchState.joyX = Math.abs(dx) < 8 ? 0 : dx / maxR;
        touchState.joyY = Math.abs(dy) < 8 ? 0 : dy / maxR;
        joyKnob.style.transform = 'translate(calc(-50% + ' + dx.toFixed(1) + 'px), calc(-50% + ' + dy.toFixed(1) + 'px))';
      };

      joyZone.addEventListener('pointerdown', function (ev) {
        global.SPAudio.unlock();
        ev.preventDefault();
        touchState.joyId = ev.pointerId;
        try { joyZone.setPointerCapture(ev.pointerId); } catch (e) {}
        updateJoy(ev);
      });
      joyZone.addEventListener('pointermove', function (ev) {
        if (touchState.joyId !== ev.pointerId) return;
        updateJoy(ev);
      });
      var resetJoy = function (ev) {
        if (touchState.joyId !== ev.pointerId) return;
        touchState.joyId = null;
        touchState.joyX = 0;
        touchState.joyY = 0;
        joyKnob.style.transform = 'translate(-50%, -50%)';
      };
      joyZone.addEventListener('pointerup', resetJoy);
      joyZone.addEventListener('pointercancel', resetJoy);
    }

    // Touch action buttons (pointerdown per WEB-12)
    var btns = document.querySelectorAll('.sp-act-btn');
    btns.forEach(function (btn) {
      var act = btn.getAttribute('data-act');
      btn.addEventListener('pointerdown', function (ev) {
        global.SPAudio.unlock();
        ev.preventDefault();
        touchState.acts.add(act);
        btn.classList.add('is-down');
        if (running && !paused) triggerPlayerAction(act);
      });
      var release = function () {
        touchState.acts.delete(act);
        btn.classList.remove('is-down');
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  function vecToDir8(dx, dy) {
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return null;
    var ang = Math.atan2(-dy, dx);
    return ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  }

  function calcEffectiveStats(charDef, save, isPlayer) {
    var hp = charDef.hp;
    var mp = charDef.mp;
    var bp = charDef.bp;
    var atk = charDef.atk;
    var rng = charDef.rng;
    var spd = charDef.spd;
    var def = charDef.def;
    var magicLv = 3;
    var magicElem = charDef.elem;
    var reflectDmg = 0;
    var skillCritBonus = 0;
    var skillMpCostMul = 1.0;
    var hpRegenSec = 0;

    if (isPlayer && save) {
      var lvBonus = (save.level - 1) * 0.04;
      hp = Math.round(hp * (1 + lvBonus));
      atk = Math.round(atk * (1 + lvBonus));
      rng = Math.round(rng * (1 + lvBonus));

      var eq = save.equipped || {};
      var cardsByUid = {};
      (save.ownedCards || []).forEach(function (c) { cardsByUid[c.uid] = c; });

      var totalSkillLv = 0;
      var wCard = cardsByUid[eq.weapon];
      if (wCard) {
        var wGradeMul = wCard.grade === 'gold' ? 1.15 : 1.0;
        var wMult = (1 + (wCard.level - 1) * 0.14) * wGradeMul;
        if (wCard.type === 'axe') atk = Math.round(atk + 22 * wMult);
        else if (wCard.type === 'sword') atk = Math.round(atk + 16 * wMult);
        else if (wCard.type === 'wand') rng = Math.round(rng + 24 * wMult);
        else if (wCard.type === 'bow') rng = Math.round(rng + 20 * wMult);
        if (wCard.elem === charDef.elem) { atk = Math.round(atk * 1.08); rng = Math.round(rng * 1.08); }
        totalSkillLv += (wCard.skillLevel || 0);
      }

      var defenseUids = [];
      if (eq.armor) defenseUids.push(eq.armor);
      if (eq.accessory && eq.accessory !== eq.armor) defenseUids.push(eq.accessory);
      defenseUids.forEach(function (uid) {
        var dCard = cardsByUid[uid];
        if (!dCard) return;
        var dGradeMul = dCard.grade === 'gold' ? 1.15 : 1.0;
        var dMult = (1 + (dCard.level - 1) * 0.14) * dGradeMul;
        if (dCard.type === 'boots') {
          spd = Math.round(spd + 32 * dMult);
          hp = Math.round(hp + 90 * dMult);
        } else if (dCard.type === 'pendant') {
          mp = Math.round(mp + 35 * dMult);
          hp = Math.round(hp + 110 * dMult);
          hpRegenSec += 2.5 * dMult;
        } else if (dCard.type === 'shield') {
          hp = Math.round(hp + 140 * dMult);
          def += Math.round(12 * dMult);
          reflectDmg = Math.max(reflectDmg, 0.25);
        } else {
          hp = Math.round(hp + 180 * dMult);
          def += Math.round(10 * dMult);
        }
        totalSkillLv += (dCard.skillLevel || 0);
      });

      var mCard = cardsByUid[eq.magic];
      if (mCard) {
        magicLv = Math.min(9, mCard.level);
        magicElem = mCard.elem;
        if (mCard.grade === 'gold') atk = Math.round(atk * 1.04);
        totalSkillLv += (mCard.skillLevel || 0);
      }

      if (totalSkillLv > 0) {
        skillCritBonus = Math.min(0.22, totalSkillLv * 0.03);
        skillMpCostMul = Math.max(0.65, 1 - totalSkillLv * 0.04);
        reflectDmg += Math.min(0.35, totalSkillLv * 0.03);
      }
    }

    return {
      maxHp: hp, maxMp: mp, maxBp: bp, atk: atk, rng: rng, spd: spd, def: def,
      magicLv: magicLv, magicElem: magicElem, reflectDmg: reflectDmg,
      skillCritBonus: skillCritBonus, skillMpCostMul: skillMpCostMul, hpRegenSec: hpRegenSec
    };
  }

  function createFighter(charDef, sheetId, team, isPlayer, mapData, save, isKing) {
    var st = calcEffectiveStats(charDef, save, isPlayer);
    var pos = global.SPMaps.findSafeSpawn(
      mapData,
      isPlayer ? mapData.width * 0.25 : mapData.width * (0.35 + Math.random() * 0.45),
      mapData.height * (0.25 + Math.random() * 0.5),
      22
    );
    return {
      uid: (isPlayer ? 'player' : 'ai_' + Math.random().toString(36).slice(2, 7)),
      kind: 'fighter',
      isPlayer: isPlayer,
      isAlly: isPlayer || team === 0,
      team: team,
      charDef: charDef,
      sheetId: sheetId,
      name: isPlayer ? charDef.name : (charDef.name + ' (AI)'),
      elem: charDef.elem,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      radius: 20,
      dir: 0,
      hp: st.maxHp,
      maxHp: st.maxHp,
      mp: st.maxMp,
      maxMp: st.maxMp,
      bp: st.maxBp,
      maxBp: st.maxBp,
      atk: st.atk,
      rng: st.rng,
      spd: st.spd,
      def: st.def,
      magicLv: st.magicLv,
      magicElem: st.magicElem,
      reflectDmg: st.reflectDmg,
      hpRegenSec: st.hpRegenSec || 0,
      burstTimer: 0,
      anim: 'idle',
      animTime: 0,
      cdMelee: 0,
      cdRanged: 0,
      cdMagic: 0,
      meleeDidHit: false,
      rangedDidFire: false,
      magicDidCast: false,
      hitFlash: 0,
      invuln: 0,
      guarding: false,
      dead: false,
      respawnTimer: 0,
      lives: 99,
      kills: 0,
      deaths: 0,
      crownScore: 0,
      isKing: Boolean(isKing),
      aiThinkTimer: 0,
      aiGoalX: pos.x,
      aiGoalY: pos.y,
      buffs: {
        atkMul: 1, spdMul: 1, cdMul: 1, magMul: 1, mpRegenMul: 1,
        mpCostMul: st.skillMpCostMul || 1, magCdMul: 1, extraShots: 0,
        critChance: 0.08 + (st.skillCritBonus || 0),
        lifeSteal: 0, dmgReduce: 0, maxHpBonus: 0, healNow: 0
      }
    };
  }

  function createMonster(typeKey, mapData, isBoss, waveScale) {
    var def = global.SPData.MONSTER_DEFS[typeKey];
    if (!def) def = global.SPData.MONSTER_DEFS.skeleton_soldier;
    var scale = waveScale || 1;
    var p = global.SPMaps.findSafeSpawn(
      mapData,
      mapData.width * (0.2 + Math.random() * 0.6),
      mapData.height * (0.2 + Math.random() * 0.6),
      isBoss ? 38 : 22
    );
    var mHp = Math.round(def.hp * scale);
    return {
      uid: 'mon_' + Math.random().toString(36).slice(2, 8),
      kind: 'monster',
      typeKey: typeKey,
      def: def,
      name: def.name,
      elem: def.elem,
      isBoss: Boolean(isBoss),
      isAlly: false,
      team: 2,
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      z: 0,
      radius: isBoss ? 36 : 20,
      dir: 6,
      hp: mHp,
      maxHp: mHp,
      atk: Math.round(def.atk * (0.85 + 0.15 * scale)),
      spd: def.spd,
      anim: 'move',
      animTime: 0,
      cdAtk: 0.6 + Math.random() * 0.8,
      hitFlash: 0,
      dead: false,
      // Red Dragon 5-second airborne flight state
      dragonAirTimer: def.isDragon ? 8.0 : 0,
      dragonFlying: false,
      dragonBlastTimer: 0
    };
  }

  async function startMatch(config) {
    stop();
    resizeCanvas();
    if (config && config.controlScheme) controlScheme = config.controlScheme;
    quickCds = { q: 0, w: 0, e: 0 };

    var mapDef = global.SPData.MAPS.find(function (m) { return m.id === config.mapId; }) || global.SPData.MAPS[0];
    var mapData = await global.SPMaps.loadMap(mapDef);

    if (miniCanvas && mapData.width && mapData.height) {
      var aspect = mapData.width / mapData.height;
      var mw = 136;
      var mh = Math.round(mw / aspect);
      if (mh > 116) { mh = 116; mw = Math.round(mh * aspect); }
      miniCanvas.width = Math.max(72, mw);
      miniCanvas.height = Math.max(60, mh);
    }

    var save = config.save;
    var charDef = global.SPData.CHARS.find(function (c) { return c.id === config.charId; }) || global.SPData.CHARS[0];
    var sheetId = config.premium ? charDef.premiumId : charDef.id;
    global.SPSprites.preloadCharacter(sheetId);

    var fighters = [];
    var player = createFighter(charDef, sheetId, 0, true, mapData, save, false);
    fighters.push(player);

    var monsters = [];
    var mode = config.mode;
    var subMode = config.subMode || 'survival';
    var timeLeft = 180;
    var questChapter = null;

    if (mode === 'pvp') {
      var pool = global.SPData.CHARS.filter(function (c) { return c.id !== charDef.id; });
      if (subMode === 'duel') {
        player.lives = 3;
        var rivalDef = pool[Math.floor(Math.random() * pool.length)];
        var rival = createFighter(rivalDef, rivalDef.id, 1, false, mapData, null, false);
        rival.lives = 3;
        fighters.push(rival);
        global.SPSprites.preloadCharacter(rivalDef.id);
      } else {
        var count = 3;
        for (var i = 0; i < count; i++) {
          var aiDef = pool[(i * 3 + Math.floor(Math.random() * 3)) % pool.length];
          var team = (subMode === 'team') ? (i === 0 ? 0 : 1) : (i + 1);
          var isK = (subMode === 'king' && i === 0);
          var ai = createFighter(aiDef, aiDef.id, team, false, mapData, null, isK);
          fighters.push(ai);
          global.SPSprites.preloadCharacter(aiDef.id);
        }
      }
      global.SPAudio.playBGM(mapDef.bgm);
    } else if (mode === 'quest') {
      questChapter = global.SPData.QUEST_CHAPTERS.find(function (q) { return q.id === config.questId; }) || global.SPData.QUEST_CHAPTERS[0];
      timeLeft = 240;
      global.SPAudio.playBGM(questChapter.bgm);
    } else if (mode === 'skeleton') {
      timeLeft = 0;
      global.SPAudio.playBGM(mapDef.bgm);
    }

    // Pet companion
    var pet = null;
    if (save && save.equippedPet) {
      var pdef = global.SPData.PET_DEFS.find(function (p) { return p.id === save.equippedPet; });
      if (pdef) {
        pet = { def: pdef, x: player.x - 36, y: player.y + 12, dir: 0, animTime: 0, cdAtk: 1.5, healCd: 3.5 };
        global.SPSprites.loadSheet('images/game/char_npc/' + (pdef.sprite || pdef.id));
      }
    }

    state = {
      mode: mode,
      subMode: subMode,
      mapData: mapData,
      player: player,
      fighters: fighters,
      monsters: monsters,
      projectiles: [],
      effects: [],
      pickups: [],
      floats: [],
      pet: pet,
      timeLeft: timeLeft,
      elapsed: 0,
      questChapter: questChapter,
      waveIndex: 0,
      skelWave: 1,
      skelKills: 0,
      skelXp: 0,
      skelNextXp: 80,
      skelLevel: 1,
      skelSpawnCd: 1.2,
      rewardCode: 0,
      rewardSpirits: { water: 0, fire: 0, earth: 0, wind: 0 },
      camX: 0,
      camY: 0,
      finished: false,
      save: save
    };

    if (mode === 'quest') {
      spawnQuestWave(0);
    } else if (mode === 'skeleton') {
      spawnSkeletonWave(1);
    } else {
      showBanner('FIGHT!');
    }

    // Preload common FX
    global.SPSprites.loadSheet('images/game/npc/element/element_' + charDef.elem);
    global.SPSprites.loadSheet('images/game/card/magic' + Math.min(9, Math.max(1, (player.magicLv % 2 === 1 ? player.magicLv : player.magicLv - 1))) + '/' + player.magicElem);

    running = true;
    paused = false;
    lastTime = performance.now();
    updateHud();
    rafId = requestAnimationFrame(loop);
  }

  function showBanner(text) {
    var wrap = document.getElementById('sp-stage-banner');
    var inner = document.getElementById('sp-stage-banner-txt');
    if (!wrap || !inner) return;
    inner.textContent = text;
    inner.style.animation = 'none';
    inner.offsetHeight; // trigger reflow
    inner.style.animation = '';
    wrap.hidden = false;
    setTimeout(function () { if (wrap) wrap.hidden = true; }, 1350);
  }

  function spawnQuestWave(idx) {
    if (!state || !state.questChapter) return;
    state.waveIndex = idx;
    var wave = state.questChapter.waves[idx];
    if (!wave) return;
    var hasBoss = false;
    wave.forEach(function (grp) {
      for (var i = 0; i < grp.count; i++) {
        var m = createMonster(grp.type, state.mapData, Boolean(grp.isBoss), 1.0);
        state.monsters.push(m);
        global.SPSprites.loadSheet('images/game/char_npc/' + grp.type);
        if (grp.isBoss) hasBoss = true;
      }
    });
    if (hasBoss) {
      showBanner('⚠️ BOSS 降臨！');
      global.SPAudio.playBGM(state.questChapter.bossBgm);
    } else {
      showBanner('第 ' + (idx + 1) + ' 波進攻！');
    }
  }

  function spawnSkeletonWave(waveNum) {
    state.skelWave = waveNum;
    var scale = 1 + (waveNum - 1) * 0.22;
    var total = 4 + waveNum * 2;
    var pool = ['skeleton_soldier', 'skeleton_archer'];
    if (waveNum >= 2) pool.push('skeleton_gold_soldier');
    if (waveNum >= 3) pool.push('gargoyle');

    for (var i = 0; i < total; i++) {
      var t = pool[i % pool.length];
      state.monsters.push(createMonster(t, state.mapData, false, scale));
      global.SPSprites.loadSheet('images/game/char_npc/' + t);
    }
    if (waveNum % 3 === 0) {
      var bossType = waveNum % 6 === 0 ? 'red_dragon' : 'stone_golem';
      state.monsters.push(createMonster(bossType, state.mapData, true, scale));
      global.SPSprites.loadSheet('images/game/char_npc/' + bossType);
      showBanner('💀 第 ' + waveNum + ' 波 · BOSS 出現！');
    } else {
      showBanner('💀 骷髏生存 · 第 ' + waveNum + ' 波');
    }
  }

  function triggerPlayerAction(act) {
    if (!state || !running || paused) return;
    var p = state.player;
    if (!p || p.dead) return;
    doFighterAction(p, act);
  }

  function triggerQuickSkill(qKey) {
    if (!state || !running || paused) return;
    var p = state.player;
    if (!p || p.dead) return;
    if (qKey === 'q') {
      if (quickCds.q > 0) return;
      quickCds.q = 1.6;
      doFighterAction(p, 'jump');
    } else if (qKey === 'w') {
      if (quickCds.w > 0) return;
      if (p.bp < 25) {
        addFloat(p.x, p.y - 46, 'BP 不足', '#facc15');
        return;
      }
      p.bp -= 25;
      p.burstTimer = 4.0;
      quickCds.w = 14.0;
      addFloat(p.x, p.y - 54, '⚡ 精靈爆發!', '#38bdf8');
      global.SPAudio.playSFX('audio/sounds/global/card_use.wav', 0.85);
    } else if (qKey === 'e') {
      if (quickCds.e > 0) return;
      quickCds.e = 18.0;
      p.hp = Math.min(p.maxHp, p.hp + 160);
      p.mp = Math.min(p.maxMp, p.mp + 30);
      addFloat(p.x, p.y - 54, '+160 HP / +30 MP', '#4ade80');
      global.SPAudio.playSFX('audio/sounds/game/char/heal.wav', 0.85);
    }
  }

  function doFighterAction(f, act) {
    if (f.dead || f.anim === 'hit' || f.anim === 'down') return;
    var sfxBase = 'audio/sounds/game/char/' + f.charDef.sfxDir + '/';

    if (act === 'jump') {
      if (f.z <= 1) {
        f.vz = 320;
        f.anim = 'jump';
        f.animTime = 0;
        var jumpFile = f.charDef.sfxDir === 'cara' ? 'boost.wav' : 'slide.wav';
        global.SPAudio.playSFX(sfxBase + jumpFile, 0.7);
      }
      return;
    }

    if (act === 'melee' && f.cdMelee <= 0) {
      f.anim = 'melee';
      f.animTime = 0;
      f.meleeDidHit = false;
      f.cdMelee = 0.42 * f.buffs.cdMul;
      f.guarding = false;
      global.SPAudio.playSFX(sfxBase + 'weapon1.wav');
      return;
    }

    if (act === 'ranged' && f.cdRanged <= 0) {
      f.anim = 'ranged';
      f.animTime = 0;
      f.rangedDidFire = false;
      f.cdRanged = 0.56 * f.buffs.cdMul;
      f.guarding = false;
      global.SPAudio.playSFX(sfxBase + 'weapon3.wav');
      return;
    }

    if (act === 'magic' && f.cdMagic <= 0) {
      var cost = Math.round(30 * f.buffs.mpCostMul);
      if (f.mp < cost) {
        if (f.isPlayer) {
          addFloat(f.x, f.y - 50, 'MP 不足', '#60a5fa');
          global.SPAudio.playSFX(sfxBase + 'magic_fail.wav', 0.7);
        }
        return;
      }
      f.mp -= cost;
      f.anim = 'magic';
      f.animTime = 0;
      f.magicDidCast = false;
      f.cdMagic = 2.1 * f.buffs.magCdMul;
      f.guarding = false;
      global.SPAudio.playSFX(sfxBase + 'magic_success.wav');
    }
  }

  function spawnProjectile(owner, angle, speed, dmg, sheetPath, explosionPath, elem, isMagic, magicLv) {
    if (!Number.isFinite(angle) || !Number.isFinite(speed)) return;
    state.projectiles.push({
      owner: owner,
      team: owner.team,
      x: owner.x + Math.cos(angle) * 26,
      y: owner.y + Math.sin(angle) * 26,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle: angle,
      radius: isMagic ? 34 : 16,
      dmg: dmg,
      elem: elem || owner.elem,
      sheetPath: sheetPath,
      explosionPath: explosionPath,
      isMagic: Boolean(isMagic),
      magicLv: magicLv || 1,
      life: isMagic ? 1.15 : 1.35,
      age: 0,
      hitSet: new Set()
    });
  }

  function addFloat(x, y, text, color) {
    state.floats.push({ x: x, y: y, text: text, color: color || '#fff', age: 0, life: 0.75 });
  }

  function addEffect(sheetPath, x, y, scale, duration) {
    state.effects.push({ sheetPath: sheetPath, x: x, y: y, scale: scale || 1, age: 0, life: duration || 0.45 });
  }

  function applyDamage(attacker, target, rawDmg, elem, knockX, knockY) {
    if (!target || target.dead || target.invuln > 0) return;
    if (attacker && attacker.team === target.team && attacker !== target) return;

    var adv = global.SPData.getElementAdvantage(elem, target.elem);
    var extraCrit = (attacker && attacker.burstTimer > 0) ? 0.35 : 0;
    var isCrit = attacker && attacker.buffs && Math.random() < (attacker.buffs.critChance + extraCrit);
    var dmg = rawDmg * adv * (isCrit ? 1.6 : 1.0);
    var defFactor = Math.max(0.3, 1 - ((target.def || 0) / 140));
    dmg *= defFactor;

    if (target.buffs && target.buffs.dmgReduce) {
      dmg *= (1 - target.buffs.dmgReduce);
    }

    if (target.guarding && target.bp > 8) {
      dmg *= 0.28;
      target.bp = Math.max(0, target.bp - 14);
      global.SPAudio.playSFX('audio/sounds/game/defense/defense.wav', 0.8);
      if (target.reflectDmg && attacker && !attacker.dead) {
        var ref = Math.max(5, Math.round(dmg * target.reflectDmg));
        attacker.hp = Math.max(1, attacker.hp - ref);
        addFloat(attacker.x, attacker.y - 48, '反傷 -' + ref, '#facc15');
      }
    }

    var finalDmg = Math.max(3, Math.round(dmg));
    target.hp -= finalDmg;
    target.hitFlash = 0.14;

    if (Number.isFinite(knockX) && Number.isFinite(knockY) && !target.isBoss) {
      var res = global.SPMaps.resolveMove(state.mapData, target.x, target.y, knockX, knockY, target.radius, false);
      target.x = res.x;
      target.y = res.y;
    }

    if (attacker && attacker.buffs && attacker.buffs.lifeSteal > 0 && attacker.hp > 0) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + attacker.buffs.lifeSteal);
    }

    var color = isCrit ? '#fde047' : (adv > 1.1 ? '#fb7185' : '#ffffff');
    addFloat(target.x + (Math.random() * 16 - 8), target.y - 44, (isCrit ? '暴擊 ' : '') + '-' + finalDmg, color);

    if (target.hp <= 0) {
      handleDeath(target, attacker);
    } else if (target.kind === 'fighter' && !target.guarding && target.anim !== 'melee' && target.anim !== 'magic') {
      target.anim = 'hit';
      target.animTime = 0;
    }
  }

  function handleDeath(victim, killer) {
    victim.hp = 0;
    victim.dead = true;
    if (victim.kind === 'fighter') {
      victim.deaths++;
      victim.anim = 'down';
      victim.animTime = 0;
      victim.respawnTimer = 2.6;
      if (killer && killer.kind === 'fighter' && killer !== victim) {
        killer.kills++;
        if (killer.isPlayer) {
          state.rewardCode += 180;
          addFloat(killer.x, killer.y - 68, '+180 丁當', '#facc15');
        }
      }
      if (victim.isKing && killer && killer.kind === 'fighter') {
        victim.isKing = false;
        killer.isKing = true;
        showBanner('👑 ' + killer.name + ' 奪得王冠！');
        global.SPAudio.playSFX('audio/sounds/game/mode/kingsurvival_king_change.wav');
      }
      global.SPAudio.playSFX('audio/sounds/game/char/' + victim.charDef.sfxDir + '/clear.wav', 0.8);
      checkMatchWin();
    } else if (victim.kind === 'monster') {
      global.SPAudio.playSFX(victim.def.sfx + '/clear.wav', 0.75);
      addEffect('images/game/char_npc/npc_explosion', victim.x, victim.y, victim.isBoss ? 1.5 : 1.0, 0.45);
      state.rewardCode += victim.def.rewardCode;
      dropPickup(victim.x, victim.y, victim.elem, victim.def.rewardCode, victim.def.exp);
      if (state.mode === 'skeleton') {
        state.skelKills++;
        gainSkeletonXp(victim.def.exp);
      }
    }
  }

  function dropPickup(x, y, elem, codeAmt, xpAmt) {
    if (Math.random() < 0.65) {
      state.pickups.push({ kind: 'spirit', elem: elem || 'water', x: x + (Math.random() * 24 - 12), y: y + (Math.random() * 24 - 12), age: 0, val: 1 });
    }
    if (Math.random() < 0.75) {
      state.pickups.push({ kind: 'code', x: x + (Math.random() * 24 - 12), y: y + (Math.random() * 24 - 12), age: 0, val: Math.round(codeAmt * 0.4) });
    }
    if (Math.random() < 0.22) {
      state.pickups.push({ kind: 'heal', x: x, y: y, age: 0, val: 180 });
    }
  }

  function gainSkeletonXp(xp) {
    state.skelXp += xp;
    if (state.skelXp >= state.skelNextXp && !state.finished) {
      state.skelXp -= state.skelNextXp;
      state.skelLevel++;
      state.skelNextXp = Math.round(state.skelNextXp * 1.32);
      // Offer 3 random upgrade cards
      var pool = global.SPData.SURVIVAL_UPGRADES.slice();
      for (var i = pool.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      setPaused(true);
      if (callbacks.onSkeletonUpgrade) {
        callbacks.onSkeletonUpgrade(state.skelLevel, pool.slice(0, 3), function (chosen) {
          chosen.apply(state.player.buffs);
          state.player.maxHp = calcEffectiveStats(state.player.charDef, state.save, true).maxHp + state.player.buffs.maxHpBonus;
          state.player.hp = Math.min(state.player.maxHp, state.player.hp + (state.player.buffs.healNow || 0));
          state.player.buffs.healNow = 0;
          setPaused(false);
          showBanner('✨ LV.' + state.skelLevel + ' ' + chosen.name);
        });
      }
    }
  }

  function checkMatchWin() {
    if (!state || state.finished) return;
    if (state.mode !== 'pvp') return;
    var p = state.player;
    if (state.subMode === 'duel') {
      var rival = state.fighters[1];
      if (p.deaths >= p.lives) endMatch(false, '決鬥敗北');
      else if (rival && rival.deaths >= rival.lives) endMatch(true, '決鬥獲勝！');
    } else if (state.subMode === 'survival' || state.subMode === 'team') {
      var targetKills = state.subMode === 'team' ? 10 : 8;
      var team0 = state.fighters.filter(function (f) { return f.team === 0; }).reduce(function (s, f) { return s + f.kills; }, 0);
      var maxEnemy = 0;
      state.fighters.filter(function (f) { return f.team !== 0; }).forEach(function (f) { maxEnemy = Math.max(maxEnemy, f.kills); });
      if (state.subMode === 'team') {
        var team1 = state.fighters.filter(function (f) { return f.team !== 0; }).reduce(function (s, f) { return s + f.kills; }, 0);
        if (team0 >= targetKills) endMatch(true, '團隊勝利！');
        else if (team1 >= targetKills) endMatch(false, '敵隊勝出');
      } else {
        if (p.kills >= targetKills) endMatch(true, '生存混戰冠軍！');
        else if (maxEnemy >= targetKills) endMatch(false, '對手率先達成 ' + targetKills + ' 擊殺');
      }
    } else if (state.subMode === 'king') {
      var topEnemy = 0;
      state.fighters.forEach(function (f) { if (!f.isPlayer) topEnemy = Math.max(topEnemy, f.crownScore); });
      if (p.crownScore >= 40) endMatch(true, '👑 成為真正的生存之王！');
      else if (topEnemy >= 40) endMatch(false, '對手奪得生存之王');
    }
  }

  function endMatch(win, reason) {
    if (!state || state.finished) return;
    state.finished = true;
    running = false;
    if (rafId) cancelAnimationFrame(rafId);

    global.SPAudio.playSFX(win ? 'audio/sounds/game/win.wav' : 'audio/sounds/game/lose.wav');
    var bonus = win ? 500 : 180;
    if (state.mode === 'skeleton') bonus = state.skelWave * 160;
    state.rewardCode += bonus;

    if (callbacks.onMatchEnd) {
      callbacks.onMatchEnd({
        win: win,
        reason: reason,
        mode: state.mode,
        kills: state.player.kills,
        skelWave: state.skelWave,
        skelKills: state.skelKills,
        rewardCode: state.rewardCode,
        rewardSpirits: state.rewardSpirits
      });
    }
  }

  function loop(now) {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    if (paused) {
      lastTime = now;
      return;
    }

    var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    tickCount++;

    updateWorld(dt);
    renderWorld();
    if (tickCount % 3 === 0) updateHud();
  }

  function updateWorld(dt) {
    state.elapsed += dt;
    if (quickCds.q > 0) quickCds.q = Math.max(0, quickCds.q - dt);
    if (quickCds.w > 0) quickCds.w = Math.max(0, quickCds.w - dt);
    if (quickCds.e > 0) quickCds.e = Math.max(0, quickCds.e - dt);

    // Timer
    if (state.mode === 'pvp' || state.mode === 'quest') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.timeLeft <= 0) {
        if (state.mode === 'quest') {
          endMatch(false, '副本時間結束');
        } else {
          var pScore = state.subMode === 'king' ? state.player.crownScore : state.player.kills;
          var bestOther = 0;
          state.fighters.forEach(function (f) {
            if (!f.isPlayer) bestOther = Math.max(bestOther, state.subMode === 'king' ? f.crownScore : f.kills);
          });
          endMatch(pScore >= bestOther, pScore >= bestOther ? '時間到！領先獲勝' : '時間到！惜敗');
        }
        return;
      }
    }

    // Alternating entity order every frame (GAME-27)
    var fList = state.fighters.slice();
    if (tickCount % 2 === 1) fList.reverse();

    for (var i = 0; i < fList.length; i++) {
      updateFighter(fList[i], dt);
    }

    // Update monsters
    for (var mi = state.monsters.length - 1; mi >= 0; mi--) {
      var m = state.monsters[mi];
      if (m.dead) {
        state.monsters.splice(mi, 1);
        continue;
      }
      updateMonster(m, dt);
    }

    // Wave progression
    if (state.mode === 'quest' && state.monsters.length === 0) {
      if (state.waveIndex + 1 < state.questChapter.waves.length) {
        spawnQuestWave(state.waveIndex + 1);
      } else {
        endMatch(true, '恭喜通關《' + state.questChapter.name + '》！');
        return;
      }
    } else if (state.mode === 'skeleton') {
      if (state.monsters.length === 0) {
        state.skelSpawnCd -= dt;
        if (state.skelSpawnCd <= 0) {
          state.skelSpawnCd = 1.1;
          spawnSkeletonWave(state.skelWave + 1);
        }
      }
      if (state.player.dead) {
        endMatch(state.skelWave >= 3, '生存至第 ' + state.skelWave + ' 波（擊殺 ' + state.skelKills + ' 隻）');
        return;
      }
    }

    // Update Pet
    if (state.pet && !state.player.dead) {
      updatePet(state.pet, dt);
    }

    // Update Projectiles
    for (var pi = state.projectiles.length - 1; pi >= 0; pi--) {
      var pr = state.projectiles[pi];
      pr.age += dt;
      if (pr.age >= pr.life) {
        state.projectiles.splice(pi, 1);
        continue;
      }
      var mres = global.SPMaps.resolveMove(state.mapData, pr.x, pr.y, pr.vx * dt, pr.vy * dt, 8, pr.isMagic);
      pr.x = mres.x;
      pr.y = mres.y;
      if (mres.hitWall) {
        if (pr.explosionPath) addEffect(pr.explosionPath, pr.x, pr.y, 0.9, 0.35);
        state.projectiles.splice(pi, 1);
        continue;
      }

      var targets = state.fighters.concat(state.monsters);
      var removed = false;
      for (var ti = 0; ti < targets.length; ti++) {
        var tg = targets[ti];
        if (!tg || tg.dead || tg.team === pr.team || pr.hitSet.has(tg.uid)) continue;
        if (tg.z > 40 && !pr.isMagic) continue;
        if (Math.hypot(tg.x - pr.x, tg.y - pr.y) <= tg.radius + pr.radius) {
          pr.hitSet.add(tg.uid);
          applyDamage(pr.owner, tg, pr.dmg, pr.elem, pr.vx * 0.04, pr.vy * 0.04);
          if (pr.explosionPath) {
            addEffect(pr.explosionPath, pr.x, pr.y, pr.isMagic ? 1.25 : 0.95, 0.42);
            global.SPAudio.playSFX('audio/sounds/game/char/' + (pr.owner.charDef ? pr.owner.charDef.sfxDir : 'prince') + '/explosion1.wav', 0.65);
          }
          if (!pr.isMagic) {
            state.projectiles.splice(pi, 1);
            removed = true;
            break;
          }
        }
      }
      if (removed) continue;
    }

    // Update Pickups
    for (var ki = state.pickups.length - 1; ki >= 0; ki--) {
      var pk = state.pickups[ki];
      pk.age += dt;
      if (pk.age > 18) { state.pickups.splice(ki, 1); continue; }
      var dist = Math.hypot(state.player.x - pk.x, state.player.y - pk.y);
      if (dist < 42 && !state.player.dead) {
        collectPickup(pk);
        state.pickups.splice(ki, 1);
      }
    }

    // Effects & Floats
    for (var ei = state.effects.length - 1; ei >= 0; ei--) {
      state.effects[ei].age += dt;
      if (state.effects[ei].age >= state.effects[ei].life) state.effects.splice(ei, 1);
    }
    for (var fi = state.floats.length - 1; fi >= 0; fi--) {
      state.floats[fi].age += dt;
      state.floats[fi].y -= 28 * dt;
      if (state.floats[fi].age >= state.floats[fi].life) state.floats.splice(fi, 1);
    }

    // Camera follow player smoothly
    var viewW = (canvas.width / dpr) || 800;
    var viewH = (canvas.height / dpr) || 500;
    var targetCamX = Math.max(0, Math.min(Math.max(0, state.mapData.width - viewW), state.player.x - viewW * 0.5));
    var targetCamY = Math.max(0, Math.min(Math.max(0, state.mapData.height - viewH), state.player.y - viewH * 0.5));
    if (Number.isFinite(targetCamX) && Number.isFinite(targetCamY)) {
      state.camX += (targetCamX - state.camX) * Math.min(1, dt * 10);
      state.camY += (targetCamY - state.camY) * Math.min(1, dt * 10);
    }
  }

  function collectPickup(pk) {
    if (pk.kind === 'spirit') {
      state.rewardSpirits[pk.elem] = (state.rewardSpirits[pk.elem] || 0) + 1;
      addFloat(state.player.x, state.player.y - 54, '+1 ' + global.SPData.ELEM_META[pk.elem].name + '精靈', '#38bdf8');
      global.SPAudio.playSFX('audio/sounds/game/field/field_item.wav', 0.8);
    } else if (pk.kind === 'code') {
      state.rewardCode += pk.val;
      addFloat(state.player.x, state.player.y - 54, '+' + pk.val + ' 丁當', '#facc15');
      global.SPAudio.playSFX('audio/sounds/game/field/field_money.wav', 0.8);
    } else if (pk.kind === 'heal') {
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + pk.val);
      addFloat(state.player.x, state.player.y - 54, '+' + pk.val + ' HP', '#4ade80');
      global.SPAudio.playSFX('audio/sounds/game/char/heal.wav', 0.8);
    }
  }

  function updateFighter(f, dt) {
    if (f.dead) {
      if (state.mode === 'pvp' && (state.subMode !== 'duel' || f.deaths < f.lives)) {
        f.respawnTimer -= dt;
        if (f.respawnTimer <= 0) {
          var sp = global.SPMaps.findSafeSpawn(state.mapData, state.mapData.width * (0.2 + Math.random() * 0.6), state.mapData.height * (0.2 + Math.random() * 0.6), 22);
          f.x = sp.x; f.y = sp.y;
          f.hp = f.maxHp; f.mp = f.maxMp; f.bp = f.maxBp;
          f.dead = false; f.invuln = 1.6; f.anim = 'idle'; f.animTime = 0;
        }
      }
      return;
    }

    f.animTime += dt;
    if (f.cdMelee > 0) f.cdMelee -= dt;
    if (f.cdRanged > 0) f.cdRanged -= dt;
    if (f.cdMagic > 0) f.cdMagic -= dt;
    if (f.hitFlash > 0) f.hitFlash -= dt;
    if (f.invuln > 0) f.invuln -= dt;
    if (f.burstTimer > 0) f.burstTimer = Math.max(0, f.burstTimer - dt);

    if (f.hpRegenSec > 0 && f.hp < f.maxHp) {
      f.hp = Math.min(f.maxHp, f.hp + f.hpRegenSec * dt);
    }
    f.mp = Math.min(f.maxMp, f.mp + 7.5 * f.buffs.mpRegenMul * dt);
    if (!f.guarding) f.bp = Math.min(f.maxBp, f.bp + 9 * dt);
    if (f.isKing && state.mode === 'pvp' && state.subMode === 'king') {
      f.crownScore += dt * 1.4;
      checkMatchWin();
    }

    // Jump Z physics
    if (f.z > 0 || f.vz !== 0) {
      f.z += f.vz * dt;
      f.vz -= 920 * dt;
      if (f.z <= 0) { f.z = 0; f.vz = 0; }
    }

    // Movement & Hold inputs
    var mx = 0, my = 0;
    var sprinting = false;
    var busyAttack = (f.anim === 'melee' || f.anim === 'ranged' || f.anim === 'magic');

    if (f.isPlayer) {
      if (keysDown.has('ArrowLeft') || (controlScheme === 'wasd' && keysDown.has('KeyA'))) mx -= 1;
      if (keysDown.has('ArrowRight') || (controlScheme === 'wasd' && keysDown.has('KeyD'))) mx += 1;
      if (keysDown.has('ArrowUp') || (controlScheme === 'wasd' && keysDown.has('KeyW'))) my -= 1;
      if (keysDown.has('ArrowDown') || (controlScheme === 'wasd' && keysDown.has('KeyS'))) my += 1;
      var joyMag = Math.hypot(touchState.joyX, touchState.joyY);
      if (joyMag > 0.05) {
        mx = touchState.joyX;
        my = touchState.joyY;
      }

      f.guarding = keysDown.has('Space') || (controlScheme === 'original' && keysDown.has('KeyV')) || touchState.acts.has('guard');

      // Hold-to-attack / hold-to-ranged repeat
      var meleeHeld = (controlScheme === 'wasd' ? keysDown.has('KeyJ') : (keysDown.has('KeyS') || keysDown.has('KeyZ'))) || touchState.acts.has('melee');
      var rangedHeld = (controlScheme === 'wasd' ? keysDown.has('KeyK') : (keysDown.has('KeyD') || keysDown.has('KeyX'))) || touchState.acts.has('ranged');
      if (!f.guarding && !busyAttack) {
        if (meleeHeld && f.cdMelee <= 0) {
          doFighterAction(f, 'melee');
          busyAttack = true;
        } else if (rangedHeld && f.cdRanged <= 0) {
          doFighterAction(f, 'ranged');
          busyAttack = true;
        }
      }

      var runKeyHeld = controlScheme === 'wasd' ? (keysDown.has('ShiftLeft') || keysDown.has('ShiftRight')) : keysDown.has('KeyA');
      var moveMag = Math.hypot(mx, my);
      if ((runKeyHeld || joyMag > 0.78) && moveMag > 0.1 && f.bp > 4 && !f.guarding && !busyAttack) {
        sprinting = true;
        f.bp = Math.max(0, f.bp - 16 * dt);
      }
    } else {
      var aiMove = computeAiInput(f, dt);
      mx = aiMove.mx;
      my = aiMove.my;
    }

    var mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; }

    var fric = (state.mapData.def && state.mapData.def.friction) || 1.0;

    if (f.guarding && !busyAttack) {
      f.anim = 'guard';
      mx *= 0.35; my *= 0.35;
    } else if (busyAttack) {
      mx *= 0.22; my *= 0.22;
    }

    var burstMul = f.burstTimer > 0 ? 1.35 : 1.0;
    var runMul = sprinting ? 1.42 : 1.0;
    var targetVx = mx * f.spd * f.buffs.spdMul * burstMul * runMul;
    var targetVy = my * f.spd * f.buffs.spdMul * burstMul * runMul;
    var accel = Math.min(1, dt * 14 * fric);
    f.vx += (targetVx - f.vx) * accel;
    f.vy += (targetVy - f.vy) * accel;

    if (!busyAttack && !f.guarding && mag > 0.1) {
      var d8 = vecToDir8(mx, my);
      if (d8 !== null) f.dir = d8;
    }

    var res = global.SPMaps.resolveMove(state.mapData, f.x, f.y, f.vx * dt, f.vy * dt, f.radius, f.z > 24);
    f.x = res.x;
    f.y = res.y;

    // Hazard tile (type 2 water/pit) when not jumping
    if (res.inHazard && f.z <= 5 && f.invuln <= 0) {
      f.invuln = 0.7;
      applyDamage(null, f, 45, state.mapData.def.elem, 0, 0);
    }

    // Handle active animation frames & triggers
    if (f.anim === 'melee') {
      var mDur = 6 / 18;
      if (!f.meleeDidHit && f.animTime >= 2 / 18) {
        f.meleeDidHit = true;
        performMeleeHit(f);
      }
      if (f.animTime >= mDur) { f.anim = 'idle'; f.animTime = 0; }
    } else if (f.anim === 'ranged') {
      var rDur = 4 / 14;
      if (!f.rangedDidFire && f.animTime >= 1 / 14) {
        f.rangedDidFire = true;
        performRangedFire(f);
      }
      if (f.animTime >= rDur) { f.anim = 'idle'; f.animTime = 0; }
    } else if (f.anim === 'magic') {
      if (!f.magicDidCast && f.animTime >= 0.1) {
        f.magicDidCast = true;
        performMagicCast(f);
      }
      if (f.animTime >= 0.35) { f.anim = 'idle'; f.animTime = 0; }
    } else if (f.anim === 'hit') {
      if (f.animTime >= 0.2) { f.anim = 'idle'; f.animTime = 0; }
    } else if (!f.guarding) {
      if (f.z > 2) f.anim = 'jump';
      else if (sprinting || Math.hypot(f.vx, f.vy) > 175) f.anim = 'run';
      else if (Math.hypot(f.vx, f.vy) > 20) f.anim = 'walk';
      else f.anim = 'idle';
    }
  }

  function performMeleeHit(f) {
    var dv = global.SPData.DIR_VECTORS[f.dir];
    var hitX = f.x + dv[0] * 54;
    var hitY = f.y + dv[1] * 54;
    var reach = 64;
    var dmg = f.atk * f.buffs.atkMul * (f.isKing ? 1.35 : 1.0);
    var targets = state.fighters.concat(state.monsters);
    for (var i = 0; i < targets.length; i++) {
      var tg = targets[i];
      if (!tg || tg.dead || tg.team === f.team) continue;
      if (tg.z > 42) continue;
      if (Math.hypot(tg.x - hitX, tg.y - hitY) <= reach + tg.radius) {
        applyDamage(f, tg, dmg, f.elem, dv[0] * 24, dv[1] * 24);
      }
    }
  }

  function performRangedFire(f) {
    var dv = global.SPData.DIR_VECTORS[f.dir];
    var baseAng = Math.atan2(dv[1], dv[0]);
    var sheet = 'images/game/weapon/char' + f.sheetId + '_weapon2';
    var exp = 'images/game/weapon/char' + f.sheetId + '_explosion1';
    var dmg = f.rng * f.buffs.atkMul;
    var extra = f.buffs.extraShots || 0;
    var count = 1 + extra * 2;
    var spread = 0.16;
    for (var k = 0; k < count; k++) {
      var off = (k - (count - 1) * 0.5) * spread;
      spawnProjectile(f, baseAng + off, 540, dmg, sheet, exp, f.elem, false, 1);
    }
  }

  function performMagicCast(f) {
    var dv = global.SPData.DIR_VECTORS[f.dir];
    var ang = Math.atan2(dv[1], dv[0]);
    var lv = f.magicLv % 2 === 1 ? f.magicLv : Math.max(1, f.magicLv - 1);
    var el = f.magicElem || f.elem;
    var sheet = 'images/game/card/magic' + lv + '/' + el;
    var colSheet = 'images/game/card/magic1/' + el + 'collision';
    var dmg = (f.rng * 1.65 + lv * 14) * f.buffs.magMul;
    spawnProjectile(f, ang, 400, dmg, sheet, colSheet, el, true, lv);
    global.SPAudio.playSFX('audio/sounds/game/card/magic/' + el + '/level' + Math.min(6, lv) + '.wav');
  }

  function computeAiInput(f, dt) {
    var enemies = state.fighters.concat(state.monsters).filter(function (e) {
      return e && !e.dead && e.team !== f.team;
    });
    if (!enemies.length) return { mx: 0, my: 0 };

    var nearest = enemies[0];
    var bestD = Math.hypot(nearest.x - f.x, nearest.y - f.y);
    for (var i = 1; i < enemies.length; i++) {
      var d = Math.hypot(enemies[i].x - f.x, enemies[i].y - f.y);
      if (d < bestD) { bestD = d; nearest = enemies[i]; }
    }

    var dx = nearest.x - f.x;
    var dy = nearest.y - f.y;
    var dirToEnemy = vecToDir8(dx, dy);

    // Cooldown-gated AI actions + turn before firing (GAME-26, GAME-28)
    f.aiThinkTimer -= dt;
    if (f.aiThinkTimer <= 0) {
      f.aiThinkTimer = 0.25 + Math.random() * 0.25;
      if (dirToEnemy !== null) f.dir = dirToEnemy;

      if (bestD < 82 && f.cdMelee <= 0 && Math.random() < 0.72) {
        doFighterAction(f, 'melee');
      } else if (bestD >= 90 && bestD < 380 && f.cdMagic <= 0 && f.mp >= 35 && Math.random() < 0.25) {
        doFighterAction(f, 'magic');
      } else if (bestD >= 85 && bestD < 420 && f.cdRanged <= 0 && Math.random() < 0.55) {
        doFighterAction(f, 'ranged');
      }
    }

    var preferDist = f.charDef.rng > f.charDef.atk ? 190 : 54;
    if (bestD > preferDist + 20) return { mx: dx / bestD, my: dy / bestD };
    if (bestD < preferDist - 25) return { mx: -dx / bestD, my: -dy / bestD };
    // Strafe
    return { mx: -dy / Math.max(1, bestD) * 0.6, my: dx / Math.max(1, bestD) * 0.6 };
  }

  function updateMonster(m, dt) {
    m.animTime += dt;
    if (m.hitFlash > 0) m.hitFlash -= dt;
    if (m.cdAtk > 0) m.cdAtk -= dt;

    var target = state.player;
    if (target.dead) return;
    var dx = target.x - m.x;
    var dy = target.y - m.y;
    var dist = Math.hypot(dx, dy);
    var d8 = vecToDir8(dx, dy);
    if (d8 !== null) m.dir = d8;

    // Red Dragon 5-second airborne fire-blast flight (authentic behavior)
    if (m.def.isDragon) {
      m.dragonAirTimer -= dt;
      if (!m.dragonFlying && m.dragonAirTimer <= 0) {
        m.dragonFlying = true;
        m.dragonAirTimer = 5.0; // stays airborne 5 seconds!
        m.dragonBlastTimer = 0.7;
        global.SPAudio.playSFX(m.def.sfx + '/up.wav');
      } else if (m.dragonFlying) {
        m.z = Math.min(85, m.z + 180 * dt);
        m.dragonBlastTimer -= dt;
        if (m.dragonBlastTimer <= 0) {
          m.dragonBlastTimer = 1.05;
          var ang = Math.atan2(dy, dx);
          spawnProjectile(m, ang, 380, m.atk * 0.9, 'images/game/card/magic3/fire', 'images/game/char_npc/npc_explosion', 'fire', true, 3);
          global.SPAudio.playSFX('audio/sounds/game/map/ancient_dragon_fire.wav', 0.65);
        }
        if (m.dragonAirTimer <= 0) {
          m.dragonFlying = false;
          m.dragonAirTimer = 9.0;
          global.SPAudio.playSFX(m.def.sfx + '/down.wav');
        }
      } else if (m.z > 0) {
        m.z = Math.max(0, m.z - 220 * dt);
      }
    }

    if (dist > m.def.range * 0.85) {
      m.anim = 'move';
      var mx = (dx / Math.max(1, dist)) * m.spd * dt;
      var my = (dy / Math.max(1, dist)) * m.spd * dt;
      var res = global.SPMaps.resolveMove(state.mapData, m.x, m.y, mx, my, m.radius, m.dragonFlying || m.typeKey === 'gargoyle');
      m.x = res.x; m.y = res.y;
    } else if (m.cdAtk <= 0) {
      m.anim = 'attack';
      m.cdAtk = m.isBoss ? 1.25 : 1.45;
      if (m.def.ranged) {
        var angR = Math.atan2(dy, dx);
        spawnProjectile(m, angR, 340, m.atk, 'images/game/card/magic1/' + m.elem, 'images/game/char_npc/npc_explosion', m.elem, false, 1);
        if (m.def.atkSfx) global.SPAudio.playSFX(m.def.sfx + '/' + m.def.atkSfx, 0.65);
      } else if (dist <= m.def.range + target.radius + 10) {
        applyDamage(m, target, m.atk, m.elem, (dx / Math.max(1, dist)) * 18, (dy / Math.max(1, dist)) * 18);
        if (m.def.atkSfx) global.SPAudio.playSFX(m.def.sfx + '/' + m.def.atkSfx, 0.65);
      }
    }
  }

  function updatePet(pet, dt) {
    pet.animTime += dt;
    var p = state.player;
    var tx = p.x - global.SPData.DIR_VECTORS[p.dir][0] * 42;
    var ty = p.y - global.SPData.DIR_VECTORS[p.dir][1] * 42;
    pet.x += (tx - pet.x) * Math.min(1, dt * 6);
    pet.y += (ty - pet.y) * Math.min(1, dt * 6);
    pet.dir = p.dir;

    if (pet.def.id === 'pet_pig' || pet.def.id === 'pet_slime_blue') {
      // Auto-loot nearby spirits & code!
      for (var i = state.pickups.length - 1; i >= 0; i--) {
        var pk = state.pickups[i];
        var dx = pet.x - pk.x, dy = pet.y - pk.y;
        var d = Math.hypot(dx, dy);
        if (d < 260) {
          pk.x += (dx / Math.max(1, d)) * 290 * dt;
          pk.y += (dy / Math.max(1, d)) * 290 * dt;
          if (d < 26) {
            collectPickup(pk);
            state.pickups.splice(i, 1);
          }
        }
      }
      if (pet.def.id === 'pet_slime_blue') {
        pet.healCd = (pet.healCd || 0) - dt;
        if (pet.healCd <= 0) {
          pet.healCd = 3.5;
          if (p.hp < p.maxHp || p.mp < p.maxMp) {
            p.hp = Math.min(p.maxHp, p.hp + 35);
            p.mp = Math.min(p.maxMp, p.mp + 8);
            addFloat(p.x, p.y - 46, '+35 HP', '#38bdf8');
          }
        }
      }
    } else if (pet.def.id === 'pet_fire_dragon') {
      pet.cdAtk -= dt;
      if (pet.cdAtk <= 0) {
        var enemies = state.fighters.concat(state.monsters).filter(function (e) { return e && !e.dead && e.team !== p.team; });
        if (enemies.length) {
          var nearest = enemies[0];
          var bd = Math.hypot(nearest.x - pet.x, nearest.y - pet.y);
          for (var k = 1; k < enemies.length; k++) {
            var dk = Math.hypot(enemies[k].x - pet.x, enemies[k].y - pet.y);
            if (dk < bd) { bd = dk; nearest = enemies[k]; }
          }
          if (bd < 340) {
            pet.cdAtk = 2.6;
            var ang = Math.atan2(nearest.y - pet.y, nearest.x - pet.x);
            spawnProjectile(p, ang, 420, Math.round(p.rng * 0.65), 'images/game/card/magic1/fire', 'images/game/card/magic1/firecollision', 'fire', false, 1);
          }
        }
      }
    }
  }

  function renderWorld() {
    if (!ctx || !state) return;
    var viewW = canvas.width / dpr;
    var viewH = canvas.height / dpr;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, viewW, viewH);

    global.SPMaps.drawArena(ctx, state.mapData, state.camX, state.camY, viewW, viewH, state.elapsed);

    ctx.save();
    ctx.translate(-state.camX, -state.camY);

    // Draw Pickups
    for (var k = 0; k < state.pickups.length; k++) {
      var pk = state.pickups[k];
      var bob = Math.sin(pk.age * 5) * 3;
      if (pk.kind === 'spirit') {
        var es = getSheetSync('images/game/npc/element/element_' + pk.elem);
        if (es && es.frames.length) {
          var efr = Math.floor(pk.age * 8) % es.frames.length;
          global.SPSprites.drawFrame(ctx, es, efr, pk.x, pk.y + bob);
        } else {
          ctx.fillStyle = global.SPData.ELEM_META[pk.elem].color;
          ctx.beginPath(); ctx.arc(pk.x, pk.y + bob, 9, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
        }
      } else if (pk.kind === 'code') {
        ctx.fillStyle = '#facc15';
        ctx.beginPath(); ctx.arc(pk.x, pk.y + bob, 8, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2; ctx.stroke();
      } else {
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(pk.x - 7, pk.y - 7 + bob, 14, 14);
        ctx.strokeStyle = '#fff'; ctx.strokeRect(pk.x - 7, pk.y - 7 + bob, 14, 14);
      }
    }

    // Y-sort draw queue (fighters + monsters + pet)
    var drawables = [];
    state.fighters.forEach(function (f) { drawables.push({ y: f.y, kind: 'fighter', obj: f }); });
    state.monsters.forEach(function (m) { drawables.push({ y: m.y, kind: 'monster', obj: m }); });
    if (state.pet && !state.player.dead) drawables.push({ y: state.pet.y, kind: 'pet', obj: state.pet });
    drawables.sort(function (a, b) { return a.y - b.y; });

    for (var i = 0; i < drawables.length; i++) {
      var item = drawables[i];
      if (item.kind === 'fighter') drawFighter(item.obj);
      else if (item.kind === 'monster') drawMonster(item.obj);
      else drawPet(item.obj);
    }

    // Projectiles
    for (var pi = 0; pi < state.projectiles.length; pi++) {
      drawProjectile(state.projectiles[pi]);
    }

    // Effects
    for (var ei = 0; ei < state.effects.length; ei++) {
      var ef = state.effects[ei];
      var prog = ef.age / ef.life;
      var efSheet = ef.sheetPath ? getSheetSync(ef.sheetPath) : null;
      if (efSheet && efSheet.frames.length) {
        var fIdx = Math.min(efSheet.frames.length - 1, Math.floor(prog * efSheet.frames.length));
        global.SPSprites.drawFrame(ctx, efSheet, fIdx, ef.x, ef.y, { scale: ef.scale });
      } else {
        ctx.save();
        ctx.globalAlpha = 1 - prog;
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, (14 + prog * 36) * ef.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Floating Damage Numbers (GAME-12)
    for (var fi = 0; fi < state.floats.length; fi++) {
      var fl = state.floats[fi];
      global.SPSprites.drawOutlinedText(ctx, fl.text, fl.x, fl.y, fl.color, '900 14px sans-serif');
    }

    ctx.restore();
    ctx.restore();

    if (miniCtx && miniCanvas) {
      global.SPMaps.drawMinimap(miniCtx, miniCanvas.width, miniCanvas.height, state.mapData, state.fighters.concat(state.monsters));
    }
  }

  // Keep synchronous sheet cache map reference for 60fps rendering
  var syncSheets = {};
  function getSheetSync(path) {
    if (syncSheets[path] && syncSheets[path] !== 'loading') return syncSheets[path];
    if (!syncSheets[path]) {
      syncSheets[path] = 'loading';
      global.SPSprites.loadSheet(path).then(function (s) {
        syncSheets[path] = s || null;
      });
    }
    return null;
  }

  function drawFighter(f) {
    if (f.dead && f.animTime > 1.2) return;
    // Ground shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(f.x, f.y + 4, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Team ring
    ctx.strokeStyle = f.isPlayer ? '#4ade80' : (f.team === 0 ? '#38bdf8' : '#f43f5e');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(f.x, f.y + 4, 24, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    var sheet = getSheetSync('images/game/character/character' + f.sheetId);
    var drawn = false;
    if (sheet) {
      var frIdx = global.SPSprites.getCharFrameIndex(f.anim, f.animTime, f.dir);
      drawn = global.SPSprites.drawFrame(ctx, sheet, frIdx, f.x, f.y, {
        z: f.z,
        flash: f.hitFlash > 0,
        alpha: f.invuln > 0 && Math.floor(f.invuln * 16) % 2 === 0 ? 0.45 : 1
      });
    }
    if (!drawn) {
      global.SPSprites.drawProceduralFighter(ctx, f);
    }

    if (f.guarding) {
      var defId = f.sheetId > 12 ? (f.sheetId - 12) : f.sheetId;
      var dSheet = getSheetSync('images/game/defense/char' + defId + '_defense');
      if (dSheet) {
        global.SPSprites.drawFrame(ctx, dSheet, Math.floor(f.animTime * 12) % dSheet.frames.length, f.x, f.y, { z: f.z, alpha: 0.78 });
      }
    }

    if (!f.dead) {
      if (f.isKing) {
        global.SPSprites.drawOutlinedText(ctx, '👑', f.x, f.y - 68 - f.z, '#fde047', '900 15px sans-serif');
      }
      // Under-feet compact HUD matching survivalprojectgame.com
      var bw = 46;
      var bx = f.x - bw / 2;
      var by = f.y + 12;

      var elemCol = (global.SPData.ELEM_META[f.elem] || global.SPData.ELEM_META.water).color;
      ctx.save();
      ctx.fillStyle = elemCol;
      ctx.beginPath();
      ctx.arc(bx + 4, by - 4, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      global.SPSprites.drawOutlinedText(ctx, f.kills + ' KO', f.x + 6, by, '#fde047', '800 9px sans-serif');

      // HP bar
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(bx, by + 3, bw, 4);
      ctx.fillStyle = (f.isPlayer || f.team === 0) ? '#a3e635' : '#ef4444';
      ctx.fillRect(bx, by + 3, bw * Math.max(0, f.hp / f.maxHp), 4);

      // MP bar
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(bx, by + 8, bw, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx, by + 8, bw * Math.max(0, f.mp / f.maxMp), 3);

      // BP bar (for player)
      var nameY = by + 23;
      if (f.isPlayer) {
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(bx, by + 12, bw, 2.5);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(bx, by + 12, bw * Math.max(0, f.bp / f.maxBp), 2.5);
        nameY = by + 27;
      }

      var label = (f.isKing ? '👑 ' : '') + f.name;
      global.SPSprites.drawOutlinedText(ctx, label, f.x, nameY, f.isPlayer ? '#86efac' : '#f8fafc', '800 11px sans-serif');
    }
  }

  function drawMonster(m) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y + 4, m.isBoss ? 44 : 20, m.isBoss ? 15 : 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    var path = 'images/game/char_npc/' + (m.dragonFlying ? 'red_dragon_fly' : m.typeKey);
    var sheet = getSheetSync(path);
    var drawn = false;
    if (sheet) {
      m.def.totalFrames = sheet.frames.length;
      var frIdx = global.SPSprites.getMonsterFrameIndex(m.def, m.anim, m.animTime, m.dir);
      drawn = global.SPSprites.drawFrame(ctx, sheet, frIdx, m.x, m.y, { z: m.z, flash: m.hitFlash > 0 });
    }
    if (!drawn) {
      global.SPSprites.drawProceduralFighter(ctx, m);
    }
    var bw = m.isBoss ? 86 : 40;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(m.x - bw / 2, m.y - (m.isBoss ? 92 : 52) - m.z, bw, 5);
    ctx.fillStyle = m.isBoss ? '#f97316' : '#f43f5e';
    ctx.fillRect(m.x - bw / 2, m.y - (m.isBoss ? 92 : 52) - m.z, bw * Math.max(0, m.hp / m.maxHp), 5);
  }

  function drawPet(pet) {
    var sheet = getSheetSync('images/game/char_npc/' + (pet.def.sprite || pet.def.id));
    if (sheet) {
      var fr = Math.min(sheet.frames.length - 1, Math.floor(pet.animTime * 8) % 2 * 8 + (pet.dir % 8));
      if (global.SPSprites.drawFrame(ctx, sheet, fr, pet.x, pet.y, { scale: 0.9 })) return;
    }
    ctx.save();
    ctx.fillStyle = '#f472b6';
    ctx.beginPath(); ctx.arc(pet.x, pet.y - 12, 11, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawProjectile(pr) {
    var sheet = getSheetSync(pr.sheetPath);
    if (sheet && sheet.frames.length > 0) {
      var frIdx = 0;
      if (sheet.frames.length === 16) {
        var normA = ((-pr.angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        frIdx = Math.round(normA / (Math.PI / 8)) % 16;
      } else {
        frIdx = Math.floor(pr.age * 14) % sheet.frames.length;
      }
      if (global.SPSprites.drawFrame(ctx, sheet, frIdx, pr.x, pr.y, { scale: pr.isMagic ? 1.15 : 1 })) return;
    }
    var col = (global.SPData.ELEM_META[pr.elem] || global.SPData.ELEM_META.fire).color;
    ctx.save();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y - 18, pr.isMagic ? 18 : 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  function updateHud() {
    if (!state) return;
    var p = state.player;
    var setBar = function (id, txtId, val, max) {
      var el = document.getElementById(id);
      var tel = document.getElementById(txtId);
      if (el) el.style.width = Math.max(0, Math.min(100, (val / Math.max(1, max)) * 100)) + '%';
      if (tel) tel.textContent = Math.max(0, Math.round(val));
    };
    setBar('sp-hud-hp', 'sp-hud-hp-txt', p.hp, p.maxHp);
    setBar('sp-hud-mp', 'sp-hud-mp-txt', p.mp, p.maxMp);
    setBar('sp-hud-bp', 'sp-hud-bp-txt', p.bp, p.maxBp);

    var cname = document.getElementById('sp-hud-cname');
    if (cname) cname.textContent = p.name;

    var timerEl = document.getElementById('sp-hud-timer');
    var sec = state.mode === 'skeleton' ? Math.floor(state.elapsed) : Math.ceil(state.timeLeft);
    var mm = String(Math.floor(sec / 60)).padStart(2, '0');
    var ss = String(sec % 60).padStart(2, '0');
    if (timerEl) timerEl.textContent = mm + ':' + ss;

    var objEl = document.getElementById('sp-hud-obj');
    if (objEl) {
      if (state.mode === 'pvp') {
        objEl.textContent = state.subMode === 'king'
          ? ('👑 分數 ' + Math.floor(p.crownScore) + ' / 40')
          : ('擊殺 ' + p.kills + ' · 死亡 ' + p.deaths);
      } else if (state.mode === 'quest') {
        objEl.textContent = '第 ' + (state.waveIndex + 1) + '/' + state.questChapter.waves.length + ' 波 · 餘怪 ' + state.monsters.length;
      } else {
        objEl.textContent = '第 ' + state.skelWave + ' 波 · LV.' + state.skelLevel + ' (' + state.skelXp + '/' + state.skelNextXp + ')';
      }
    }

    var skelWrap = document.getElementById('sp-skel-exp-wrap');
    if (skelWrap) {
      skelWrap.hidden = (state.mode !== 'skeleton');
      if (state.mode === 'skeleton') {
        var sf = document.getElementById('sp-skel-exp-fill');
        var sl = document.getElementById('sp-skel-exp-lbl');
        if (sf) sf.style.width = Math.min(100, (state.skelXp / Math.max(1, state.skelNextXp)) * 100) + '%';
        if (sl) sl.textContent = 'Level ' + state.skelLevel;
      }
    }

    ['q', 'w', 'e'].forEach(function (qKey) {
      var btn = document.getElementById('sp-qwe-' + qKey);
      if (!btn) return;
      var cdEl = btn.querySelector('.sp-qwe-cd');
      var v = quickCds[qKey] || 0;
      btn.classList.toggle('is-on-cd', v > 0);
      if (cdEl) {
        cdEl.hidden = v <= 0;
        if (v > 0) cdEl.textContent = v.toFixed(0);
      }
    });

    var boss = state.monsters.find(function (m) { return m.isBoss && !m.dead; });
    var bossWrap = document.getElementById('sp-boss-bar');
    if (bossWrap) {
      bossWrap.hidden = !boss;
      if (boss) {
        var bName = document.getElementById('sp-boss-name');
        var bHp = document.getElementById('sp-boss-hp');
        if (bName) bName.textContent = boss.name + ' (' + boss.hp + '/' + boss.maxHp + ')';
        if (bHp) bHp.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + '%';
      }
    }
  }

  function setPaused(p) {
    paused = Boolean(p);
  }

  function stop() {
    running = false;
    paused = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    keysDown.clear();
    touchState.acts.clear();
  }

  global.SPEngine = {
    init: init,
    startMatch: startMatch,
    setPaused: setPaused,
    stop: stop,
    isRunning: function () { return running; },
    triggerAction: triggerPlayerAction,
    triggerQuickSkill: triggerQuickSkill,
    setControlScheme: function (s) { controlScheme = (s === 'wasd' ? 'wasd' : 'original'); },
    getControlScheme: function () { return controlScheme; }
  };
})(window);
