(function (global) {
  'use strict';

  var ELEM_META = {
    water: { id: 'water', name: '水', icon: '💧', color: '#38bdf8', strongAgainst: 'fire', weakAgainst: 'earth' },
    fire:  { id: 'fire',  name: '火', icon: '🔥', color: '#fb7185', strongAgainst: 'wind', weakAgainst: 'water' },
    earth: { id: 'earth', name: '土', icon: '⛰', color: '#eab308', strongAgainst: 'water', weakAgainst: 'wind' },
    wind:  { id: 'wind',  name: '風', icon: '🌪️', color: '#4ade80', strongAgainst: 'earth', weakAgainst: 'fire' }
  };

  // Exact 8-direction CCW order verified from character1.json collision2 deltas
  var DIR_VECTORS = [
    [1, 0],
    [0.7071, -0.7071],
    [0, -1],
    [-0.7071, -0.7071],
    [-1, 0],
    [-0.7071, 0.7071],
    [0, 1],
    [0.7071, 0.7071]
  ];

  // 264-frame sprite atlas = 33 blocks of 8 directions
  var CHAR_ANIM = {
    idle:   { blocks: [0, 1], fps: 4, loop: true },
    walk:   { blocks: [2, 3, 4, 5], fps: 9, loop: true },
    run:    { blocks: [6, 7, 8, 9], fps: 12, loop: true },
    melee:  { blocks: [10, 11, 12, 13, 14, 15], activeBlocks: [12, 13], fps: 18, loop: false },
    ranged: { blocks: [16, 17, 18, 19], fireBlock: 17, fps: 14, loop: false },
    guard:  { blocks: [20, 21, 22, 23], fps: 10, loop: true },
    hit:    { blocks: [24], fps: 8, loop: false },
    magic:  { blocks: [25, 26], fps: 10, loop: false },
    jump:   { blocks: [27, 28, 29, 30], fps: 10, loop: false },
    down:   { blocks: [31, 32], fps: 6, loop: false }
  };

  var CHARS = [
    { id: 1,  premiumId: 13, name: '阿龍', en: 'Xyrho',   elem: 'water', sfxDir: 'prince',  role: '均衡劍士 · 三連斬與劍氣', hp: 1050, mp: 120, bp: 100, atk: 78, rng: 62, spd: 235, def: 18 },
    { id: 2,  premiumId: 14, name: '莉雅', en: 'Shamoo',  elem: 'water', sfxDir: 'elf',     role: '精靈弓手 · 高速連射',     hp: 920,  mp: 135, bp: 100, atk: 65, rng: 82, spd: 255, def: 14 },
    { id: 3,  premiumId: 15, name: '刀巴', en: 'Sven',    elem: 'fire',  sfxDir: 'viking',  role: '狂戰斧手 · 強擊破防',     hp: 1240, mp: 100, bp: 110, atk: 96, rng: 58, spd: 215, def: 24 },
    { id: 4,  premiumId: 16, name: '琪琪', en: 'Cream',   elem: 'fire',  sfxDir: 'wizard',  role: '烈焰法師 · 高傷遠距魔法', hp: 880,  mp: 160, bp: 100, atk: 60, rng: 92, spd: 230, def: 12 },
    { id: 5,  premiumId: 17, name: '凱亞', en: 'Roland',  elem: 'wind',  sfxDir: 'ninja',   role: '疾風忍者 · 高速連擊手裏劍', hp: 960,  mp: 125, bp: 115, atk: 74, rng: 78, spd: 280, def: 15 },
    { id: 6,  premiumId: 18, name: '幽草', en: 'Aurelli', elem: 'wind',  sfxDir: 'angel',   role: '聖翼天使 · 輕盈浮空彈幕', hp: 940,  mp: 145, bp: 105, atk: 66, rng: 84, spd: 260, def: 15 },
    { id: 7,  premiumId: 19, name: '凌雲', en: 'Hawk',    elem: 'earth', sfxDir: 'hawk',    role: '重拳武鬥 · 強勁擊退',     hp: 1180, mp: 110, bp: 110, atk: 90, rng: 64, spd: 225, def: 22 },
    { id: 8,  premiumId: 20, name: '小千', en: 'Hazel',   elem: 'earth', sfxDir: 'hazel',   role: '機關少女 · 爆炸彈藥支援', hp: 980,  mp: 135, bp: 100, atk: 70, rng: 86, spd: 240, def: 16 },
    { id: 9,  premiumId: 21, name: '嘉琳', en: 'Cara',    elem: 'fire',  sfxDir: 'cara',    role: '赤焰雙槍 · 敏捷遠程火力', hp: 950,  mp: 130, bp: 105, atk: 68, rng: 88, spd: 255, def: 14 },
    { id: 10, premiumId: 22, name: '辛巴', en: 'Warren',  elem: 'earth', sfxDir: 'warrior', role: '獅心重甲 · 鐵壁反擊',     hp: 1300, mp: 105, bp: 115, atk: 94, rng: 60, spd: 210, def: 28 },
    { id: 11, premiumId: 23, name: '露西', en: 'Lucy',    elem: 'water', sfxDir: 'lucy',    role: '寒冰雙刃 · 靈巧突進',     hp: 1000, mp: 130, bp: 110, atk: 80, rng: 72, spd: 262, def: 16 },
    { id: 12, premiumId: 24, name: '威兒', en: 'Will',    elem: 'wind',  sfxDir: 'darkelf', role: '暗夜精靈 · 疾風連射突刺', hp: 990,  mp: 135, bp: 110, atk: 79, rng: 85, spd: 268, def: 16 }
  ];

  var MAPS = [
    { id: 'map1',       name: '友誼之森', en: 'Wood in Friends',        elem: 'wind',  bgm: 'jungle',    friction: 1.0, thumb: 'images/interface/room/room_mode/map/jungle.png' },
    { id: 'map2',       name: '氷寶寶',   en: 'Ice Ice Baby',           elem: 'water', bgm: 'ice',       friction: 0.38, thumb: 'images/interface/room/room_mode/map/ice.png' },
    { id: 'map3',       name: '海盜船',   en: 'Sea Over Sea',           elem: 'water', bgm: 'pirate',    friction: 1.0, thumb: 'images/interface/room/room_mode/map/pirate.png' },
    { id: 'map4',       name: '流浪者村', en: 'Vagabond Village',       elem: 'earth', bgm: 'street',    friction: 1.0, thumb: 'images/interface/room/room_mode/map/street.png' },
    { id: 'map5',       name: '黑火翼谷', en: 'Valley of Dark Flame',   elem: 'fire',  bgm: 'valley',    friction: 1.0, thumb: 'images/interface/room/room_mode/map/valley.png' },
    { id: 'map6',       name: '風之神殿', en: 'Stairway to Wind',       elem: 'wind',  bgm: 'sanctuary', friction: 1.0, thumb: 'images/interface/room/room_mode/map/sanctuary.png' },
    { id: 'map_soccer', name: '競技足球場', en: 'Survival Stadium',     elem: 'earth', bgm: 'colosseum', friction: 1.0, thumb: 'images/interface/room/room_mode/map/soccer.png' }
  ];

  var PVP_SUBMODES = [
    { id: 'survival', name: '生存混戰', desc: '全場大亂鬥，先達 8 擊殺或時間結束最多分者勝' },
    { id: 'team',     name: '團隊對戰', desc: '2v2 紅藍組隊，擊倒敵隊全員或積分領先獲勝' },
    { id: 'duel',     name: '1v1 決鬥', desc: '單挑強敵 AI，3 命制一決勝負' },
    { id: 'king',     name: '生存之王', desc: '擊倒王者奪取皇冠，持皇冠累積分數最快獲勝' }
  ];

  var QUEST_CHAPTERS = [
    {
      id: 'dungeon',
      name: '死亡地宮討伐',
      mapId: 'map4',
      bgm: 'dungeon',
      bossBgm: 'tm_boss_dungeon',
      thumb: 'images/interface/room/room_mode/map/dquest_1.png',
      desc: '清理骷髏軍團與石像守衛，最終討伐魔王巴洛克',
      waves: [
        [{ type: 'slime_blue', count: 4 }, { type: 'skeleton_soldier', count: 3 }],
        [{ type: 'skeleton_soldier', count: 4 }, { type: 'skeleton_archer', count: 3 }],
        [{ type: 'stone_golem', count: 2 }, { type: 'skeleton_gold_soldier', count: 3 }, { type: 'barlog_npc', count: 1, isBoss: true }]
      ]
    },
    {
      id: 'forest',
      name: '奇異森林試煉',
      mapId: 'map1',
      bgm: 'forest',
      bossBgm: 'tm_boss_forest',
      thumb: 'images/interface/room/room_mode/map/forest_quest_1.png',
      desc: '迎戰哥布林薩滿、獸人狂戰士與遠古石像怪',
      waves: [
        [{ type: 'slime_yellow', count: 4 }, { type: 'goblin', count: 4 }],
        [{ type: 'goblin_shaman', count: 3 }, { type: 'orc', count: 3 }, { type: 'orc_berserk', count: 2 }],
        [{ type: 'gargoyle', count: 2 }, { type: 'stone_golem', count: 1, isBoss: true }]
      ]
    },
    {
      id: 'flame',
      name: '火山赤龍殿堂',
      mapId: 'map5',
      bgm: 'flame',
      bossBgm: 'dragon',
      thumb: 'images/interface/room/room_mode/map/frame_quest_1.png',
      desc: '穿越熔岩巨人與地獄犬防線，挑戰終極赤焰火龍！',
      waves: [
        [{ type: 'slime_red', count: 4 }, { type: 'cerberus', count: 3 }],
        [{ type: 'magma_golem', count: 2 }, { type: 'gargoyle', count: 3 }],
        [{ type: 'magma_golem', count: 1 }, { type: 'red_dragon', count: 1, isBoss: true }]
      ]
    }
  ];

  var MONSTER_DEFS = {
    slime_blue:            { name: '藍史萊姆', hp: 180,  atk: 26, spd: 110, range: 46, ranged: false, elem: 'water', rewardCode: 60,  exp: 25, is8Dir: false, sfx: 'audio/sounds/game/npc_sound/slime', atkSfx: null },
    slime_red:             { name: '紅史萊姆', hp: 220,  atk: 32, spd: 120, range: 46, ranged: false, elem: 'fire',  rewardCode: 75,  exp: 30, is8Dir: false, sfx: 'audio/sounds/game/npc_sound/slime', atkSfx: null },
    slime_yellow:          { name: '黃史萊姆', hp: 200,  atk: 28, spd: 125, range: 46, ranged: false, elem: 'earth', rewardCode: 70,  exp: 28, is8Dir: false, sfx: 'audio/sounds/game/npc_sound/slime', atkSfx: null },
    goblin:                { name: '哥布林',   hp: 280,  atk: 40, spd: 145, range: 58, ranged: false, elem: 'earth', rewardCode: 100, exp: 40, is8Dir: true,  atkStart: 88, sfx: 'audio/sounds/game/npc_sound/goblin', atkSfx: 'attack1.wav' },
    goblin_shaman:         { name: '哥布林薩滿', hp: 250, atk: 44, spd: 120, range: 260, ranged: true, elem: 'fire', rewardCode: 130, exp: 50, is8Dir: true, atkStart: 88, sfx: 'audio/sounds/game/npc_sound/goblin_shaman', atkSfx: 'attack2.wav' },
    orc:                   { name: '獸人戰士', hp: 420,  atk: 55, spd: 130, range: 66, ranged: false, elem: 'earth', rewardCode: 150, exp: 60, is8Dir: true,  atkStart: 88, sfx: 'audio/sounds/game/npc_sound/orc', atkSfx: 'attack1.wav' },
    orc_berserk:           { name: '狂暴獸人', hp: 520,  atk: 68, spd: 155, range: 68, ranged: false, elem: 'fire',  rewardCode: 190, exp: 75, is8Dir: true,  atkStart: 88, sfx: 'audio/sounds/game/npc_sound/orc_berserk', atkSfx: 'attack1.wav' },
    skeleton_soldier:      { name: '骷髏兵',   hp: 260,  atk: 42, spd: 148, range: 58, ranged: false, elem: 'earth', rewardCode: 110, exp: 45, is8Dir: true,  atkStart: 72, sfx: 'audio/sounds/game/npc_sound/skeleton/soldier', atkSfx: 'attack.wav' },
    skeleton_archer:       { name: '骷髏弓手', hp: 230,  atk: 38, spd: 130, range: 300, ranged: true, elem: 'wind',  rewardCode: 125, exp: 50, is8Dir: true,  atkStart: 72, sfx: 'audio/sounds/game/npc_sound/skeleton/archer', atkSfx: 'attack.wav' },
    skeleton_gold_soldier: { name: '黃金骷髏', hp: 480,  atk: 64, spd: 165, range: 64, ranged: false, elem: 'fire',  rewardCode: 220, exp: 90, is8Dir: true,  atkStart: 72, sfx: 'audio/sounds/game/npc_sound/skeleton/soldier', atkSfx: 'attack.wav' },
    stone_golem:           { name: '石像怪',   hp: 1600, atk: 92, spd: 105, range: 86, ranged: false, elem: 'earth', rewardCode: 550, exp: 200, is8Dir: true, atkStart: 72, sfx: 'audio/sounds/game/npc_sound/stone_golem', atkSfx: 'attack1.wav' },
    gargoyle:              { name: '石像鬼',   hp: 620,  atk: 66, spd: 165, range: 260, ranged: true, elem: 'wind',  rewardCode: 280, exp: 110, is8Dir: true, atkStart: 0, sfx: 'audio/sounds/game/npc_sound/gargoyle', atkSfx: 'attack2.wav' },
    magma_golem:           { name: '熔岩巨人', hp: 1150, atk: 88, spd: 115, range: 88, ranged: false, elem: 'fire',  rewardCode: 420, exp: 160, is8Dir: true, atkStart: 80, sfx: 'audio/sounds/game/npc_sound/magma_golem', atkSfx: 'attack2.wav' },
    cerberus:              { name: '地獄三頭犬', hp: 460, atk: 62, spd: 185, range: 66, ranged: false, elem: 'fire',  rewardCode: 190, exp: 80, is8Dir: true,  atkStart: 72, sfx: 'audio/sounds/game/npc_sound/cerberus', atkSfx: 'attack2.wav' },
    barlog_npc:            { name: '魔王巴洛克', hp: 2400, atk: 108, spd: 140, range: 280, ranged: true, elem: 'fire', rewardCode: 1100, exp: 420, is8Dir: false, sfx: 'audio/sounds/game/npc_sound/barlog', atkSfx: 'attack2.wav' },
    red_dragon:            { name: '赤焰火龍', hp: 3400, atk: 125, spd: 135, range: 360, ranged: true, elem: 'fire', rewardCode: 1800, exp: 650, is8Dir: false, isDragon: true, sfx: 'audio/sounds/game/npc_sound/red_dragon', atkSfx: 'attack2.wav' }
  };

  var PET_DEFS = [
    { id: 'pet_pig',         name: '幸運花豬', cardImg: 'images/global/card/card_image/pet/l/pig.png',         desc: '自動吸取場地掉落的屬性精靈與丁當金幣！', cost: 2500 },
    { id: 'pet_fire_dragon', name: '迷你火龍', cardImg: 'images/global/card/card_image/pet/l/fire_dragon.png', desc: '跟隨主人並主動噴射小火球攻擊附近敵人！',   cost: 4200 }
  ];

  // Equipment card slot types matching gold_black/level1..10/l/{elem}/{type}.png
  var EQUIP_CATALOG = [
    { id: 'sword',   slot: 'weapon',    name: '疾風劍 / 精靈劍', desc: '提升攻擊速度與連擊手感' },
    { id: 'axe',     slot: 'weapon',    name: '重擊戰斧',       desc: '大幅提升近戰傷害與擊退' },
    { id: 'wand',    slot: 'weapon',    name: '魔導法杖',       desc: '大幅強化遠距離與魔法威力' },
    { id: 'bow',     slot: 'weapon',    name: '連射長弓',       desc: '加快遠程彈道速度與射速' },
    { id: 'armor',   slot: 'armor',     name: '守護鎧甲',       desc: '減少受到的傷害並提升 HP' },
    { id: 'shield',  slot: 'armor',     name: '反射圓盾',       desc: '減傷＋舉盾防禦反彈傷害' },
    { id: 'boots',   slot: 'accessory', name: '加速戰靴',       desc: '提升移動與衝刺速度' },
    { id: 'pendant', slot: 'accessory', name: '精靈項鍊',       desc: '持續加速 HP / MP / BP 回復' },
    { id: 'magic',   slot: 'magic',     name: '元素魔法卡',     desc: '施放 Lv1-9 屬性大魔法轟炸' }
  ];

  var SURVIVAL_UPGRADES = [
    { id: 'atk_up',   name: '劍氣增幅', desc: '近戰與遠程攻擊傷害 +20%', apply: function (b) { b.atkMul += 0.20; } },
    { id: 'spd_up',   name: '疾風步法', desc: '移動速度 +15%、攻擊冷卻 -12%', apply: function (b) { b.spdMul += 0.15; b.cdMul *= 0.88; } },
    { id: 'hp_up',    name: '生命湧泉', desc: '最大 HP +250 並立即回復 350 HP', apply: function (b) { b.maxHpBonus += 250; b.healNow += 350; } },
    { id: 'mp_regen', name: '魔力共鳴', desc: 'MP 回復速度 +50%、魔法傷害 +25%', apply: function (b) { b.mpRegenMul += 0.5; b.magMul += 0.25; } },
    { id: 'multishot',name: '三重彈幕', desc: '遠程射擊追加額外彈道扇形齊射', apply: function (b) { b.extraShots = Math.min(2, (b.extraShots || 0) + 1); } },
    { id: 'crit_up',  name: '會心一擊', desc: '暴擊機率 +20%（暴擊 1.6 倍傷害）', apply: function (b) { b.critChance += 0.20; } },
    { id: 'lifesteal',name: '吸血斬擊', desc: '每次近戰命中回復 18 HP', apply: function (b) { b.lifeSteal += 18; } },
    { id: 'armor_up', name: '石魔護體', desc: '減傷 +15%，被擊中大幅減少硬直', apply: function (b) { b.dmgReduce = Math.min(0.6, b.dmgReduce + 0.15); } },
    { id: 'cd_magic', name: '瞬發詠唱', desc: '魔法 MP 消耗 -25%、冷卻 -20%', apply: function (b) { b.mpCostMul *= 0.75; b.magCdMul *= 0.8; } }
  ];

  function getCardImagePath(typeId, elem, level) {
    var lv = Math.max(1, Math.min(10, level || 1));
    var el = ELEM_META[elem] ? elem : 'fire';
    return 'images/global/card/card_image/gold_black/level' + lv + '/l/' + el + '/' + typeId + '.png';
  }

  function getElementAdvantage(atkElem, defElem) {
    if (!atkElem || !defElem || atkElem === defElem) return 1.0;
    var info = ELEM_META[atkElem];
    if (!info) return 1.0;
    if (info.strongAgainst === defElem) return 1.25;
    if (info.weakAgainst === defElem) return 0.85;
    return 1.0;
  }

  function getLevelFusionCost(currentLevel) {
    var lv = Math.max(1, currentLevel);
    return {
      spirits: lv * 3,
      code: lv * 450,
      rate: Math.max(0.45, 1.0 - (lv - 1) * 0.06)
    };
  }

  global.SPData = {
    ELEM_META: ELEM_META,
    DIR_VECTORS: DIR_VECTORS,
    CHAR_ANIM: CHAR_ANIM,
    CHARS: CHARS,
    MAPS: MAPS,
    PVP_SUBMODES: PVP_SUBMODES,
    QUEST_CHAPTERS: QUEST_CHAPTERS,
    MONSTER_DEFS: MONSTER_DEFS,
    PET_DEFS: PET_DEFS,
    EQUIP_CATALOG: EQUIP_CATALOG,
    SURVIVAL_UPGRADES: SURVIVAL_UPGRADES,
    getCardImagePath: getCardImagePath,
    getElementAdvantage: getElementAdvantage,
    getLevelFusionCost: getLevelFusionCost
  };
})(window);
