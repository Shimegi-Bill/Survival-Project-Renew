(function (global) {
  'use strict';

  var audioCtx = null;
  var masterMuted = false;
  var bgmVolume = 0.42;
  var sfxVolume = 0.72;
  var currentBgmKey = null;
  var bgmEl = null;
  var sfxCache = new Map();
  var sfxPending = new Map();
  var lastSfxMs = new Map();
  var MAX_SFX_CACHE = 85;

  function ensureAudioSession() {
    try {
      if (navigator.audioSession && 'type' in navigator.audioSession) {
        navigator.audioSession.type = masterMuted ? 'auto' : 'playback';
      }
    } catch (e) {}
  }

  function ensureCtx() {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AC();
      sfxCache.clear();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function unlock() {
    ensureAudioSession();
    ensureCtx();
    if (bgmEl && bgmEl.paused && currentBgmKey && !masterMuted) {
      bgmEl.play().catch(function () {});
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      // Recreate / resume AudioContext safely when iPhone returns from background (WEB-24, WEB-36)
      if (audioCtx && audioCtx.state !== 'running') {
        try {
          audioCtx.close().catch(function () {});
        } catch (e) {}
        audioCtx = null;
      }
    } else if (bgmEl && !bgmEl.paused) {
      bgmEl.pause();
    }
  });

  async function playBGM(trackName) {
    if (!trackName) return;
    if (currentBgmKey === trackName && bgmEl && !bgmEl.paused) return;
    currentBgmKey = trackName;
    if (masterMuted) return;

    var url = await global.SPAssets.getObjectUrl('audio/music/' + trackName + '.m4a');
    if (!url) return;

    if (!bgmEl) {
      bgmEl = new Audio();
      bgmEl.loop = true;
      bgmEl.preload = 'auto';
    }
    if (bgmEl.src !== url) {
      bgmEl.src = url;
    }
    bgmEl.volume = bgmVolume;
    ensureAudioSession();
    bgmEl.play().catch(function () {});
  }

  function stopBGM() {
    currentBgmKey = null;
    if (bgmEl) {
      try { bgmEl.pause(); } catch (e) {}
    }
  }

  async function loadSfxBuffer(relPath) {
    var ctx = ensureCtx();
    if (!ctx) return null;
    if (sfxCache.has(relPath)) {
      var buf = sfxCache.get(relPath);
      sfxCache.delete(relPath);
      sfxCache.set(relPath, buf);
      return buf;
    }
    if (sfxPending.has(relPath)) return sfxPending.get(relPath);

    var prom = (async function () {
      try {
        var ab = await global.SPAssets.getArrayBuffer(relPath);
        if (!ab) return null;
        var decoded = await ctx.decodeAudioData(ab.slice(0));
        if (sfxCache.has(relPath)) sfxCache.delete(relPath);
        sfxCache.set(relPath, decoded);
        while (sfxCache.size > MAX_SFX_CACHE) {
          var oldest = sfxCache.keys().next().value;
          sfxCache.delete(oldest);
        }
        return decoded;
      } catch (e) {
        return null;
      } finally {
        sfxPending.delete(relPath);
      }
    })();
    sfxPending.set(relPath, prom);
    return prom;
  }

  function playSFX(relPath, gainScale) {
    if (masterMuted || !relPath) return;
    var now = performance.now();
    var last = lastSfxMs.get(relPath) || 0;
    if (now - last < 55) return;
    lastSfxMs.set(relPath, now);

    var ctx = ensureCtx();
    if (!ctx || ctx.state !== 'running') return;

    if (sfxCache.has(relPath)) {
      var buf = sfxCache.get(relPath);
      var src = ctx.createBufferSource();
      var g = ctx.createGain();
      g.gain.value = Math.min(1, sfxVolume * (gainScale || 1));
      src.buffer = buf;
      src.connect(g);
      g.connect(ctx.destination);
      src.start(0);
      return;
    }

    loadSfxBuffer(relPath).then(function (decoded) {
      if (!decoded || masterMuted) return;
      var c2 = ensureCtx();
      if (!c2 || c2.state !== 'running') return;
      var s2 = c2.createBufferSource();
      var g2 = c2.createGain();
      g2.gain.value = Math.min(1, sfxVolume * (gainScale || 1));
      s2.buffer = decoded;
      s2.connect(g2);
      g2.connect(c2.destination);
      s2.start(0);
    });
  }

  function setMuted(m) {
    masterMuted = Boolean(m);
    ensureAudioSession();
    if (masterMuted) {
      if (bgmEl) try { bgmEl.pause(); } catch (e) {}
    } else if (currentBgmKey) {
      playBGM(currentBgmKey);
    }
    return masterMuted;
  }

  global.SPAudio = {
    unlock: unlock,
    playBGM: playBGM,
    stopBGM: stopBGM,
    playSFX: playSFX,
    setMuted: setMuted,
    isMuted: function () { return masterMuted; },
    getCurrentBgm: function () { return currentBgmKey; }
  };
})(window);
