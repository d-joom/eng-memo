'use strict';

// ===== 저장소 =====
const KEY = 'english-memo-v1';
const SETTINGS_KEY = 'english-memo-settings';
// Leitner 박스별 다음 복습 간격(일). box 0 = 새 문장
const INTERVALS = [0, 1, 3, 7, 14, 30];
const DAY = 24 * 60 * 60 * 1000;

let cards = load();
let settings = Object.assign({ rate: 0.9, reverse: false }, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; }
  catch { return []; }
}
function save() { localStorage.setItem(KEY, JSON.stringify(cards)); }
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }

const $ = (s) => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const isDue = (c) => c.due <= Date.now();

function flash(el, text, isError) {
  el.textContent = text;
  el.style.color = isError ? 'var(--bad)' : 'var(--good)';
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.textContent = ''), 2500);
}

// ===== 탭 =====
document.querySelectorAll('nav .tab').forEach((btn) =>
  btn.addEventListener('click', () => showTab(btn.dataset.tab))
);
function showTab(name) {
  document.querySelectorAll('nav .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === name));
  if (name === 'write') renderRecent();
  if (name === 'study') renderStudyStart();
  if (name === 'list') renderList();
}

// ===== TTS =====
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

// ===== 작문 =====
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
    flash($('#write-msg'), '수정했습니다.');
  } else {
    cards.push({ id: uid(), ko, en, note, box: 0, due: Date.now(), created: Date.now(), right: 0, wrong: 0 });
    flash($('#write-msg'), '저장했습니다.');
  }
  save();
  resetForm();
  renderRecent();
  $('#ko').focus();
});
$('#cancel-edit').addEventListener('click', resetForm);
$('#speak-en').addEventListener('click', () => speak($('#en').value.trim()));
form.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
});

function resetForm() {
  form.reset();
  $('#edit-id').value = '';
  $('#save-btn').textContent = '저장';
  $('#cancel-edit').classList.add('hidden');
}
function editCard(id) {
  const c = cards.find((c) => c.id === id);
  if (!c) return;
  $('#edit-id').value = c.id;
  $('#ko').value = c.ko;
  $('#en').value = c.en;
  $('#note').value = c.note || '';
  $('#save-btn').textContent = '수정 저장';
  $('#cancel-edit').classList.remove('hidden');
  showTab('write');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  $('#en').focus();
}
function deleteCard(id) {
  if (!confirm('이 문장을 삭제할까요?')) return;
  cards = cards.filter((c) => c.id !== id);
  save();
  renderRecent();
  renderList();
}

function cardItem(c) {
  const due = isDue(c) ? '복습 대상' : `다음 복습 ${new Date(c.due).toLocaleDateString()}`;
  return `<li>
    <div class="ko">${esc(c.ko)}</div>
    <div class="en">${esc(c.en)}</div>
    ${c.note ? `<div class="ko">📝 ${esc(c.note)}</div>` : ''}
    <div class="meta">
      <span class="badge">단계 ${c.box}/${INTERVALS.length - 1}</span>
      <span>${due}</span>
      <span>✔${c.right} ✘${c.wrong}</span>
      <span class="spacer"></span>
      <button class="small ghost" data-act="speak" data-id="${c.id}">🔊</button>
      <button class="small ghost" data-act="edit" data-id="${c.id}">수정</button>
      <button class="small ghost" data-act="del" data-id="${c.id}">삭제</button>
    </div>
  </li>`;
}
function onListClick(e) {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === 'edit') editCard(id);
  if (act === 'del') deleteCard(id);
  if (act === 'speak') speak(cards.find((c) => c.id === id)?.en);
}
$('#recent').addEventListener('click', onListClick);
$('#all-list').addEventListener('click', onListClick);

function renderRecent() {
  const recent = [...cards].sort((a, b) => b.created - a.created).slice(0, 5);
  $('#recent').innerHTML = recent.length
    ? recent.map(cardItem).join('')
    : '<li class="ko">아직 문장이 없어요. 위에서 첫 문장을 작문해 보세요.</li>';
}

// ===== 목록 =====
$('#search').addEventListener('input', renderList);
function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const list = [...cards]
    .sort((a, b) => b.created - a.created)
    .filter((c) => !q || [c.ko, c.en, c.note].some((t) => (t || '').toLowerCase().includes(q)));
  $('#list-info').textContent = `전체 ${cards.length}개 · 복습 대상 ${cards.filter(isDue).length}개` + (q ? ` · 검색 결과 ${list.length}개` : '');
  $('#all-list').innerHTML = list.map(cardItem).join('');
}

// ===== 암기 =====
let queue = [];
let current = null;
let session = { total: 0, right: 0, wrong: 0 };
let hintLevel = 0;

$('#opt-reverse').checked = settings.reverse;
$('#opt-reverse').addEventListener('change', (e) => { settings.reverse = e.target.checked; saveSettings(); });

function renderStudyStart() {
  if (!$('#study-card').classList.contains('hidden')) return; // 진행 중이면 유지
  const due = cards.filter(isDue).length;
  $('#due-info').textContent = cards.length
    ? `오늘 복습할 문장: ${due}개 (전체 ${cards.length}개)`
    : '먼저 작문 탭에서 문장을 추가하세요.';
  $('#start-due').disabled = !due;
  $('#start-all').disabled = !cards.length;
}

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
  $('#study-start').classList.add('hidden');
  $('#study-done').classList.add('hidden');
  $('#study-card').classList.remove('hidden');
  nextCard();
}
$('#start-due').addEventListener('click', () => startStudy(cards.filter(isDue)));
$('#start-all').addEventListener('click', () => startStudy(cards));
$('#quit-study').addEventListener('click', finishStudy);
$('#back-study').addEventListener('click', () => {
  $('#study-done').classList.add('hidden');
  $('#study-start').classList.remove('hidden');
  renderStudyStart();
});

