(function (global) {
  'use strict';

  function parseGroundMap(arrayBuffer) {
    if (!arrayBuffer || arrayBuffer.byteLength < 12) return null;
    var view = new DataView(arrayBuffer);
    var width = view.getInt32(0, true);
    var height = view.getInt32(4, true);
    var count = view.getInt32(8, true);
    if (width <= 0 || height <= 0 || count < 0 || arrayBuffer.byteLength < 12 + count * 20) {
      return null;
    }

    var solids = [];
    var hazards = [];
    var allRects = [];
    var typeOff = 12;
    var rectOff = 12 + count * 4;

    for (var i = 0; i < count; i++) {
      var t = view.getInt32(typeOff + i * 4, true);
      var l = view.getInt32(rectOff + i * 16, true);
      var tp = view.getInt32(rectOff + i * 16 + 4, true);
      var r = view.getInt32(rectOff + i * 16 + 8, true);
      var b = view.getInt32(rectOff + i * 16 + 12, true);
      var rect = { type: t, x1: Math.min(l, r), y1: Math.min(tp, b), x2: Math.max(l, r), y2: Math.max(tp, b) };
      allRects.push(rect);
      if (t === 2) hazards.push(rect);
      else solids.push(rect);
    }

    return {
      width: width,
      height: height,
      solids: solids,
      hazards: hazards,
      allRects: allRects
    };
  }

  function createFallbackMap(mapDef) {
    return {
      width: 1600,
      height: 1120,
      solids: [
        { type: 1, x1: -100, y1: -100, x2: 1700, y2: 46 },
        { type: 1, x1: -100, y1: 1074, x2: 1700, y2: 1220 },
        { type: 1, x1: -100, y1: 0, x2: 46, y2: 1120 },
        { type: 1, x1: 1554, y1: 0, x2: 1700, y2: 1120 }
      ],
      hazards: [],
      allRects: [],
      isFallback: true,
      elem: (mapDef && mapDef.elem) || 'earth'
    };
  }

  async function loadMap(mapDef) {
    var base = 'images/game/map/' + mapDef.id + '/';
    var results = await Promise.all([
      global.SPAssets.getImage(base + 'ground.png'),
      global.SPAssets.getArrayBuffer(base + 'ground.map'),
      global.SPAssets.getImage(base + 'minimap.png')
    ]);
    var parsed = parseGroundMap(results[1]) || createFallbackMap(mapDef);
    parsed.def = mapDef;
    parsed.groundImg = results[0];
    parsed.minimapImg = results[2];
    if (parsed.groundImg) {
      parsed.width = parsed.groundImg.width || parsed.width;
      parsed.height = parsed.groundImg.height || parsed.height;
    }
    return parsed;
  }

  function pointHitsRects(x, y, radius, rects) {
    for (var i = 0; i < rects.length; i++) {
      var rc = rects[i];
      if (x + radius > rc.x1 && x - radius < rc.x2 && y + radius > rc.y1 && y - radius < rc.y2) {
        return rc;
      }
    }
    return null;
  }

  function resolveMove(mapData, x, y, dx, dy, radius, ignoreWalls) {
    if (!Number.isFinite(dx)) dx = 0;
    if (!Number.isFinite(dy)) dy = 0;

    var w = mapData.width;
    var h = mapData.height;
    var margin = radius + 8;

    // Swept multi-step for high-speed dash/projectiles (GAME-02)
    var dist = Math.hypot(dx, dy);
    var steps = Math.max(1, Math.ceil(dist / 14));
    var sx = dx / steps;
    var sy = dy / steps;

    var nx = x;
    var ny = y;
    var hitWall = false;

    for (var s = 0; s < steps; s++) {
      var candX = Math.max(margin, Math.min(w - margin, nx + sx));
      if (!ignoreWalls && pointHitsRects(candX, ny, radius, mapData.solids)) {
        hitWall = true;
      } else {
        nx = candX;
      }

      var candY = Math.max(margin, Math.min(h - margin, ny + sy));
      if (!ignoreWalls && pointHitsRects(nx, candY, radius, mapData.solids)) {
        hitWall = true;
      } else {
        ny = candY;
      }
    }

    // Wall-priority final safety check (GAME-01)
    if (!ignoreWalls && pointHitsRects(nx, ny, radius, mapData.solids)) {
      hitWall = true;
      if (!pointHitsRects(x, y, radius, mapData.solids)) {
        nx = x;
        ny = y;
      }
    }

    var inHazard = !ignoreWalls && Boolean(pointHitsRects(nx, ny, Math.max(6, radius * 0.6), mapData.hazards));
    return { x: nx, y: ny, hitWall: hitWall, inHazard: inHazard };
  }

  function findSafeSpawn(mapData, prefX, prefY, radius) {
    var r = radius || 22;
    var cx = prefX !== undefined ? prefX : mapData.width * 0.5;
    var cy = prefY !== undefined ? prefY : mapData.height * 0.5;

    for (var ring = 0; ring < 18; ring++) {
      var stepDist = ring * 45;
      var angles = ring === 0 ? 1 : 12;
      for (var a = 0; a < angles; a++) {
        var ang = (a / angles) * Math.PI * 2;
        var px = Math.max(60, Math.min(mapData.width - 60, cx + Math.cos(ang) * stepDist));
        var py = Math.max(60, Math.min(mapData.height - 60, cy + Math.sin(ang) * stepDist));
        if (!pointHitsRects(px, py, r + 6, mapData.solids) && !pointHitsRects(px, py, r + 6, mapData.hazards)) {
          return { x: px, y: py };
        }
      }
    }
    return { x: mapData.width * 0.5, y: mapData.height * 0.5 };
  }

  function drawArena(ctx, mapData, camX, camY, viewW, viewH, timeSec) {
    var t = timeSec || 0;
    var mapId = (mapData.def && mapData.def.id) || '';
    if (mapData.groundImg) {
      // Animated base underlay for transparent rivers/oceans/skies beneath ground.png
      if (mapId === 'map1' || mapId === 'map2' || mapId === 'map3') {
        var wg = ctx.createLinearGradient(0, 0, 0, viewH);
        wg.addColorStop(0, '#13608c');
        wg.addColorStop(1, '#0b3c60');
        ctx.fillStyle = wg;
        ctx.fillRect(0, 0, viewW, viewH);
        ctx.save();
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
        ctx.lineWidth = 2;
        var drift = (t * 28) % 64;
        for (var wy = -64 + drift; wy < viewH + 64; wy += 64) {
          ctx.beginPath();
          for (var wx = 0; wx <= viewW; wx += 48) {
            var yOff = Math.sin((wx + camX) * 0.025 + t * 2.2) * 5;
            if (wx === 0) ctx.moveTo(wx, wy + yOff);
            else ctx.lineTo(wx, wy + yOff);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else if (mapId === 'map5') {
        var lg = ctx.createLinearGradient(0, 0, 0, viewH);
        lg.addColorStop(0, '#45120c');
        lg.addColorStop(1, '#1f0706');
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, viewW, viewH);
      } else if (mapId === 'map6') {
        var sg = ctx.createLinearGradient(0, 0, 0, viewH);
        sg.addColorStop(0, '#3a78ad');
        sg.addColorStop(1, '#1b3b64');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, viewW, viewH);
      } else {
        ctx.fillStyle = '#141d2e';
        ctx.fillRect(0, 0, viewW, viewH);
      }
      ctx.drawImage(mapData.groundImg, -camX, -camY);
    } else {
      var bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, '#142038');
      bgGrad.addColorStop(1, '#0d1526');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Clean grid tiles + fallback arena walls
      ctx.save();
      ctx.translate(-camX, -camY);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= mapData.width; gx += 80) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, mapData.height); ctx.stroke();
      }
      for (var gy = 0; gy <= mapData.height; gy += 80) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(mapData.width, gy); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(245, 196, 81, 0.14)';
      ctx.strokeStyle = 'rgba(245, 196, 81, 0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(46, 46, mapData.width - 92, mapData.height - 92);
      ctx.restore();
    }
  }

  function drawMinimap(ctx, w, h, mapData, entities) {
    ctx.clearRect(0, 0, w, h);
    if (mapData.minimapImg) {
      ctx.drawImage(mapData.minimapImg, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#0e162c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      for (var i = 0; i < mapData.solids.length; i++) {
        var r = mapData.solids[i];
        var rx = (r.x1 / mapData.width) * w;
        var ry = (r.y1 / mapData.height) * h;
        var rw = ((r.x2 - r.x1) / mapData.width) * w;
        var rh = ((r.y2 - r.y1) / mapData.height) * h;
        ctx.fillRect(rx, ry, Math.max(1, rw), Math.max(1, rh));
      }
    }

    for (var j = 0; j < entities.length; j++) {
      var e = entities[j];
      if (!e || e.dead) continue;
      var mx = (e.x / mapData.width) * w;
      var my = (e.y / mapData.height) * h;
      ctx.fillStyle = e.isPlayer ? '#4ade80' : (e.isAlly ? '#38bdf8' : (e.isBoss ? '#f97316' : '#f43f5e'));
      ctx.beginPath();
      ctx.arc(mx, my, e.isPlayer || e.isBoss ? 3.5 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  global.SPMaps = {
    loadMap: loadMap,
    resolveMove: resolveMove,
    findSafeSpawn: findSafeSpawn,
    pointHitsRects: pointHitsRects,
    drawArena: drawArena,
    drawMinimap: drawMinimap
  };
})(window);
