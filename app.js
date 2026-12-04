'use strict';

// ===== 저장소 =====
const KEY = 'english-memo-v1';
const SETTINGS_KEY = 'english-memo-settings';
// Leitner 단계별 다음 복습 간격(일). 0단계 = 새 문장
const INTERVALS = [0, 1, 3, 7, 14, 30];
const DAY = 24 * 60 * 60 * 1000;

let settings = Object.assign(
  { rate: 0.9, mode: 'type', dir: 'ko', goal: '10', autoSpeak: true },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
);

// 기본 문장(seed.js의 SEED). 버전을 올리면 기존 사용자에게도 새 기본 문장이 추가됨
const SEED_VERSION = 3;
const seedCards = () => {
  const now = Date.now();
  return SEED.map(([ko, en, note], i) => ({
    id: 'd2-' + i, ko, en, note, box: 0, due: now, created: now - i, right: 0, wrong: 0,
  }));
};
// 이미 있는 문장(id 또는 영어 문장이 같은 것)은 건너뛰고 기본 문장 추가
function mergeSeed(list) {
  const ids = new Set(list.map((c) => c.id));
  const ens = new Set(list.map((c) => c.en.trim().toLowerCase()));
  const add = seedCards().filter((c) => !ids.has(c.id) && !ens.has(c.en.toLowerCase()));
  return { list: list.concat(add), added: add.length };
}

function load() {
  const raw = localStorage.getItem(KEY);
  let list;
  try { list = raw === null ? null : JSON.parse(raw) || []; }
  catch { list = []; }
  if (list === null) {
    list = seedCards(); // 첫 방문
  } else if ((settings.seedVersion || 1) < SEED_VERSION) {
    // v1의 기초 10문장(seed0~9)은 빼고, 이미 있는 기본 문장은 최신 설명으로 갱신한 뒤 빠진 것 추가
    const fresh = new Map(seedCards().map((c) => [c.id, c]));
    list = list
      .filter((c) => !/^seed\d+$/.test(c.id))
      .map((c) => {
        const f = fresh.get(c.id);
        return f && f.en === c.en ? { ...c, ko: f.ko, note: f.note } : c;
      });
    list = mergeSeed(list).list;
  } else {
    return list;
  }
  settings.seedVersion = SEED_VERSION;
  saveSettings();
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}
let cards = load();

function save() { localStorage.setItem(KEY, JSON.stringify(cards)); }
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }

const FLAME_SVG = '<svg class="flame" viewBox="0 0 24 24"><path d="M12.5 1.5c.6 3.3-1.6 5.2-1.6 8 0 1.5 1 2.6 2.4 2.6 1.6 0 2.5-1.3 2.3-3.2 2.6 1.9 4.4 4.7 4.4 7.6 0 4.3-3.5 6.9-8 6.9s-8-2.6-8-6.6c0-4.4 3.7-7 5.3-10.4.8-1.7 1.4-3.3 3.2-4.9z"/></svg>';
const SPEAKER_SVG = '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const $ = (s) => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const isDue = (c) => c.due <= Date.now();
const show = (el, on) => el.classList.toggle('hidden', !on);

function flash(el, text, isError) {
  el.textContent = text;
  el.style.color = isError ? 'var(--bad)' : 'var(--good)';
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.textContent = ''), 2500);
}

// ===== 탭 =====
let activeTab = 'study';
document.querySelectorAll('nav .tab').forEach((btn) =>
  btn.addEventListener('click', () => showTab(btn.dataset.tab))
);
function showTab(name) {
  activeTab = name;
  document.querySelectorAll('nav .tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === name);
    if (b.dataset.tab === name) $('#page-title').textContent = b.dataset.title;
  });
  window.scrollTo({ top: 0 });
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === name));
  if (name === 'write') renderWriteCount();
  if (name === 'study') enterStudy();
  if (name === 'list') renderList();
  if (name === 'settings') renderSettings();
}

// ===== 발음(TTS) =====
function speak(text) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = settings.rate;
  const v = speechSynthesis.getVoices().find((v) => v.lang.startsWith('en'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ===== 문장 등록 =====
const form = $('#write-form');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const ko = $('#ko').value.trim();
  const en = $('#en').value.trim();
  const note = $('#note').value.trim();
  if (!ko || !en) return;
  const id = $('#edit-id').value;
  if (id) {
    const c = cards.find((c) => c.id === id);
    if (c) Object.assign(c, { ko, en, note });
    save();
    resetForm();
    flash($('#write-msg'), '수정했습니다.');
    showTab('list');
    return;
  }
  cards.push({ id: uid(), ko, en, note, box: 0, due: Date.now(), created: Date.now(), right: 0, wrong: 0 });
  save();
  resetForm();
  flash($('#write-msg'), '등록했습니다.');
  renderWriteCount();
  $('#ko').focus();
});
$('#cancel-edit').addEventListener('click', () => { resetForm(); showTab('list'); });
$('#speak-en').addEventListener('click', () => speak($('#en').value.trim()));
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
});

