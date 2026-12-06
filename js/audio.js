/* 효과음(WebAudio) + 배경음(미디어 요소 → 게인) */
(function (G) {
  'use strict';
  const SFX = ['draw1', 'draw2', 'draw3', 'place', 'flip', 'chip', 'shuffle', 'riffle', 'riffle2', 'slide'];
  const BGM = { stealth: { file: 'bgm_stealth.mp3', ko: '비밀 작전' }, mission: { file: 'bgm_mission.mp3', ko: '임무 수행' }, action: { file: 'bgm_action.mp3', ko: '스파이 액션' } };
  const LS = 'agentDecker.sound2';
  const st = Object.assign({ bgm: 'stealth', bgmVol: 0.3, sfxVol: 0.85 }, (() => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } })());
  let ctx = null, sfxGain = null, bgmGain = null, buffers = {}, bgmEl = null, bgmNode = null, unlocked = false;
  const lastPlay = {};

  function save() { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} }

  function init() {
    if (ctx) return;
    const AC = G.AudioContext || G.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    sfxGain = ctx.createGain(); sfxGain.gain.value = st.sfxVol; sfxGain.connect(ctx.destination);
    bgmGain = ctx.createGain(); bgmGain.gain.value = st.bgmVol; bgmGain.connect(ctx.destination);
    SFX.forEach(n => {
      fetch(`./assets/sfx/${n}.mp3`).then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)))
        .then(buf => { buffers[n] = buf; }).catch(() => {});
    });
  }

  function unlock() {
    init();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (!unlocked) { unlocked = true; startBgm(); }
  }

  function play(name, opt) {
    if (!ctx || !buffers[name]) return;
    opt = opt || {};
    const now = ctx.currentTime;
    if (lastPlay[name] && now - lastPlay[name] < (opt.gap || 0.035)) return; // 겹침으로 인한 찢어짐 방지
    lastPlay[name] = now;
    const src = ctx.createBufferSource(); src.buffer = buffers[name];
    src.playbackRate.value = (opt.rate || 1) * (1 + (Math.random() - 0.5) * (opt.vary == null ? 0.06 : opt.vary));
    const g = ctx.createGain(); g.gain.value = opt.vol == null ? 1 : opt.vol;
    src.connect(g); g.connect(sfxGain);
    src.start(now + (opt.delay || 0));
  }
  const S = {
    draw(i) { play(['draw1', 'draw2', 'draw3'][Math.floor(Math.random() * 3)], { delay: (i || 0) * 0.09, gap: 0.02 }); },
    place(d) { play('place', { delay: d || 0 }); },
    flip(d) { play('flip', { delay: d || 0 }); },
    chip() { play('chip'); },
    shuffle() { play('shuffle'); },
    riffle() { play(Math.random() < 0.5 ? 'riffle' : 'riffle2', { vary: 0.02 }); },
    slide() { play('slide', { vol: 0.8 }); }
  };

  function startBgm() {
    if (!ctx) return;
    if (st.bgm === 'off' || !BGM[st.bgm]) { stopBgm(); return; }
    const src = `./assets/bgm/${BGM[st.bgm].file}`;
    if (!bgmEl) {
      bgmEl = new Audio(); bgmEl.loop = true; bgmEl.preload = 'auto'; bgmEl.crossOrigin = 'anonymous';
      try { bgmNode = ctx.createMediaElementSource(bgmEl); bgmNode.connect(bgmGain); } catch (e) { bgmNode = null; }
    }
    if (!bgmEl.src.endsWith(BGM[st.bgm].file)) bgmEl.src = src;
    if (!bgmNode) bgmEl.volume = st.bgmVol;
    const p = bgmEl.play(); if (p && p.catch) p.catch(() => {});
  }
  function stopBgm() { if (bgmEl) bgmEl.pause(); }

  function setBgm(v) { st.bgm = v; save(); if (unlocked) { if (bgmEl) bgmEl.pause(); startBgm(); } }
  function setBgmVol(v) { st.bgmVol = v; save(); if (bgmGain) bgmGain.gain.value = v; if (bgmEl && !bgmNode) bgmEl.volume = v; }
  function setSfxVol(v) { st.sfxVol = v; save(); if (sfxGain) sfxGain.gain.value = v; }

  document.addEventListener('visibilitychange', () => {
    if (!bgmEl) return;
    if (document.hidden) bgmEl.pause(); else if (unlocked && st.bgm !== 'off') { if (ctx && ctx.state === 'suspended') ctx.resume(); bgmEl.play().catch(() => {}); }
  });

  G.Snd = Object.assign(S, { unlock, setBgm, setBgmVol, setSfxVol, state: st, BGM });
})(window);
