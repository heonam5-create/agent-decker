/* 에이전트 데커 한글판 – 게임 엔진 + 화면 */
(function (G) {
  'use strict';
  const { TYPE, DEFS, IMGS, MS_NEXT, BACK, ALARM_IMG } = G.AD;
  const Snd = G.Snd;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const sleep = ms => new Promise(r => setTimeout(r, G.__FAST ? 0 : ms));
  const SAVE = 'agentDecker.save.v1', BEST = 'agentDecker.best.v1';
  const IMG = id => `./assets/cards/${id}.webp`;
  const LETTER = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7, I: 8 };

  let S = null;         // 게임 상태
  let busy = false;     // 연출 중 입력 잠금
  const cardEls = new Map();
  let prevLoc = {};

  /* ---------- 유틸 ---------- */
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const D = uid => DEFS[S.cards[uid].d];
  const defOf = uid => S.cards[uid].d;
  const remove = (arr, uid) => { const i = arr.indexOf(uid); if (i >= 0) arr.splice(i, 1); return i >= 0; };
  const fu = slot => slot && !slot.down; // 앞면 카드

  function log(t) { S.log.push(t); if (S.log.length > 60) S.log.shift(); }

  /* ---------- 새 게임 ---------- */
  function newGame() {
    const cards = {}; let n = 0;
    const deck = [], obs = [], mpile = [];
    Object.keys(IMGS).forEach(d => {
      if (d === 'ALARM') return;
      IMGS[d].forEach(img => {
        const uid = 'c' + (n++); cards[uid] = { d, img };
        const def = DEFS[d];
        if (def.kind === 'start') deck.push(uid);
        else if (def.ms) mpile.push(uid);
        else obs.push(uid);
      });
    });
    mpile.sort((a, b) => LETTER[DEFS[cards[a].d].ms] - LETTER[DEFS[cards[b].d].ms]);
    S = {
      cards, deck: shuffle(deck), hand: [], play: [], discard: [], removed: [], equip: [],
      obsDeck: shuffle(obs), obsDiscard: [], line: [null, null, null, null, null, null],
      mpile, mission: null, alarm: 0, scores: [], res: { s: 0, f: 0 }, inter: 0, maxInter: 1, drawN: 4,
      saveNext: false, saved: [], turn: 1, over: false, won: false, log: [], started: Date.now()
    };
    S.mission = S.mpile.shift();
    return S;
  }

  async function setupLine() {
    // 오른쪽부터 6장을 깔며 "등장할 때" 효과 적용
    for (let i = 5; i >= 0; i--) {
      if (S.line[i]) continue;
      const uid = drawObstacle(); if (!uid) return false;
      S.line[i] = { uid, down: false };
      appear(i);
      render(); Snd.place(); await sleep(170);
    }
    return true;
  }

  function drawObstacle() {
    if (!S.obsDeck.length) {
      if (!S.obsDiscard.length) return null;
      S.obsDeck = shuffle(S.obsDiscard.splice(0)); Snd.shuffle(); toast('장애물 버린 더미를 섞어 새 장애물 덱을 만들었습니다');
    }
    return S.obsDeck.pop();
  }

  function drawCards(n) {
    let got = 0;
    for (let i = 0; i < n; i++) {
      if (!S.deck.length) {
        if (!S.discard.length) break;
        S.deck = shuffle(S.discard.splice(0)); Snd.shuffle(); toast('버린 더미를 섞어 새 덱을 만들었습니다');
      }
      S.hand.push(S.deck.pop()); Snd.draw(got); got++;
    }
    return got;
  }
  // 덱 위에서 n장 확인용(부족하면 버린 더미를 섞어 아래에 깐다)
  function ensureDeck(n) {
    if (S.deck.length < n && S.discard.length) {
      const add = shuffle(S.discard.splice(0)); S.deck = add.concat(S.deck); Snd.shuffle();
    }
    return S.deck.slice(-n).reverse(); // [맨 위, …]
  }

  function beginTurn() {
    S.res = { s: 0, f: 0 }; S.inter = 0;
    let ps = 0, pf = 0;
    S.equip.forEach(uid => { const p = D(uid).perm; if (p) { ps += p.s || 0; pf += p.f || 0; } });
    if (ps || pf) { S.res.s += ps; S.res.f += pf; setTimeout(() => floatRes(ps, pf, '장착 보너스'), 250); }
  }

  /* ---------- 라인 규칙 ---------- */
  const occupied = () => S.line.map((s, i) => s ? i : -1).filter(i => i >= 0);
  function lineList() { return occupied().map(i => ({ i, slot: S.line[i] })); }
  function reassign(list, idxs) { const L = [null, null, null, null, null, null]; list.forEach((e, k) => { L[idxs[k]] = e.slot; }); S.line = L; }
  const isType = (slot, t) => fu(slot) && D(slot.uid).type === t;
  const anyFaceup = d => S.line.some(s => fu(s) && defOf(s.uid) === d);

  function appear(i) {
    const slot = S.line[i]; if (!fu(slot)) return;
    const d = defOf(slot.uid);
    if (d === 'dog') {
      const idxs = occupied(); const list = lineList();
      const me = list.findIndex(e => e.i === i);
      let best = -1, bd = 99;
      list.forEach((e, k) => { if (k !== me && isType(e.slot, 'guard') && Math.abs(k - me) < bd) { bd = Math.abs(k - me); best = k; } });
      if (best < 0 || bd === 1) return;
      const guardEntry = list[best];
      const dog = list.splice(me, 1)[0];
      const gi = list.indexOf(guardEntry);
      list.splice(best > me ? gi : gi + 1, 0, dog);
      reassign(list, idxs); log('경비견이 경비병 옆으로 달려갔습니다'); toast('🐾 경비견이 경비병 옆으로 이동!');
    } else if (d === 'radio') {
      const idxs = occupied(); const list = lineList();
      const me = list.findIndex(e => e.i === i);
      const left = [], right = [], rest = [];
      list.forEach((e, k) => { if (k !== me && isType(e.slot, 'guard')) (k < me ? left : right).push(e); else rest.push(e); });
      if (!left.length && !right.length) return;
      const ti = rest.findIndex(e => e.i === i);
      const out = rest.slice(0, ti).concat(left, [rest[ti]], right, rest.slice(ti + 1));
      reassign(out, idxs); toast('📡 경비병들이 무선 송신탑 옆으로 모였습니다');
    }
  }

  function effCost(i) {
    const slot = S.line[i]; const c = D(slot.uid).cost; let n = c[1];
    [i - 1, i + 1].forEach(j => { if (j >= 0 && j < 6 && fu(S.line[j]) && defOf(S.line[j].uid) === 'watch') n += 2; });
    return [c[0], n];
  }
  function canAfford(c) {
    if (c[0] === 'S') return S.res.s >= c[1];
    if (c[0] === 'F') return S.res.f >= c[1];
    return S.res.s + S.res.f >= c[1];
  }
  function pay(c) {
    if (c[0] === 'S') { S.res.s -= c[1]; return; }
    if (c[0] === 'F') { S.res.f -= c[1]; return; }
    let n = c[1];
    // 현재 임무 목표에 필요한 자원은 아껴 둔다
    const g = (S.mission && D(S.mission).goal) || {};
    let first = S.res.s >= S.res.f ? 's' : 'f';
    if (g.s) first = 'f'; else if (g.f) first = 's';
    const second = first === 's' ? 'f' : 's';
    const a = Math.min(S.res[first], n); S.res[first] -= a; n -= a; S.res[second] -= n;
  }

  // 상호작용 가능 여부 → 불가 사유 문자열 or ''
  function blockReason(i, viaKey) {
    const slot = S.line[i];
    if (!slot) return '빈 칸입니다';
    if (slot.down) return '기절한(뒤집힌) 카드와는 상호작용할 수 없습니다';
    if (S.inter >= S.maxInter) return `이번 턴 상호작용 횟수(${S.maxInter}회)를 다 썼습니다`;
    const d = D(slot.uid);
    if (defOf(slot.uid) === 'sniper' && S.line.some((s, j) => j !== i && isType(s, 'guard'))) return '라인에 다른 👤경비병이 있어 저격수와 상호작용할 수 없습니다';
    if (anyFaceup('hawk') && d.cost[0] === 'S') return '🐾 매가 지켜보고 있어 ▲은신 비용 카드와는 상호작용할 수 없습니다';
    if (viaKey) return D(viaKey).key === d.type ? '' : '이 아이템으로는 상호작용할 수 없는 유형입니다';
    if (!canAfford(effCost(i))) return '자원이 부족합니다';
    return '';
  }
  function keyItemsFor(i) {
    const slot = S.line[i]; if (!fu(slot)) return [];
    const t = D(slot.uid).type;
    return S.equip.concat(S.hand).filter(u => D(u).key === t);
  }

  async function interact(i, mode, viaKey, adjTarget) {
    const slot = S.line[i]; const d = D(slot.uid);
    if (viaKey) {
      const wasEquip = remove(S.equip, viaKey) || (remove(S.hand, viaKey), false);
      S.discard.push(viaKey); Snd.place();
      toast(`${D(viaKey).rn} 사용${wasEquip ? '' : ' (손에서)'}`);
    } else {
      const c = effCost(i); pay(c); Snd.chip();
    }
    S.inter++;
    if (mode === 'adj') { // 덜렁이 경비병: 대신 인접 카드 기절
      S.line[adjTarget].down = true; Snd.flip(); log(`${D(S.line[adjTarget].uid).name} 기절`);
      render(); return;
    }
    const isBarrel = defOf(slot.uid) === 'barrel';
    if (mode === 'ko') {
      slot.down = true; Snd.flip(); log(`${d.name} 기절`);
    } else {
      S.line[i] = null;
      let equip = false;
      if (d.keep) {
        render();
        equip = await choose({ title: `${d.rn} 획득`, text: '보관(KEEP) 아이템입니다. 장착 구역에 장착할까요?', img: S.cards[slot.uid].img,
          options: [{ label: '장착하기', value: true, primary: true }, { label: '플레이 구역으로', value: false }] });
      }
      (equip ? S.equip : S.play).push(slot.uid); Snd.place(); log(`${d.name} 무력화 → ${d.rn} 획득`);
    }
    if (isBarrel) { // 인접 카드 기절
      let n = 0;
      [i - 1, i + 1].forEach(j => { if (j >= 0 && j < 6 && fu(S.line[j])) { S.line[j].down = true; n++; } });
      if (n) { setTimeout(() => Snd.flip(), 160); toast('🔥 드럼통 폭발! 인접 카드가 기절했습니다'); }
    }
    render(); saveGame();
  }

  /* ---------- 카드 사용 ---------- */
  async function playCard(uid) {
    const d = D(uid), r = d.r || {};
    remove(S.hand, uid); S.play.push(uid); Snd.place(); render();
    let s = r.s || 0, f = r.f || 0;
    if (r.sp) {
      const x = await special(r.sp, uid); s += x.s || 0; f += x.f || 0;
    }
    S.res.s += s; S.res.f += f;
    if (s || f) floatRes(s, f);
    if (r.d) { drawCards(r.d); }
    render(); saveGame();
  }

  async function special(sp, uid) {
    const out = {};
    switch (sp) {
      case 'flashy': out.f = Math.floor(S.discard.length / 2); if (!out.f) toast('버린 더미 카드가 2장 미만이라 전투 0'); break;
      case 'rock': {
        const v = await choose({ title: '돌 던지기', text: '어느 쪽을 고를까요?', options: [{ label: '● 전투 1', value: 'f', primary: true }, { label: '카드 1장 뽑기', value: 'd' }] });
        if (v === 'f') out.f = 1; else drawCards(1);
        break;
      }
      case 'bin': {
        if (!S.hand.length) { toast('손에 카드가 없습니다'); break; }
        const p = await pick({ title: '버리기', text: '게임에서 제거할 카드를 고르세요 (0장도 가능)', uids: S.hand.slice(), min: 0, max: 99 });
        p.forEach(u => { remove(S.hand, u); S.removed.push(u); });
        if (p.length) { Snd.slide(); toast(`${p.length}장을 게임에서 제거했습니다`); }
        break;
      }
      case 'misdirect': {
        if (!S.hand.length) { toast('손에 카드가 없습니다'); break; }
        const p = await pick({ title: '교란', text: '플레이 구역에 내려놓을 카드를 고르세요. 1장마다 ▲은신 2', uids: S.hand.slice(), min: 0, max: 99 });
        p.forEach((u, k) => { remove(S.hand, u); S.play.push(u); Snd.place(k * 0.08); });
        out.s = p.length * 2; break;
      }
      case 'gearup': { const n = Math.min(3, S.equip.length); if (n) drawCards(n); else toast('장착한 카드가 없습니다'); break; }
      case 'recall': {
        if (!S.discard.length) { toast('버린 더미가 비어 있습니다'); break; }
        const p = await pick({ title: '회수', text: '손으로 가져올 카드 1장', uids: S.discard.slice().reverse(), min: 1, max: 1 });
        p.forEach(u => { remove(S.discard, u); S.hand.push(u); Snd.draw(); });
        break;
      }
      case 'plan': {
        const top = ensureDeck(3); if (!top.length) { toast('덱이 비어 있습니다'); break; }
        const k = await pick({ title: '사전 계획', text: '덱 위 카드들입니다. 손에 넣을 1장을 고르세요', uids: top, min: 1, max: 1 });
        remove(S.deck, k[0]); S.hand.push(k[0]); Snd.draw();
        const rest = top.filter(u => u !== k[0]);
        if (rest.length > 1) await reorderTop(rest, '나머지 카드를 덱 위에 놓을 순서대로 누르세요 (1 = 맨 위)');
        break;
      }
      case 'foresight': {
        const top = ensureDeck(5); if (!top.length) { toast('덱이 비어 있습니다'); break; }
        await reorderTop(top, '덱 위에 놓을 순서대로 누르세요 (1 = 맨 위)'); break;
      }
      case 'search': {
        if (!S.deck.length) { toast('덱이 비어 있습니다'); break; }
        const p = await pick({ title: '딱 필요한 것', text: '덱에서 찾을 카드 1장 (덱을 섞은 뒤 맨 위에 놓습니다)', uids: S.deck.slice().sort((a, b) => D(a).name.localeCompare(D(b).name)), min: 1, max: 1 });
        remove(S.deck, p[0]); shuffle(S.deck); S.deck.push(p[0]); Snd.shuffle(); toast(`${cardTitle(p[0])}을(를) 덱 맨 위에 놓았습니다`);
        break;
      }
      case 'burn': {
        if (!S.discard.length) { toast('버린 더미가 비어 있습니다'); break; }
        const p = await pick({ title: '소각', text: '게임에서 제거할 카드 (최대 2장)', uids: S.discard.slice().reverse(), min: 0, max: 2 });
        p.forEach(u => { remove(S.discard, u); S.removed.push(u); });
        if (p.length) toast(`${p.length}장을 소각했습니다`);
        break;
      }
      case 'distract': {
        const cand = occupied().filter(i => i > 0 || true).map(i => S.line[i].uid);
        if (!cand.length) break;
        const p = await pick({ title: '주의 분산', text: '라인의 시작점(맨 왼쪽)으로 되돌릴 장애물', uids: cand, min: 1, max: 1, showBack: true });
        const from = S.line.findIndex(s => s && s.uid === p[0]);
        const slot = S.line[from]; S.line[from] = null;
        for (let j = from; j > 0; j--) S.line[j] = S.line[j - 1];
        S.line[0] = slot; Snd.slide(); break;
      }
      case 'retrace': S.obsDeck = shuffle(S.obsDeck.concat(S.obsDiscard.splice(0))); Snd.shuffle(); toast('장애물 버린 더미를 장애물 덱에 섞었습니다'); break;
      case 'save': S.saveNext = true; toast('턴 종료 때 손에 남길 카드 1장을 고릅니다'); break;
      case 'swap': { const t = S.deck; S.deck = S.discard; S.discard = t; shuffle(S.deck); Snd.shuffle(); toast('덱과 버린 더미를 맞바꿨습니다'); break; }
      case 'key': break;
    }
    return out;
  }

  async function reorderTop(uids, text) {
    const order = await pick({ title: '순서 정하기', text, uids, min: uids.length, max: uids.length, ordered: true });
    order.forEach(u => remove(S.deck, u));
    for (let k = order.length - 1; k >= 0; k--) S.deck.push(order[k]);
  }

  function equipFromHand(uid) { remove(S.hand, uid); S.equip.push(uid); Snd.place(); const p = D(uid).perm; if (p && !S.equippedThisTurn) {} render(); saveGame(); }

  /* ---------- 임무 ---------- */
  const hasItem = d => S.equip.concat(S.hand, S.play).some(u => defOf(u) === d);
  function missionStatus() {
    if (!S.mission) return { ok: false, prog: '' };
    const g = D(S.mission).goal;
    if (g.s) return { ok: S.res.s >= g.s, prog: `▲ ${S.res.s}/${g.s}` };
    if (g.f) { const it = hasItem(g.item); return { ok: S.res.f >= g.f && it, prog: `● ${S.res.f}/${g.f} · 제복 ${it ? '✔' : '✘'}` }; }
    if (g.a) { const it = hasItem(g.item); const t = S.res.s + S.res.f; return { ok: t >= g.a && it, prog: `◆ ${t}/${g.a} · 포로 ${it ? '✔' : '✘'}` }; }
    if (g.hand) return { ok: S.hand.length >= g.hand, prog: `손 ${S.hand.length}/${g.hand}장` };
    if (g.ko6) { const n = S.line.filter(s => s && s.down).length; return { ok: n === 6, prog: `기절 ${n}/6` }; }
    return { ok: false, prog: '' };
  }

  async function completeMission() {
    const m = S.mission, md = D(m);
    S.scores.push(S.alarm);
    Snd.riffle();
    if (md.rule) { if (md.rule.inter) S.maxInter = md.rule.inter; if (md.rule.draw) S.drawN = md.rule.draw; }
    if (md.goal.s) S.res.s -= md.goal.s;
    S.equip.push(m); S.mission = null;
    render();
    await showMissionClear(md);
    if (md.no === 5) { S.over = true; S.won = true; saveGame(); clearSave(); return gameEnd(); }
    // 다음 임무 장애물 추가
    const next = MS_NEXT[defOf(m)];
    const add = S.mpile.filter(u => D(u).ms === next);
    add.forEach(u => remove(S.mpile, u));
    S.mission = S.mpile.shift();
    // 사용 후 장애물로 가는 카드 정리
    S.play.filter(u => D(u).toObs).forEach(u => { remove(S.play, u); S.obsDiscard.push(u); });
    // 새 라인
    S.line.forEach(s => { if (s) S.obsDiscard.push(s.uid); });
    S.line = [null, null, null, null, null, null];
    S.obsDeck = shuffle(S.obsDeck.concat(S.obsDiscard.splice(0), add));
    S.alarm = 0;
    S.deck = shuffle(S.deck.concat(S.discard.splice(0), S.play.splice(0), S.hand.splice(0)));
    S.saved = []; S.saveNext = false;
    render(); Snd.shuffle(); await sleep(450);
    toast(`새 장애물 ${add.length}장이 장애물 덱에 섞였습니다`);
    if (!(await setupLine())) return lose('장애물 덱이 바닥나 시간이 다 됐습니다');
    S.turn++;
    drawCards(S.drawN); beginTurn(); render(); saveGame();
  }

  /* ---------- 턴 종료 ---------- */
  async function endTurn() {
    if (busy || S.over) return;
    busy = true; closeModal();
    try {
      // 2. 임무 확인
      if (missionStatus().ok) { await completeMission(); return; }
      // 3. 라인 스크롤
      if (anyFaceup('inspector') && S.line[5] && S.line[5].down) {
        S.line[5].down = false; Snd.flip(); toast('👤 감독관이 마지막 카드를 뒤집었습니다'); appear(5); render(); await sleep(450);
      }
      const last = S.line[5];
      if (last) {
        S.line[5] = null; S.obsDiscard.push(last.uid);
        const d = D(last.uid);
        render(); Snd.slide(); await sleep(380);
        if (!last.down) {
          if (d.alarm) await raiseAlarm(d.alarm, d.name);
          if (defOf(last.uid) === 'siren') {
            S.line.forEach((s, j) => { if (s) { S.obsDiscard.push(s.uid); S.line[j] = null; } });
            toast('🚨 사이렌! 라인의 모든 카드가 장애물 버린 더미로'); render(); Snd.shuffle(); await sleep(400);
          }
        } else toast(`기절한 ${d.name}은(는) 경보를 올리지 않았습니다`);
      }
      if (S.alarm >= 50) return lose('경보가 50에 도달했습니다. 경비병들이 몰려옵니다!');
      // 오른쪽으로 밀기
      scrollRight(); render(); Snd.slide(); await sleep(380);
      // 4. 카드 보충
      for (let i = 5; i >= 0; i--) {
        if (S.line[i]) continue;
        const uid = drawObstacle();
        if (!uid) return lose('장애물 덱이 바닥나 시간이 다 됐습니다');
        S.line[i] = { uid, down: false }; appear(i); render(); Snd.place(); await sleep(190);
      }
      // 손/플레이 구역 정리
      if (S.saveNext && S.hand.length) {
        const p = await pick({ title: '총알 아끼기', text: '다음 턴까지 손에 남길 카드 1장', uids: S.hand.slice(), min: 0, max: 1 });
        S.saved = p;
      }
      S.saveNext = false;
      S.hand.filter(u => !S.saved.includes(u)).forEach(u => { remove(S.hand, u); S.discard.push(u); });
      S.play.splice(0).forEach(u => (D(u).toObs ? S.obsDiscard : S.discard).push(u));
      S.saved = [];
      render(); Snd.place(); await sleep(300);
      drawCards(S.drawN); S.turn++; beginTurn(); render(); saveGame();
    } finally { busy = false; render(); }
  }

  function scrollRight() {
    const dorm = anyFaceup('dorm');
    // 오른쪽부터 빈칸을 메우며 이동 (숙소: 뒷면 카드는 고정)
    for (let i = 4; i >= 0; i--) {
      const s = S.line[i]; if (!s) continue;
      if (dorm && s.down) continue;
      let j = i;
      while (j + 1 < 6 && !S.line[j + 1]) j++;
      if (j !== i) { S.line[j] = s; S.line[i] = null; }
    }
    // 순찰 경비병: 한 칸 더 전진
    const moved = new Set();
    for (let i = 4; i >= 0; i--) {
      const s = S.line[i];
      if (fu(s) && defOf(s.uid) === 'patrol' && !moved.has(s)) {
        const t = S.line[i + 1];
        if (dorm && t && t.down) continue;
        S.line[i + 1] = s; S.line[i] = t; moved.add(s);
      }
    }
  }

  async function raiseAlarm(n, why) {
    const from = S.alarm; S.alarm = Math.min(50, S.alarm + n);
    floatText(`경보 +${n}`, 'alarm', $('#alarmCard'));
    if (Math.floor(from / 10) !== Math.floor(S.alarm / 10)) { setAlarmTokens(); Snd.chip(); await sleep(260); }
    setAlarmTokens(); Snd.chip(); log(`${why} 통과 → 경보 +${n}`);
    await sleep(380);
  }

  function lose(reason) {
    S.over = true; S.won = false; S.loseReason = reason; busy = false; render(); clearSave(); gameEnd();
  }

  /* ---------- 저장 ---------- */
  function saveGame() { if (!S || S.over) return; try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch (e) {} }
  function clearSave() { try { localStorage.removeItem(SAVE); } catch (e) {} }
  function loadGame() { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s && s.cards ? s : null; } catch (e) { return null; } }

  /* ======================================================
     화면
     ====================================================== */
  function cardTitle(uid) { const d = D(uid); return d.kind === 'obs' ? d.rn : d.name; }

  function locOf(uid) {
    if (S.hand.includes(uid)) return 'hand';
    if (S.play.includes(uid)) return 'play';
    if (S.equip.includes(uid)) return 'equip';
    if (S.deck.includes(uid)) return 'deck';
    if (S.discard.includes(uid)) return 'discard';
    if (S.obsDeck.includes(uid)) return 'obsDeck';
    if (S.obsDiscard.includes(uid)) return 'obsDiscard';
    if (S.mission === uid) return 'mission';
    if (S.line.some(s => s && s.uid === uid)) return 'line';
    if (S.removed.includes(uid)) return 'removed';
    return 'mpile';
  }
  const PILE = { deck: '#deckPile', discard: '#discardPile', obsDeck: '#obsDeckPile', obsDiscard: '#obsDiscardPile', mpile: '#obsDeckPile', removed: '#discardPile' };

  function cardEl(uid) {
    let e = cardEls.get(uid);
    if (!e) {
      e = el('div', 'card');
      e.dataset.uid = uid;
      e.innerHTML = `<div class="inner"><img class="front" draggable="false" alt=""><img class="back" draggable="false" alt="" src="${IMG(BACK)}"></div><span class="tag"></span>`;
      e.querySelector('.front').src = IMG(S.cards[uid].img);
      e.addEventListener('click', ev => { ev.stopPropagation(); onCardTap(uid); });
      cardEls.set(uid, e);
    }
    return e;
  }

  function render() {
    if (!S) return;
    const before = new Map();
    cardEls.forEach((e, uid) => { if (e.isConnected) before.set(uid, e.getBoundingClientRect()); });
    const pileRect = {}; Object.keys(PILE).forEach(k => { const p = $(PILE[k]); if (p) pileRect[k] = p.getBoundingClientRect(); });

    const placed = new Set();
    const put = (uid, parent, zone, opt) => {
      const e = cardEl(uid); placed.add(uid);
      if (e.classList.contains('ghost')) { e.classList.remove('ghost'); e.removeAttribute('style'); }
      e.className = 'card z-' + zone + (opt && opt.down ? ' down' : '') + (opt && opt.cls ? ' ' + opt.cls : '');
      e.querySelector('.tag').textContent = opt && opt.down ? '기절' : (zone === 'line' ? D(uid).name : (D(uid).kind === 'mission' ? (zone === 'equip' ? D(uid).rn : D(uid).name) : cardTitle(uid)));
      parent.appendChild(e);
      return e;
    };

    // 라인
    const slots = $('#line').children;
    S.line.forEach((s, i) => {
      const slotEl = slots[i];
      [...slotEl.querySelectorAll('.card')].forEach(c => c.remove());
      slotEl.classList.toggle('exit', i === 5);
      if (s) {
        const cls = [];
        if (!s.down) {
          const ok = !blockReason(i) || keyItemsFor(i).some(k => !blockReason(i, k));
          if (ok && !busy) cls.push('can');
          const c = effCost(i); if (c[1] !== D(s.uid).cost[1]) cls.push('costup');
        }
        const e = put(s.uid, slotEl, 'line', { down: s.down, cls: cls.join(' ') });
        e.dataset.slot = i;
      }
    });
    // 손
    const hand = $('#hand'); hand.innerHTML = '';
    const n = S.hand.length;
    S.hand.forEach((uid, k) => {
      const e = put(uid, hand, 'hand', {});
      const mid = (n - 1) / 2, off = k - mid;
      e.style.setProperty('--rot', (off * Math.min(5, 22 / Math.max(n, 1))) + 'deg');
      e.style.setProperty('--lift', (Math.abs(off) * Math.abs(off) * 1.6) + 'px');
      e.style.zIndex = 10 + k;
    });
    hand.style.setProperty('--n', n);
    { const hw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hw')) || 90;
      const avail = hand.clientWidth - 8;
      const ov = n > 1 ? Math.min(4, (avail - n * hw) / (n - 1)) : 0;
      hand.style.setProperty('--ov', ov + 'px'); hand.classList.toggle('tight', ov < -hw * 0.3); }
    { const sw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sw')) || 40;
      [['#playArea .cards', S.play.length], ['#equip .cards', S.equip.length]].forEach(([q, c]) => {
        const box = $(q); const ov = c > 1 ? Math.min(3, (box.clientWidth - c * sw) / (c - 1)) : 0; box.style.setProperty('--ov', ov + 'px'); }); }
    // 플레이/장착
    const play = $('#playArea .cards'); play.innerHTML = ''; S.play.forEach(u => put(u, play, 'play', {}));
    const eq = $('#equip .cards'); eq.innerHTML = ''; S.equip.forEach(u => put(u, eq, 'equip', { cls: D(u).kind === 'mission' ? 'reward' : '' }));
    // 임무
    const ms = $('#missionSlot .mcard'); ms.innerHTML = '';
    if (S.mission) put(S.mission, ms, 'mission', {});

    // 사라지는 카드 → 더미로 날아감
    cardEls.forEach((e, uid) => {
      if (placed.has(uid)) return;
      if (e.isConnected) {
        const r = before.get(uid); const loc = locOf(uid); const pr = pileRect[loc];
        if (r && pr) {
          const ghost = e; ghost.classList.add('ghost');
          document.body.appendChild(ghost);
          Object.assign(ghost.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transform: 'none', margin: 0, zIndex: 900 });
          if (loc === 'deck' || loc === 'obsDeck') ghost.classList.add('down');
          requestAnimationFrame(() => {
            ghost.style.transition = 'transform .42s cubic-bezier(.3,.7,.3,1), opacity .42s';
            const sx = pr.width / r.width;
            ghost.style.transformOrigin = '0 0';
            ghost.style.transform = `translate(${pr.left - r.left}px,${pr.top - r.top}px) scale(${sx})`;
            if (loc === 'removed') ghost.style.opacity = '0';
          });
          setTimeout(() => { if (ghost.classList.contains('ghost')) { ghost.remove(); ghost.classList.remove('ghost'); ghost.removeAttribute('style'); } }, 450);
        } else e.remove();
      }
    });

    // FLIP 이동 연출
    placed.forEach(uid => {
      const e = cardEls.get(uid);
      const nr = e.getBoundingClientRect();
      let or = before.get(uid);
      if (!or) { const pl = prevLoc[uid]; const pr = pileRect[pl] || pileRect.deck; or = pr; if (pl === 'deck' || pl === 'obsDeck' || !pl) e.classList.add('from-back'); }
      if (!or || !nr.width) return;
      const dx = or.left - nr.left, dy = or.top - nr.top, sx = or.width / nr.width;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) return;
      e.style.transition = 'none';
      e.style.transformOrigin = '0 0';
      e.style.translate = `${dx}px ${dy}px`; e.style.scale = `${sx}`;
      e.offsetWidth; // reflow
      e.style.transition = '';
      e.style.translate = ''; e.style.scale = '';
      if (e.classList.contains('from-back')) requestAnimationFrame(() => requestAnimationFrame(() => e.classList.remove('from-back')));
    });
    prevLoc = {}; Object.keys(S.cards).forEach(u => { prevLoc[u] = locOf(u); });

    renderHud();
  }

  function renderHud() {
    $('#resS b').textContent = S.res.s; $('#resF b').textContent = S.res.f;
    $('#interInfo').innerHTML = `상호작용 <b>${S.inter}/${S.maxInter}</b>`;
    $('#turnInfo').textContent = `턴 ${S.turn}`;
    const md = S.mission ? D(S.mission) : null;
    $('#missionInfo').textContent = md ? `${md.name}/5` : '완료';
    $('#scoreInfo').textContent = `누적 경보 ${S.scores.reduce((a, b) => a + b, 0)}`;
    if (md) {
      const ms = missionStatus();
      $('#goalText').innerHTML = `<b>${md.gt}</b><span class="${ms.ok ? 'ok' : ''}">${ms.prog}${ms.ok ? ' · 달성!' : ''}</span>`;
      $('#missionSlot').classList.toggle('ready', ms.ok);
    }
    $('#deckPile .cnt').textContent = S.deck.length;
    $('#discardPile .cnt').textContent = S.discard.length;
    $('#obsDeckPile .cnt').textContent = S.obsDeck.length;
    $('#obsDiscardPile .cnt').textContent = S.obsDiscard.length;
    const top = S.discard[S.discard.length - 1];
    $('#discardPile .top').src = top ? IMG(S.cards[top].img) : '';
    $('#discardPile').classList.toggle('empty', !top);
    $('#deckPile').classList.toggle('empty', !S.deck.length);
    const otop = S.obsDiscard[S.obsDiscard.length - 1];
    $('#obsDiscardPile .top').src = otop ? IMG(S.cards[otop].img) : '';
    $('#obsDiscardPile').classList.toggle('empty', !otop);
    $('#obsDeckPile').classList.toggle('empty', !S.obsDeck.length);
    $('#alarmNum').textContent = S.alarm;
    $('#alarmCard').classList.toggle('danger', S.alarm >= 40);
    setAlarmTokens();
    $('#btnEnd').disabled = busy || S.over;
    $('#btnEnd').classList.toggle('pulse', !busy && missionStatus().ok);
    $('#btnEnd').textContent = missionStatus().ok ? '임무 완료!' : '턴 종료';
    $('#playArea').classList.toggle('has', S.play.length > 0);
    $('#equip').classList.toggle('has', S.equip.length > 0);
  }

  const TENS = [[83, 128], [176, 113], [270, 98], [365, 84], [460, 70]];
  const ONES = [[143, 668], [143, 543], [270, 543], [397, 543], [143, 418], [270, 418], [397, 418], [143, 290], [270, 290], [397, 290]];
  function setAlarmTokens() {
    const a = Math.min(49, S.alarm);
    const t = TENS[Math.floor(a / 10)], o = ONES[a % 10];
    const tt = $('#tokTens'), to = $('#tokOnes');
    tt.style.left = (t[0] / 560 * 100) + '%'; tt.style.top = (t[1] / 790 * 100) + '%';
    to.style.left = (o[0] / 560 * 100) + '%'; to.style.top = (o[1] / 790 * 100) + '%';
  }

  /* ---------- 탭 처리 ---------- */
  function onCardTap(uid) {
    if (!S) return;
    if (pickState) return pickToggle(uid);
    Snd.unlock();
    const loc = locOf(uid);
    openCardModal(uid, loc);
  }

  function infoHtml(uid, loc, down) {
    const d = D(uid);
    if (down) return `<h3>기절한 장애물</h3><p class="muted">뒷면으로 뒤집힌 카드입니다. 유형과 효과를 무시하며, 라인을 빠져나가도 경보를 올리지 않습니다.</p>`;
    let h = '';
    if (d.kind === 'start') {
      h = `<h3>${d.name} <small>${d.en}</small></h3><p>${d.rt}</p><p class="muted">시작 카드</p>`;
    } else if (d.kind === 'mission') {
      h = `<h3>${d.name} <small>${d.en}</small></h3><p class="quote">${d.quote}</p>
        <div class="row goal"><span>목표</span><b>${d.gt}</b></div>
        <div class="row"><span>보상</span><b>${d.rn}</b></div><p>${d.rt}</p>`;
      if (loc === 'mission') { const ms = missionStatus(); h += `<p class="prog ${ms.ok ? 'ok' : ''}">현재: ${ms.prog}${ms.ok ? ' — 턴 종료 시 임무 완료!' : ''}</p>`; }
    } else {
      const ty = TYPE[d.type];
      const ct = { S: '▲ 은신', F: '● 전투', A: '◆ 은신+전투 아무 조합' }[d.cost[0]];
      let costTxt = `${ct} ${d.cost[1]}`;
      if (loc === 'line') { const i = S.line.findIndex(s => s && s.uid === uid); const c = effCost(i); if (c[1] !== d.cost[1]) costTxt += ` → <b class="warn">${c[1]}</b> (감시탑)`; }
      const top = `<div class="half top"><div class="lbl">획득 시 (위쪽)</div><h4>${d.rn} <small>${d.ren}</small>${d.keep ? ' <i class="keep">보관</i>' : ''}</h4><p>${d.rt}</p></div>`;
      const bot = `<div class="half bot"><div class="lbl">장애물 (아래쪽)</div><h4>${d.name} <small>${d.en}</small></h4>
        <div class="row"><span>유형</span><b>${ty.ic} ${ty.ko}</b></div>
        <div class="row"><span>비용</span><b>${costTxt}</b></div>
        <div class="row"><span>경보</span><b>${d.alarm}</b></div>${d.fx ? `<p class="fx">${d.fx}</p>` : ''}</div>`;
      h = loc === 'line' ? bot + top : top + bot;
    }
    return h;
  }

  function openCardModal(uid, loc) {
    const d = D(uid);
    const lineIdx = loc === 'line' ? S.line.findIndex(s => s && s.uid === uid) : -1;
    const down = lineIdx >= 0 && S.line[lineIdx].down;
    const btns = [];
    if (!busy && !S.over) {
      if (loc === 'hand') {
        const r = d.r || {};
        if (d.keep) btns.push({ label: '장착하기', primary: !!d.key, fn: () => { closeModal(); equipFromHand(uid); } });
        if (!(r.sp === 'key')) btns.push({ label: '사용하기', primary: true, fn: () => { closeModal(); playCard(uid); } });
      }
      if (lineIdx >= 0 && !down) {
        const why = blockReason(lineIdx);
        const c = effCost(lineIdx);
        const ct = { S: '▲', F: '●', A: '◆' }[c[0]];
        btns.push({ label: `무력화 (${ct}${c[1]})`, sub: '카드를 가져옴', primary: true, disabled: !!why, fn: () => { closeModal(); doInteract(lineIdx, 'disarm'); } });
        btns.push({ label: `기절 (${ct}${c[1]})`, sub: '뒤집어 둠', disabled: !!why, fn: () => { closeModal(); doInteract(lineIdx, 'ko'); } });
        if (defOf(uid) === 'clumsy' && !why) {
          const adj = [lineIdx - 1, lineIdx + 1].filter(j => j >= 0 && j < 6 && fu(S.line[j]));
          adj.forEach(j => btns.push({ label: `대신 ${D(S.line[j].uid).name} 기절`, fn: () => { closeModal(); doInteract(lineIdx, 'adj', null, j); } }));
        }
        keyItemsFor(lineIdx).forEach(k => {
          const w = blockReason(lineIdx, k);
          if (w) return;
          btns.push({ label: `${D(k).rn}로 무력화`, fn: () => { closeModal(); doInteract(lineIdx, 'disarm', k); } });
          btns.push({ label: `${D(k).rn}로 기절`, fn: () => { closeModal(); doInteract(lineIdx, 'ko', k); } });
        });
        if (why) btns.unshift({ note: why });
      }
    }
    const big = el('div', 'zoom');
    big.innerHTML = `<div class="zoom-card ${down ? 'down' : ''}"><img src="${IMG(down ? BACK : S.cards[uid].img)}" alt=""></div><div class="zoom-info">${infoHtml(uid, loc, down)}</div>`;
    openModal(big, btns);
  }

  async function doInteract(i, mode, key, adj) {
    if (busy) return; busy = true;
    try { await interact(i, mode, key, adj); } finally { busy = false; render(); }
  }

  /* ---------- 모달 / 선택 ---------- */
  let modalResolve = null;
  function openModal(content, btns, opts) {
    const m = $('#modal'), box = $('#modalBox');
    box.innerHTML = ''; box.appendChild(content);
    const foot = el('div', 'mfoot');
    (btns || []).forEach(b => {
      if (b.note) { foot.appendChild(el('p', 'mnote', b.note)); return; }
      const bt = el('button', 'btn' + (b.primary ? ' primary' : '') , b.label + (b.sub ? `<small>${b.sub}</small>` : ''));
      bt.disabled = !!b.disabled; bt.onclick = b.fn; foot.appendChild(bt);
    });
    if (!(opts && opts.noClose)) { const c = el('button', 'btn ghost', '닫기'); c.onclick = () => closeModal(); foot.appendChild(c); }
    box.appendChild(foot);
    m.hidden = false; m.classList.toggle('locked', !!(opts && opts.noClose));
    requestAnimationFrame(() => m.classList.add('show'));
  }
  function closeModal() { const m = $('#modal'); m.classList.remove('show'); m.hidden = true; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('#modal').classList.contains('locked')) closeModal(); });

  function choose({ title, text, options, img }) {
    return new Promise(res => {
      const c = el('div', 'choose', `${img ? `<img class="cimg" src="${IMG(img)}">` : ''}<h3>${title}</h3><p>${text}</p>`);
      openModal(c, options.map(o => ({ label: o.label, primary: o.primary, fn: () => { closeModal(); res(o.value); } })), { noClose: true });
    });
  }

  let pickState = null;
  function pick({ title, text, uids, min, max, ordered, showBack }) {
    return new Promise(res => {
      const c = el('div', 'picker', `<h3>${title}</h3><p>${text}</p><div class="pgrid"></div>`);
      const grid = c.querySelector('.pgrid');
      const sel = [];
      uids.forEach(u => {
        const slot = S.line.find(s => s && s.uid === u);
        const dn = showBack && slot && slot.down;
        const it = el('div', 'pitem', `<img src="${IMG(dn ? BACK : S.cards[u].img)}"><span>${dn ? '기절 카드' : (slot ? D(u).name : cardTitle(u))}</span><i class="badge"></i>`);
        it.onclick = () => {
          const k = sel.indexOf(u);
          if (k >= 0) sel.splice(k, 1);
          else { if (sel.length >= max) { if (max === 1) sel.splice(0); else return; } sel.push(u); }
          grid.querySelectorAll('.pitem').forEach((p, j) => {
            const kk = sel.indexOf(uids[j]); p.classList.toggle('on', kk >= 0);
            p.querySelector('.badge').textContent = kk >= 0 ? (ordered ? kk + 1 : '✔') : '';
          });
          okBtn.disabled = sel.length < min; Snd.place(0);
        };
        grid.appendChild(it);
      });
      openModal(c, [{ label: '확인', primary: true, fn: () => { closeModal(); res(sel.slice()); } }], { noClose: true });
      const okBtn = $('#modalBox .mfoot .btn.primary'); okBtn.disabled = sel.length < min;
    });
  }
  function pickToggle() {}

  function showMissionClear(md) {
    return new Promise(res => {
      const total = S.scores.reduce((a, b) => a + b, 0);
      const c = el('div', 'clear', `<div class="stamp">MISSION COMPLETE</div><h2>${md.name} 완료!</h2>
        <p>이번 임무 경보: <b>${S.alarm}</b> · 누적: <b>${total}</b></p>
        <div class="reward"><img src="${IMG(S.cards[S.equip[S.equip.length - 1]].img)}"><div><h4>보상 · ${md.rn}</h4><p>${md.rt}</p></div></div>`);
      openModal(c, [{ label: md.no === 5 ? '결과 보기' : '다음 임무로', primary: true, fn: () => { closeModal(); res(); } }], { noClose: true });
    });
  }

  function gameEnd() {
    const total = S.scores.reduce((a, b) => a + b, 0);
    let best = null; try { best = JSON.parse(localStorage.getItem(BEST)); } catch (e) {}
    let isBest = false;
    if (S.won && (best == null || total < best)) { best = total; isBest = true; try { localStorage.setItem(BEST, JSON.stringify(total)); } catch (e) {} }
    const rows = S.scores.map((s, i) => `<tr><td>임무 ${i + 1}</td><td>${s}</td></tr>`).join('');
    const c = el('div', 'clear end ' + (S.won ? 'win' : 'lose'), S.won
      ? `<div class="stamp">CAMPAIGN CLEAR</div><h2>인질 구출 성공!</h2><p>총점(누적 경보, 낮을수록 좋음)</p><div class="big">${total}</div>${isBest ? '<p class="ok">🏆 최고 기록!</p>' : (best != null ? `<p class="muted">최고 기록 ${best}</p>` : '')}<table>${rows}</table>`
      : `<div class="stamp red">MISSION FAILED</div><h2>임무 실패</h2><p>${S.loseReason || ''}</p><p class="muted">임무 ${S.scores.length + 1}에서 발각 · 턴 ${S.turn}</p>${rows ? `<table>${rows}</table>` : ''}`);
    openModal(c, [
      { label: '다시 하기', primary: true, fn: () => { closeModal(); startNew(); } },
      { label: '공유하기', fn: share },
      { label: '타이틀로', fn: () => { closeModal(); goTitle(); } }
    ], { noClose: true });
  }

  /* ---------- 연출 ---------- */
  function toast(t) {
    const box = $('#toasts'); const e = el('div', 'toast', t); box.appendChild(e);
    setTimeout(() => e.classList.add('out'), 2100); setTimeout(() => e.remove(), 2500);
    while (box.children.length > 3) box.firstChild.remove();
  }
  function floatText(t, cls, anchor) {
    const r = (anchor || $('#status')).getBoundingClientRect();
    const e = el('div', 'floater ' + (cls || ''), t);
    e.style.left = (r.left + r.width / 2) + 'px'; e.style.top = (r.top + r.height / 2) + 'px';
    document.body.appendChild(e); setTimeout(() => e.remove(), 1300);
  }
  function floatRes(s, f, why) {
    if (s) floatText(`▲+${s}`, 'st', $('#resS'));
    if (f) setTimeout(() => floatText(`●+${f}`, 'fi', $('#resF')), s ? 120 : 0);
    if (why) toast(`${why}: ${s ? '▲' + s + ' ' : ''}${f ? '●' + f : ''}`);
  }

  /* ---------- 더미 보기 ---------- */
  function viewPile(name) {
    if (!S) return;
    const map = { deck: ['내 덱', S.deck, true], discard: ['내 버린 더미', S.discard.slice().reverse()], obsDeck: ['장애물 덱', S.obsDeck, true], obsDiscard: ['장애물 버린 더미', S.obsDiscard.slice().reverse()] };
    const [t, arr, hidden] = map[name];
    let list = arr.slice();
    if (hidden) list.sort((a, b) => cardTitle(a).localeCompare(cardTitle(b)));
    const c = el('div', 'picker view', `<h3>${t} · ${arr.length}장</h3><p class="muted">${hidden ? '순서는 비공개입니다 (이름순 정렬)' : '위쪽이 가장 최근 카드'}</p><div class="pgrid"></div>`);
    const g = c.querySelector('.pgrid');
    list.forEach(u => { const it = el('div', 'pitem', `<img src="${IMG(S.cards[u].img)}"><span>${name.startsWith('obs') ? D(u).name : cardTitle(u)}</span>`); it.onclick = () => openCardModal(u, 'view'); g.appendChild(it); });
    if (!list.length) g.appendChild(el('p', 'muted', '비어 있습니다'));
    if (name === 'discard' && S.removed.length) g.insertAdjacentHTML('afterend', `<p class="muted">게임에서 제거된 카드 ${S.removed.length}장</p>`);
    openModal(c, []);
  }

  /* ---------- 규칙 / 설정 ---------- */
  function showRules() {
    const c = el('div', 'rules', `
      <h2>에이전트 데커 규칙</h2>
      <p>당신은 막 첩보학교를 졸업한 신입 요원입니다. 적 기지에 잠입해 인질을 구출하세요. 5개의 임무를 차례로 완수하면 승리, <b>경보가 50</b>에 닿으면 패배입니다.</p>
      <h3>화면</h3>
      <ul><li><b>라인</b>: 기지 안에서 보이는 장애물 6장. 컨베이어 벨트처럼 <b>왼쪽(입구)에서 들어와 오른쪽(출구)으로</b> 빠져나갑니다.</li>
      <li><b>경보 카드</b>: 두 개의 토큰으로 십의 자리·일의 자리를 표시합니다.</li>
      <li><b>장착 구역</b>: 보관(KEEP) 아이템과 임무 보상. <b>플레이 구역</b>: 이번 턴에 쓴 카드.</li></ul>
      <h3>턴 진행</h3>
      <ol><li><b>카드 사용</b> — 손의 카드를 눌러 사용하면 ▲은신 / ●전투 자원을 얻습니다. 쓴 카드는 플레이 구역으로 갑니다.</li>
      <li><b>장애물과 상호작용</b> — 라인 카드를 누르고 비용을 지불합니다. <b>▲</b>는 은신만, <b>●</b>는 전투만, <b>◆</b>는 둘을 섞어서 낼 수 있습니다. 처음엔 턴당 1번만 가능합니다.
        <ul><li><b>무력화</b>: 카드를 라인에서 빼서 가져옵니다. 위쪽 절반이 내 새 카드가 됩니다(덱 강화!). 보관 아이템이면 바로 장착할 수 있습니다.</li>
        <li><b>기절</b>: 카드를 뒤집어 제자리에 둡니다. 기절한 카드는 효과가 없고, 빠져나가도 <b>경보를 올리지 않습니다</b>.</li></ul></li>
      <li><b>임무 확인</b> — '턴 종료'를 누를 때 현재 임무 목표를 만족하면 임무 완료!</li>
      <li><b>라인 스크롤</b> — 맨 오른쪽 카드가 빠져나가며 그 카드의 경보 수치만큼 경보가 오릅니다. 나머지 카드는 오른쪽으로 밀리고, 빈자리는 장애물 덱에서 채웁니다(카드에 따라 "등장할 때" 효과 발동).</li>
      <li><b>정리</b> — 남은 손패와 플레이 구역 카드는 버린 더미로 가고 새로 4장을 뽑습니다. 덱이 비면 버린 더미를 섞어 새 덱을 만듭니다.</li></ol>
      <h3>임무 진행</h3>
      <p>임무를 완료하면 보상(지도·새 규칙)이 장착 구역에 놓이고, 새로운 장애물이 장애물 덱에 섞입니다. 경보는 0으로 초기화되고, 모든 내 카드를 섞어 새로 시작합니다. 장착한 아이템과 새 규칙은 유지됩니다.</p>
      <h3>보관(KEEP) 아이템</h3>
      <p>키카드·클로로포름·E.M.P.는 버리면 해당 유형(🚪문 / 👤경비병 / 💡전자장비)과 <b>비용 없이</b> 상호작용합니다. 경비병 제복·포로·지도는 장착해 두면 매 턴 자원을 줍니다. 버린 아이템은 다시 뽑았을 때 또 장착할 수 있습니다.</p>
      <h3>점수</h3>
      <p>각 임무를 마쳤을 때의 경보를 모두 더한 값이 점수입니다. <b>낮을수록</b> 좋습니다.</p>
      <h3>장애물 덱이 바닥나면</h3>
      <p>장애물 버린 더미를 섞어 다시 씁니다. 그래도 라인을 채울 수 없으면 시간 초과로 패배합니다.</p>
      <p class="credit">원작: <b>Agent Decker</b> by Manuel Correia (gamesbymanuel.com) · CC BY-NC 4.0<br>이 한글판은 원작 PnP 자료를 이용한 비상업 팬 메이드 디지털 버전입니다.</p>`);
    openModal(c, []);
  }

  function showSettings() {
    const st = Snd.state;
    const c = el('div', 'settings', `<h2>소리 설정</h2>
      <div class="srow"><span>배경음악</span><div class="seg" id="segBgm">
        <button data-v="stealth">비밀 작전</button><button data-v="mission">임무 수행</button><button data-v="action">스파이 액션</button><button data-v="off">끄기</button></div></div>
      <div class="srow"><span>배경음 볼륨 <b id="vbN">${Math.round(st.bgmVol * 100)}</b></span><input type="range" id="volBgm" min="0" max="100" step="1" value="${Math.round(st.bgmVol * 100)}"></div>
      <div class="srow"><span>효과음 볼륨 <b id="vsN">${Math.round(st.sfxVol * 100)}</b></span><input type="range" id="volSfx" min="0" max="100" step="1" value="${Math.round(st.sfxVol * 100)}"></div>`);
    openModal(c, []);
    const seg = $('#segBgm');
    const upd = () => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === Snd.state.bgm));
    seg.querySelectorAll('button').forEach(b => b.onclick = () => { Snd.unlock(); Snd.setBgm(b.dataset.v); upd(); });
    upd();
    $('#volBgm').oninput = e => { Snd.setBgmVol(e.target.value / 100); $('#vbN').textContent = e.target.value; };
    $('#volSfx').oninput = e => { Snd.setSfxVol(e.target.value / 100); $('#vsN').textContent = e.target.value; };
    $('#volSfx').onchange = () => Snd.draw();
  }

  function showMenu() {
    const c = el('div', 'choose', `<h3>메뉴</h3><p class="muted">진행 상황은 자동 저장됩니다.</p>`);
    openModal(c, [
      { label: '규칙 보기', fn: () => { closeModal(); showRules(); } },
      { label: '소리 설정', fn: () => { closeModal(); showSettings(); } },
      { label: '공유하기', fn: share },
      { label: '새 게임', fn: async () => { closeModal(); const v = await choose({ title: '새 게임', text: '현재 게임을 버리고 처음부터 시작할까요?', options: [{ label: '새로 시작', value: 1, primary: true }, { label: '취소', value: 0 }] }); if (v) startNew(); } },
      { label: '타이틀로', fn: () => { closeModal(); goTitle(); } }
    ]);
  }

  function share() {
    const url = location.href.split('#')[0].split('?')[0];
    const text = '1인용 잠입 덱빌딩 카드게임 「에이전트 데커」 한글판 — 설치 없이 바로 플레이!';
    if (navigator.share) { navigator.share({ title: '에이전트 데커', text, url }).catch(() => {}); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('링크를 복사했습니다. 카카오톡에 붙여넣으세요!'), () => toast(url));
  }

  /* ---------- 화면 전환 ---------- */
  function showScreen(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }
  function goTitle() {
    closeModal(); showScreen('title');
    $('#btnContinue').hidden = !loadGame();
    let best = null; try { best = JSON.parse(localStorage.getItem(BEST)); } catch (e) {}
    $('#bestInfo').textContent = best != null ? `최고 기록(누적 경보): ${best}` : '';
  }
  async function startNew() {
    Snd.unlock(); clearSave(); cardEls.clear(); document.querySelectorAll('#game .card').forEach(e => e.remove());
    newGame(); prevLoc = {}; showScreen('game'); resize();
    busy = true; render(); Snd.riffle(); await sleep(700);
    await setupLine();
    drawCards(S.drawN); beginTurn(); busy = false; render(); saveGame();
    setTimeout(() => toast('임무 1: 은신 ▲6을 모으세요. 카드를 눌러 보세요!'), 500);
  }
  function continueGame() {
    const s = loadGame(); if (!s) return startNew();
    Snd.unlock(); cardEls.clear(); document.querySelectorAll('#game .card').forEach(e => e.remove());
    S = s; prevLoc = {}; Object.keys(S.cards).forEach(u => { prevLoc[u] = locOf(u); });
    showScreen('game'); resize(); render(); Snd.shuffle();
  }

  function resize() {
    const app = $('#app');
    const W = Math.min(app.clientWidth, 620), H = window.innerHeight;
    let lw = Math.floor((W - 16 - 5 * 5) / 6);
    // 세로 공간이 부족하면 축소
    const need = lw * 1.41 * 2.9 + 260;
    if (need > H) lw = Math.max(44, Math.floor((H - 260) / (1.41 * 2.9)));
    lw = Math.min(lw, 96);
    const r = document.documentElement.style;
    const hw = Math.max(lw * 1.35, Math.min(lw * 2.1, (H - lw * 2.75 - 250) / 1.41, 150));
    r.setProperty('--lw', lw + 'px');
    r.setProperty('--hw', Math.round(hw) + 'px');
    r.setProperty('--sw', Math.round(lw * 0.68) + 'px');
    r.setProperty('--tw', Math.round(lw * 1.05) + 'px');
  }
  window.addEventListener('resize', () => { resize(); if (S) render(); });

  /* ---------- 초기화 ---------- */
  function boot() {
    // 라인 슬롯
    const line = $('#line');
    for (let i = 0; i < 6; i++) line.appendChild(el('div', 'slot', `<i class="snum">${i + 1}</i>`));
    $('#alarmImg').src = IMG(ALARM_IMG);
    document.querySelectorAll('.pile .back').forEach(i => { i.src = IMG(BACK); });
    $('#btnEnd').onclick = () => { Snd.unlock(); endTurn(); };
    $('#btnRules').onclick = showRules; $('#btnSound').onclick = () => { Snd.unlock(); showSettings(); }; $('#btnMenu').onclick = showMenu;
    $('#deckPile').onclick = () => viewPile('deck'); $('#discardPile').onclick = () => viewPile('discard');
    $('#obsDeckPile').onclick = () => viewPile('obsDeck'); $('#obsDiscardPile').onclick = () => viewPile('obsDiscard');
    $('#alarmCard').onclick = () => toast(`현재 경보 ${S ? S.alarm : 0} / 50`);
    $('#btnNew').onclick = startNew; $('#btnContinue').onclick = continueGame;
    $('#btnRulesT').onclick = showRules; $('#btnSoundT').onclick = () => { Snd.unlock(); showSettings(); };
    // 타이틀 카드 장식
    const tc = $('#titleCards');
    ['p1_8', 'p2_3', 'p3_2', 'p1_3', 'p4_4'].forEach((id, i) => { const im = el('img'); im.src = IMG(id); im.style.setProperty('--i', i - 2); tc.appendChild(im); });
    // 이미지 미리 불러오기
    const all = new Set(); Object.values(IMGS).forEach(a => a.forEach(x => all.add(x))); all.add(BACK);
    let done = 0; const tot = all.size;
    all.forEach(id => { const im = new Image(); im.onload = im.onerror = () => { done++; $('#bootFill').style.width = (done / tot * 100) + '%'; if (done === tot) setTimeout(goTitle, 200); }; im.src = IMG(id); });
    document.addEventListener('pointerdown', () => Snd.unlock(), { once: true });
  }
  G.__AD = { get S() { return S; }, playCard, interact, endTurn, blockReason, effCost, keyItemsFor, get busy() { return busy; } };
  boot();
})(window);