function resetForm() {
  form.reset();
  $('#edit-id').value = '';
  $('#save-btn').textContent = '등록';
  show($('#cancel-edit'), false);
}
function renderWriteCount() {
  $('#write-count').textContent = cards.length ? `등록된 문장 ${cards.length}개 · Ctrl+Enter로 바로 등록` : 'Ctrl+Enter로 바로 등록';
}

// ===== 전체 리스트 =====
function editCard(id) {
  const c = cards.find((c) => c.id === id);
  if (!c) return;
  $('#edit-id').value = c.id;
  $('#ko').value = c.ko;
  $('#en').value = c.en;
  $('#note').value = c.note || '';
  $('#save-btn').textContent = '수정 저장';
  show($('#cancel-edit'), true);
  showTab('write');
  window.scrollTo({ top: 0 });
  $('#en').focus();
}
function deleteCard(id) {
  if (!confirm('이 문장을 삭제할까요?')) return;
  cards = cards.filter((c) => c.id !== id);
  save();
  renderList();
}
function cardItem(c) {
  return `<li>
    <div class="en">${esc(c.en)}</div>
    <div class="ko">${esc(c.ko)}</div>
    ${c.note ? `<div class="ko note">${esc(c.note)}</div>` : ''}
    <div class="meta">
      <span class="badge">${c.box ? '학습함' : '새 문장'}</span>
      <span>맞음 ${c.right} · 틀림 ${c.wrong}</span>
      <span class="spacer"></span>
      <button class="small ghost" data-act="speak" data-id="${c.id}" aria-label="발음 듣기">${SPEAKER_SVG}</button>
      <button class="small ghost" data-act="edit" data-id="${c.id}">수정</button>
      <button class="small ghost" data-act="del" data-id="${c.id}">삭제</button>
    </div>
  </li>`;
}
$('#all-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === 'edit') editCard(id);
  if (act === 'del') deleteCard(id);
  if (act === 'speak') speak(cards.find((c) => c.id === id)?.en);
});
$('#search').addEventListener('input', renderList);
function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const list = [...cards]
    .sort((a, b) => b.created - a.created)
    .filter((c) => !q || [c.ko, c.en, c.note].some((t) => (t || '').toLowerCase().includes(q)));
  $('#list-info').textContent = `전체 ${cards.length}개 · 학습한 문장 ${cards.filter((c) => c.box > 0).length}개` + (q ? ` · 검색 결과 ${list.length}개` : '');
  $('#all-list').innerHTML = list.length
    ? list.map(cardItem).join('')
    : `<li class="ko">${q ? '검색 결과가 없어요.' : '등록된 문장이 없어요. 문장 등록 탭에서 추가해 보세요.'}</li>`;
}

// ===== 문장 암기 =====
let queue = [];
let current = null;
let session = { total: 0, right: 0, wrong: 0, graded: new Set() };
let hintLevel = 0;
let lastResult = false; // 입력식 채점 결과 (true = 맞음)
let flipped = false;

let stale = false; // 설정/데이터가 바뀌면 다음에 암기 탭을 열 때 새로 출제
let practice = false; // true = 오늘 문장 다시 복습 (단계/기록은 바뀌지 않음)
const MORE = 10;

// ----- 오늘의 학습 세트 -----
// { date, newIds: 오늘의 새 문장(하루 목표 개수 + 더 공부한 것), revIds: 오늘 복습할 문장,
//   ids: newIds + revIds, base: 처음 배정된 문장(이걸 다 끝내면 오늘 달성), done, seen, right, wrong }
const TODAY_KEY = 'english-memo-today';
const dateKey = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD
const goal = () => parseInt(settings.goal, 10) || 10;

function getToday() {
  let t = null;
  try { t = JSON.parse(localStorage.getItem(TODAY_KEY)); } catch {}
  if (t && t.date === dateKey() && !t.newIds) {
    // 예전 형식: 아직 안 풀었으면 새로 뽑고, 풀기 시작했으면 기존 문장을 복습으로 두고 새 문장 추가
    t = (t.done || []).length ? { ...t, newIds: [], revIds: t.ids, base: [...t.ids] } : null;
  }
  if (!t || t.date !== dateKey()) {
    // 복습: 배운 문장 중 최대 10개 (자주 틀린 문장 위주) / 새 문장: 하루 목표 개수만큼 (등록 순서)
    const rev = pickReview(REVIEW_MAX);
    t = { date: dateKey(), newIds: [], revIds: rev, base: [...rev], done: [], seen: [], right: 0, wrong: 0 };
  }
  t.seen = t.seen || [];
  // 삭제된 문장 정리
  const exists = new Set(cards.map((c) => c.id));
  for (const k of ['newIds', 'revIds', 'base', 'done', 'seen']) t[k] = t[k].filter((id) => exists.has(id));
  // 예전 규칙으로 복습이 10개를 넘게 잡혔고 아직 안 풀었으면 다시 뽑기
  if (t.revIds.length > REVIEW_MAX && !t.revIds.some((id) => t.done.includes(id))) {
    const old = new Set(t.revIds);
    t.revIds = pickReview(REVIEW_MAX, t.newIds);
    t.base = t.base.filter((id) => !old.has(id)).concat(t.revIds);
  }
  // 새 문장을 하루 목표만큼 채우기 (목표를 늘렸을 때도 반영)
  if (t.newIds.length < goal()) {
    const add = pickNew([...t.newIds, ...t.revIds], goal() - t.newIds.length);
    t.newIds.push(...add);
    t.base.push(...add);
  }
  t.ids = [...t.newIds, ...t.revIds];
  saveToday(t);
  return t;
}
function saveToday(t) { localStorage.setItem(TODAY_KEY, JSON.stringify(t)); }
// 오늘 달성: 처음 배정된 새 문장 + 복습 문장을 모두 끝냄
const todayMet = (t) => t.base.length > 0 && t.base.every((id) => t.done.includes(id));

