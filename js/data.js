/* 에이전트 데커 – 카드 데이터 (원작: Agent Decker by Manuel Correia, CC BY-NC 4.0) */
(function (G) {
  'use strict';
  // 비용 타입: S=은신만, F=전투만, A=은신+전투 아무 조합
  // 장애물 유형: guard 경비병, place 장소, door 문, device 전자장비, animal 동물
  const TYPE = {
    guard: { ko: '경비병', ic: '👤' },
    place: { ko: '장소', ic: '📍' },
    door: { ko: '문', ic: '🚪' },
    device: { ko: '전자장비', ic: '💡' },
    animal: { ko: '동물', ic: '🐾' }
  };

  // r: 보상(위쪽 절반) 효과. s/f 자원, d 드로우, sp 특수
  const DEFS = {
    hide: { kind: 'start', name: '숨기', en: 'HIDE', r: { s: 1 }, rt: '은신 1을 얻습니다.' },
    punch: { kind: 'start', name: '주먹질', en: 'PUNCH', r: { f: 1 }, rt: '전투 1을 얻습니다.' },

    guard: { kind: 'obs', name: '경비병', en: 'GUARD', type: 'guard', cost: ['F', 2], alarm: 4,
      rn: '권총', ren: 'GUN', r: { f: 2 }, rt: '전투 2를 얻습니다.' },
    patrol: { kind: 'obs', name: '순찰 경비병', en: 'PATROLLING GUARD', type: 'guard', cost: ['A', 5], alarm: 5,
      rn: '심문', ren: 'INTERROGATE', r: { d: 2 }, rt: '카드 2장을 뽑습니다.',
      fx: '라인 스크롤 때 한 칸 더 전진합니다(오른쪽 카드와 자리를 바꿈).' },
    motion: { kind: 'obs', name: '동작감지 복도', en: 'MOTION SENSOR HALL', type: 'place', cost: ['A', 6], alarm: 6,
      rn: '꼼짝 마', ren: "DON'T MOVE", r: { s: 3 }, rt: '은신 3을 얻습니다.' },
    waste: { kind: 'obs', name: '폐기물실', en: 'WASTE ROOM', type: 'place', cost: ['A', 6], alarm: 3,
      rn: '버리기', ren: 'BIN', r: { sp: 'bin' }, rt: '손의 카드를 원하는 만큼 골라 게임에서 제거합니다.' },
    dog: { kind: 'obs', name: '경비견', en: 'GUARD DOG', type: 'animal', cost: ['F', 5], alarm: 6,
      rn: '미행', ren: 'FOLLOW', r: { s: 1, d: 1 }, rt: '은신 1을 얻고 카드 1장을 뽑습니다.',
      fx: '등장할 때 라인에 👤경비병이 있으면, 그 바로 옆까지 미끄러져 이동합니다.' },
    sentry: { kind: 'obs', name: '자동 포탑', en: 'SENTRY GUN', type: 'device', cost: ['F', 5], alarm: 6,
      rn: '기관총', ren: 'MACHINE GUN', r: { f: 3 }, rt: '전투 3을 얻습니다.' },
    camera: { kind: 'obs', name: '감시 카메라', en: 'SECURITY CAMERA', type: 'device', cost: ['S', 2], alarm: 8,
      rn: '시야 밖', ren: 'OUT OF SIGHT', r: { s: 2 }, rt: '은신 2를 얻습니다.' },
    gym: { kind: 'obs', name: '체육관 문', en: 'GYM DOOR', type: 'door', cost: ['A', 9], alarm: 3,
      rn: '화려한 몸놀림', ren: 'FLASHY MOVE', r: { sp: 'flashy' }, rt: '내 버린 더미 카드 2장마다 전투 1을 얻습니다(내림).' },
    sleeping: { kind: 'obs', name: '잠든 경비병', en: 'SLEEPING GUARD', type: 'guard', cost: ['S', 3], alarm: 0,
      rn: '키카드', ren: 'KEYCARD', keep: true, key: 'door', r: { sp: 'key' },
      rt: '[보관] 키카드를 버리면 비용 없이 🚪문 하나와 상호작용합니다.' },
    infirmary: { kind: 'obs', name: '의무실', en: 'INFIRMARY', type: 'place', cost: ['S', 3], alarm: 3,
      rn: '클로로포름', ren: 'CHLOROFORM', keep: true, key: 'guard', r: { sp: 'key' },
      rt: '[보관] 클로로포름을 버리면 비용 없이 👤경비병 하나와 상호작용합니다.' },
    yard: { kind: 'obs', name: '마당 문', en: 'YARD DOOR', type: 'door', cost: ['S', 4], alarm: 4,
      rn: '돌 던지기', ren: 'THROW A ROCK', r: { sp: 'rock' }, rt: '전투 1을 얻거나, 카드 1장을 뽑습니다.' },
    radio: { kind: 'obs', name: '무선 송신탑', en: 'RADIO TOWER', type: 'place', cost: ['A', 7], alarm: 6,
      rn: '교란', ren: 'MISDIRECT', r: { sp: 'misdirect' }, rt: '손의 카드를 원하는 만큼 플레이 구역에 내려놓고, 1장마다 은신 2를 얻습니다.',
      fx: '등장할 때 라인의 모든 👤경비병이 이 카드 바로 옆까지 미끄러져 옵니다.' },

    siren: { kind: 'obs', ms: 'B', name: '사이렌', en: 'SIREN', type: 'device', cost: ['A', 12], alarm: 5,
      rn: '장비 점검!', ren: 'GEAR UP!', r: { sp: 'gearup' }, rt: '현재 장착한 보관 카드 1장마다 카드 1장을 뽑습니다(최대 3장).',
      fx: '라인에서 버려질 때 라인의 모든 카드를 장애물 버린 더미로 보냅니다. 경보는 사이렌 것만 올립니다.' },
    locker: { kind: 'obs', ms: 'B', name: '탈의실', en: 'LOCKER ROOM', type: 'place', cost: ['A', 8], alarm: 3,
      rn: '경비병 제복', ren: 'GUARD UNIFORM', keep: true, perm: { s: 1 }, r: { s: 1 },
      rt: '[보관] 은신 1. 장착해 두면 매 턴 은신 1을 줍니다.' },
    inspector: { kind: 'obs', ms: 'B', name: '감독관', en: 'INSPECTOR', type: 'guard', cost: ['S', 7], alarm: 5,
      rn: '회수', ren: 'RECALL', r: { sp: 'recall' }, rt: '내 버린 더미에서 카드 1장을 손으로 가져옵니다.',
      fx: '라인 스크롤 때 라인의 마지막 카드를 앞면으로 뒤집습니다. "등장할 때" 효과가 발동합니다.' },

    archive: { kind: 'obs', ms: 'D', name: '기록보관소 문', en: 'ARCHIVE DOOR', type: 'door', cost: ['F', 8], alarm: 4,
      rn: '사전 계획', ren: 'PLAN AHEAD', r: { sp: 'plan' }, rt: '덱 위 3장을 보고 1장을 손에 넣은 뒤, 나머지는 원하는 순서로 덱 위에 되돌립니다.' },
    dorm: { kind: 'obs', ms: 'D', name: '숙소', en: 'DORMITORY', type: 'place', cost: ['A', 16], alarm: 7,
      rn: '주의 분산', ren: 'DISTRACTION', r: { sp: 'distract' }, rt: '라인의 장애물 1장을 라인의 시작점(맨 왼쪽)으로 되돌립니다.',
      fx: '라인 스크롤 때 뒷면(기절) 카드는 오른쪽으로 밀리지 않습니다. 앞면 카드는 그대로 이동합니다.' },
    engbay: { kind: 'obs', ms: 'D', name: '기술실', en: 'ENGINEERING BAY', type: 'place', cost: ['S', 8], alarm: 6,
      rn: 'E.M.P.', ren: 'E.M.P.', keep: true, key: 'device', r: { sp: 'key' },
      rt: '[보관] E.M.P.를 버리면 비용 없이 💡전자장비 하나와 상호작용합니다.' },
    cctv: { kind: 'obs', ms: 'D', name: 'CCTV실 문', en: 'C.C.T.V. ROOM DOOR', type: 'door', cost: ['S', 12], alarm: 7,
      rn: '되짚어가기', ren: 'RETRACE STEPS', r: { sp: 'retrace' }, rt: '장애물 버린 더미를 장애물 덱과 섞어 새 장애물 덱을 만듭니다.' },

    sniper: { kind: 'obs', ms: 'F', name: '저격수', en: 'SNIPER', type: 'guard', cost: ['F', 10], alarm: 6,
      rn: '딱 필요한 것', ren: 'JUST THE THING', r: { sp: 'search' }, rt: '덱에서 카드 1장을 찾고, 덱을 섞은 뒤 그 카드를 맨 위에 놓습니다.',
      fx: '라인에 👤경비병이 저격수 하나뿐일 때만 상호작용할 수 있습니다.' },
    watch: { kind: 'obs', ms: 'F', name: '감시탑', en: 'WATCHTOWER', type: 'place', cost: ['S', 12], alarm: 7,
      rn: '선견지명', ren: 'FORESIGHT', r: { sp: 'foresight' }, rt: '덱 위 5장을 보고 원하는 순서로 되돌립니다.',
      fx: '감시탑과 인접한 카드의 비용이 2 늘어납니다.' },
    prison: { kind: 'obs', ms: 'F', name: '감옥 문', en: 'PRISON DOOR', type: 'door', cost: ['F', 10], alarm: 5,
      rn: '포로', ren: 'PRISONER', keep: true, perm: { f: 1 }, r: { f: 1 },
      rt: '[보관] 전투 1. 장착해 두면 매 턴 전투 1을 줍니다.' },
    barrel: { kind: 'obs', ms: 'F', name: '인화성 드럼통', en: 'FLAMMABLE BARREL', type: 'device', cost: ['A', 14], alarm: 3,
      rn: '소각', ren: 'BURN', r: { sp: 'burn' }, rt: '내 버린 더미에서 최대 2장을 골라 게임에서 제거합니다.',
      fx: '이 카드와 상호작용하면 인접한 카드들을 기절시킵니다.' },
    bazooka: { kind: 'obs', ms: 'F', name: '바주카 경비병', en: 'GUARD WITH BAZOOKA', type: 'guard', cost: ['F', 8], alarm: 10,
      rn: '바주카', ren: 'BAZOOKA', r: { f: 5 }, toObs: true, rt: '전투 5. 사용하면 내 버린 더미가 아닌 장애물 버린 더미로 갑니다.' },

    tech: { kind: 'obs', ms: 'H', name: '기술 컨테이너', en: 'TECH CONTAINER', type: 'device', cost: ['A', 10], alarm: 5,
      rn: '광학 위장', ren: 'OPTIC CAMOUFLAGE', r: { s: 4 }, toObs: true, rt: '은신 4. 사용하면 내 버린 더미가 아닌 장애물 버린 더미로 갑니다.' },
    fence: { kind: 'obs', ms: 'H', name: '철조망', en: 'CHAIN LINK FENCE', type: 'place', cost: ['S', 7], alarm: 5,
      rn: '총알 아끼기', ren: 'SAVE BULLETS', r: { sp: 'save' }, rt: '사용하지 않은 손의 카드 1장을 다음 턴까지 남겨 둡니다.' },
    laser: { kind: 'obs', ms: 'H', name: '레이저 복도', en: 'LASER HALL', type: 'place', cost: ['S', 14], alarm: 10,
      rn: '초고속', ren: 'SUPERSPEED', r: { d: 3 }, rt: '카드 3장을 뽑습니다.' },
    clumsy: { kind: 'obs', ms: 'H', name: '덜렁이 경비병', en: 'CLUMSY GUARD', type: 'guard', cost: ['F', 8], alarm: 6,
      rn: '묵직한 손', ren: 'HEAVY HAND', r: { f: 3 }, rt: '전투 3을 얻습니다.',
      fx: '이 카드와 상호작용할 때, 대신 인접한 카드 하나를 기절시킬 수 있습니다.' },
    armored: { kind: 'obs', ms: 'H', name: '중무장 경비병', en: 'ARMORED GUARD', type: 'guard', cost: ['F', 12], alarm: 8,
      rn: '자동소총', ren: 'AUTO RIFLE', r: { f: 4 }, rt: '전투 4를 얻습니다.' },
    hawk: { kind: 'obs', ms: 'H', name: '매', en: 'HAWK', type: 'animal', cost: ['F', 12], alarm: 6,
      rn: '바꿔치기', ren: 'SWAP', r: { sp: 'swap' }, rt: '내 덱과 버린 더미를 통째로 맞바꿉니다.',
      fx: '앞면으로 라인에 있는 동안, 비용이 ▲은신만인 카드와는 상호작용할 수 없습니다.' },

    m1: { kind: 'mission', ms: 'A', no: 1, name: '임무 1', en: 'MISSION ONE', quote: '“우선 지도부터 찾아야지.”',
      goal: { s: 6 }, gt: '은신 ▲6 모으기', rn: '지도', rt: '[보관] 매 턴 은신 1을 줍니다.', perm: { s: 1 } },
    m2: { kind: 'mission', ms: 'C', no: 2, name: '임무 2', en: 'MISSION TWO', quote: '“이제 어디로 갈지 알았으니, 녀석들 틈에 섞일 차례야.”',
      goal: { f: 6, item: 'locker' }, gt: '전투 ●6 + 경비병 제복', rn: '새 규칙', rt: '이제 한 턴에 장애물 카드 2장까지 상호작용할 수 있습니다.', rule: { inter: 2 } },
    m3: { kind: 'mission', ms: 'E', no: 3, name: '임무 3', en: 'MISSION THREE', quote: '“그는 감옥에 있어. 그런데 어느 감방이지? 정보를 더 모아.”',
      goal: { hand: 7 }, gt: '손에 카드 7장 들기', rn: '새 규칙', rt: '턴을 시작할 때 카드를 4장 대신 5장 뽑습니다.', rule: { draw: 5 } },
    m4: { kind: 'mission', ms: 'G', no: 4, name: '임무 4', en: 'MISSION FOUR', quote: '“찾았다! 데리고 몰래 빠져나가!”',
      goal: { a: 18, item: 'prison' }, gt: '아무 자원 ◆18 + 포로', rn: '새 규칙', rt: '이제 한 턴에 장애물 카드 3장까지 상호작용할 수 있습니다.', rule: { inter: 3 } },
    m5: { kind: 'mission', ms: 'I', no: 5, name: '임무 5', en: 'MISSION FIVE', quote: '“다 됐어! 이제 깔끔하게 빠져나가기만 하면 돼!”',
      goal: { ko6: true }, gt: '라인의 카드 6장 모두 기절시키기', rn: '임무 완수', rt: '캠페인 클리어!' }
  };

  // 카드 이미지(PnP 시트 위치) ↔ 카드 정의
  const LAYOUT = {
    p1: ['hide', 'hide', 'hide', 'punch', 'punch', 'punch', 'punch', 'punch', 'ALARM'],
    p2: ['guard', 'guard', 'guard', 'patrol', 'patrol', 'motion', 'waste', 'waste', 'dog'],
    p3: ['dog', 'sentry', 'camera', 'camera', 'camera', 'camera', 'camera', 'gym', 'sleeping'],
    p4: ['infirmary', 'yard', 'yard', 'radio', 'm1', 'siren', 'locker', 'inspector', 'm2'],
    p5: ['archive', 'dorm', 'engbay', 'cctv', 'm3', 'sniper', 'watch', 'prison', 'barrel'],
    p6: ['bazooka', 'm4', 'tech', 'fence', 'laser', 'clumsy', 'armored', 'hawk', 'm5']
  };
  const IMGS = {};
  Object.keys(LAYOUT).forEach(p => LAYOUT[p].forEach((d, i) => { (IMGS[d] = IMGS[d] || []).push(`${p}_${i}`); }));
  const MISSION_ORDER = ['m1', 'm2', 'm3', 'm4', 'm5'];
  const MS_NEXT = { m1: 'B', m2: 'D', m3: 'F', m4: 'H' }; // 임무 완료 후 추가되는 장애물 묶음

  G.AD = { TYPE, DEFS, IMGS, MISSION_ORDER, MS_NEXT, BACK: 'p7_0', ALARM_IMG: 'p1_8' };
})(window);
