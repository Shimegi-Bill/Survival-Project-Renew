(function (global) {
  'use strict';

  var SAVE_KEY = 'sp_private_save_v1';
  var GAS_CFG_KEY = 'sp_private_gas_v1';
  var DRIVE_OAUTH_KEY = 'sp_private_drive_oauth_v1';

  var DEFAULT_SAVE = {
    code: 3000,
    spirits: { water: 10, fire: 10, earth: 10, wind: 10 },
    level: 1,
    exp: 0,
    selectedCharId: 1,
    tier: 'normal',
    selectedMode: 'pvp',
    pvpSub: 'survival',
    selectedMap: 'map1',
    questChapter: 'dungeon',
    controlScheme: 'original',
    touchMode: 'auto',
    touchScale: 100,
    ownedCards: [
      { uid: 'starter_w1', type: 'sword', elem: 'water', level: 1, grade: 'black', skillLevel: 0 },
      { uid: 'starter_a1', type: 'armor', elem: 'water', level: 1, grade: 'black', skillLevel: 0 },
      { uid: 'starter_m1', type: 'magic', elem: 'water', level: 1, grade: 'black', skillLevel: 0 }
    ],
    equipped: { weapon: 'starter_w1', armor: 'starter_a1', magic: 'starter_m1' },
    ownedPets: ['pet_pig'],
    equippedPet: 'pet_pig',
    stats: { matches: 0, wins: 0, bestSkeletonWave: 0 }
  };

  var save = loadSave();
  var previewTimer = 0;
  var previewFrameTime = 0;

  function normalizeSave(rawObj) {
    var s = Object.assign(JSON.parse(JSON.stringify(DEFAULT_SAVE)), rawObj || {});
    s.spirits = Object.assign({ water: 10, fire: 10, earth: 10, wind: 10 }, s.spirits || {});
    s.equipped = Object.assign({ weapon: null, armor: null, magic: null }, s.equipped || {});
    if (!s.equipped.armor && s.equipped.accessory) {
      s.equipped.armor = s.equipped.accessory;
    }
    delete s.equipped.accessory;
    if (!Array.isArray(s.ownedCards) || !s.ownedCards.length) {
      s.ownedCards = JSON.parse(JSON.stringify(DEFAULT_SAVE.ownedCards));
    }
    s.ownedCards.forEach(function (c) {
      c.grade = c.grade || 'black';
      c.skillLevel = Math.max(0, Math.min(5, c.skillLevel || 0));
      c.level = Math.max(1, Math.min(10, c.level || 1));
    });
    if (s.controlScheme !== 'wasd') s.controlScheme = 'original';
    if (['auto', 'always', 'hidden'].indexOf(s.touchMode) === -1) s.touchMode = 'auto';
    if ([85, 100, 115].indexOf(Number(s.touchScale)) === -1) s.touchScale = 100;
    else s.touchScale = Number(s.touchScale);
    return s;
  }

  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      return normalizeSave(raw ? JSON.parse(raw) : {});
    } catch (e) {
      return normalizeSave({});
    }
  }

  function persistSave() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {}
  }

  function toast(msg) {
    var el = document.getElementById('sp-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('is-show'); }, 2400);
  }

  function applyControlPrefs() {
    if (global.SPEngine && global.SPEngine.setControlScheme) {
      global.SPEngine.setControlScheme(save.controlScheme);
    }
    var hint = document.getElementById('sp-control-hint');
    if (hint) {
      hint.textContent = save.controlScheme === 'wasd'
        ? '操作（WASD）：WASD移動 · Shift奔跑 · J攻擊 · K遠端 · Space防禦 · L魔法 · 123技能'
        : '操作（原版）：方向鍵移動 · A奔跑 · S攻擊 · D遠端 · Space防禦 · R魔法 · QWE技能';
    }
    var layer = document.getElementById('sp-touch-layer');
    if (layer) {
      var isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.innerWidth <= 920);
      var showTouch = save.touchMode === 'always' || (save.touchMode === 'auto' && isTouchDevice);
      layer.classList.toggle('sp-touch-hidden', !showTouch && save.touchMode === 'hidden');
      if (save.touchMode === 'hidden') layer.classList.add('sp-touch-hidden');
      else layer.classList.remove('sp-touch-hidden');
      layer.classList.remove('sp-touch-scale-85', 'sp-touch-scale-115');
      if (save.touchScale === 85) layer.classList.add('sp-touch-scale-85');
      else if (save.touchScale === 115) layer.classList.add('sp-touch-scale-115');
    }
  }

  // iPhone full-screen viewport height fix (WEB-06) + pinch/zoom guard (WEB-26)
  function setupViewportGuards() {
    var updateH = function () {
      document.documentElement.style.setProperty('--app-h', window.innerHeight + 'px');
      window.scrollTo(0, 0);
    };
    updateH();
    window.addEventListener('resize', updateH);
    window.addEventListener('orientationchange', function () { setTimeout(updateH, 120); });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturechange', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('gestureend', function (e) { e.preventDefault(); }, { passive: false });
  }

  function openModal(title, htmlOrNode, onClose) {
    var backdrop = document.getElementById('sp-modal-backdrop');
    var titleEl = document.getElementById('sp-modal-title');
    var bodyEl = document.getElementById('sp-modal-body');
    titleEl.textContent = title;
    bodyEl.innerHTML = '';
    if (typeof htmlOrNode === 'string') bodyEl.innerHTML = htmlOrNode;
    else if (htmlOrNode) bodyEl.appendChild(htmlOrNode);
    backdrop.hidden = false;
    backdrop._onClose = onClose || null;
    if (global.SPEngine.isRunning()) global.SPEngine.setPaused(true);
    return bodyEl;
  }

  function closeModal() {
    var backdrop = document.getElementById('sp-modal-backdrop');
    backdrop.hidden = true;
    var cb = backdrop._onClose;
    backdrop._onClose = null;
    if (global.SPEngine.isRunning()) global.SPEngine.setPaused(false);
    if (cb) cb();
  }

  // Reusable uncropped 50:93 official card element (artwork + out_line border + skill badge)
  function createCardArtEl(imgPath, grade, skillLevel, sizeClass) {
    var wrap = document.createElement('div');
    wrap.className = 'sp-card-art ' + (sizeClass || 'sp-card-art--md');

    var baseImg = document.createElement('img');
    baseImg.className = 'sp-card-art-img';
    baseImg.alt = '';
    global.SPAssets.getObjectUrl(imgPath).then(function (u) { if (u) baseImg.src = u; });
    wrap.appendChild(baseImg);

    var frameImg = document.createElement('img');
    frameImg.className = 'sp-card-frame-img';
    frameImg.alt = '';
    global.SPAssets.getObjectUrl(global.SPData.getCardFramePath(grade || 'black')).then(function (u) {
      if (u) frameImg.src = u;
    });
    wrap.appendChild(frameImg);

    if (skillLevel > 0) {
      var badge = document.createElement('span');
      badge.className = 'sp-card-skill-badge';
      badge.textContent = 'S' + skillLevel;
      wrap.appendChild(badge);
    }
    return wrap;
  }

  async function refreshAssetBadge() {
    var st = await global.SPAssets.getStatusSummary();
    var el = document.getElementById('sp-asset-badge');
    if (!el) return st;
    if (st.localServer && st.localServer.assetsReady) {
      el.textContent = st.hasOfflineAssets
        ? '本機伺服器連線中（已離線緩存 ' + st.idbFileCount + ' 檔）'
        : '本機伺服器連線中 · 原圖原聲已就緒';
    } else if (st.cdnBaseUrl) {
      el.textContent = (st.cdnFormat === 'png' ? '原版高清 PNG CDN 串流中 · ' : 'WebP CDN 串流中 · ') + st.idbFileCount + ' 檔已緩存';
    } else if (st.hasOfflineAssets) {
      el.textContent = '離線資源已就緒（' + st.importedPacks.length + ' 包 / ' + st.idbFileCount + ' 檔）';
    } else {
      el.textContent = '尚未載入資源包（點右上方 📦 設定極速載入）';
    }
    return st;
  }

  function renderWallet() {
    document.getElementById('sp-wallet-code').textContent = save.code.toLocaleString();
    document.getElementById('sp-sp-water').textContent = save.spirits.water || 0;
    document.getElementById('sp-sp-fire').textContent = save.spirits.fire || 0;
    document.getElementById('sp-sp-earth').textContent = save.spirits.earth || 0;
    document.getElementById('sp-sp-wind').textContent = save.spirits.wind || 0;
    document.getElementById('sp-player-rank').textContent = 'Lv.' + save.level + ' · 勝場 ' + save.stats.wins;
  }

  function renderHeroSection() {
    var ch = global.SPData.CHARS.find(function (c) { return c.id === save.selectedCharId; }) || global.SPData.CHARS[0];
    var isPrem = save.tier === 'premium';
    var sheetId = isPrem ? ch.premiumId : ch.id;
    var elemMeta = global.SPData.ELEM_META[ch.elem];

    document.getElementById('sp-hero-name').textContent = (isPrem ? '★ 高階 ' : '') + ch.name;
    document.getElementById('sp-hero-en').textContent = ch.en;
    document.getElementById('sp-hero-elem').textContent = elemMeta.icon + ' ' + elemMeta.name + '屬性';
    document.getElementById('sp-hero-role').textContent = ch.role;

    var statsEl = document.getElementById('sp-hero-stats');
    var premBoost = isPrem ? 1.12 : 1.0;
    statsEl.innerHTML =
      '<div class="sp-stat-item"><span>HP 生命</span><span class="sp-stat-val">' + Math.round(ch.hp * premBoost) + '</span></div>' +
      '<div class="sp-stat-item"><span>MP 魔力</span><span class="sp-stat-val">' + Math.round(ch.mp * premBoost) + '</span></div>' +
      '<div class="sp-stat-item"><span>近戰攻擊</span><span class="sp-stat-val">' + Math.round(ch.atk * premBoost) + '</span></div>' +
      '<div class="sp-stat-item"><span>遠程威力</span><span class="sp-stat-val">' + Math.round(ch.rng * premBoost) + '</span></div>' +
      '<div class="sp-stat-item"><span>移動速度</span><span class="sp-stat-val">' + ch.spd + '</span></div>' +
      '<div class="sp-stat-item"><span>防禦力</span><span class="sp-stat-val">' + ch.def + '</span></div>';

    // Exact 41:104 character selection cards
    var strip = document.getElementById('sp-char-strip');
    strip.innerHTML = '';
    global.SPData.CHARS.forEach(function (c) {
      var sid = isPrem ? c.premiumId : c.id;
      var active = c.id === save.selectedCharId;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-char-tile' + (active ? ' is-active' : '');
      var img = document.createElement('img');
      img.className = 'sp-char-card-img';
      img.alt = c.name;
      global.SPAssets.getObjectUrl(global.SPData.getCharSelectCardPath(sid, active)).then(function (u) {
        if (u) img.src = u;
      });
      var nm = document.createElement('span');
      nm.className = 'sp-char-tile-name';
      nm.textContent = c.name;
      btn.appendChild(img);
      btn.appendChild(nm);
      btn.addEventListener('click', function () {
        global.SPAudio.unlock();
        global.SPAudio.playSFX('audio/sounds/global/interface/buttonclick.wav', 0.6);
        save.selectedCharId = c.id;
        persistSave();
        renderHeroSection();
      });
      strip.appendChild(btn);
    });

    document.querySelectorAll('#sp-tier-toggle .sp-seg-btn[data-tier]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tier') === save.tier);
    });

    renderEquipSlots();
    global.SPSprites.preloadCharacter(sheetId);
  }

  function renderEquipSlots() {
    var byUid = {};
    save.ownedCards.forEach(function (c) { byUid[c.uid] = c; });

    ['weapon', 'armor', 'magic'].forEach(function (slot) {
      var box = document.getElementById('sp-slot-' + slot);
      if (!box) return;
      var card = byUid[save.equipped[slot]];
      if (!card) {
        box.innerHTML = '<span class="sp-credit">未裝備</span>';
        return;
      }
      var cat = global.SPData.EQUIP_CATALOG.find(function (x) { return x.id === card.type; });
      box.innerHTML = '';
      box.appendChild(createCardArtEl(
        global.SPData.getCardImagePath(card.type, card.elem, card.level),
        card.grade,
        card.skillLevel,
        'sp-card-art--sm'
      ));
      var txt = document.createElement('span');
      txt.textContent = 'Lv.' + card.level + ' ' + (cat ? cat.name : card.type);
      box.appendChild(txt);
    });

    var petBox = document.getElementById('sp-slot-pet');
    if (petBox) {
      var pdef = global.SPData.PET_DEFS.find(function (p) { return p.id === save.equippedPet; });
      if (!pdef) {
        petBox.innerHTML = '<span class="sp-credit">未帶寵物</span>';
      } else {
        petBox.innerHTML = '';
        petBox.appendChild(createCardArtEl(pdef.cardImg, 'pet', 0, 'sp-card-art--sm'));
        var ptxt = document.createElement('span');
        ptxt.textContent = pdef.name;
        petBox.appendChild(ptxt);
      }
    }
  }

  function startPreviewLoop() {
    if (previewTimer) clearInterval(previewTimer);
    previewTimer = setInterval(function () {
      var lobby = document.getElementById('sp-lobby');
      if (lobby.hidden || !document.getElementById('sp-modal-backdrop').hidden) return;
      var cvs = document.getElementById('sp-preview-canvas');
      if (!cvs) return;
      var cctx = cvs.getContext('2d');
      previewFrameTime += 0.08;
      var ch = global.SPData.CHARS.find(function (c) { return c.id === save.selectedCharId; }) || global.SPData.CHARS[0];
      var sid = save.tier === 'premium' ? ch.premiumId : ch.id;
      global.SPSprites.loadSheet('images/game/character/character' + sid).then(function (sheet) {
        cctx.clearRect(0, 0, cvs.width, cvs.height);
        if (sheet) {
          var fr = global.SPSprites.getCharFrameIndex('idle', previewFrameTime, 6);
          global.SPSprites.drawFrame(cctx, sheet, fr, 70, 96, { scale: 1.15 });
        } else {
          global.SPSprites.drawProceduralFighter(cctx, { x: 70, y: 102, elem: ch.elem, dir: 6 });
        }
      });
    }, 110);
  }

  function renderModeOptions() {
    document.querySelectorAll('#sp-mode-tabs .sp-mode-card').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-mode') === save.selectedMode);
    });

    var wrap = document.getElementById('sp-mode-options');
    wrap.innerHTML = '';

    if (save.selectedMode === 'pvp') {
      var h1 = document.createElement('div');
      h1.className = 'sp-opt-title';
      h1.textContent = '對戰規則';
      wrap.appendChild(h1);

      var subChips = document.createElement('div');
      subChips.className = 'sp-opt-chips';
      global.SPData.PVP_SUBMODES.forEach(function (sm) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'sp-chip' + (save.pvpSub === sm.id ? ' is-active' : '');
        b.textContent = sm.name;
        b.title = sm.desc;
        b.addEventListener('click', function () {
          save.pvpSub = sm.id;
          persistSave();
          renderModeOptions();
        });
        subChips.appendChild(b);
      });
      wrap.appendChild(subChips);

      var curSm = global.SPData.PVP_SUBMODES.find(function (x) { return x.id === save.pvpSub; });
      if (curSm) {
        var desc = document.createElement('div');
        desc.className = 'sp-credit';
        desc.textContent = curSm.desc;
        wrap.appendChild(desc);
      }
      wrap.appendChild(buildMapPicker());
    } else if (save.selectedMode === 'quest') {
      var qh = document.createElement('div');
      qh.className = 'sp-opt-title';
      qh.textContent = '選擇探險副本';
      wrap.appendChild(qh);

      var qList = document.createElement('div');
      qList.className = 'sp-map-grid';
      global.SPData.QUEST_CHAPTERS.forEach(function (q) {
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'sp-map-card' + (save.questChapter === q.id ? ' is-active' : '');
        var img = document.createElement('img');
        img.className = 'sp-map-thumb';
        global.SPAssets.getObjectUrl(q.thumb).then(function (u) { if (u) img.src = u; });
        card.appendChild(img);
        var nm = document.createElement('div'); nm.className = 'sp-map-card-name'; nm.textContent = q.name;
        var ds = document.createElement('div'); ds.className = 'sp-item-sub'; ds.textContent = q.desc;
        card.appendChild(nm); card.appendChild(ds);
        card.addEventListener('click', function () {
          save.questChapter = q.id;
          persistSave();
          renderModeOptions();
        });
        qList.appendChild(card);
      });
      wrap.appendChild(qList);
    } else {
      var sh = document.createElement('div');
      sh.className = 'sp-opt-title';
      sh.textContent = '💀 骷髏生存挑戰（最高紀錄：第 ' + save.stats.bestSkeletonWave + ' 波）';
      wrap.appendChild(sh);
      var sd = document.createElement('div');
      sd.className = 'sp-credit';
      sd.textContent = '無限波次湧入骷髏軍團與石像 Boss！擊敗敵人吸取經驗升級，每次升級可三選一原版強化卡片！';
      wrap.appendChild(sd);
      wrap.appendChild(buildMapPicker());
    }
  }

  function buildMapPicker() {
    var box = document.createElement('div');
    var ttl = document.createElement('div');
    ttl.className = 'sp-opt-title';
    ttl.textContent = '選擇戰場地圖（4:3 原比例預覽）';
    box.appendChild(ttl);

    var activeMap = global.SPData.MAPS.find(function (m) { return m.id === save.selectedMap; }) || global.SPData.MAPS[0];
    var banner = document.createElement('div');
    banner.className = 'sp-map-preview-banner';
    var bImg = document.createElement('img');
    bImg.className = 'sp-map-thumb';
    global.SPAssets.getObjectUrl(activeMap.thumb).then(function (u) { if (u) bImg.src = u; });
    banner.appendChild(bImg);
    var bMeta = document.createElement('div');
    bMeta.className = 'sp-map-preview-meta';
    bMeta.innerHTML =
      '<div class="sp-map-preview-name">' + activeMap.name + ' · ' + activeMap.en + '</div>' +
      '<div class="sp-credit">' + (activeMap.desc || '') + '</div>';
    banner.appendChild(bMeta);
    box.appendChild(banner);

    var grid = document.createElement('div');
    grid.className = 'sp-map-grid';
    grid.style.marginTop = '8px';
    global.SPData.MAPS.forEach(function (mp) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-map-card' + (save.selectedMap === mp.id ? ' is-active' : '');
      var img = document.createElement('img');
      img.className = 'sp-map-thumb';
      global.SPAssets.getObjectUrl(mp.thumb).then(function (u) { if (u) img.src = u; });
      var sp = document.createElement('div');
      sp.className = 'sp-map-card-name';
      sp.textContent = mp.name;
      b.appendChild(img);
      b.appendChild(sp);
      b.addEventListener('click', function () {
        save.selectedMap = mp.id;
        persistSave();
        renderModeOptions();
      });
      grid.appendChild(b);
    });
    box.appendChild(grid);
    return box;
  }

  // Official My Card (F8) 2-Column Window with Level Fusion, Skill Fusion, Gold Force, Sell
  function openCardsModal(filterSlot, selectedUid) {
    var body = document.createElement('div');
    var activeFilter = filterSlot || 'all';

    var catBar = document.createElement('div');
    catBar.className = 'sp-opt-chips';
    [
      { id: 'all', label: '全部卡片' },
      { id: 'weapon', label: '⚔️ 武器' },
      { id: 'armor', label: '🛡️ 防具' },
      { id: 'magic', label: '✨ 魔法' }
    ].forEach(function (tab) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (activeFilter === tab.id ? ' is-active' : '');
      b.textContent = tab.label;
      b.addEventListener('click', function () {
        openCardsModal(tab.id === 'all' ? null : tab.id, null);
      });
      catBar.appendChild(b);
    });
    body.appendChild(catBar);

    var eqSet = new Set([save.equipped.weapon, save.equipped.armor, save.equipped.magic]);
    var filteredCards = save.ownedCards.filter(function (c) {
      if (activeFilter === 'all') return true;
      var cat = global.SPData.EQUIP_CATALOG.find(function (x) { return x.id === c.type; });
      return cat && cat.slot === activeFilter;
    });

    var currentCard = filteredCards.find(function (c) { return c.uid === selectedUid; })
      || filteredCards[0]
      || save.ownedCards[0];

    var layout = document.createElement('div');
    layout.className = 'sp-mycard-layout';

    // Left: Selected Card Inspector & Fusion Actions
    var insp = document.createElement('div');
    insp.className = 'sp-mycard-inspector';
    if (!currentCard) {
      insp.innerHTML = '<div class="sp-credit">此分類仲未持有卡片</div>';
    } else {
      var cCat = global.SPData.EQUIP_CATALOG.find(function (x) { return x.id === currentCard.type; });
      var cEl = global.SPData.ELEM_META[currentCard.elem];
      var isEq = eqSet.has(currentCard.uid);
      insp.appendChild(createCardArtEl(
        global.SPData.getCardImagePath(currentCard.type, currentCard.elem, currentCard.level),
        currentCard.grade,
        currentCard.skillLevel,
        'sp-card-art--lg'
      ));

      var titleDiv = document.createElement('div');
      titleDiv.innerHTML =
        '<div class="sp-item-name" style="font-size:14px">' + cEl.icon + ' ' +
        (currentCard.grade === 'gold' ? '【金卡】' : '【黑卡】') +
        'Lv.' + currentCard.level + ' ' + (cCat ? cCat.name : currentCard.type) + '</div>' +
        '<div class="sp-credit" style="color:#f5c451;margin-top:3px">' + (cCat && cCat.statSummary ? cCat.statSummary(currentCard.level, currentCard.grade) : '') + '</div>' +
        '<div class="sp-credit" style="margin-top:4px">' + global.SPData.getCardSkillDesc(currentCard.skillLevel) + '</div>';
      insp.appendChild(titleDiv);

      var btns = document.createElement('div');
      btns.className = 'sp-inspector-btns';

      // Equip / Take off
      var eqBtn = document.createElement('button');
      eqBtn.type = 'button';
      eqBtn.className = 'sp-btn ' + (isEq ? 'sp-btn-ghost' : 'sp-btn-primary');
      eqBtn.textContent = isEq ? '🔓 卸下卡片' : '✅ 裝備此卡';
      eqBtn.addEventListener('click', function () {
        if (cCat) {
          save.equipped[cCat.slot] = isEq ? null : currentCard.uid;
        }
        persistSave();
        renderEquipSlots();
        global.SPAudio.playSFX('audio/sounds/global/card_use.wav', 0.8);
        openCardsModal(activeFilter === 'all' ? null : activeFilter, currentCard.uid);
      });
      btns.appendChild(eqBtn);

      // Level Fusion (Lv.1 -> Lv.10)
      if (currentCard.level < 10) {
        var lCost = global.SPData.getLevelFusionCost(currentCard.level);
        var lvBtn = document.createElement('button');
        lvBtn.type = 'button';
        lvBtn.className = 'sp-btn sp-btn-ghost';
        lvBtn.textContent = '⬆️ 等級合成 (' + Math.round(lCost.rate * 100) + '% · ' + lCost.spirits + cEl.icon + ' ' + lCost.code + '💰)';
        lvBtn.addEventListener('click', function () {
          if (isEq) {
            toast('正在使用的卡片不能合成！請先按「卸下卡片」');
            return;
          }
          if ((save.spirits[currentCard.elem] || 0) < lCost.spirits) {
            toast(cEl.name + '精靈不足（需 ' + lCost.spirits + ' 個）');
            return;
          }
          if (save.code < lCost.code) {
            toast('丁當不足（需 ' + lCost.code + '）');
            return;
          }
          save.spirits[currentCard.elem] -= lCost.spirits;
          save.code -= lCost.code;
          if (Math.random() <= lCost.rate) {
            currentCard.level++;
            global.SPAudio.playSFX('audio/sounds/game/card/fusion_up.wav');
            toast('🎉 升級合成成功！升至 Lv.' + currentCard.level);
          } else if (currentCard.skillLevel < 5 && Math.random() < 0.5) {
            currentCard.skillLevel++;
            save.spirits[currentCard.elem] += lCost.spirits;
            global.SPAudio.playSFX('audio/sounds/game/card/fusion_up.wav');
            toast('✨ 升級失敗轉為技能合成 S' + currentCard.skillLevel + '！已返還精靈');
          } else {
            toast('💥 等級合成失敗，請再接再厲！');
          }
          persistSave();
          renderWallet();
          openCardsModal(activeFilter === 'all' ? null : activeFilter, currentCard.uid);
        });
        btns.appendChild(lvBtn);
      }

      // Skill Fusion (S0 -> S5)
      if (currentCard.skillLevel < 5) {
        var sCost = global.SPData.getSkillFusionCost(currentCard.skillLevel);
        var skBtn = document.createElement('button');
        skBtn.type = 'button';
        skBtn.className = 'sp-btn sp-btn-ghost';
        skBtn.textContent = '✨ 技能合成 S' + (currentCard.skillLevel + 1) + ' (' + sCost.spirits + cEl.icon + ' ' + sCost.code + '💰)';
        skBtn.addEventListener('click', function () {
          if (isEq) {
            toast('正在使用的卡片不能合成！請先按「卸下卡片」');
            return;
          }
          if ((save.spirits[currentCard.elem] || 0) < sCost.spirits) { toast('精靈不足'); return; }
          if (save.code < sCost.code) { toast('丁當不足'); return; }
          save.spirits[currentCard.elem] -= sCost.spirits;
          save.code -= sCost.code;
          if (Math.random() <= sCost.rate) {
            currentCard.skillLevel++;
            global.SPAudio.playSFX('audio/sounds/game/card/fusion_up.wav');
            toast('🎉 技能合成成功！獲得 S' + currentCard.skillLevel);
          } else {
            toast('技能合成失敗');
          }
          persistSave();
          renderWallet();
          openCardsModal(activeFilter === 'all' ? null : activeFilter, currentCard.uid);
        });
        btns.appendChild(skBtn);
      }

      // Gold Force Upgrade
      if (currentCard.grade !== 'gold') {
        var gCost = global.SPData.getGoldUpgradeCost(currentCard.level);
        var gfBtn = document.createElement('button');
        gfBtn.type = 'button';
        gfBtn.className = 'sp-btn sp-btn-ghost';
        gfBtn.textContent = '🌟 金卡力量強化 (+15% · ' + gCost.spirits + cEl.icon + ' ' + gCost.code + '💰)';
        gfBtn.addEventListener('click', function () {
          if (isEq) {
            toast('正在使用的卡片不能強化！請先按「卸下卡片」');
            return;
          }
          if ((save.spirits[currentCard.elem] || 0) < gCost.spirits) { toast('精靈不足'); return; }
          if (save.code < gCost.code) { toast('丁當不足'); return; }
          save.spirits[currentCard.elem] -= gCost.spirits;
          save.code -= gCost.code;
          currentCard.grade = 'gold';
          global.SPAudio.playSFX('audio/sounds/game/card/fusion_up.wav');
          toast('🌟 成功強化為金卡！全能力 +15%！');
          persistSave();
          renderWallet();
          renderEquipSlots();
          openCardsModal(activeFilter === 'all' ? null : activeFilter, currentCard.uid);
        });
        btns.appendChild(gfBtn);
      }

      // Sell unequipped card
      if (!isEq && save.ownedCards.length > 1) {
        var sellVal = Math.round(((cCat && cCat.price) || 1000) * 0.5 * currentCard.level);
        var sellBtn = document.createElement('button');
        sellBtn.type = 'button';
        sellBtn.className = 'sp-btn sp-btn-danger';
        sellBtn.textContent = '💸 出售卡片 (+' + sellVal + ' 💰)';
        sellBtn.addEventListener('click', function () {
          save.ownedCards = save.ownedCards.filter(function (x) { return x.uid !== currentCard.uid; });
          save.code += sellVal;
          persistSave();
          renderWallet();
          toast('已出售卡片，獲得 ' + sellVal + ' 丁當');
          openCardsModal(activeFilter === 'all' ? null : activeFilter, null);
        });
        btns.appendChild(sellBtn);
      }
      insp.appendChild(btns);
    }
    layout.appendChild(insp);

    // Right: Card Grid (uncropped 50:93 tall cards)
    var grid = document.createElement('div');
    grid.className = 'sp-card-grid';
    filteredCards.forEach(function (card) {
      var cat = global.SPData.EQUIP_CATALOG.find(function (x) { return x.id === card.type; });
      var elMeta = global.SPData.ELEM_META[card.elem];
      var isSelected = currentCard && currentCard.uid === card.uid;
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'sp-item-card' + (eqSet.has(card.uid) ? ' is-equipped' : '') + (isSelected ? ' is-selected' : '');
      item.style.cursor = 'pointer';
      item.appendChild(createCardArtEl(
        global.SPData.getCardImagePath(card.type, card.elem, card.level),
        card.grade,
        card.skillLevel,
        'sp-card-art--md'
      ));
      var nm = document.createElement('div');
      nm.className = 'sp-item-name';
      nm.textContent = elMeta.icon + ' Lv.' + card.level + ' ' + (cat ? cat.name : card.type);
      item.appendChild(nm);
      if (eqSet.has(card.uid)) {
        var tag = document.createElement('div');
        tag.className = 'sp-item-sub';
        tag.style.color = '#f5c451';
        tag.textContent = '✅ 裝備中';
        item.appendChild(tag);
      }
      item.addEventListener('click', function () {
        openCardsModal(activeFilter === 'all' ? null : activeFilter, card.uid);
      });
      grid.appendChild(item);
    });
    layout.appendChild(grid);

    body.appendChild(layout);
    openModal('🃏 我的卡片與合成（點擊卡片檢視／合成）', body);
  }

  // Authentic Card Shop (50:93 cards + Gold/Black/Pet frames + Element & Category filters)
  function openShopModal() {
    var body = document.createElement('div');
    var elemPick = 'fire';
    var catPick = 'all';

    var elBar = document.createElement('div');
    elBar.className = 'sp-opt-chips';
    ['water', 'fire', 'earth', 'wind'].forEach(function (el) {
      var m = global.SPData.ELEM_META[el];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (el === elemPick ? ' is-active' : '');
      b.textContent = m.icon + ' ' + m.name + '屬性';
      b.addEventListener('click', function () {
        elemPick = el;
        elBar.querySelectorAll('.sp-chip').forEach(function (x) { x.classList.remove('is-active'); });
        b.classList.add('is-active');
        drawShopItems();
      });
      elBar.appendChild(b);
    });
    body.appendChild(elBar);

    var catBar = document.createElement('div');
    catBar.className = 'sp-opt-chips';
    [
      { id: 'all', label: '全部商品' },
      { id: 'weapon', label: '⚔️ 武器卡' },
      { id: 'armor', label: '🛡️ 防具卡' },
      { id: 'magic', label: '✨ 魔法卡' },
      { id: 'pet', label: '🐷 寵物卡' }
    ].forEach(function (ct) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (ct.id === catPick ? ' is-active' : '');
      b.textContent = ct.label;
      b.addEventListener('click', function () {
        catPick = ct.id;
        catBar.querySelectorAll('.sp-chip').forEach(function (x) { x.classList.remove('is-active'); });
        b.classList.add('is-active');
        drawShopItems();
      });
      catBar.appendChild(b);
    });
    body.appendChild(catBar);

    var grid = document.createElement('div');
    grid.className = 'sp-card-grid';
    body.appendChild(grid);

    function drawShopItems() {
      grid.innerHTML = '';
      if (catPick !== 'pet') {
        global.SPData.EQUIP_CATALOG.forEach(function (cat) {
          if (catPick !== 'all' && cat.slot !== catPick) return;
          var price = cat.price || 1200;
          var item = document.createElement('div');
          item.className = 'sp-item-card';
          item.appendChild(createCardArtEl(
            global.SPData.getCardImagePath(cat.id, elemPick, 1),
            'black',
            0,
            'sp-card-art--md'
          ));
          var nm = document.createElement('div'); nm.className = 'sp-item-name'; nm.textContent = cat.name;
          var ds = document.createElement('div'); ds.className = 'sp-item-sub'; ds.textContent = cat.statSummary ? cat.statSummary(1, 'black') : cat.desc;
          item.appendChild(nm);
          item.appendChild(ds);
          var buy = document.createElement('button');
          buy.type = 'button';
          buy.className = 'sp-btn sp-btn-primary';
          buy.style.padding = '6px 10px';
          buy.textContent = '💰 ' + price;
          buy.addEventListener('click', function () {
            if (save.code < price) { toast('丁當不足！'); return; }
            save.code -= price;
            var nc = {
              uid: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
              type: cat.id, elem: elemPick, level: 1, grade: 'black', skillLevel: 0
            };
            save.ownedCards.push(nc);
            if (!save.equipped[cat.slot]) save.equipped[cat.slot] = nc.uid;
            persistSave();
            renderWallet();
            renderEquipSlots();
            global.SPAudio.playSFX('audio/sounds/lobbyroom/buy.wav');
            toast('已購買 ' + cat.name + '（已存入我的卡片）');
          });
          item.appendChild(buy);
          grid.appendChild(item);
        });
      }

      if (catPick === 'all' || catPick === 'pet') {
        global.SPData.PET_DEFS.forEach(function (pdef) {
          var owned = save.ownedPets.indexOf(pdef.id) !== -1;
          var active = save.equippedPet === pdef.id;
          var card = document.createElement('div');
          card.className = 'sp-item-card' + (active ? ' is-equipped' : '');
          card.appendChild(createCardArtEl(pdef.cardImg, 'pet', 0, 'sp-card-art--md'));
          var pnm = document.createElement('div'); pnm.className = 'sp-item-name'; pnm.textContent = pdef.name;
          var pds = document.createElement('div'); pds.className = 'sp-item-sub'; pds.textContent = pdef.desc;
          card.appendChild(pnm);
          card.appendChild(pds);
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'sp-btn ' + (active ? 'sp-btn-primary' : 'sp-btn-ghost');
          btn.style.padding = '6px 10px';
          btn.textContent = active ? '同行中' : (owned ? '設為同行' : '💰 ' + pdef.cost);
          btn.addEventListener('click', function () {
            if (!owned) {
              if (save.code < pdef.cost) { toast('丁當不足！'); return; }
              save.code -= pdef.cost;
              save.ownedPets.push(pdef.id);
              global.SPAudio.playSFX('audio/sounds/lobbyroom/buy.wav');
              toast('已解鎖寵物 ' + pdef.name);
            }
            save.equippedPet = pdef.id;
            persistSave();
            renderWallet();
            renderEquipSlots();
            drawShopItems();
          });
          card.appendChild(btn);
          grid.appendChild(card);
        });
      }
    }

    drawShopItems();
    openModal('🛒 卡片商店（丁當購買）', body);
  }

  function openPetsModal() {
    var body = document.createElement('div');
    var grid = document.createElement('div');
    grid.className = 'sp-card-grid';
    global.SPData.PET_DEFS.forEach(function (pdef) {
      var owned = save.ownedPets.indexOf(pdef.id) !== -1;
      var active = save.equippedPet === pdef.id;
      var card = document.createElement('div');
      card.className = 'sp-item-card' + (active ? ' is-equipped' : '');
      card.appendChild(createCardArtEl(pdef.cardImg, 'pet', 0, 'sp-card-art--md'));
      var pnm = document.createElement('div'); pnm.className = 'sp-item-name'; pnm.textContent = pdef.name;
      var pds = document.createElement('div'); pds.className = 'sp-item-sub'; pds.textContent = pdef.desc;
      card.appendChild(pnm);
      card.appendChild(pds);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-btn ' + (active ? 'sp-btn-primary' : 'sp-btn-ghost');
      btn.textContent = active ? '同行中' : (owned ? '設為同行' : '解鎖 💰' + pdef.cost);
      btn.addEventListener('click', function () {
        if (!owned) {
          if (save.code < pdef.cost) { toast('丁當不足！'); return; }
          save.code -= pdef.cost;
          save.ownedPets.push(pdef.id);
          global.SPAudio.playSFX('audio/sounds/lobbyroom/buy.wav');
        }
        save.equippedPet = pdef.id;
        persistSave();
        renderWallet();
        renderEquipSlots();
        openPetsModal();
      });
      card.appendChild(btn);
      grid.appendChild(card);
    });
    body.appendChild(grid);
    openModal('🐷 寵物夥伴（50:93 原比例卡片）', body);
  }

  function openSettingsModal() {
    var body = document.createElement('div');

    var schemeBox = document.createElement('div');
    schemeBox.className = 'sp-box';
    schemeBox.innerHTML = '<b>⌨️ 鍵盤操作方案（對齊 survivalprojectgame.com）</b>';
    var schemeRow = document.createElement('div');
    schemeRow.className = 'sp-opt-chips';
    [
      { id: 'original', label: '原版操作（方向鍵＋A奔跑＋S攻擊＋D遠端＋Space防禦＋R魔法＋QWE）' },
      { id: 'wasd', label: 'WASD 操作（WASD＋Shift奔跑＋J攻擊＋K遠端＋Space防禦＋L魔法＋123）' }
    ].forEach(function (opt) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (save.controlScheme === opt.id ? ' is-active' : '');
      b.textContent = opt.label;
      b.addEventListener('click', function () {
        save.controlScheme = opt.id;
        persistSave();
        applyControlPrefs();
        openSettingsModal();
      });
      schemeRow.appendChild(b);
    });
    schemeBox.appendChild(schemeRow);
    body.appendChild(schemeBox);

    var touchBox = document.createElement('div');
    touchBox.className = 'sp-box';
    touchBox.innerHTML = '<b>📱 手機／觸控金色按鈕設定</b>';
    var tmRow = document.createElement('div');
    tmRow.className = 'sp-opt-chips';
    [
      { id: 'auto', label: '自動偵測顯示' },
      { id: 'always', label: '一律顯示（電腦模擬）' },
      { id: 'hidden', label: '隱藏虛擬按鍵' }
    ].forEach(function (tm) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (save.touchMode === tm.id ? ' is-active' : '');
      b.textContent = tm.label;
      b.addEventListener('click', function () {
        save.touchMode = tm.id;
        persistSave();
        applyControlPrefs();
        openSettingsModal();
      });
      tmRow.appendChild(b);
    });
    touchBox.appendChild(tmRow);

    var scaleRow = document.createElement('div');
    scaleRow.className = 'sp-opt-chips';
    [85, 100, 115].forEach(function (sc) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (save.touchScale === sc ? ' is-active' : '');
      b.textContent = '按鈕大細 ' + sc + '%';
      b.addEventListener('click', function () {
        save.touchScale = sc;
        persistSave();
        applyControlPrefs();
        openSettingsModal();
      });
      scaleRow.appendChild(b);
    });
    touchBox.appendChild(scaleRow);
    body.appendChild(touchBox);

    var refBox = document.createElement('div');
    refBox.className = 'sp-box';
    refBox.innerHTML =
      '<b>🎮 快捷鍵總覽</b>' +
      '<div>• <b>F8</b>：大廳開啟「我的卡片與合成」 ｜ <b>F2</b>：開啟設定 ｜ <b>Esc</b>：關閉視窗／暫停</div>' +
      '<div>• <b>按住不放</b>：按住「攻擊」或「遠端」自動連擊；按住「奔跑」高速衝刺！</div>' +
      '<div>• <b>Q / W / E（底部三格技能）</b>：<b>Q</b> 跳躍閃避過河、<b>W</b> 精靈爆發（+35% 攻速爆擊）、<b>E</b> 緊急回復 +160 HP</div>';
    body.appendChild(refBox);

    openModal('⚙️ 遊戲與操作設定 (F2)', body);
  }

  function openSaveModal() {
    var body = document.createElement('div');
    var box = document.createElement('div');
    box.className = 'sp-box';
    box.innerHTML = '<div>匯出或匯入你的遊戲進度（丁當、卡片等級、技能、金卡、寵物紀錄）。</div>';

    var expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'sp-btn sp-btn-primary';
    expBtn.textContent = '📤 匯出存檔 (sp_private_save.json)';
    expBtn.addEventListener('click', async function () {
      var blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
      var file = new File([blob], 'sp_private_save.json', { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Survival Project Save' });
          return;
        } catch (e) {}
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'sp_private_save.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    });

    var impLabel = document.createElement('label');
    impLabel.className = 'sp-btn sp-btn-ghost';
    impLabel.textContent = '📥 匯入存檔 JSON';
    var inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.hidden = true;
    inp.addEventListener('change', async function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      try {
        save = normalizeSave(JSON.parse(await f.text()));
        persistSave();
        applyControlPrefs();
        renderWallet();
        renderHeroSection();
        toast('已成功匯入存檔！');
        closeModal();
      } catch (e) {
        toast('存檔格式錯誤');
      }
    });
    impLabel.appendChild(inp);
    box.appendChild(expBtn);
    box.appendChild(impLabel);
    body.appendChild(box);
    openModal('💾 存檔備份', body);
  }

  async function openAssetsModal() {
    var st = await refreshAssetBadge();
    var body = document.createElement('div');

    var statusBox = document.createElement('div');
    statusBox.className = 'sp-box';
    statusBox.innerHTML =
      '<div><b>目前狀態：</b>' + (st.hasAnyAssets ? '✅ 資源已可用' : '⚠️ 尚未載入資源包（目前會用簡化替身圖形）') + '</div>' +
      '<div><b>本機離線 IndexedDB：</b>' + st.importedPacks.length + ' 個資源包，共 ' + st.idbFileCount + ' 個檔案</div>' +
      (st.cdnBaseUrl ? '<div><b>靜態 CDN 直連：</b><code>' + st.cdnBaseUrl + '</code></div>' : '') +
      (st.localServer && st.localServer.lanUrls && st.localServer.lanUrls.length
        ? '<div><b>iPhone 同 Wi-Fi 直連網址：</b><code>' + st.localServer.lanUrls[0] + '</code></div>'
        : '');
    body.appendChild(statusBox);

    var progBox = document.createElement('div');
    progBox.className = 'sp-box';
    progBox.hidden = true;
    var progTxt = document.createElement('div');
    var progBar = document.createElement('div');
    progBar.className = 'sp-progress-bar';
    var progFill = document.createElement('div');
    progFill.className = 'sp-progress-fill';
    progBar.appendChild(progFill);
    progBox.appendChild(progTxt);
    progBox.appendChild(progBar);
    body.appendChild(progBox);

    function onProgress(msg, pct) {
      progBox.hidden = false;
      progTxt.textContent = msg;
      progFill.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
    }

    // Method A1: Cloudflare Pages / Static CDN (Zero Credit Card, Instant Streaming)
    var cdnBox = document.createElement('div');
    cdnBox.className = 'sp-box';
    cdnBox.innerHTML =
      '<b>方法 A1（最快免下載 ZIP・0 信用卡）｜私人靜態 CDN 直連（原版高清 PNG / WebP 自動偵測）</b>' +
      '<div class="sp-credit">用 Cloudflare Pages 免費版連去你私人 GitHub 資源 Repo（無需信用卡、無需綁 R2），貼入你嘅 <code>https://xxx.pages.dev</code> 網址，遊戲會自動識別原版無損高清 PNG 或 WebP 即時串流並自動緩存離線！</div>';
    var cdnInp = document.createElement('input');
    cdnInp.className = 'sp-input';
    cdnInp.placeholder = 'https://your-private-assets.pages.dev';
    cdnInp.value = st.cdnBaseUrl || '';
    var cdnRow = document.createElement('div');
    cdnRow.style.display = 'flex';
    cdnRow.style.gap = '8px';
    cdnRow.style.flexWrap = 'wrap';
    var cdnTestBtn = document.createElement('button');
    cdnTestBtn.type = 'button';
    cdnTestBtn.className = 'sp-btn sp-btn-primary';
    cdnTestBtn.textContent = '⚡ 測試並啟用 CDN 直連';
    cdnTestBtn.addEventListener('click', async function () {
      cdnTestBtn.disabled = true;
      try {
        var res = await global.SPAssets.testCdnBaseUrl(cdnInp.value);
        var fmt = (res.manifest && res.manifest.format) || 'png';
        global.SPAssets.setCdnBaseUrl(res.baseUrl, fmt);
        await refreshAssetBadge();
        renderHeroSection();
        renderModeOptions();
        toast(fmt === 'png' ? '🚀 已啟用原版高清 PNG CDN 極速串流！' : '🚀 已啟用 WebP CDN 極速串流！');
      } catch (err) {
        toast('CDN 連線失敗：' + err.message);
      } finally {
        cdnTestBtn.disabled = false;
      }
    });
    var cdnClrBtn = document.createElement('button');
    cdnClrBtn.type = 'button';
    cdnClrBtn.className = 'sp-btn sp-btn-ghost';
    cdnClrBtn.textContent = '清除';
    cdnClrBtn.addEventListener('click', async function () {
      global.SPAssets.setCdnBaseUrl('');
      cdnInp.value = '';
      await refreshAssetBadge();
      toast('已清除 CDN 直連網址');
    });
    cdnRow.appendChild(cdnTestBtn);
    cdnRow.appendChild(cdnClrBtn);
    cdnBox.appendChild(cdnInp);
    cdnBox.appendChild(cdnRow);
    body.appendChild(cdnBox);

    // Method A2: Google Drive Direct REST API v3 via GIS OAuth (Zero Credit Card, 0 Base64, ~10x faster)
    var savedOAuth = { clientId: '', folderId: '' };
    try { savedOAuth = JSON.parse(localStorage.getItem(DRIVE_OAUTH_KEY) || '{}'); } catch (e) {}
    var oauthBox = document.createElement('div');
    oauthBox.className = 'sp-box';
    oauthBox.innerHTML =
      '<b>方法 A2（繼續用現有 Google Drive・0 信用卡・快 10 倍）｜Google Drive Direct API (OAuth)</b>' +
      '<div class="sp-credit">用免費 Google Cloud OAuth Client ID 直接由瀏覽器 3 線並行下載原生二進制資源包（無 Apps Script Base64 損耗）。</div>';
    var cidInp = document.createElement('input');
    cidInp.className = 'sp-input';
    cidInp.placeholder = '你的 OAuth Client ID (xxx.apps.googleusercontent.com)';
    cidInp.value = savedOAuth.clientId || '';
    var fidInp = document.createElement('input');
    fidInp.className = 'sp-input';
    fidInp.placeholder = 'Google Drive 資源包資料夾 ID（見部署說明）';
    fidInp.value = savedOAuth.folderId || '';
    var oauthBtn = document.createElement('button');
    oauthBtn.type = 'button';
    oauthBtn.className = 'sp-btn sp-btn-primary';
    oauthBtn.textContent = '🚀 Google 登入直連秒載';
    oauthBtn.addEventListener('click', async function () {
      var cid = cidInp.value.trim();
      var fid = fidInp.value.trim();
      if (!cid || !fid) { toast('請填妥 OAuth Client ID 同 Drive 資料夾 ID'); return; }
      try { localStorage.setItem(DRIVE_OAUTH_KEY, JSON.stringify({ clientId: cid, folderId: fid })); } catch (e) {}
      oauthBtn.disabled = true;
      try {
        await global.SPAssets.syncFastFromDriveDirect(cid, fid, onProgress);
        await refreshAssetBadge();
        renderHeroSection();
        renderModeOptions();
        toast('🎉 Drive Direct 秒載完成！BGM 正於背景靜默補載');
        global.SPAssets.syncBackgroundFromDriveDirect(cid, fid, function () {}).then(async function (n) {
          if (n > 0) {
            await refreshAssetBadge();
            toast('🎵 21 首原聲 BGM 與完整音效已於背景載入完成！');
          }
        }).catch(function () {});
      } catch (err) {
        toast('直連同步失敗：' + err.message);
      } finally {
        oauthBtn.disabled = false;
      }
    });
    oauthBox.appendChild(cidInp);
    oauthBox.appendChild(fidInp);
    oauthBox.appendChild(oauthBtn);
    body.appendChild(oauthBox);

    // Method A3: Google Apps Script PIN Bridge
    var savedGas = { url: '', pin: '' };
    try { savedGas = JSON.parse(localStorage.getItem(GAS_CFG_KEY) || '{}'); } catch (e) {}
    var gasBox = document.createElement('div');
    gasBox.className = 'sp-box';
    gasBox.innerHTML =
      '<b>方法 A3｜Google Apps Script PIN 自動載入（WebP 4 線並發）</b>' +
      '<div class="sp-credit">極速包（畫面＋核心音效）：' + (st.instantReady ? '✅ 已就緒' : '⏳ 未同步') +
      ' ｜ 背景包（21首BGM＋全音效）：' + (st.bgReady ? '✅ 已就緒' : '⏳ 未同步') + '</div>';
    var urlInp = document.createElement('input');
    urlInp.className = 'sp-input';
    urlInp.placeholder = 'https://script.google.com/macros/s/.../exec';
    urlInp.value = savedGas.url || '';
    var pinInp = document.createElement('input');
    pinInp.className = 'sp-input';
    pinInp.type = 'password';
    pinInp.placeholder = '你設定的私人 PIN';
    pinInp.value = savedGas.pin || '';

    var syncBtnRow = document.createElement('div');
    syncBtnRow.style.display = 'flex';
    syncBtnRow.style.gap = '8px';
    syncBtnRow.style.flexWrap = 'wrap';

    var syncFastBtn = document.createElement('button');
    syncFastBtn.type = 'button';
    syncFastBtn.className = 'sp-btn sp-btn-ghost';
    syncFastBtn.textContent = '⚡ 儲存並極速同步';
    syncFastBtn.addEventListener('click', async function () {
      var u = urlInp.value.trim();
      var p = pinInp.value.trim();
      if (!u || !p) { toast('請填妥 Apps Script 網址同 PIN'); return; }
      try { localStorage.setItem(GAS_CFG_KEY, JSON.stringify({ url: u, pin: p })); } catch (e) {}
      syncFastBtn.disabled = true;
      try {
        await global.SPAssets.syncFastFromAppsScript(u, p, onProgress);
        await refreshAssetBadge();
        renderHeroSection();
        renderModeOptions();
        toast('🎉 極速載入完成！BGM 正於背景靜默補載');
        runBackgroundBgSync(u, p);
      } catch (err) {
        toast('同步失敗：' + err.message);
      } finally {
        syncFastBtn.disabled = false;
      }
    });

    var syncAllBtn = document.createElement('button');
    syncAllBtn.type = 'button';
    syncAllBtn.className = 'sp-btn sp-btn-ghost';
    syncAllBtn.textContent = '🎵 連同 BGM 一次全部同步';
    syncAllBtn.addEventListener('click', async function () {
      var u = urlInp.value.trim();
      var p = pinInp.value.trim();
      if (!u || !p) { toast('請填妥 Apps Script 網址同 PIN'); return; }
      try { localStorage.setItem(GAS_CFG_KEY, JSON.stringify({ url: u, pin: p })); } catch (e) {}
      syncAllBtn.disabled = true;
      try {
        await global.SPAssets.syncFromAppsScript(u, p, onProgress);
        await refreshAssetBadge();
        renderHeroSection();
        renderModeOptions();
        toast('Google Drive 全部資源＋BGM 同步完成！');
      } catch (err) {
        toast('同步失敗：' + err.message);
      } finally {
        syncAllBtn.disabled = false;
      }
    });
    syncBtnRow.appendChild(syncFastBtn);
    syncBtnRow.appendChild(syncAllBtn);
    gasBox.appendChild(urlInp);
    gasBox.appendChild(pinInp);
    gasBox.appendChild(syncBtnRow);
    body.appendChild(gasBox);

    // Method B: One-click cache from home local server
    if (st.localServer && st.localServer.packsReady) {
      var cacheBox = document.createElement('div');
      cacheBox.className = 'sp-box';
      cacheBox.innerHTML = '<b>方法 B｜屋企 Wi-Fi 一鍵離線緩存入手機</b><div class="sp-credit">iPhone 連住屋企伺服器時撳一下，自動儲晒極速 WebP＋BGM 入手機，出街免開電腦照玩！</div>';
      var cacheBtn = document.createElement('button');
      cacheBtn.type = 'button';
      cacheBtn.className = 'sp-btn sp-btn-primary';
      cacheBtn.textContent = '🏠 一鍵由本機伺服器寫入離線庫';
      cacheBtn.addEventListener('click', async function () {
        cacheBtn.disabled = true;
        try {
          await global.SPAssets.cacheAllFromLocalServer(onProgress);
          await refreshAssetBadge();
          renderHeroSection();
          renderModeOptions();
          toast('全部資源包已離線寫入！');
        } catch (err) {
          toast('失敗：' + err.message);
        } finally {
          cacheBtn.disabled = false;
        }
      });
      cacheBox.appendChild(cacheBtn);
      body.appendChild(cacheBox);
    }

    // Method C: Files App / Drive Multi-ZIP Import
    var zipBox = document.createElement('div');
    zipBox.className = 'sp-box';
    zipBox.innerHTML = '<b>方法 C｜iPhone「檔案 App」手選 Drive 資源包（免 Apps Script）</b><div class="sp-credit">入 Drive <code>11_網頁遊戲專用精簡資源包</code> 多選 <code>fast_01_*.zip</code> 至 <code>fast_05_*.zip</code>（共 30.0 MB）一次匯入即可永久離線玩。</div>';
    var zipLabel = document.createElement('label');
    zipLabel.className = 'sp-btn sp-btn-ghost';
    zipLabel.textContent = '📂 選擇 ZIP 資源包匯入';
    var zipInput = document.createElement('input');
    zipInput.type = 'file';
    zipInput.multiple = true;
    zipInput.accept = '.zip,application/zip';
    zipInput.hidden = true;
    zipInput.addEventListener('change', async function () {
      if (!zipInput.files || !zipInput.files.length) return;
      try {
        var n = await global.SPAssets.importZipFiles(zipInput.files, onProgress);
        await refreshAssetBadge();
        renderHeroSection();
        renderModeOptions();
        toast('成功匯入 ' + n + ' 個資源包！');
      } catch (err) {
        toast('匯入失敗：' + err.message);
      }
    });
    zipLabel.appendChild(zipInput);
    zipBox.appendChild(zipLabel);
    body.appendChild(zipBox);

    if (st.idbFileCount > 0) {
      var clrBtn = document.createElement('button');
      clrBtn.type = 'button';
      clrBtn.className = 'sp-btn sp-btn-danger';
      clrBtn.textContent = '🗑️ 清除本機 IndexedDB 離線資源';
      clrBtn.addEventListener('click', async function () {
        await global.SPAssets.clearAll();
        global.SPSprites.clearCache();
        await refreshAssetBadge();
        toast('已清除本機資源緩存');
        openAssetsModal();
      });
      body.appendChild(clrBtn);
    }

    openModal('📦 資源管理（0 信用卡極速載入／Drive／離線）', body);
  }

  function openHelpModal() {
    var html =
      '<div class="sp-box">' +
      '<b>電腦原版操作（survivalprojectgame.com 預設）</b>' +
      '<div>• 移動：<code>↑ ↓ ← →</code> ｜ 按住奔跑：<code>A</code></div>' +
      '<div>• 攻擊：<code>S</code>（或 <code>Z</code>，可按住連攻） ｜ 遠端射擊：<code>D</code>（或 <code>X</code>，可按住連射）</div>' +
      '<div>• 舉盾防禦：<code>Space</code>（按住減傷＋退後＋反傷） ｜ 魔法轟炸：<code>R</code>（或 <code>C</code>）</div>' +
      '<div>• 底部三格技能：<code>Q</code> 跳躍閃避 ｜ <code>W</code> 精靈爆發 ｜ <code>E</code> 緊急回復</div>' +
      '<div class="sp-credit">（想改用 <b>WASD + Shift + J K L</b> 可按右上角 ⚙️ 設定一鍵切換）</div>' +
      '</div>' +
      '<div class="sp-box">' +
      '<b>iPhone / 觸控操作</b>' +
      '<div>• 左手拖動搖桿（拉到外圈自動衝刺），右手 4 粒金色按鈕：<b>攻擊 / 遠端 / 魔法 / 防禦</b>＋中下 <b>Q W E</b>！</div>' +
      '<div>• Safari 分享選單點 <b>「加入主畫面」</b> 即可全螢幕遊玩。</div>' +
      '</div>';
    openModal('❔ 玩法與操作說明', html);
  }

  async function launchGame() {
    global.SPAudio.unlock();
    document.getElementById('sp-lobby').hidden = true;
    document.getElementById('sp-topbar').hidden = true;
    document.getElementById('sp-game-screen').hidden = false;
    applyControlPrefs();

    await global.SPEngine.startMatch({
      mode: save.selectedMode,
      subMode: save.pvpSub,
      mapId: save.selectedMap,
      questId: save.questChapter,
      charId: save.selectedCharId,
      premium: save.tier === 'premium',
      controlScheme: save.controlScheme,
      save: save
    });
  }

  function returnToLobby() {
    global.SPEngine.stop();
    document.getElementById('sp-game-screen').hidden = true;
    document.getElementById('sp-topbar').hidden = false;
    document.getElementById('sp-lobby').hidden = false;
    global.SPAudio.playBGM('lobby');
    renderWallet();
    renderHeroSection();
    renderModeOptions();
  }

  // Authentic survivalprojectgame.com Skeleton Survival "Level N!" 3-choice card modal
  function showSkeletonUpgradeModal(lv, choices, onChoose) {
    var wrap = document.createElement('div');
    wrap.className = 'sp-skel-modal';

    var ttl = document.createElement('div');
    ttl.className = 'sp-skel-title';
    ttl.textContent = 'Level ' + lv + '!';
    wrap.appendChild(ttl);

    var grid = document.createElement('div');
    grid.className = 'sp-skel-choices';
    choices.forEach(function (ch) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-skel-choice';

      btn.appendChild(createCardArtEl(
        global.SPData.getCardImagePath(ch.cardType || 'sword', ch.cardElem || 'fire', ch.cardLevel || 1),
        'black',
        0,
        'sp-card-art--md'
      ));

      var nm = document.createElement('div');
      nm.className = 'sp-skel-choice-name';
      nm.textContent = ch.name;
      btn.appendChild(nm);

      var ds = document.createElement('div');
      ds.className = 'sp-skel-choice-desc';
      ds.textContent = ch.desc;
      btn.appendChild(ds);

      var lvFoot = document.createElement('div');
      lvFoot.className = 'sp-skel-choice-lv';
      lvFoot.textContent = 'Level ' + (ch.cardLevel || 1);
      btn.appendChild(lvFoot);

      btn.addEventListener('click', function () {
        global.SPAudio.playSFX('audio/sounds/global/card_use.wav', 0.8);
        closeModal();
        onChoose(ch);
      });
      grid.appendChild(btn);
    });
    wrap.appendChild(grid);
    openModal('💀 骷髏生存升級強化', wrap);
  }

  function showResultModal(res) {
    save.stats.matches++;
    if (res.win) save.stats.wins++;
    if (res.mode === 'skeleton' && res.skelWave > save.stats.bestSkeletonWave) {
      save.stats.bestSkeletonWave = res.skelWave;
    }
    save.code += res.rewardCode;
    ['water', 'fire', 'earth', 'wind'].forEach(function (el) {
      save.spirits[el] = (save.spirits[el] || 0) + (res.rewardSpirits[el] || 0);
    });
    save.exp += res.win ? 120 : 50;
    while (save.exp >= save.level * 150) {
      save.exp -= save.level * 150;
      save.level++;
    }
    persistSave();

    var body = document.createElement('div');
    body.innerHTML =
      '<div class="sp-box" style="text-align:center">' +
      '<div style="font-size:24px;font-weight:900;color:' + (res.win ? '#4ade80' : '#f87171') + '">' + (res.win ? '🏆 勝利！' : '⚔️ 戰鬥結束') + '</div>' +
      '<div>' + res.reason + '</div>' +
      '<div>獲得丁當：<b>+' + res.rewardCode + ' 💰</b></div>' +
      '<div>獲得精靈：💧' + (res.rewardSpirits.water || 0) + ' 🔥' + (res.rewardSpirits.fire || 0) + ' ⛰' + (res.rewardSpirits.earth || 0) + ' 🌪' + (res.rewardSpirits.wind || 0) + '</div>' +
      '</div>';

    var btnRow = document.createElement('div');
    btnRow.style.display = 'flex';
    btnRow.style.gap = '10px';
    btnRow.style.justifyContent = 'center';

    var again = document.createElement('button');
    again.type = 'button';
    again.className = 'sp-btn sp-btn-primary';
    again.textContent = '🔄 再玩一場';
    again.addEventListener('click', function () {
      closeModal();
      launchGame();
    });

    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'sp-btn sp-btn-ghost';
    back.textContent = '🏠 返回大廳';
    back.addEventListener('click', function () {
      closeModal();
      returnToLobby();
    });

    btnRow.appendChild(again);
    btnRow.appendChild(back);
    body.appendChild(btnRow);
    openModal('戰鬥結算', body);
  }

  function openPauseModal() {
    var body = document.createElement('div');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '10px';

    var resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'sp-btn sp-btn-primary';
    resume.textContent = '▶ 繼續戰鬥';
    resume.addEventListener('click', closeModal);

    var settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'sp-btn sp-btn-ghost';
    settingsBtn.textContent = '⚙️ 操作與觸控設定';
    settingsBtn.addEventListener('click', function () {
      openSettingsModal();
    });

    var leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'sp-btn sp-btn-danger';
    leave.textContent = '🚪 退出返回大廳';
    leave.addEventListener('click', function () {
      closeModal();
      returnToLobby();
    });

    body.appendChild(resume);
    body.appendChild(settingsBtn);
    body.appendChild(leave);
    openModal('⏸ 遊戲選單', body);
  }

  async function checkAppVersion() {
    if (global.SPEngine && global.SPEngine.isRunning()) return;
    var VER_KEY = 'sp_app_ver';
    try {
      var resp = await fetch('./version.json?t=' + Date.now(), { cache: 'no-cache' });
      if (!resp.ok) return;
      var data = await resp.json();
      var remoteVer = data && data.version ? String(data.version) : '';
      if (!remoteVer) return;
      var localVer = localStorage.getItem(VER_KEY);
      if (!localVer) {
        localStorage.setItem(VER_KEY, remoteVer);
      } else if (localVer !== remoteVer) {
        localStorage.setItem(VER_KEY, remoteVer);
        location.reload();
      }
    } catch (e) {}
  }

  var bgSyncRunning = false;

  async function runBackgroundBgSync(url, pin) {
    if (bgSyncRunning || !url || !pin) return;
    bgSyncRunning = true;
    try {
      var n = await global.SPAssets.syncBackgroundPacks(url, pin, function () {});
      if (n > 0) {
        await refreshAssetBadge();
        if (global.SPAudio && global.SPAudio.getCurrentBgm()) {
          global.SPAudio.playBGM(global.SPAudio.getCurrentBgm());
        }
        toast('🎵 21 首原聲 BGM 與完整音效已於背景載入完成！');
      }
    } catch (e) {
    } finally {
      bgSyncRunning = false;
    }
  }

  async function runAutoFastSync(url, pin) {
    var bar = document.getElementById('sp-autoload-bar');
    var msgEl = document.getElementById('sp-autoload-msg');
    var pctEl = document.getElementById('sp-autoload-pct');
    var fillEl = document.getElementById('sp-autoload-fill');
    if (!bar) return;
    bar.hidden = false;
    try {
      await global.SPAssets.syncFastFromAppsScript(url, pin, function (msg, pct) {
        if (msgEl) msgEl.textContent = '⚡ ' + msg;
        var p = Math.max(0, Math.min(100, pct || 0));
        if (pctEl) pctEl.textContent = p + '%';
        if (fillEl) fillEl.style.width = p + '%';
      });
      await refreshAssetBadge();
      renderHeroSection();
      renderModeOptions();
      toast('🎉 極速載入完成！BGM 正於背景靜默補載');
      setTimeout(function () { if (bar) bar.hidden = true; }, 1400);
      runBackgroundBgSync(url, pin);
    } catch (err) {
      if (msgEl) msgEl.textContent = '⚠️ 自動同步暫停：' + err.message + '（可點右上方 📦 重試）';
    }
  }

  async function boot() {
    setupViewportGuards();
    await checkAppVersion();
    var srv = await global.SPAssets.detectServer();
    var st = await refreshAssetBadge();

    global.SPEngine.init({
      canvas: document.getElementById('sp-game-canvas'),
      miniCanvas: document.getElementById('sp-minimap-canvas'),
      onSkeletonUpgrade: showSkeletonUpgradeModal,
      onMatchEnd: showResultModal
    });

    applyControlPrefs();
    renderWallet();
    renderHeroSection();
    renderModeOptions();
    startPreviewLoop();

    if (!srv && !st.cdnBaseUrl) {
      var savedGas = null;
      try { savedGas = JSON.parse(localStorage.getItem(GAS_CFG_KEY) || 'null'); } catch (e) {}
      if (savedGas && savedGas.url && savedGas.pin) {
        if (!st.instantReady) {
          runAutoFastSync(savedGas.url, savedGas.pin);
        } else if (!st.bgReady) {
          runBackgroundBgSync(savedGas.url, savedGas.pin);
        }
      }
    }

    document.getElementById('sp-modal-close').addEventListener('click', closeModal);
    document.getElementById('sp-btn-assets').addEventListener('click', openAssetsModal);
    document.getElementById('sp-btn-settings').addEventListener('click', openSettingsModal);
    document.getElementById('sp-btn-help').addEventListener('click', openHelpModal);
    document.getElementById('sp-btn-cards').addEventListener('click', function () { openCardsModal(null, null); });
    document.getElementById('sp-btn-shop').addEventListener('click', openShopModal);
    document.getElementById('sp-btn-pets').addEventListener('click', openPetsModal);
    document.getElementById('sp-btn-save').addEventListener('click', openSaveModal);
    document.getElementById('sp-btn-start').addEventListener('click', launchGame);
    document.getElementById('sp-btn-pause').addEventListener('click', openPauseModal);

    document.getElementById('sp-btn-sound').addEventListener('click', function (ev) {
      global.SPAudio.unlock();
      var muted = global.SPAudio.setMuted(!global.SPAudio.isMuted());
      ev.currentTarget.textContent = muted ? '🔇' : '🔊';
      toast(muted ? '已靜音' : '已開啟音效與 BGM');
    });

    document.getElementById('sp-btn-ingame-bgm').addEventListener('click', function () {
      global.SPAudio.unlock();
      var muted = global.SPAudio.setMuted(!global.SPAudio.isMuted());
      toast(muted ? 'BGM 已靜音' : 'BGM 已開啟');
    });

    document.querySelectorAll('#sp-tier-toggle .sp-seg-btn[data-tier]').forEach(function (b) {
      b.addEventListener('click', function () {
        save.tier = b.getAttribute('data-tier');
        persistSave();
        renderHeroSection();
      });
    });

    var randBtn = document.getElementById('sp-btn-random-char');
    if (randBtn) {
      randBtn.addEventListener('click', function () {
        global.SPAudio.unlock();
        global.SPAudio.playSFX('audio/sounds/global/interface/buttonclick.wav', 0.6);
        var list = global.SPData.CHARS;
        var pick = list[Math.floor(Math.random() * list.length)];
        save.selectedCharId = pick.id;
        persistSave();
        renderHeroSection();
      });
    }

    document.querySelectorAll('.sp-equip-slot').forEach(function (slotEl) {
      slotEl.addEventListener('click', function () {
        var slot = slotEl.getAttribute('data-slot');
        if (slot === 'pet') openPetsModal();
        else openCardsModal(slot, save.equipped[slot]);
      });
    });

    document.querySelectorAll('#sp-mode-tabs .sp-mode-card').forEach(function (b) {
      b.addEventListener('click', function () {
        save.selectedMode = b.getAttribute('data-mode');
        persistSave();
        renderModeOptions();
      });
    });

    // Global F8 (My Card), F2 (Settings), Esc (Close Modal / Pause Game)
    window.addEventListener('keydown', function (e) {
      if (e.code === 'F8' && (!global.SPEngine || !global.SPEngine.isRunning())) {
        e.preventDefault();
        if (document.getElementById('sp-modal-backdrop').hidden) openCardsModal(null, null);
      } else if (e.code === 'F2') {
        e.preventDefault();
        if (document.getElementById('sp-modal-backdrop').hidden) openSettingsModal();
      } else if (e.code === 'Escape') {
        var bd = document.getElementById('sp-modal-backdrop');
        if (!bd.hidden) closeModal();
        else if (global.SPEngine && global.SPEngine.isRunning()) openPauseModal();
      }
    });

    document.addEventListener('pointerdown', function firstUnlock() {
      global.SPAudio.unlock();
      if (!global.SPEngine.isRunning() && !global.SPAudio.getCurrentBgm()) {
        global.SPAudio.playBGM('lobby');
      }
      document.removeEventListener('pointerdown', firstUnlock);
    }, { once: true });
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