// 등록 순서: 기본 문장(seed.js 순서) → 직접 등록한 문장(등록한 순서)
function regOrder(a, b) {
  const key = (c) => {
    const m = /^d2-(\d+)$/.exec(c.id);
    return m ? [0, +m[1]] : [1, c.created];
  };
  const [ga, va] = key(a), [gb, vb] = key(b);
  return ga - gb || va - vb;
}
// 복습 문장 고르기: 배운 문장 전체에서 가중치 랜덤으로 n개
// 많이 틀린 문장·최근에 틀린 문장·이제 막 배운 문장일수록 잘 뽑히고,
// 한 번도 안 틀린 문장도 낮은 확률로 뽑힘 (오래 안 본 문장은 조금씩 확률이 올라감)
const REVIEW_MAX = 10;
function reviewWeight(c) {
  const days = c.last ? (Date.now() - c.last) / DAY : 7;
  let w = 1;                                  // 기본 (안 틀린 문장도 가끔 나오게)
  w += c.wrong * 3;                           // 틀린 횟수
  if (c.lastWrong) w += 4;                    // 가장 최근에 틀림
  if (c.right + c.wrong <= 1) w += 6;         // 이제 막 배운 문장 (첫 복습)
  w += Math.min(days, 14) * 0.15;             // 오래 안 본 문장
  return w;
}
function pickReview(n, exclude = []) {
  const ex = new Set(exclude);
  const pool = cards.filter((c) => c.box > 0 && !ex.has(c.id)).map((c) => ({ id: c.id, w: reviewWeight(c) }));
  const out = [];
  while (out.length < n && pool.length) {
    let r = Math.random() * pool.reduce((s, p) => s + p.w, 0);
    const i = pool.findIndex((p) => (r -= p.w) <= 0);
    out.push(pool.splice(i === -1 ? pool.length - 1 : i, 1)[0].id);
  }
  // 틀린 횟수 많은 순으로 정렬해서 보여줌
  const byId = new Map(cards.map((c) => [c.id, c]));
  return out.sort((a, b) => byId.get(b).wrong - byId.get(a).wrong);
}

// 새 문장 고르기: 아직 안 배운 문장을 등록 순서대로 (누가 처음 접속해도 같은 문장부터 시작)
// 새 문장이 다 떨어지면 복습일이 가까운 문장으로 채움
function pickNew(taken, n) {
  const used = new Set(taken);
  const rest = cards.filter((c) => !used.has(c.id));
  const fresh = rest.filter((c) => c.box === 0).sort(regOrder);
  const later = rest.filter((c) => c.box > 0).sort((a, b) => a.due - b.due);
  return [...fresh, ...later].slice(0, n).map((c) => c.id);
}
const byIds = (ids) => ids.map((id) => cards.find((c) => c.id === id)).filter(Boolean);

// 암기 탭에 들어오면 진행 중인 세션을 이어가고, 없으면 오늘 남은 문장을 바로 출제
function enterStudy() {
  if (current && !stale) return;
  autoStart();
}
function autoStart() {
  stale = false;
  practice = false;
  current = null;
  queue = [];
  if (!cards.length) return showDone('📝', '아직 등록된 문장이 없어요.', { write: true });
  const t = getToday();
  const pending = t.ids.filter((id) => !t.done.includes(id));
  if (!pending.length) return doneScreen();
  // 아직 안 본 문장이 있으면 리스트로 먼저 보여주고, 퀴즈는 시작 버튼으로
  const unseen = t.ids.filter((id) => !t.seen.includes(id));
  if (unseen.length) return showPreview(byIds(unseen), t.seen.length > 0, new Set(t.revIds));
  startStudy(byIds(pending));
}

