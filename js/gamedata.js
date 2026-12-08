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
    { id: 'map1',       name: '友誼之森',   en: 'Wood in Friends',        elem: 'wind',  bgm: 'jungle',    friction: 1.0,  thumb: 'images/interface/room/room_mode/map/jungle.png',         desc: '精靈之樹與惡魔之樹共存的森林，中央河流可由跳躍或高速衝刺越過。' },
    { id: 'map2',       name: '氷寶寶',     en: 'Ice Ice Baby',           elem: 'water', bgm: 'ice',       friction: 0.38, thumb: 'images/interface/room/room_mode/map/ice.png',            desc: '氷面摩擦力極低、移動會滑行，牆壁可反射遠距攻擊，遠程走位占優。' },
    { id: 'map3',       name: '海盜船',     en: 'Sea Over Sea',           elem: 'water', bgm: 'pirate',    friction: 1.0,  thumb: 'images/interface/room/room_mode/map/pirate.png',         desc: '狹窄甲板決戰，海浪環繞四周，極考驗近戰壓迫與格擋反擊時機。' },
    { id: 'map4',       name: '流浪者村',   en: 'Vagabond Village',       elem: 'earth', bgm: 'street',    friction: 1.0,  thumb: 'images/interface/room/room_mode/map/street.png',         desc: '石砌街巷與迷宮地形交錯，適合游擊迂迴與卡視角奇襲。' },
    { id: 'map5',       name: '黑火翼谷',   en: 'Valley of Dark Flame',   elem: 'fire',  bgm: 'valley',    friction: 1.0,  thumb: 'images/interface/room/room_mode/map/valley.png',         desc: '熔岩裂縫四伏的火焰峽谷，踏入危險熔岩區域會持續扣血。' },
    { id: 'map6',       name: '風之神殿',   en: 'Stairway to Wind',       elem: 'wind',  bgm: 'sanctuary', friction: 1.0,  thumb: 'images/interface/room/room_mode/map/sanctuary.png',      desc: '懸浮天際的遺蹟神殿，開闊高台適合空中突擊與範圍魔法對轟。' },
    { id: 'map_soccer', name: '競技足球場', en: 'Survival Stadium',       elem: 'earth', bgm: 'colosseum', friction: 1.0,  thumb: 'images/interface/room/room_mode/map/colosseum.png',      desc: '開闊對戰競技場，正面交鋒毫無遮掩，考驗純粹操作與連招。' }
  ];

  var PVP_SUBMODES = [
    { id: 'survival', name: '生存混戰', desc: '全場大亂鬥，先達 8 擊殺或時間結束最多分者勝' },
    { id: 'team',     name: '團隊對戰', desc: '2v2 紅藍組隊，擊倒敵隊全員或積分領先獲勝' },
    { id: 'duel',     name: '1v1 決鬥', desc: '單挑強敵 AI，3 命制一決勝負' },
    { id: 'king',     name: '生存之王', desc: '擊倒王者奪取皇冠（自帶 1.35 倍必殺暴擊），先滿分勝' }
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
    {
      id: 'pet_pig',
      name: '幸運花豬',
      sprite: 'pet_pig',
      cardImg: 'images/global/card/card_image/pet/l/pig.png',
      desc: '場地出現精靈與丁當金幣時自動衝上前回收，幫你輕鬆執資源！',
      cost: 2500
    },
    {
      id: 'pet_fire_dragon',
      name: '迷你火龍',
      sprite: 'pet_fire_dragon',
      cardImg: 'images/global/card/card_image/pet/l/fire_dragon.png',
      desc: '緊隨主人並主動噴射小火球攻擊附近敵人，提供持續火屬性火力！',
      cost: 4200
    },
    {
      id: 'pet_slime_blue',
      name: '天使水史萊姆',
      sprite: 'slime_blue',
      cardImg: 'images/global/card/card_image/pet/l/angel_slime_blue.png',
      desc: '自動吸取場地精靈，並每 3.5 秒為主人回復 35 HP 與 8 MP！',
      cost: 3000
    }
  ];

  // Official 3 card slots: weapon (武器), armor (防具/盾/鞋/飾品), magic (魔法)
  var EQUIP_CATALOG = [
    {
      id: 'sword',
      slot: 'weapon',
      slotLabel: '武器卡',
      name: '精靈劍',
      price: 1200,
      desc: '提升近戰攻擊速度與流暢連擊（同屬性額外 +8% 攻擊加成）。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.14) * (grade === 'gold' ? 1.15 : 1);
        return '近戰 +' + Math.round(16 * mult) + ' · 攻速 +' + (4 + lv * 2) + '%';
      }
    },
    {
      id: 'axe',
      slot: 'weapon',
      slotLabel: '武器卡',
      name: '重擊戰斧',
      price: 1400,
      desc: '大幅增強近戰破壞力與擊退效果，一斧劈退圍攻敵人。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.14) * (grade === 'gold' ? 1.15 : 1);
        return '近戰 +' + Math.round(22 * mult) + ' · 擊退強化';
      }
    },
    {
      id: 'bow',
      slot: 'weapon',
      slotLabel: '武器卡',
      name: '疾風長弓',
      price: 1300,
      desc: '加快遠距離射擊頻率與彈道飛行速度。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.14) * (grade === 'gold' ? 1.15 : 1);
        return '遠程 +' + Math.round(20 * mult) + ' · 射速 +' + (4 + lv * 2) + '%';
      }
    },
    {
      id: 'wand',
      slot: 'weapon',
      slotLabel: '武器卡',
      name: '魔導法杖',
      price: 1500,
      desc: '全面強化遠距彈幕威力與魔法傷害，法師與弓手首選。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.14) * (grade === 'gold' ? 1.15 : 1);
        return '遠程 +' + Math.round(24 * mult) + ' · 魔傷 +' + (5 + lv * 2) + '%';
      }
    },
    {
      id: 'armor',
      slot: 'armor',
      slotLabel: '防具卡',
      name: '守護鎧甲',
      price: 1100,
      desc: '增加最大 HP 與物理防禦，減少受到傷害與被擊硬直時間。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.14) * (grade === 'gold' ? 1.15 : 1);
        return 'HP +' + Math.round(180 * mult) + ' · 防禦 +' + Math.round(10 * mult);
      }
    },
    {
      id: 'shield',
      slot: 'armor',
      slotLabel: '防具卡',
      name: '反傷圓盾',
      price: 1100,
      desc: '強化舉盾減傷，成功格擋時將 25% 傷害反彈給攻擊者。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.14) * (grade === 'gold' ? 1.15 : 1);
        return 'HP +' + Math.round(140 * mult) + ' · 防禦 +' + Math.round(12 * mult) + ' · 反傷';
      }
    },
    {
      id: 'boots',
      slot: 'armor',
      slotLabel: '防具卡',
      name: '疾風戰靴',
      price: 1200,
      desc: '大幅提升移動與衝刺機動性，兼顧適量體力與閃避節奏。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.12) * (grade === 'gold' ? 1.15 : 1);
        return '移速 +' + Math.round(32 * mult) + ' · HP +' + Math.round(90 * mult);
      }
    },
    {
      id: 'pendant',
      slot: 'armor',
      slotLabel: '防具卡',
      name: '精靈垂飾',
      price: 1300,
      desc: '提升 MP 上限與自然魔力恢復速度，支援高頻率魔法轟炸。',
      statSummary: function (lv, grade) {
        var mult = (1 + (lv - 1) * 0.12) * (grade === 'gold' ? 1.15 : 1);
        return 'MP +' + Math.round(35 * mult) + ' · 回魔 +' + Math.round(15 * mult) + '%';
      }
    },
    {
      id: 'magic',
      slot: 'magic',
      slotLabel: '魔法卡',
      name: '元素魔法卡',
      price: 1800,
      desc: '按 R 鍵釋放對應 Lv.1~Lv.9 屬性必殺大魔法（貫通範圍轟炸）。',
      statSummary: function (lv, grade) {
        var mLv = Math.min(9, lv);
        var b = grade === 'gold' ? ' · 金卡 +15%' : '';
        return 'Lv.' + mLv + ' 屬性大魔法' + b;
      }
    }
  ];

  // Official special skills (S1 -> S5 from Skill Fusion)
  var CARD_SKILLS = [
    { level: 1, name: '致命一擊強化', desc: '暴擊機率 +6%，必殺傷害 +30%（技能 Lv.1）' },
    { level: 2, name: '魔力節省紋章', desc: '暴擊 +9%，魔法消耗 -15%，防禦反彈 +8%（技能 Lv.2）' },
    { level: 3, name: '精靈共振共鳴', desc: '暴擊 +12%，MP 回復 +20%，魔法消耗 -25%（技能 Lv.3）' },
    { level: 4, name: '加速魔鞋附魔', desc: '暴擊 +15%，移動加速 +10%，防禦反彈 +16%（技能 Lv.4）' },
    { level: 5, name: '大師極限覚醒', desc: '暴擊 +20%，必殺傷害 +50%，MP 消耗 -35%（技能 Lv.5）' }
  ];

  // Skeleton Survival level-up 3-choice upgrades mapped to authentic 50x93 card visuals
  var SURVIVAL_UPGRADES = [
    { id: 'atk_up',   cardType: 'sword',   cardElem: 'fire',  cardLevel: 3, name: '火屬性劍 · 劍氣增幅', desc: '近戰與遠程攻擊傷害 +20%', apply: function (b) { b.atkMul += 0.20; } },
    { id: 'spd_up',   cardType: 'boots',   cardElem: 'wind',  cardLevel: 2, name: '風屬性靴 · 疾風步法', desc: '移動速度 +15%、攻擊冷卻 -12%', apply: function (b) { b.spdMul += 0.15; b.cdMul *= 0.88; } },
    { id: 'hp_up',    cardType: 'pendant', cardElem: 'water', cardLevel: 1, name: '水屬性垂飾 · 生命湧泉', desc: '最大 HP +250 並立即回復 350 HP', apply: function (b) { b.maxHpBonus += 250; b.healNow += 350; } },
    { id: 'mp_regen', cardType: 'wand',    cardElem: 'water', cardLevel: 1, name: '水屬性法杖 · 魔力共鳴', desc: 'MP 回復速度 +50%、魔法傷害 +25%', apply: function (b) { b.mpRegenMul += 0.5; b.magMul += 0.25; } },
    { id: 'multishot',cardType: 'bow',     cardElem: 'earth', cardLevel: 3, name: '土屬性弓 · 三重彈幕', desc: '每次遠程射擊追加額外箭矢齊射', apply: function (b) { b.extraShots = Math.min(2, (b.extraShots || 0) + 1); } },
    { id: 'crit_up',  cardType: 'axe',     cardElem: 'fire',  cardLevel: 4, name: '火屬性斧 · 會心一擊', desc: '暴擊機率 +20%（暴擊造成 1.6 倍傷害）', apply: function (b) { b.critChance += 0.20; } },
    { id: 'lifesteal',cardType: 'pendant', cardElem: 'fire',  cardLevel: 3, name: '火屬性垂飾 · 吸血斬擊', desc: '每次近戰命中吸取 18 HP 回復自身', apply: function (b) { b.lifeSteal += 18; } },
    { id: 'armor_up', cardType: 'armor',   cardElem: 'earth', cardLevel: 2, name: '土屬性鎧甲 · 石魔護體', desc: '受到所有傷害 -15% 並提升硬直抗性', apply: function (b) { b.dmgReduce = Math.min(0.6, b.dmgReduce + 0.15); } },
    { id: 'cd_magic', cardType: 'magic',   cardElem: 'wind',  cardLevel: 5, name: '風屬性魔法 · 瞬發詠唱', desc: '魔法 MP 消耗 -25%、施放冷卻 -20%', apply: function (b) { b.mpCostMul *= 0.75; b.magCdMul *= 0.8; } }
  ];

  function getCardImagePath(typeId, elem, level) {
    var lv = Math.max(1, Math.min(10, level || 1));
    var el = ELEM_META[elem] ? elem : 'fire';
    return 'images/global/card/card_image/gold_black/level' + lv + '/l/' + el + '/' + typeId + '.png';
  }

  function getCardFramePath(grade) {
    if (grade === 'gold') return 'images/global/card/out_line/l/gold.png';
    if (grade === 'pet') return 'images/global/card/out_line/l/pet.png';
    return 'images/global/card/out_line/l/black.png';
  }

  function getCharSelectCardPath(sheetId, selected) {
    return 'images/interface/room/char_select/ch_' + sheetId + '_btn_1_' + (selected ? 'c' : 'n') + '.png';
  }

  function getCardSkillDesc(skillLevel) {
    var lv = Math.max(0, Math.min(5, skillLevel || 0));
    if (lv === 0) return '尚未附加特殊技能（可經「技能合成」隨機獲得 S1~S5）';
    return CARD_SKILLS[lv - 1].name + '：' + CARD_SKILLS[lv - 1].desc;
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

  function getSkillFusionCost(skillLevel) {
    var lv = Math.max(0, skillLevel || 0);
    return {
      spirits: 4 + lv * 2,
      code: 600 + lv * 400,
      rate: Math.max(0.50, 0.92 - lv * 0.08)
    };
  }

  function getGoldUpgradeCost(cardLevel) {
    var lv = Math.max(1, cardLevel || 1);
    return {
      spirits: 6 + lv,
      code: 1500 + lv * 250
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
    CARD_SKILLS: CARD_SKILLS,
    SURVIVAL_UPGRADES: SURVIVAL_UPGRADES,
    getCardImagePath: getCardImagePath,
    getCardFramePath: getCardFramePath,
    getCharSelectCardPath: getCharSelectCardPath,
    getCardSkillDesc: getCardSkillDesc,
    getElementAdvantage: getElementAdvantage,
    getLevelFusionCost: getLevelFusionCost,
    getSkillFusionCost: getSkillFusionCost,
    getGoldUpgradeCost: getGoldUpgradeCost
  };
})(window);
