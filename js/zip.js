(function (global) {
  'use strict';

  var textDecoder = new TextDecoder('utf-8');

  function findEOCD(bytes) {
    var minPos = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= minPos; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        return i;
      }
    }
    throw new Error('無效的 ZIP 檔案（找不到 EOCD 結尾標記）');
  }

  function readU16(view, off) { return view.getUint16(off, true); }
  function readU32(view, off) { return view.getUint32(off, true); }

  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('此瀏覽器不支援 DecompressionStream("deflate-raw")，請使用 iOS 16.4+ Safari 或新版 Chrome/Edge。');
    }
    var ds = new DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    var resp = new Response(ds.readable);
    var ab = await resp.arrayBuffer();
    return new Uint8Array(ab);
  }

  function guessMimeByName(name) {
    var lower = name.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.json')) return 'application/json';
    if (lower.endsWith('.wav')) return 'audio/wav';
    if (lower.endsWith('.m4a')) return 'audio/mp4';
    if (lower.endsWith('.txt')) return 'text/plain';
    return 'application/octet-stream';
  }

  async function extractZip(arrayBuffer, onEntry, onProgress) {
    var bytes = new Uint8Array(arrayBuffer);
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocdOff = findEOCD(bytes);

    var totalEntries = readU16(view, eocdOff + 10);
    var cdOffset = readU32(view, eocdOff + 16);

    var entries = [];
    var pos = cdOffset;
    for (var i = 0; i < totalEntries; i++) {
      if (readU32(view, pos) !== 0x02014b50) {
        throw new Error('ZIP 中央目錄損壞');
      }
      var method = readU16(view, pos + 10);
      var compSize = readU32(view, pos + 20);
      var uncompSize = readU32(view, pos + 24);
      var fnLen = readU16(view, pos + 28);
      var exLen = readU16(view, pos + 30);
      var cmtLen = readU16(view, pos + 32);
      var localHdrOff = readU32(view, pos + 42);
      var nameBytes = bytes.subarray(pos + 46, pos + 46 + fnLen);
      var filename = textDecoder.decode(nameBytes).replace(/\\/g, '/');
      pos += 46 + fnLen + exLen + cmtLen;

      if (filename.endsWith('/')) continue;
      entries.push({
        filename: filename,
        method: method,
        compSize: compSize,
        uncompSize: uncompSize,
        localHdrOff: localHdrOff
      });
    }

    var batch = [];
    for (var j = 0; j < entries.length; j++) {
      var ent = entries[j];
      var lh = ent.localHdrOff;
      if (readU32(view, lh) !== 0x04034b50) {
        throw new Error('ZIP 本地檔案頭損壞: ' + ent.filename);
      }
      var lFnLen = readU16(view, lh + 26);
      var lExLen = readU16(view, lh + 28);
      var dataStart = lh + 30 + lFnLen + lExLen;
      var compSlice = bytes.subarray(dataStart, dataStart + ent.compSize);

      var outBytes;
      if (ent.method === 0) {
        outBytes = compSlice;
      } else if (ent.method === 8) {
        outBytes = await inflateRaw(compSlice);
      } else {
        throw new Error('不支援的 ZIP 壓縮模式 (' + ent.method + '): ' + ent.filename);
      }

      var blob = new Blob([outBytes], { type: guessMimeByName(ent.filename) });
      batch.push({ path: ent.filename, blob: blob, size: outBytes.length });

      if (batch.length >= 40 || j === entries.length - 1) {
        await onEntry(batch);
        batch = [];
        if (onProgress) onProgress(j + 1, entries.length, ent.filename);
      }
    }
    return entries.length;
  }

  global.SPZip = { extractZip: extractZip };
})(window);