// ----- 오늘의 문장 미리 보기 -----
function showPreview(list, isExtra, revSet) {
  show($('#study-card'), false);
  show($('#study-done'), false);
  show($('#study-preview'), true);
  const nNew = list.filter((c) => !revSet.has(c.id)).length, nRev = list.length - nNew;
  $('#preview-title').textContent = isExtra
    ? `추가된 문장 ${list.length}개`
    : `오늘의 새 문장 ${nNew}개` + (nRev ? ` + 복습 ${nRev}개` : '');
  $('#preview-list').innerHTML = list.map((c, i) => `<li class="${revSet.has(c.id) ? 'rev' : ''}">
    <div class="pv-row">
      <span class="pv-num">${i + 1}</span>
      <div class="pv-text">
        ${revSet.has(c.id) ? '<span class="tag tag-rev">복습</span>' : '<span class="tag tag-new">새 문장</span>'}<div class="en">${esc(c.en)}</div>
        <div class="ko">${esc(c.ko)}</div>
      </div>
      <button class="small" data-speak="${c.id}" aria-label="발음 듣기">${SPEAKER_SVG}</button>
    </div>
    ${c.note ? `<div class="ko note">${esc(c.note)}</div>` : ''}
  </li>`).join('');
  window.scrollTo({ top: 0 });
}
$('#preview-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-speak]');
  if (b) speak(cards.find((c) => c.id === b.dataset.speak)?.en);
});
$('#start-quiz').addEventListener('click', () => {
  const t = getToday();
  t.seen = [...new Set(t.seen.concat(t.ids))];
  saveToday(t);
  autoStart();
});
function doneScreen() {
  const t = getToday();
  const isCard = settings.mode === 'card';
  const canMore = pickNew(t.ids, 1).length > 0;
  const met = !!getHistory()[t.date]?.met;
  showDone('🎉',
    `${t.done.length}문장 완료 · ${isCard ? '알았음' : '맞음'} ${t.right} · ${isCard ? '몰랐음' : '틀림'} ${t.wrong}`,
    { more: canMore, review: t.ids.length > 0, stamp: met });
}
function showDone(icon, text, btns) {
  show($('#study-preview'), false);
  show($('#study-card'), false);
  show($('#study-done'), true);
  const ring = $('#done-ring');
  ring.classList.remove('stamp');
  if (btns.stamp) {
    $('#done-icon').innerHTML = FLAME_SVG;
    void ring.offsetWidth; // 도장 애니메이션 다시 재생
    ring.classList.add('stamp');
    $('#done-title').textContent = '오늘 학습 완료!';
    $('#done-streak').textContent = `${streakInfo().current}일 연속 학습 중`;
  } else {
    $('#done-icon').textContent = icon;
    $('#done-title').textContent = '';
    $('#done-streak').textContent = '';
  }
  $('#done-summary').textContent = text;
  show($('#go-write'), !!btns.write);
  show($('#more-btn'), !!btns.more);
  show($('#review-btn'), !!btns.review);
}
$('#go-write').addEventListener('click', () => showTab('write'));
// +10개 더: 오늘 세트에 추가하고 바로 공부
$('#more-btn').addEventListener('click', () => {
  const t = getToday();
  const add = pickNew(t.ids, MORE);
  if (!add.length) return;
  t.newIds.push(...add);
  saveToday(t);
  autoStart();
});
// 오늘 배정된 문장 전체 다시 복습 (연습 모드)
$('#review-btn').addEventListener('click', () => {
  const t = getToday();
  stale = false;
  practice = true;
  startStudy(byIds(t.ids));
});

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function startStudy(list) {
  if (!list.length) return;
  queue = shuffle([...list]);
  session = { total: queue.length, right: 0, wrong: 0, graded: new Set(), retried: new Set() };
  show($('#study-done'), false);
  show($('#study-preview'), false);
  show($('#study-card'), true);
  window.scrollTo({ top: 0 });
  const isCard = settings.mode === 'card';
  $('#mark-right').textContent = isCard ? '알았음' : '맞음';
  $('#mark-wrong').textContent = isCard ? '몰랐음' : '틀림';
  show($('#key-hint'), isCard);
  $('#study-card').classList.toggle('mode-type', !isCard);
  nextCard();
}

function nextCard() {
  current = queue.shift();
  if (!current) return finishStudy();
  hintLevel = 0;
  // 카드식: 알았음/몰랐음 직접 선택 / 입력식: 결과에 따라 자동, 다음 문장 버튼만
  const cardMode = settings.mode === 'card';
  show($('#mark-right'), cardMode);
  show($('#mark-wrong'), cardMode);
  show($('#next-btn'), !cardMode);
  $('#mark-right').style.opacity = 1;
  $('#mark-wrong').style.opacity = 1;
  flipped = false;
  const isCard = settings.mode === 'card';
  const front = isCard && settings.dir === 'en' ? current.en : current.ko;

  const retry = session.graded.has(current.id);
  let prog;
  if (practice) prog = `다시 복습 ${session.graded.size} / ${session.total}`;
  else { const t = getToday(); prog = `오늘 ${t.done.length} / ${t.ids.length}`; }
  $('#progress').textContent = prog + (retry ? ' · 틀린 문장 다시' : '');
  $('#prompt').textContent = front;
  const isRev = getToday().revIds.includes(current.id);
  $('#card-tag').textContent = isRev ? '복습' : '새 문장';
  $('#card-tag').className = 'tag ' + (isRev ? 'tag-rev' : 'tag-new');
  $('#back').innerHTML = '';
  show($('#back'), false);
  $('#card-note').textContent = '';
  $('#result').innerHTML = '';
  $('#card-box').classList.toggle('flippable', isCard);

  show($('#flip-area'), isCard);
  show($('#typing-area'), !isCard);
  show($('#reveal-area'), false);

  if (isCard) {
    $('#flip-btn').focus();
    if (settings.dir === 'en' && settings.autoSpeak) speak(current.en);
  } else {
    buildWordInputs();
  }
}

