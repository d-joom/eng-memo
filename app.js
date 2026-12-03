'use strict';

// ===== 저장소 =====
const KEY = 'english-memo-v1';
const SETTINGS_KEY = 'english-memo-settings';
// Leitner 단계별 다음 복습 간격(일). 0단계 = 새 문장
const INTERVALS = [0, 1, 3, 7, 14, 30];
const DAY = 24 * 60 * 60 * 1000;

let settings = Object.assign(
  { rate: 0.9, mode: 'card', dir: 'ko', scope: 'due', autoSpeak: true },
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
  const due = isDue(c) ? '오늘 복습' : `다음 복습 ${new Date(c.due).toLocaleDateString()}`;
  return `<li>
    <div class="en">${esc(c.en)}</div>
    <div class="ko">${esc(c.ko)}</div>
    ${c.note ? `<div class="ko note">${esc(c.note)}</div>` : ''}
    <div class="meta">
      <span class="badge">${c.box}/${INTERVALS.length - 1}단계</span>
      <span>${due}</span>
      <span>✔${c.right} ✘${c.wrong}</span>
      <span class="spacer"></span>
      <button class="small ghost" data-act="speak" data-id="${c.id}" aria-label="발음 듣기"><svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></button>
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
  $('#list-info').textContent = `전체 ${cards.length}개 · 오늘 복습 ${cards.filter(isDue).length}개` + (q ? ` · 검색 결과 ${list.length}개` : '');
  $('#all-list').innerHTML = list.length
    ? list.map(cardItem).join('')
    : `<li class="ko">${q ? '검색 결과가 없어요.' : '등록된 문장이 없어요. 문장 등록 탭에서 추가해 보세요.'}</li>`;
}

// ===== 문장 암기 =====
let queue = [];
let current = null;
let session = { total: 0, right: 0, wrong: 0, graded: new Set() };
let hintLevel = 0;
let flipped = false;

let stale = false; // 설정/데이터가 바뀌면 다음에 암기 탭을 열 때 새로 출제

// 암기 탭에 들어오면 진행 중인 세션을 이어가고, 없으면 설정값대로 바로 출제
function enterStudy() {
  if (current && !stale) return;
  autoStart(settings.scope);
}
function autoStart(scope) {
  stale = false;
  current = null;
  queue = [];
  const list = scope === 'all' ? cards : cards.filter(isDue);
  if (list.length) return startStudy(list);
  showDone(
    cards.length ? '✅' : '📝',
    cards.length ? '오늘 복습할 문장을 모두 끝냈어요!' : '아직 등록된 문장이 없어요.',
    { write: !cards.length, all: cards.length > 0 }
  );
}
function showDone(icon, text, btns) {
  show($('#study-card'), false);
  show($('#study-done'), true);
  $('#done-icon').textContent = icon;
  $('#done-summary').textContent = text;
  show($('#go-write'), !!btns.write);
  show($('#again-due'), !!btns.again);
  show($('#again-all'), !!btns.all);
}
$('#go-write').addEventListener('click', () => showTab('write'));
$('#again-due').addEventListener('click', () => autoStart(settings.scope));
$('#again-all').addEventListener('click', () => autoStart('all'));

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
  session = { total: queue.length, right: 0, wrong: 0, graded: new Set() };
  show($('#study-done'), false);
  show($('#study-card'), true);
  const isCard = settings.mode === 'card';
  $('#mark-right').textContent = isCard ? '알았음' : '맞음';
  $('#mark-wrong').textContent = isCard ? '몰랐음' : '틀림';
  show($('#key-hint'), isCard);
  nextCard();
}

function nextCard() {
  current = queue.shift();
  if (!current) return finishStudy();
  hintLevel = 0;
  flipped = false;
  const isCard = settings.mode === 'card';
  const front = isCard && settings.dir === 'en' ? current.en : current.ko;

  const retry = session.graded.has(current.id);
  $('#progress').textContent = `${session.graded.size} / ${session.total}` + (retry ? ' · 틀린 문장 다시' : '');
  $('#prompt').textContent = front;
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
    $('#answer').value = '';
    $('#answer').focus();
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

// --- 입력식 ---
// 비교용 정규화: 소문자, 따옴표 통일, 문장부호 제거
function tokens(s) {
  return s.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'\s-]/g, ' ').split(/\s+/).filter(Boolean);
}
// LCS 기반 단어 단위 비교
function diffWords(userStr, answerStr) {
  const a = tokens(userStr), b = tokens(answerStr);
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const userOut = [], ansOut = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { userOut.push(esc(a[i])); ansOut.push(esc(b[j])); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { userOut.push(`<span class="w-extra">${esc(a[i])}</span>`); i++; }
    else { ansOut.push(`<span class="w-miss">${esc(b[j])}</span>`); j++; }
  }
  while (i < a.length) userOut.push(`<span class="w-extra">${esc(a[i++])}</span>`);
  while (j < b.length) ansOut.push(`<span class="w-miss">${esc(b[j++])}</span>`);
  const exact = a.join(' ') === b.join(' ');
  const score = b.length ? dp[0][0] / Math.max(a.length, b.length) : 0;
  return { userHtml: userOut.join(' '), ansHtml: ansOut.join(' '), exact, score };
}

function check(gaveUp) {
  if (!current || settings.mode !== 'type') return;
  const input = $('#answer').value.trim();
  let html;
  let suggestRight = false;
  if (gaveUp || !input) {
    html = `<div class="verdict ng">정답</div><div class="line">${esc(current.en)}</div>`;
  } else {
    const d = diffWords(input, current.en);
    suggestRight = d.exact;
    html = (d.exact
      ? '<div class="verdict ok">정확해요! 👍</div>'
      : `<div class="verdict ng">일치율 ${Math.round(d.score * 100)}%</div>`) +
      `<div class="label">내 답</div><div class="line">${d.userHtml || '-'}</div>
       <div class="label">정답</div><div class="line">${esc(current.en)}</div>` +
      (d.exact ? '' : `<div class="label">빠진/다른 단어</div><div class="line">${d.ansHtml}</div>`);
  }
  if (current.note) html += `<div class="label">설명</div><div class="line note">${esc(current.note)}</div>`;
  $('#result').innerHTML = html;
  show($('#typing-area'), false);
  show($('#reveal-area'), true);
  // 자동 판정을 강조하되, 반대 버튼으로 바꿀 수 있음
  $('#mark-right').style.opacity = suggestRight ? 1 : 0.6;
  $('#mark-wrong').style.opacity = suggestRight ? 0.6 : 1;
  (suggestRight ? $('#mark-right') : $('#mark-wrong')).focus();
  if (settings.autoSpeak) speak(current.en);
}
$('#check-btn').addEventListener('click', () => check(false));
$('#giveup-btn').addEventListener('click', () => check(true));
$('#answer').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    check(false);
  }
});
$('#hint-btn').addEventListener('click', () => {
  // 1단계: 각 단어 첫 글자 / 2단계: 단어 절반 공개
  if (!current) return;
  hintLevel++;
  const hint = current.en.split(/\s+/)
    .map((w, i) => (hintLevel >= 2 && i % 2 === 0 ? w : w.replace(/[A-Za-z]/g, (ch, k) => (k === 0 ? ch : '_'))))
    .join(' ');
  $('#card-note').textContent = `힌트: ${hint}`;
});

// --- 채점 ---
function grade(right) {
  if (!current) return;
  const c = cards.find((x) => x.id === current.id);
  if (c && !session.graded.has(current.id)) {
    // 세션의 첫 시도만 단계/기록에 반영
    if (right) { c.box = Math.min(c.box + 1, INTERVALS.length - 1); c.right++; }
    else { c.box = 1; c.wrong++; }
    c.due = startOfToday() + INTERVALS[c.box] * DAY;
    save();
    session.graded.add(current.id);
    right ? session.right++ : session.wrong++;
  }
  if (!right) queue.push(current); // 틀린 문장은 끝에 한 번 더
  nextCard();
}
$('#mark-right').addEventListener('click', () => grade(true));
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
  const isCard = settings.mode === 'card';
  queue = [];
  current = null;
  showDone('🎉',
    `${session.right + session.wrong}문장 학습 · ${isCard ? '알았음' : '맞음'} ${session.right} · ${isCard ? '몰랐음' : '틀림'} ${session.wrong}`,
    { again: settings.scope === 'all', all: settings.scope === 'due' }
  );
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
    : '한국어 뜻을 보고 영어 문장을 직접 입력하면 단어 단위로 채점해 줘요.';
  show($('#dir-group'), isCard);
  $('#scope-desc').textContent = settings.scope === 'due'
    ? `복습 일정에 따라 오늘 볼 문장만 나와요. (지금 ${cards.filter(isDue).length}개)`
    : `등록된 문장 ${cards.length}개를 모두 섞어서 내요. 복습 일정도 함께 갱신돼요.`;
}

const rateVal = () => ($('#rate-val').textContent = `(${settings.rate.toFixed(1)}x)`);
$('#tts-rate').value = settings.rate;
rateVal();
$('#tts-rate').addEventListener('input', (e) => { settings.rate = parseFloat(e.target.value); rateVal(); });
$('#tts-rate').addEventListener('change', () => { saveSettings(); speak('This is the speaking speed.'); });
$('#auto-speak').checked = settings.autoSpeak;
$('#auto-speak').addEventListener('change', (e) => { settings.autoSpeak = e.target.checked; saveSettings(); });

$('#export-btn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ version: 1, exported: new Date().toISOString(), cards }, null, 2)], { type: 'application/json' });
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
    stale = true;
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

$('#reset-btn').addEventListener('click', () => {
  if (!confirm('모든 문장과 학습 기록을 삭제합니다. 계속할까요?')) return;
  cards = [];
  save();
  stale = true;
  flash($('#settings-msg'), '초기화했습니다.');
});

// 일부 브라우저는 음성 목록을 늦게 불러옴
if ('speechSynthesis' in window) speechSynthesis.getVoices();

renderWriteCount();
enterStudy();