function nextCard() {
  current = queue.shift();
  if (!current) return finishStudy();
  hintLevel = 0;
  const reverse = settings.reverse;
  const retry = session.graded.has(current.id);
  $('#progress').textContent = `완료 ${session.graded.size} / ${session.total}` + (retry ? ' · 틀린 문장 다시 보기' : '');
  $('#prompt').textContent = reverse ? current.en : current.ko;
  $('#card-note').textContent = '';
  $('#answer').value = '';
  $('#answer').placeholder = reverse ? '뜻을 떠올려 보고 확인을 누르세요 (입력은 선택)' : '영어로 작문해 보세요 (Enter: 확인)';
  $('#hint-btn').classList.toggle('hidden', reverse);
  $('#typing-area').classList.remove('hidden');
  $('#reveal-area').classList.add('hidden');
  $('#answer').focus();
  if (reverse) speak(current.en);
}

// 비교용 정규화: 소문자, 축약형 통일, 문장부호 제거
function tokens(s) {
  return s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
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
  if (!current) return;
  const input = $('#answer').value.trim();
  let html;
  let suggestRight = false;
  if (settings.reverse) {
    html = `<div class="label">영어</div><div class="line">${esc(current.en)}</div>
            <div class="label">뜻</div><div class="line">${esc(current.ko)}</div>
            ${input ? `<div class="label">내 답</div><div class="line">${esc(input)}</div>` : ''}`;
    suggestRight = !gaveUp;
  } else if (gaveUp || !input) {
    html = `<div class="verdict ng">정답</div><div class="line">${esc(current.en)}</div>`;
  } else {
    const d = diffWords(input, current.en);
    suggestRight = d.exact;
    const verdict = d.exact
      ? '<div class="verdict ok">정확해요! 👍</div>'
      : `<div class="verdict ng">일치율 ${Math.round(d.score * 100)}%</div>`;
    html = `${verdict}
      <div class="label">내 답</div><div class="line">${d.userHtml || '-'}</div>
      <div class="label">정답</div><div class="line">${esc(current.en)}</div>
      ${d.exact ? '' : `<div class="label">빠진/다른 단어</div><div class="line">${d.ansHtml}</div>`}`;
  }
  if (current.note) html += `<div class="label">메모</div><div class="line">${esc(current.note)}</div>`;
  $('#result').innerHTML = html;
  $('#typing-area').classList.add('hidden');
  $('#reveal-area').classList.remove('hidden');
  // 제안 버튼 강조 (다른 의견이면 반대 버튼을 눌러 덮어쓸 수 있음)
  $('#mark-right').style.opacity = suggestRight ? 1 : 0.6;
  $('#mark-wrong').style.opacity = suggestRight ? 0.6 : 1;
  (suggestRight ? $('#mark-right') : $('#mark-wrong')).focus();
  if (!settings.reverse) speak(current.en);
}

function grade(right) {
  const c = cards.find((x) => x.id === current.id);
  const firstTry = !session.graded.has(current.id);
  if (c && firstTry) {
    // 세션의 첫 시도만 단계/기록에 반영
    if (right) {
      c.box = Math.min(c.box + 1, INTERVALS.length - 1);
      c.right++;
    } else {
      c.box = 1;
      c.wrong++;
    }
    c.due = startOfToday() + INTERVALS[c.box] * DAY;
    save();
    session.graded.add(current.id);
    right ? session.right++ : session.wrong++;
  }
  // 틀린 문장은 세션 끝에 한 번 더
  if (!right) queue.push(current);
  nextCard();
}

$('#check-btn').addEventListener('click', () => check(false));
$('#giveup-btn').addEventListener('click', () => check(true));
$('#mark-right').addEventListener('click', () => grade(true));
$('#mark-wrong').addEventListener('click', () => grade(false));
$('#speak-answer').addEventListener('click', () => current && speak(current.en));
$('#answer').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    check(false);
  }
});
$('#hint-btn').addEventListener('click', () => {
  // 단계별 힌트: 첫 글자들 → 단어 절반 공개
  if (!current) return;
  hintLevel++;
  const words = current.en.split(/\s+/);
  const hint = words
    .map((w, i) => (hintLevel >= 2 && i % 2 === 0 ? w : w.replace(/[A-Za-z]/g, (ch, k) => (k === 0 ? ch : '_'))))
    .join(' ');
  $('#card-note').textContent = `힌트: ${hint}`;
});

function finishStudy() {
  const done = session.right + session.wrong;
  queue = [];
  current = null;
  $('#study-card').classList.add('hidden');
  $('#study-done').classList.remove('hidden');
  $('#done-summary').textContent = done
    ? `${done}문장 학습 · 맞음 ${session.right} · 틀림 ${session.wrong}`
    : '학습한 문장이 없어요.';
}

// ===== 설정 =====
$('#tts-rate').value = settings.rate;
$('#tts-rate').addEventListener('change', (e) => {
  settings.rate = parseFloat(e.target.value);
  saveSettings();
  speak('This is the speaking speed.');
});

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
    flash($('#settings-msg'), `불러오기 완료 (전체 ${cards.length}개)`);
  } catch {
    flash($('#settings-msg'), '올바른 백업 파일이 아닙니다.', true);
  }
});

$('#reset-btn').addEventListener('click', () => {
  if (!confirm('모든 문장과 학습 기록을 삭제합니다. 계속할까요?')) return;
  cards = [];
  save();
  flash($('#settings-msg'), '초기화했습니다.');
});

// 일부 브라우저는 음성 목록을 늦게 로드함
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => {};

renderRecent();