// --- 카드식 ---
function flip() {
  if (!current || flipped || settings.mode !== 'card') return;
  flipped = true;
  const back = settings.dir === 'en' ? current.ko : current.en;
  $('#back').innerHTML = esc(back) + (current.note ? `<div class="note-line note">${esc(current.note)}</div>` : '');
  show($('#back'), true);
  show($('#flip-area'), false);
  show($('#reveal-area'), true);
  $('#mark-right').style.opacity = 1;
  $('#mark-wrong').style.opacity = 1;
  if (settings.dir === 'ko' && settings.autoSpeak) speak(current.en);
}
$('#flip-btn').addEventListener('click', flip);
$('#card-box').addEventListener('click', flip);

// --- 입력식 (단어별 입력칸) ---
// 정답 문장을 단어 단위로 나눔: 앞뒤 문장부호는 칸 밖에 고정 표시
function splitWords(en) {
  return en.trim().split(/\s+/).map((tok) => {
    const m = tok.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/);
    return m[2] ? { pre: m[1], word: m[2], post: m[3] } : { pre: tok, word: '', post: '' };
  });
}
const normWord = (w) => w.trim().toLowerCase().replace(/[’‘`]/g, "'");
let words = [];
const wordInputs = () => [...document.querySelectorAll('#word-inputs input')];

function buildWordInputs() {
  words = splitWords(current.en);
  $('#word-inputs').innerHTML = words.map((t, i) => `<span class="wi">${esc(t.pre)}${t.word
    ? `<span class="wbox"><input data-i="${i}" data-base="${Math.max(t.word.length, 2) + 2}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" style="width:${Math.max(t.word.length, 2) + 2}ch" /></span>`
    : ''}${esc(t.post)}</span>`).join('');
  show($('#typing-actions'), true);
  const boxes = wordInputs();
  if (boxes.length) boxes[boxes.length - 1].setAttribute('enterkeyhint', 'done');
  boxes[0]?.focus();
}
function focusBox(i) {
  const box = wordInputs()[i];
  if (box) { box.focus(); box.select(); }
}
const $wi = $('#word-inputs');
// 입력이 정답보다 길어지면 칸도 같이 늘어남
const fitBox = (el) => { el.style.width = `${Math.max(el.dataset.base, el.value.length + 2)}ch`; };
$wi.addEventListener('input', (e) => {
  const el = e.target;
  if (el.matches('input')) fitBox(el);
  if (!el.matches('input') || !/\s/.test(el.value)) return;
  // 스페이스 → 다음 칸 / 문장을 통째로 붙여넣으면 칸마다 나눠 넣기
  const boxes = wordInputs();
  const idx = boxes.indexOf(el);
  const parts = el.value.split(/\s+/).filter(Boolean);
  if (!parts.length) { el.value = ''; return; }
  parts.forEach((p, k) => { const bx = boxes[idx + k]; if (bx) { bx.value = p.replace(/[.,!?;:]+$/, ''); fitBox(bx); } });
  focusBox(Math.min(idx + parts.length, boxes.length - 1));
});
$wi.addEventListener('keydown', (e) => {
  const el = e.target;
  if (!el.matches('input') || el.readOnly) return;
  const boxes = wordInputs(), idx = boxes.indexOf(el);
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    // 다음 빈 칸으로, 마지막 칸이면 채점
    if (idx < boxes.length - 1 && !e.ctrlKey && !e.metaKey) focusBox(idx + 1);
    else check(false);
  } else if (e.key === 'Backspace' && el.value === '' && idx > 0) {
    e.preventDefault(); focusBox(idx - 1);
  } else if (e.key === 'ArrowLeft' && el.selectionStart === 0 && idx > 0) {
    e.preventDefault(); focusBox(idx - 1);
  } else if (e.key === 'ArrowRight' && el.selectionStart === el.value.length && idx < boxes.length - 1) {
    e.preventDefault(); focusBox(idx + 1);
  }
});

function check(gaveUp) {
  if (!current || settings.mode !== 'type' || $('#typing-actions').classList.contains('hidden')) return;
  const boxes = wordInputs();
  const answers = words.filter((t) => t.word).map((t) => t.word);
  const empty = boxes.every((b) => !b.value.trim());
  let correct = 0;
  boxes.forEach((b, i) => {
    b.readOnly = true;
    const wrap = b.parentElement;
    if (gaveUp || empty) {
      b.value = answers[i];
      fitBox(b);
      wrap.classList.add('shown');
      return;
    }
    const ok = normWord(b.value) === normWord(answers[i]);
    if (ok) correct++;
    wrap.classList.add(ok ? 'ok' : 'ng');
    if (!ok) wrap.insertAdjacentHTML('beforeend', `<span class="fix">${esc(answers[i])}</span>`);
  });
  const all = !gaveUp && !empty && correct === answers.length;
  // 힌트를 썼거나 모르겠음/빈 답이면 무조건 틀림 처리
  const forced = gaveUp || empty || hintLevel > 0;
  const verdict = gaveUp || empty
    ? '<div class="verdict ng">정답을 확인하세요 · 틀림 처리</div>'
    : forced
      ? `<div class="verdict ng">${answers.length}단어 중 ${correct}개 맞음 · 힌트 사용으로 틀림 처리</div>`
      : all
        ? '<div class="verdict ok">정확해요! 👍 맞음 처리</div>'
        : `<div class="verdict ng">${answers.length}단어 중 ${correct}개 맞음 · 틀림 처리</div>`;
  let html = `${verdict}<div class="label">정답</div><div class="line">${esc(current.en)}</div>`;
  if (current.note) html += `<div class="label">설명</div><div class="line note">${esc(current.note)}</div>`;
  $('#result').innerHTML = html;
  show($('#typing-actions'), false);
  show($('#reveal-area'), true);
  // 자동 판정을 강조하되, 반대 버튼으로 바꿀 수 있음
  // 입력 결과로 맞음/틀림 자동 결정 → '다음 문장'을 누르면 기록
  lastResult = all && !forced;
  $('#next-btn').focus();
  if (settings.autoSpeak) speak(current.en);
}
$('#check-btn').addEventListener('click', () => check(false));
$('#giveup-btn').addEventListener('click', () => check(true));
$('#hint-btn').addEventListener('click', () => {
  // 1단계: 각 단어 첫 글자 / 2단계: 단어 절반(홀수 번째) 공개 — 입력칸의 흐린 글씨로 표시
  if (!current) return;
  hintLevel++;
  const answers = words.filter((t) => t.word).map((t) => t.word);
  wordInputs().forEach((b, i) => {
    const w = answers[i];
    b.placeholder = hintLevel >= 2 && i % 2 === 0 ? w : w[0] + '·'.repeat(Math.max(w.length - 1, 0));
  });
});

// --- 채점 ---
function grade(right) {
  if (!current) return;
  const c = cards.find((x) => x.id === current.id);
  if (c && !session.graded.has(current.id)) {
    session.graded.add(current.id);
    right ? session.right++ : session.wrong++;
    // 오늘 처음 채점하는 문장만 단계/기록에 반영 (다시 복습은 연습)
    const t = getToday();
    if (!practice && !t.done.includes(c.id)) {
      if (right) { c.box = Math.min(c.box + 1, INTERVALS.length - 1); c.right++; t.right++; }
      else { c.box = 1; c.wrong++; t.wrong++; }
      c.due = startOfToday() + INTERVALS[c.box] * DAY;
      c.last = Date.now();
      c.lastWrong = !right;
      save();
      t.done.push(c.id);
      saveToday(t);
      recordHistory(t);
    }
  }
  // 틀린 문장은 이번 회차 끝에 한 번만 더 (계속 틀려도 무한 반복하지 않음)
  if (!right && !session.retried.has(current.id)) { session.retried.add(current.id); queue.push(current); }
  nextCard();
}
$('#mark-right').addEventListener('click', () => grade(true));
$('#next-btn').addEventListener('click', () => grade(lastResult));
$('#mark-wrong').addEventListener('click', () => grade(false));
$('#speak-answer').addEventListener('click', () => current && speak(current.en));

// 카드식 단축키: Space 뒤집기, ← 몰랐음, → 알았음
document.addEventListener('keydown', (e) => {
  if (activeTab !== 'study' || !current || settings.mode !== 'card') return;
  if (e.target.matches('input, textarea')) return;
  if (e.key === ' ' && !flipped) { e.preventDefault(); flip(); }
  else if (flipped && e.key === 'ArrowRight') grade(true);
  else if (flipped && e.key === 'ArrowLeft') grade(false);
});

function finishStudy() {
  queue = [];
  current = null;
  practice = false;
  doneScreen();
}

// ===== 설정 =====
document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || settings[seg.dataset.setting] === b.dataset.value) return;
    settings[seg.dataset.setting] = b.dataset.value;
    saveSettings();
    stale = true;
    renderSettings();
  });
});
function renderSettings() {
  document.querySelectorAll('.seg').forEach((seg) =>
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', settings[seg.dataset.setting] === b.dataset.value))
  );
  const isCard = settings.mode === 'card';
  $('#mode-desc').textContent = isCard
    ? '카드를 보고 떠올린 뒤 뒤집어서 확인하고, 알았는지 스스로 체크해요.'
    : '한국어 뜻을 보고 단어마다 입력칸에 영어를 채우면 단어별로 채점해 줘요.';
  show($('#dir-group'), isCard);
  renderCalendar();
  $('#goal-desc').textContent =
    `매일 새 문장 ${goal()}개에 복습 문장이 최대 ${REVIEW_MAX}개 더해져요. 복습은 자주 틀린 문장 위주로 뽑고, 안 틀린 문장도 가끔 섞여요. 다 끝내면 ${MORE}개씩 더 공부할 수 있어요.`;
}

const rateVal = () => ($('#rate-val').textContent = `(${settings.rate.toFixed(1)}x)`);
$('#tts-rate').value = settings.rate;
rateVal();
$('#tts-rate').addEventListener('input', (e) => { settings.rate = parseFloat(e.target.value); rateVal(); });
$('#tts-rate').addEventListener('change', () => { saveSettings(); speak('This is the speaking speed.'); });
$('#auto-speak').checked = settings.autoSpeak;
$('#auto-speak').addEventListener('change', (e) => { settings.autoSpeak = e.target.checked; saveSettings(); });

$('#export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ version: 2, exported: new Date().toISOString(), cards, history: getHistory() }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `english-memo-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const incoming = Array.isArray(data) ? data : data.cards;
    if (!Array.isArray(incoming)) throw new Error();
    const valid = incoming.filter((c) => c && typeof c.ko === 'string' && typeof c.en === 'string');
    const replace = confirm(`${valid.length}개 문장을 불러옵니다.\n\n확인: 기존 데이터를 덮어쓰기\n취소: 기존 데이터에 합치기`);
    const normalized = valid.map((c) => ({
      id: c.id || uid(), ko: c.ko, en: c.en, note: c.note || '',
      box: Number.isInteger(c.box) ? Math.min(Math.max(c.box, 0), INTERVALS.length - 1) : 0,
      due: Number(c.due) || Date.now(), created: Number(c.created) || Date.now(),
      right: Number(c.right) || 0, wrong: Number(c.wrong) || 0,
    }));
    if (replace) cards = normalized;
    else {
      const ids = new Set(cards.map((c) => c.id));
      cards = cards.concat(normalized.filter((c) => !ids.has(c.id)));
    }
    save();
    if (data.history && typeof data.history === 'object') {
      // 날짜별 기록 합치기 (달성한 날은 달성으로 유지)
      const h = replace ? {} : getHistory();
      for (const [d, v] of Object.entries(data.history)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !v) continue;
        h[d] = { ...v, met: !!(v.met || h[d]?.met) };
      }
      saveHistory(h);
    }
    stale = true;
    renderStreak();
    renderCalendar();
    flash($('#settings-msg'), `불러오기 완료 (전체 ${cards.length}개)`);
  } catch {
    flash($('#settings-msg'), '올바른 백업 파일이 아닙니다.', true);
  }
});

