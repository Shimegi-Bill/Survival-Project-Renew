(function (global) {
  'use strict';

  var DB_NAME = 'sp_private_assets_v1';
  var DB_VER = 1;
  var STORE_FILES = 'files';
  var STORE_PACKS = 'packs';
  var MAX_IMAGE_LRU = 85;
  var MAX_JSON_LRU = 120;
  var MAX_BLOB_URL_LRU = 120;

  var dbPromise = null;
  var localServerInfo = null;
  var imageCache = new Map();
  var imagePending = new Map();
  var jsonCache = new Map();
  var blobUrlCache = new Map();
  var rawCache = new Map();

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          db.createObjectStore(STORE_FILES, { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains(STORE_PACKS)) {
          db.createObjectStore(STORE_PACKS, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function lruSet(map, key, val, limit, onEvict) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > limit) {
      var oldest = map.keys().next().value;
      var oldVal = map.get(oldest);
      map.delete(oldest);
      if (onEvict) onEvict(oldVal, oldest);
    }
  }

  function lruGet(map, key) {
    if (!map.has(key)) return undefined;
    var val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }

  async function idbPutBatch(records) {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction([STORE_FILES], 'readwrite');
      var store = tx.objectStore(STORE_FILES);
      for (var i = 0; i < records.length; i++) {
        store.put({ path: records[i].path, blob: records[i].blob, size: records[i].size });
      }
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  async function idbGetFile(path) {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction([STORE_FILES], 'readonly');
      var req = tx.objectStore(STORE_FILES).get(path);
      req.onsuccess = function () { resolve(req.result ? req.result.blob : null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function idbCountFiles() {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction([STORE_FILES], 'readonly');
      var req = tx.objectStore(STORE_FILES).count();
      req.onsuccess = function () { resolve(req.result || 0); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function idbSavePackMeta(meta) {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction([STORE_PACKS], 'readwrite');
      tx.objectStore(STORE_PACKS).put(meta);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  async function idbListPacks() {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction([STORE_PACKS], 'readonly');
      var req = tx.objectStore(STORE_PACKS).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function idbClearAll() {
    var db = await openDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction([STORE_FILES, STORE_PACKS], 'readwrite');
      tx.objectStore(STORE_FILES).clear();
      tx.objectStore(STORE_PACKS).clear();
      tx.oncomplete = function () {
        clearMemCaches();
        resolve();
      };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  function clearMemCaches() {
    imageCache.clear();
    jsonCache.clear();
    rawCache.clear();
    blobUrlCache.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    blobUrlCache.clear();
  }

  function isLocalOrLanHost() {
    var h = (location.hostname || '').toLowerCase();
    if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]' || h.endsWith('.local')) {
      return true;
    }
    if (h.startsWith('192.168.') || h.startsWith('10.')) return true;
    var m = /^172\.(\d+)\./.exec(h);
    if (m) {
      var oct = parseInt(m[1], 10);
      if (oct >= 16 && oct <= 31) return true;
    }
    return false;
  }

  async function detectServer() {
    if (!isLocalOrLanHost()) {
      localServerInfo = null;
      return null;
    }
    try {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); }, 1300);
      var resp = await fetch('./api/server-info', { signal: ctrl.signal, cache: 'no-cache' });
      clearTimeout(timer);
      if (resp.ok) {
        var info = await resp.json();
        if (info && info.mode === 'local') {
          localServerInfo = info;
          return info;
        }
      }
    } catch (e) {}
    localServerInfo = null;
    return null;
  }

  async function getBlob(relPath) {
    var norm = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    var cached = await idbGetFile(norm);
    if (cached) return cached;

    if (localServerInfo && localServerInfo.assetsReady) {
      var url = './assets/' + norm.split('/').map(encodeURIComponent).join('/');
      var resp = await fetch(url);
      if (!resp.ok) return null;
      return await resp.blob();
    }
    return null;
  }

  async function getObjectUrl(relPath) {
    var norm = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    var hit = lruGet(blobUrlCache, norm);
    if (hit) return hit;

    // Prefer IndexedDB offline file if present, else direct server URL
    var idbBlob = await idbGetFile(norm);
    if (idbBlob) {
      var objUrl = URL.createObjectURL(idbBlob);
      lruSet(blobUrlCache, norm, objUrl, MAX_BLOB_URL_LRU, function (old) {
        try { URL.revokeObjectURL(old); } catch (e) {}
      });
      return objUrl;
    }

    if (localServerInfo && localServerInfo.assetsReady) {
      return './assets/' + norm.split('/').map(encodeURIComponent).join('/');
    }
    return null;
  }

  async function getImage(relPath) {
    var norm = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    var hit = lruGet(imageCache, norm);
    if (hit) return hit;
    if (imagePending.has(norm)) return imagePending.get(norm);

    var prom = (async function () {
      try {
        var url = await getObjectUrl(norm);
        if (!url) return null;
        var img = new Image();
        img.decoding = 'async';
        var loaded = await new Promise(function (res) {
          img.onload = function () { res(img); };
          img.onerror = function () { res(null); };
          img.src = url;
        });
        if (loaded) {
          lruSet(imageCache, norm, loaded, MAX_IMAGE_LRU);
        }
        return loaded;
      } finally {
        imagePending.delete(norm);
      }
    })();
    imagePending.set(norm, prom);
    return prom;
  }

  async function getJson(relPath) {
    var norm = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    var hit = lruGet(jsonCache, norm);
    if (hit) return hit;
    var blob = await getBlob(norm);
    if (!blob) return null;
    var txt = await blob.text();
    var obj = JSON.parse(txt);
    lruSet(jsonCache, norm, obj, MAX_JSON_LRU);
    return obj;
  }

  async function getArrayBuffer(relPath) {
    var norm = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
    var hit = lruGet(rawCache, norm);
    if (hit) return hit;
    var blob = await getBlob(norm);
    if (!blob) return null;
    var ab = await blob.arrayBuffer();
    lruSet(rawCache, norm, ab, 40);
    return ab;
  }

  async function importZipBuffer(packId, filename, arrayBuffer, onProgress) {
    var count = await global.SPZip.extractZip(
      arrayBuffer,
      function (batch) { return idbPutBatch(batch); },
      onProgress
    );
    await idbSavePackMeta({
      id: packId || filename,
      filename: filename,
      size: arrayBuffer.byteLength,
      fileCount: count,
      importedAt: Date.now()
    });
    clearMemCaches();
    return count;
  }

  async function importZipFiles(fileList, onStatus) {
    var files = Array.prototype.slice.call(fileList || []);
    var imported = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!f.name.toLowerCase().endsWith('.zip')) continue;
      if (onStatus) onStatus('正在讀取 ' + f.name + ' (' + (i + 1) + '/' + files.length + ')…', 0);
      var ab = await f.arrayBuffer();
      var packId = f.name.replace(/\.zip$/i, '');
      await importZipBuffer(packId, f.name, ab, function (done, total) {
        if (onStatus) onStatus('解壓 ' + f.name + ' (' + done + '/' + total + ')', Math.round((done / Math.max(1, total)) * 100));
      });
      imported++;
    }
    return imported;
  }

  async function cacheAllFromLocalServer(onStatus) {
    if (!localServerInfo || !localServerInfo.manifest) {
      throw new Error('找不到本機伺服器資源清單');
    }
    var packs = localServerInfo.manifest.packs || [];
    for (var i = 0; i < packs.length; i++) {
      var pk = packs[i];
      if (onStatus) onStatus('下載本機資源包 ' + pk.filename + ' (' + (i + 1) + '/' + packs.length + ')…', Math.round((i / packs.length) * 100));
      var resp = await fetch('./api/packs/' + encodeURIComponent(pk.filename));
      if (!resp.ok) throw new Error('讀取 ' + pk.filename + ' 失敗');
      var ab = await resp.arrayBuffer();
      await importZipBuffer(pk.id, pk.filename, ab, function (done, total) {
        var sub = Math.round(((i + done / Math.max(1, total)) / packs.length) * 100);
        if (onStatus) onStatus('寫入離線庫 ' + pk.filename + ' (' + done + '/' + total + ')', sub);
      });
    }
    if (onStatus) onStatus('全部資源包已離線寫入手機！', 100);
  }

  function base64ToUint8(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var out = new Uint8Array(len);
    for (var i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function callAppsScript(url, payload) {
    // Use text/plain to avoid CORS preflight (GOO-03)
    var resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error('Apps Script HTTP ' + resp.status);
    var data = await resp.json();
    if (!data || !data.ok) throw new Error((data && data.error) || 'Apps Script 回應錯誤');
    return data;
  }

  async function syncFromAppsScript(url, pin, onStatus) {
    var existingPacks = await idbListPacks();
    var haveMap = {};
    existingPacks.forEach(function (p) { haveMap[p.id] = p; });

    if (onStatus) onStatus('正在向 Google Drive 讀取資源清單…', 2);
    var manResp = await callAppsScript(url, { action: 'manifest', pin: pin });
    var packs = (manResp.manifest && manResp.manifest.packs) || [];
    if (!packs.length) throw new Error('雲端 manifest 無可用資源包');

    for (var i = 0; i < packs.length; i++) {
      var pk = packs[i];
      if (haveMap[pk.id] && haveMap[pk.id].size === pk.size) {
        if (onStatus) onStatus('已存在跳過：' + pk.filename, Math.round(((i + 1) / packs.length) * 100));
        continue;
      }
      if (!pk.fileId) throw new Error('Drive 資料夾缺少檔案：' + pk.filename);

      var totalSize = pk.driveSize || pk.size;
      var fullBuf = new Uint8Array(totalSize);
      var offset = 0;
      while (offset < totalSize) {
        var ch = await callAppsScript(url, {
          action: 'chunk',
          pin: pin,
          fileId: pk.fileId,
          offset: offset,
          length: 3 * 1024 * 1024
        });
        var part = ch.dataBase64 ? base64ToUint8(ch.dataBase64) : new Uint8Array(0);
        if (part.length === 0) break;
        fullBuf.set(part, offset);
        offset += part.length;
        var pct = Math.round(((i + offset / Math.max(1, totalSize)) / packs.length) * 100);
        if (onStatus) {
          onStatus('雲端下載 ' + pk.filename + ' (' + (offset / 1048576).toFixed(1) + '/' + (totalSize / 1048576).toFixed(1) + ' MB)', pct);
        }
        if (ch.done) break;
      }

      await importZipBuffer(pk.id, pk.filename, fullBuf.buffer, function (done, total) {
        if (onStatus) onStatus('解壓入離線庫 ' + pk.filename + ' (' + done + '/' + total + ')', Math.round(((i + 0.95) / packs.length) * 100));
      });
    }
    if (onStatus) onStatus('Google Drive 全部資源包同步完成！', 100);
  }

  async function getStatusSummary() {
    var filesCount = await idbCountFiles();
    var packs = await idbListPacks();
    return {
      localServer: localServerInfo,
      idbFileCount: filesCount,
      importedPacks: packs,
      hasOfflineAssets: filesCount > 100,
      hasAnyAssets: Boolean((localServerInfo && localServerInfo.assetsReady) || filesCount > 100)
    };
  }

  global.SPAssets = {
    detectServer: detectServer,
    getServerInfo: function () { return localServerInfo; },
    getImage: getImage,
    getJson: getJson,
    getArrayBuffer: getArrayBuffer,
    getObjectUrl: getObjectUrl,
    importZipFiles: importZipFiles,
    cacheAllFromLocalServer: cacheAllFromLocalServer,
    syncFromAppsScript: syncFromAppsScript,
    getStatusSummary: getStatusSummary,
    clearAll: idbClearAll
  };
})(window);
