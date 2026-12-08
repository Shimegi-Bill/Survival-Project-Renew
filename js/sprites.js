(function (global) {
  'use strict';

  var sheetCache = new Map();
  var sheetPending = new Map();
  var MAX_SHEETS = 70;

  async function loadSheet(baseNoExt) {
    if (!baseNoExt) return null;
    if (sheetCache.has(baseNoExt)) {
      var val = sheetCache.get(baseNoExt);
      sheetCache.delete(baseNoExt);
      sheetCache.set(baseNoExt, val);
      return val;
    }
    if (sheetPending.has(baseNoExt)) return sheetPending.get(baseNoExt);

    var prom = (async function () {
      try {
        var json = await global.SPAssets.getJson(baseNoExt + '.json');
        var img = await global.SPAssets.getImage(baseNoExt + '.png');
        if (!json || !img || !Array.isArray(json.frames)) return null;
        var res = { img: img, frames: json.frames, base: baseNoExt };
        if (sheetCache.has(baseNoExt)) sheetCache.delete(baseNoExt);
        sheetCache.set(baseNoExt, res);
        while (sheetCache.size > MAX_SHEETS) {
          var oldest = sheetCache.keys().next().value;
          sheetCache.delete(oldest);
        }
        return res;
      } catch (e) {
        return null;
      } finally {
        sheetPending.delete(baseNoExt);
      }
    })();
    sheetPending.set(baseNoExt, prom);
    return prom;
  }

  function drawFrame(ctx, sheet, frameIdx, x, y, opts) {
    if (!sheet || !sheet.img || !sheet.frames.length) return false;
    var idx = ((frameIdx % sheet.frames.length) + sheet.frames.length) % sheet.frames.length;
    var fr = sheet.frames[idx];
    if (!fr || !fr.rect) return false;

    var r = fr.rect;
    var sx = r[0], sy = r[1], sw = r[2] - r[0], sh = r[3] - r[1];
    if (sw <= 0 || sh <= 0) return false;

    // Clamp to texture bounds
    if (sx < 0) sx = 0;
    if (sy < 0) sy = 0;
    if (sx + sw > sheet.img.width) sw = sheet.img.width - sx;
    if (sy + sh > sheet.img.height) sh = sheet.img.height - sy;
    if (sw <= 0 || sh <= 0) return false;

    var hs = fr.hotspot || [sw * 0.5, sh * 0.75];
    var scale = (opts && opts.scale) || 1;
    var dx = Math.round(x - hs[0] * scale);
    var dy = Math.round(y - hs[1] * scale - ((opts && opts.z) || 0));

    ctx.save();
    if (opts && opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts && opts.flash) ctx.filter = 'brightness(2.2) saturate(1.4)';
    ctx.drawImage(sheet.img, sx, sy, sw, sh, dx, dy, sw * scale, sh * scale);
    ctx.restore();
    return true;
  }

  function getCharFrameIndex(animName, elapsedSec, dir) {
    var anim = global.SPData.CHAR_ANIM[animName] || global.SPData.CHAR_ANIM.idle;
    var blocks = anim.blocks;
    var step = Math.floor(elapsedSec * anim.fps);
    var bIdx = anim.loop ? blocks[step % blocks.length] : blocks[Math.min(blocks.length - 1, step)];
    var d = ((dir % 8) + 8) % 8;
    return bIdx * 8 + d;
  }

  function getMonsterFrameIndex(def, animName, elapsedSec, dir) {
    var total = def.totalFrames || 64;
    if (!def.is8Dir) {
      var fps = animName === 'attack' ? 10 : 8;
      return Math.floor(elapsedSec * fps) % total;
    }
    var d = ((dir % 8) + 8) % 8;
    var blocksCount = Math.max(1, Math.floor(total / 8));
    var b = 0;
    if (animName === 'attack' && def.atkStart !== undefined) {
      var atkBaseBlock = Math.floor(def.atkStart / 8);
      var span = Math.min(3, Math.max(1, blocksCount - atkBaseBlock));
      b = (atkBaseBlock + (Math.floor(elapsedSec * 12) % span)) % blocksCount;
    } else if (animName === 'move') {
      var moveSpan = Math.min(4, blocksCount);
      b = (Math.floor(elapsedSec * 9) % moveSpan);
    } else {
      b = Math.floor(elapsedSec * 4) % Math.min(2, blocksCount);
    }
    return Math.min(total - 1, b * 8 + d);
  }

  function drawProceduralFighter(ctx, ent) {
    var meta = global.SPData.ELEM_META[ent.elem] || global.SPData.ELEM_META.water;
    var z = ent.z || 0;
    ctx.save();
    ctx.fillStyle = ent.isBoss ? '#f97316' : meta.color;
    ctx.beginPath();
    ctx.arc(ent.x, ent.y - 24 - z, ent.isBoss ? 34 : 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Direction indicator nose
    var dv = global.SPData.DIR_VECTORS[ent.dir || 0];
    ctx.beginPath();
    ctx.moveTo(ent.x, ent.y - 24 - z);
    ctx.lineTo(ent.x + dv[0] * 26, ent.y - 24 - z + dv[1] * 26);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  function drawOutlinedText(ctx, text, x, y, fill, font) {
    ctx.save();
    ctx.font = font || '900 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#080b18';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill || '#ffffff';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  global.SPSprites = {
    loadSheet: loadSheet,
    drawFrame: drawFrame,
    getCharFrameIndex: getCharFrameIndex,
    getMonsterFrameIndex: getMonsterFrameIndex,
    drawProceduralFighter: drawProceduralFighter,
    drawOutlinedText: drawOutlinedText,
    preloadCharacter: function (charSheetId) {
      loadSheet('images/game/character/character' + charSheetId);
      loadSheet('images/game/weapon/char' + charSheetId + '_weapon2');
      loadSheet('images/game/weapon/char' + charSheetId + '_explosion1');
      var defId = charSheetId > 12 ? (charSheetId - 12) : charSheetId;
      loadSheet('images/game/defense/char' + defId + '_defense');
    },
    clearCache: function () { sheetCache.clear(); }
  };
})(window);