$('#seed-btn').addEventListener('click', () => {
  const r = mergeSeed(cards);
  if (!r.added) return flash($('#settings-msg'), '기본 문장이 이미 모두 등록되어 있어요.');
  cards = r.list;
  save();
  stale = true;
  flash($('#settings-msg'), `기본 문장 ${r.added}개를 추가했어요.`);
});

// 문장은 그대로 두고 단계·복습일·맞음/틀림·오늘 기록만 초기화
function resetStudy() {
  const now = Date.now();
  cards.forEach((c) => Object.assign(c, { box: 0, due: now, right: 0, wrong: 0 }));
  save();
  localStorage.removeItem(TODAY_KEY);
  current = null;
  stale = true;
}
$('#reset-study-btn').addEventListener('click', () => {
  if (!confirm('문장은 그대로 두고 암기 기록(단계, 복습일, 맞음/틀림, 오늘 진행)만 지웁니다. 계속할까요?')) return;
  resetStudy();
  flash($('#settings-msg'), '암기 기록을 초기화했어요.');
});

$('#reset-btn').addEventListener('click', () => {
  if (!confirm('모든 문장과 학습 기록을 삭제합니다. 계속할까요?')) return;
  cards = [];
  save();
  localStorage.removeItem(TODAY_KEY);
  localStorage.removeItem(HISTORY_KEY);
  current = null;
  stale = true;
  renderStreak();
  renderCalendar();
  flash($('#settings-msg'), '초기화했습니다.');
});

