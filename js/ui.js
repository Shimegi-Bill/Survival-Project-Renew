(function (global) {
  'use strict';

  var SAVE_KEY = 'sp_private_save_v1';
  var GAS_CFG_KEY = 'sp_private_gas_v1';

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
    ownedCards: [
      { uid: 'starter_w1', type: 'sword', elem: 'water', level: 1 },
      { uid: 'starter_m1', type: 'magic', elem: 'water', level: 1 }
    ],
    equipped: { weapon: 'starter_w1', armor: null, accessory: null, magic: 'starter_m1' },
    ownedPets: ['pet_pig'],
    equippedPet: 'pet_pig',
    stats: { matches: 0, wins: 0, bestSkeletonWave: 0 }
  };

  var save = loadSave();
  var previewTimer = 0;
  var previewFrameTime = 0;

  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_SAVE));
      var parsed = JSON.parse(raw);
      return Object.assign(JSON.parse(JSON.stringify(DEFAULT_SAVE)), parsed);
    } catch (e) {
      return JSON.parse(JSON.stringify(DEFAULT_SAVE));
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

  async function refreshAssetBadge() {
    var st = await global.SPAssets.getStatusSummary();
    var el = document.getElementById('sp-asset-badge');
    if (!el) return st;
    if (st.localServer && st.localServer.assetsReady) {
      el.textContent = st.hasOfflineAssets
        ? '本機伺服器連線中（已離線緩存 ' + st.idbFileCount + ' 檔）'
        : '本機伺服器連線中 · 原圖原聲已就緒';
    } else if (st.hasOfflineAssets) {
      el.textContent = '離線資源已就緒（' + st.importedPacks.length + ' 包 / ' + st.idbFileCount + ' 檔）';
    } else {
      el.textContent = '尚未載入資源包（點右上方 📦 從 Drive 載入）';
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

    // Character tiles
    var strip = document.getElementById('sp-char-strip');
    strip.innerHTML = '';
    global.SPData.CHARS.forEach(function (c) {
      var sid = isPrem ? c.premiumId : c.id;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-char-tile' + (c.id === save.selectedCharId ? ' is-active' : '');
      var img = document.createElement('img');
      img.className = 'sp-char-thumb';
      img.alt = c.name;
      global.SPAssets.getObjectUrl('images/interface/room/char_select/ch_' + sid + '_btn_1_n.png').then(function (u) {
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

    // Tier buttons
    document.querySelectorAll('#sp-tier-toggle .sp-seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tier') === save.tier);
    });

    // Equipment slots
    renderEquipSlots();
    global.SPSprites.preloadCharacter(sheetId);
  }

  function renderEquipSlots() {
    var byUid = {};
    save.ownedCards.forEach(function (c) { byUid[c.uid] = c; });

    ['weapon', 'armor', 'accessory', 'magic'].forEach(function (slot) {
      var box = document.getElementById('sp-slot-' + slot);
      var card = byUid[save.equipped[slot]];
      if (!card) {
        box.innerHTML = '未裝備';
        return;
      }
      var cat = global.SPData.EQUIP_CATALOG.find(function (x) { return x.id === card.type; });
      box.innerHTML = '';
      var img = document.createElement('img');
      img.className = 'sp-slot-img';
      global.SPAssets.getObjectUrl(global.SPData.getCardImagePath(card.type, card.elem, card.level)).then(function (u) {
        if (u) img.src = u;
      });
      var txt = document.createElement('span');
      txt.textContent = 'Lv.' + card.level + ' ' + (cat ? cat.name.split(' ')[0] : card.type);
      box.appendChild(img);
      box.appendChild(txt);
    });

    var petBox = document.getElementById('sp-slot-pet');
    var pdef = global.SPData.PET_DEFS.find(function (p) { return p.id === save.equippedPet; });
    if (!pdef) {
      petBox.innerHTML = '未帶寵物';
    } else {
      petBox.innerHTML = '';
      var pimg = document.createElement('img');
      pimg.className = 'sp-slot-img';
      global.SPAssets.getObjectUrl(pdef.cardImg).then(function (u) { if (u) pimg.src = u; });
      var ptxt = document.createElement('span');
      ptxt.textContent = pdef.name;
      petBox.appendChild(pimg);
      petBox.appendChild(ptxt);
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
      qList.className = 'sp-card-grid';
      global.SPData.QUEST_CHAPTERS.forEach(function (q) {
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'sp-item-card' + (save.questChapter === q.id ? ' is-equipped' : '');
        card.style.cursor = 'pointer';
        var img = document.createElement('img');
        img.className = 'sp-item-img';
        global.SPAssets.getObjectUrl(q.thumb).then(function (u) { if (u) img.src = u; });
        card.appendChild(img);
        var nm = document.createElement('div'); nm.className = 'sp-item-name'; nm.textContent = q.name;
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
      sd.textContent = '無限波次湧入骷髏軍團與石像 Boss！擊敗敵人吸取經驗升級，每次升級可三選一強化卡片！';
      wrap.appendChild(sd);
      wrap.appendChild(buildMapPicker());
    }
  }

  function buildMapPicker() {
    var box = document.createElement('div');
    var ttl = document.createElement('div');
    ttl.className = 'sp-opt-title';
    ttl.textContent = '選擇戰場地圖';
    box.appendChild(ttl);

    var chips = document.createElement('div');
    chips.className = 'sp-opt-chips';
    global.SPData.MAPS.forEach(function (mp) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (save.selectedMap === mp.id ? ' is-active' : '');
      var img = document.createElement('img');
      img.className = 'sp-chip-thumb';
      global.SPAssets.getObjectUrl(mp.thumb).then(function (u) { if (u) img.src = u; });
      var sp = document.createElement('span');
      sp.textContent = mp.name;
      b.appendChild(img);
      b.appendChild(sp);
      b.addEventListener('click', function () {
        save.selectedMap = mp.id;
        persistSave();
        renderModeOptions();
      });
      chips.appendChild(b);
    });
    box.appendChild(chips);
    return box;
  }

  // Modal: Cards & Spirit Fusion
  function openCardsModal(filterSlot) {
    var body = document.createElement('div');
    var info = document.createElement('div');
    info.className = 'sp-credit';
    info.textContent = '點選「裝備」出戰，或用對應屬性精靈＋丁當為卡片升級（Lv.1 → Lv.10）！';
    body.appendChild(info);

    var grid = document.createElement('div');
    grid.className = 'sp-card-grid';
    var eqSet = new Set([save.equipped.weapon, save.equipped.armor, save.equipped.accessory, save.equipped.magic]);

    save.ownedCards.forEach(function (card) {
      var cat = global.SPData.EQUIP_CATALOG.find(function (x) { return x.id === card.type; });
      if (filterSlot && cat && cat.slot !== filterSlot) return;

      var elMeta = global.SPData.ELEM_META[card.elem];
      var item = document.createElement('div');
      item.className = 'sp-item-card' + (eqSet.has(card.uid) ? ' is-equipped' : '');
      var img = document.createElement('img');
      img.className = 'sp-item-img';
      global.SPAssets.getObjectUrl(global.SPData.getCardImagePath(card.type, card.elem, card.level)).then(function (u) {
        if (u) img.src = u;
      });
      item.appendChild(img);

      var nm = document.createElement('div');
      nm.className = 'sp-item-name';
      nm.textContent = elMeta.icon + ' Lv.' + card.level + ' ' + (cat ? cat.name.split(' ')[0] : card.type);
      item.appendChild(nm);

      var btnRow = document.createElement('div');
      btnRow.style.display = 'flex';
      btnRow.style.gap = '4px';

      var eqBtn = document.createElement('button');
      eqBtn.type = 'button';
      eqBtn.className = 'sp-btn ' + (eqSet.has(card.uid) ? 'sp-btn-primary' : 'sp-btn-ghost');
      eqBtn.style.padding = '5px 8px';
      eqBtn.textContent = eqSet.has(card.uid) ? '已裝備' : '裝備';
      eqBtn.addEventListener('click', function () {
        if (cat) save.equipped[cat.slot] = card.uid;
        persistSave();
        renderEquipSlots();
        global.SPAudio.playSFX('audio/sounds/global/card_use.wav', 0.8);
        openCardsModal(filterSlot);
      });
      btnRow.appendChild(eqBtn);

      if (card.level < 10) {
        var cost = global.SPData.getLevelFusionCost(card.level);
        var upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'sp-btn sp-btn-ghost';
        upBtn.style.padding = '5px 8px';
        upBtn.textContent = '合成⬆';
        upBtn.title = '需要 ' + cost.spirits + ' ' + elMeta.name + '精靈 + ' + cost.code + ' 丁當';
        upBtn.addEventListener('click', function () {
          if ((save.spirits[card.elem] || 0) < cost.spirits) {
            toast(elMeta.name + '精靈不足（需 ' + cost.spirits + '）');
            return;
          }
          if (save.code < cost.code) {
            toast('丁當不足（需 ' + cost.code + '）');
            return;
          }
          save.spirits[card.elem] -= cost.spirits;
          save.code -= cost.code;
          card.level += 1;
          persistSave();
          renderWallet();
          renderEquipSlots();
          global.SPAudio.playSFX('audio/sounds/game/card/fusion_up.wav');
          toast('🎉 合成成功！升級至 Lv.' + card.level);
          openCardsModal(filterSlot);
        });
        btnRow.appendChild(upBtn);
      }

      item.appendChild(btnRow);
      grid.appendChild(item);
    });

    body.appendChild(grid);
    openModal('🃏 我的卡片庫與精靈合成', body);
  }

  function openShopModal() {
    var body = document.createElement('div');
    var elemPick = 'fire';
    var bar = document.createElement('div');
    bar.className = 'sp-opt-chips';
    ['water', 'fire', 'earth', 'wind'].forEach(function (el) {
      var m = global.SPData.ELEM_META[el];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sp-chip' + (el === elemPick ? ' is-active' : '');
      b.textContent = m.icon + ' ' + m.name + '屬性';
      b.addEventListener('click', function () {
        elemPick = el;
        bar.querySelectorAll('.sp-chip').forEach(function (x) { x.classList.remove('is-active'); });
        b.classList.add('is-active');
        drawShopItems();
      });
      bar.appendChild(b);
    });
    body.appendChild(bar);

    var grid = document.createElement('div');
    grid.className = 'sp-card-grid';
    body.appendChild(grid);

    function drawShopItems() {
      grid.innerHTML = '';
      global.SPData.EQUIP_CATALOG.forEach(function (cat, idx) {
        var price = 600 + idx * 140;
        var item = document.createElement('div');
        item.className = 'sp-item-card';
        var img = document.createElement('img');
        img.className = 'sp-item-img';
        global.SPAssets.getObjectUrl(global.SPData.getCardImagePath(cat.id, elemPick, 1)).then(function (u) {
          if (u) img.src = u;
        });
        item.appendChild(img);
        var nm = document.createElement('div'); nm.className = 'sp-item-name'; nm.textContent = cat.name;
        var ds = document.createElement('div'); ds.className = 'sp-item-sub'; ds.textContent = cat.desc;
        item.appendChild(nm);
        item.appendChild(ds);
        var buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'sp-btn sp-btn-primary';
        buy.style.padding = '6px 10px';
        buy.textContent = '購買 💰' + price;
        buy.addEventListener('click', function () {
          if (save.code < price) { toast('丁當不足！'); return; }
          save.code -= price;
          var nc = { uid: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), type: cat.id, elem: elemPick, level: 1 };
          save.ownedCards.push(nc);
          save.equipped[cat.slot] = nc.uid;
          persistSave();
          renderWallet();
          renderEquipSlots();
          global.SPAudio.playSFX('audio/sounds/lobbyroom/buy.wav');
          toast('已購買並裝備 ' + cat.name);
        });
        item.appendChild(buy);
        grid.appendChild(item);
      });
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
      var img = document.createElement('img');
      img.className = 'sp-item-img';
      global.SPAssets.getObjectUrl(pdef.cardImg).then(function (u) { if (u) img.src = u; });
      card.appendChild(img);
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
    openModal('🐷 寵物夥伴', body);
  }

  function openSaveModal() {
    var body = document.createElement('div');
    var box = document.createElement('div');
    box.className = 'sp-box';
    box.innerHTML = '<div>匯出或匯入你的遊戲進度（丁當、卡片等級、寵物紀錄）。</div>';

    var expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'sp-btn sp-btn-primary';
    expBtn.textContent = '📤 匯出存檔 (sp_private_save.json)';
    expBtn.addEventListener('click', async function () {
      // English filename + iPhone Share fallback (WEB-15)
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
        var obj = JSON.parse(await f.text());
        save = Object.assign(JSON.parse(JSON.stringify(DEFAULT_SAVE)), obj);
        persistSave();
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

    // Method 1: Google Drive Ultra-Fast Auto-Sync (WebP 4-thread parallel)
    var savedGas = { url: '', pin: '' };
    try { savedGas = JSON.parse(localStorage.getItem(GAS_CFG_KEY) || '{}'); } catch (e) {}

    var gasBox = document.createElement('div');
    gasBox.className = 'sp-box';
    gasBox.innerHTML =
      '<b>方法 A（推薦）｜Google Drive 極速自動載入（WebP 4 線並發）</b>' +
      '<div class="sp-credit">部署好 <code>Code.gs</code> 後，只需輸入一次 Web App 網址同你自定 PIN，以後開 App 免揀 ZIP 自動幾秒載入全部 WebP 畫面＋核心音效，21 首 BGM 於背景靜默補載。</div>' +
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
    syncFastBtn.className = 'sp-btn sp-btn-primary';
    syncFastBtn.textContent = '⚡ 儲存並極速同步（WebP＋核心音效）';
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

    // Method 2: One-click cache from home local server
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

    // Method 3: Files App / Google Drive Multi-ZIP Import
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

    // Clear cache button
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

    openModal('📦 Google Drive 資源管理（三合一載入）', body);
  }

  function openHelpModal() {
    var html =
      '<div class="sp-box">' +
      '<b>電腦鍵盤操作</b>' +
      '<div>• 移動：<code>方向鍵</code> 或 <code>W A S D</code></div>' +
      '<div>• 近戰斬擊：<code>Z</code> 或 <code>J</code></div>' +
      '<div>• 遠程射擊：<code>X</code> 或 <code>K</code></div>' +
      '<div>• 屬性魔法：<code>C</code> 或 <code>L</code>（消耗 MP）</div>' +
      '<div>• 舉盾防禦：<code>V</code>（按住減傷＋反射傷害）</div>' +
      '<div>• 跳躍避開地形：<code>Space</code></div>' +
      '</div>' +
      '<div class="sp-box">' +
      '<b>iPhone / 手機操作</b>' +
      '<div>• 左手拖動虛擬搖桿移動，右手點按 <b>斬 / 射 / 魔 / 防 / 跳</b>！</div>' +
      '<div>• Safari 分享選單點 <b>「加入主畫面」</b> 即可全螢幕遊玩。</div>' +
      '</div>';
    openModal('❔ 玩法與操作說明', html);
  }

  async function launchGame() {
    global.SPAudio.unlock();
    document.getElementById('sp-lobby').hidden = true;
    document.getElementById('sp-topbar').hidden = true;
    document.getElementById('sp-game-screen').hidden = false;

    await global.SPEngine.startMatch({
      mode: save.selectedMode,
      subMode: save.pvpSub,
      mapId: save.selectedMap,
      questId: save.questChapter,
      charId: save.selectedCharId,
      premium: save.tier === 'premium',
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

  function showSkeletonUpgradeModal(lv, choices, onChoose) {
    var body = document.createElement('div');
    var info = document.createElement('div');
    info.className = 'sp-credit';
    info.textContent = '角色升至 Lv.' + lv + '！揀選一張強化卡片繼續戰鬥：';
    body.appendChild(info);

    var grid = document.createElement('div');
    grid.className = 'sp-card-grid';
    choices.forEach(function (ch) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-item-card';
      btn.style.cursor = 'pointer';
      btn.innerHTML = '<div style="font-size:26px">🃏</div><div class="sp-item-name">' + ch.name + '</div><div class="sp-item-sub">' + ch.desc + '</div>';
      btn.addEventListener('click', function () {
        global.SPAudio.playSFX('audio/sounds/global/card_use.wav', 0.8);
        closeModal();
        onChoose(ch);
      });
      grid.appendChild(btn);
    });
    body.appendChild(grid);
    openModal('✨ 升級三選一強化', body);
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

    var leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'sp-btn sp-btn-danger';
    leave.textContent = '🚪 退出返回大廳';
    leave.addEventListener('click', function () {
      closeModal();
      returnToLobby();
    });

    body.appendChild(resume);
    body.appendChild(leave);
    openModal('⏸ 遊戲暫停', body);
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

    renderWallet();
    renderHeroSection();
    renderModeOptions();
    startPreviewLoop();

    // Zero-click auto-load on boot when using public GitHub Pages / iPhone with saved Apps Script config
    if (!srv) {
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

    // Events
    document.getElementById('sp-modal-close').addEventListener('click', closeModal);
    document.getElementById('sp-btn-assets').addEventListener('click', openAssetsModal);
    document.getElementById('sp-btn-help').addEventListener('click', openHelpModal);
    document.getElementById('sp-btn-cards').addEventListener('click', function () { openCardsModal(null); });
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

    document.querySelectorAll('#sp-tier-toggle .sp-seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        save.tier = b.getAttribute('data-tier');
        persistSave();
        renderHeroSection();
      });
    });

    document.querySelectorAll('.sp-equip-slot').forEach(function (slotEl) {
      slotEl.addEventListener('click', function () {
        var slot = slotEl.getAttribute('data-slot');
        if (slot === 'pet') openPetsModal();
        else openCardsModal(slot);
      });
    });

    document.querySelectorAll('#sp-mode-tabs .sp-mode-card').forEach(function (b) {
      b.addEventListener('click', function () {
        save.selectedMode = b.getAttribute('data-mode');
        persistSave();
        renderModeOptions();
      });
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