// ===== 학습 기록 · 연속 학습(불꽃) =====
// { 'YYYY-MM-DD': { done, right, wrong, goal, met } } — met: 그날 하루 목표 달성
const HISTORY_KEY = 'english-memo-history';
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || {}; }
  catch { return {}; }
}
function saveHistory(h) { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); }
const keyOf = (d) => d.toLocaleDateString('sv');
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

function recordHistory(t) {
  const h = getHistory();
  const prev = h[t.date] || {};
  h[t.date] = { done: t.done.length, right: t.right, wrong: t.wrong, goal: goal(), met: !!prev.met || todayMet(t) };
  saveHistory(h);
  renderStreak();
}

// current: 오늘(또는 오늘 아직이면 어제)까지 이어진 연속 일수 / best: 최장 연속 / total: 달성한 날 수
function streakInfo() {
  const h = getHistory();
  const met = (d) => !!h[keyOf(d)]?.met;
  const today = new Date();
  const todayMet = met(today);
  let d = todayMet ? today : addDays(today, -1);
  let current = 0;
  while (met(d)) { current++; d = addDays(d, -1); }
  const days = Object.keys(h).filter((k) => h[k].met).sort();
  let best = 0, run = 0, last = null;
  for (const k of days) {
    const cur = new Date(k + 'T00:00:00');
    run = last && Math.round((cur - last) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    last = cur;
  }
  return { current, best, total: days.length, todayMet };
}

function renderStreak() {
  const s = streakInfo();
  $('#streak-num').textContent = s.current;
  $('#streak-badge').classList.toggle('on', s.todayMet);
  $('#streak-badge').title = s.todayMet ? `오늘 학습 완료 · ${s.current}일 연속` : `오늘 아직 학습 전 · ${s.current}일 연속`;
}
$('#streak-badge').addEventListener('click', () => showTab('settings'));

// 설정 탭 달력
let calMonth = new Date(); calMonth.setDate(1);
function renderCalendar() {
  const h = getHistory();
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const now = new Date();
  $('#cal-title').textContent = `${y}년 ${m + 1}월`;
  $('#cal-next').disabled = y > now.getFullYear() || (y === now.getFullYear() && m >= now.getMonth());
  const s = streakInfo();
  $('#cal-stats').innerHTML =
    `<div><b>${s.current}</b><span>현재 연속</span></div><div><b>${s.best}</b><span>최장 연속</span></div><div><b>${s.total}</b><span>총 학습일</span></div>`;
  const first = new Date(y, m, 1).getDay();
  const last = new Date(y, m + 1, 0).getDate();
  const todayKey = keyOf(now);
  let html = ['일', '월', '화', '수', '목', '금', '토'].map((w) => `<div class="cal-w">${w}</div>`).join('');
  for (let i = 0; i < first; i++) html += '<div></div>';
  for (let d = 1; d <= last; d++) {
    const k = keyOf(new Date(y, m, d));
    const rec = h[k];
    const cls = ['cal-day', rec?.met ? 'met' : '', k === todayKey ? 'today' : ''].join(' ');
    const tip = rec ? `${rec.done}문장 학습` : '';
    html += `<div class="${cls}" title="${tip}">${rec?.met ? FLAME_SVG : ''}<span>${d}</span></div>`;
  }
  $('#cal-grid').innerHTML = html;
}
$('#cal-prev').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() - 1); renderCalendar(); });
$('#cal-next').addEventListener('click', () => { calMonth.setMonth(calMonth.getMonth() + 1); renderCalendar(); });

// ===== 모바일 키보드 대응 =====
// 입력칸에 포커스가 가면(키보드가 올라오면) 탭바를 숨기고, 문제 카드와 입력칸이 키보드 위에 같이 보이도록 스크롤
const isTouch = matchMedia('(pointer: coarse)').matches;
function keepQuizVisible() {
  const el = document.activeElement;
  if (!el || !el.closest('#word-inputs')) return;
  const card = $('#card-box');
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const topbar = $('.topbar').getBoundingClientRect().bottom;
  const cardTop = card.getBoundingClientRect().top;
  const inputBottom = el.getBoundingClientRect().bottom;
  if (cardTop < topbar || inputBottom > vh - 8) {
    window.scrollBy({ top: cardTop - topbar - 8, behavior: 'smooth' });
  }
}
document.addEventListener('focusin', (e) => {
  if (!isTouch || !e.target.matches('input:not([type=checkbox]):not([type=range]), textarea')) return;
  document.body.classList.add('kb-open');
  setTimeout(keepQuizVisible, 300); // 키보드가 다 올라온 뒤
});
document.addEventListener('focusout', () => {
  setTimeout(() => {
    if (!document.activeElement?.matches('input, textarea')) document.body.classList.remove('kb-open');
  }, 150);
});
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { if (isTouch) keepQuizVisible(); });

// 일부 브라우저는 음성 목록을 늦게 불러옴
if ('speechSynthesis' in window) speechSynthesis.getVoices();

if (!settings.studyResetV1) {
  resetStudy();
  settings.studyResetV1 = true;
  saveSettings();
}

// 등록 순서 출제로 바뀐 뒤 한 번만: 아직 아무것도 안 푼 오늘 세트는 새로 뽑기
if (!settings.regOrderV1) {
  try {
    const t = JSON.parse(localStorage.getItem(TODAY_KEY));
    if (t && !(t.done || []).length) localStorage.removeItem(TODAY_KEY);
  } catch {}
  settings.regOrderV1 = true;
  saveSettings();
}

// 입력식이 기본이 된 뒤 한 번만: 기존 사용자도 입력식으로 전환
if (!settings.typeDefaultV1) {
  settings.mode = 'type';
  settings.typeDefaultV1 = true;
  saveSettings();
}

renderWriteCount();
renderStreak();
enterStudy();
