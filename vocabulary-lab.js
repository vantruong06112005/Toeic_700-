const vocabularyLab = {
  practice: null,
  scope: '',
  source: 'random',
  style: 'mixed',
  loading: false,
  error: '',
};

const labButton = 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40';
const labPrimary = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';
const labInput = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

function openVocabularyLab() {
  setStudyNavigation('practice');
  document.getElementById('partWorkspace').classList.add('hidden');
  const panel = document.getElementById('vocabularyLab');
  panel.classList.remove('hidden');
  renderVocabularyLab();
  panel.querySelector('h2')?.focus();
}

function shuffleLabItems(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

function labKey(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase().trim()
    .replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ');
}

async function loadLabVocabulary(scope) {
  const tests = appState.tests.filter(test => !scope || String(test.id) === scope);
  const parts = tests.flatMap(test => test.parts.map(part => ({ test, part })));
  const groups = await Promise.all(parts.map(async ({ test, part }) => {
    const words = await loadWordsForGlobalSearch(test, part);
    return words.filter(word => typeof word?.word === 'string' && typeof word.meaning === 'string' && labKey(word.word) && labKey(word.meaning)).map(word => ({
      word,
      location: `${test.name} · ${part.name}`,
      mark: `${test.id}::${part.id}::${word.id || normalizeWordKey(word.word)}`,
    }));
  }));
  return groups.flat();
}

function uniqueLabWords(entries) {
  const unique = new Map();
  for (const entry of entries) {
    const key = labKey(entry.word.word);
    if (!unique.has(key)) unique.set(key, entry);
  }
  return [...unique.values()];
}

function labChoices(entry, pool, reverse = false) {
  const answer = reverse ? 'word' : 'meaning';
  const prompt = reverse ? 'meaning' : 'word';
  const values = new Set([labKey(entry.word[answer])]);
  const choices = [entry.word[answer]];
  for (const candidate of shuffleLabItems(pool)) {
    const value = candidate.word[answer];
    if (labKey(candidate.word[prompt]) === labKey(entry.word[prompt]) || values.has(labKey(value))) continue;
    choices.push(value);
    values.add(labKey(value));
    if (choices.length === 4) break;
  }
  return choices.length === 4 ? shuffleLabItems(choices) : [];
}

function renderLabSetup() {
  const tests = [...appState.tests].sort(compareTestsByNumber);
  const scope = tests.some(test => String(test.id) === vocabularyLab.scope) ? vocabularyLab.scope : '';
  const selected = (current, value) => current === value ? ' selected' : '';
  return `
    <form id="labSetup" class="space-y-4">
      <label class="block space-y-1 text-sm font-semibold">
        <span>Phạm vi từ vựng</span>
        <select name="scope" class="${labInput}">
          <option value="">Tất cả Test</option>
          ${tests.map(test => `<option value="${escapeHTML(test.id)}"${selected(scope, String(test.id))}>${escapeHTML(test.name)}</option>`).join('')}
        </select>
      </label>
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block space-y-1 text-sm font-semibold">
          <span>Chọn nhóm từ</span>
          <select name="source" class="${labInput}">
            <option value="random"${selected(vocabularyLab.source, 'random')}>Từ ngẫu nhiên</option>
            <option value="marked"${selected(vocabularyLab.source, 'marked')}>Từ đã đánh dấu</option>
          </select>
        </label>
        <label class="block space-y-1 text-sm font-semibold">
          <span>Dạng luyện</span>
          <select name="style" class="${labInput}">
            <option value="mixed"${selected(vocabularyLab.style, 'mixed')}>Trộn các dạng</option>
            <option value="choice"${selected(vocabularyLab.style, 'choice')}>Chọn nghĩa tiếng Việt</option>
            <option value="reverse"${selected(vocabularyLab.style, 'reverse')}>Chọn từ tiếng Anh</option>
            <option value="typing"${selected(vocabularyLab.style, 'typing')}>Gõ tiếng Anh từ nghĩa</option>
            ${'speechSynthesis' in window ? `<option value="listen"${selected(vocabularyLab.style, 'listen')}>Nghe và gõ</option>` : ''}
            <option value="blank"${selected(vocabularyLab.style, 'blank')}>Điền từ vào câu ví dụ</option>
          </select>
        </label>
      </div>
      <p class="text-sm text-slate-600">Mỗi lượt tối đa 15 từ. Xem đáp án sau mỗi câu và luyện lại câu sai cuối lượt.</p>
      ${vocabularyLab.error ? `<p role="alert" class="text-sm text-rose-700">${escapeHTML(vocabularyLab.error)}</p>` : ''}
      <button class="${labPrimary}" ${vocabularyLab.loading || !tests.length ? 'disabled' : ''}>${vocabularyLab.loading ? 'Đang tải từ vựng…' : 'Bắt đầu luyện'}</button>
    </form>`;
}

async function startLabSession(form) {
  if (vocabularyLab.loading) return;
  const settings = new FormData(form);
  vocabularyLab.scope = settings.get('scope') || '';
  vocabularyLab.source = settings.get('source') || 'random';
  vocabularyLab.style = settings.get('style') || 'mixed';
  vocabularyLab.loading = true;
  vocabularyLab.error = '';
  renderVocabularyLab();
  try {
    const entries = await loadLabVocabulary(vocabularyLab.scope);
    const pool = uniqueLabWords(shuffleLabItems(entries));
    const candidates = vocabularyLab.source === 'marked' ? entries.filter(entry => appState.reviewMarks.has(entry.mark)) : entries;
    const available = vocabularyLab.style === 'blank' ? candidates.filter(entry => labBlank(entry.word)) : candidates;
    const picked = uniqueLabWords(shuffleLabItems(available)).slice(0, 15);
    if (!picked.length) throw new Error('Chưa có từ phù hợp với nhóm từ và dạng luyện đã chọn.');
    setLabPractice(picked, pool, vocabularyLab.style);
  } catch (error) {
    vocabularyLab.error = error instanceof Error && error.message.startsWith('Chưa')
      ? error.message : 'Không tải được dữ liệu từ vựng. Hãy thử lại.';
  } finally {
    vocabularyLab.loading = false;
    const panel = document.getElementById('vocabularyLab');
    if (!panel.classList.contains('hidden')) updateLabPanel();
    else renderVocabularyLab();
  }
}

function labOptionButtons(choices) {
  return `<div class="grid gap-2 sm:grid-cols-2">${choices.map((value, index) => `
    <button type="button" data-action="answer" data-index="${index}" class="${labButton} break-words text-left">
      <span class="mr-2 text-indigo-700">${String.fromCharCode(65 + index)}.</span>${escapeHTML(value)}
    </button>`).join('')}</div>`;
}

function labBlank(word) {
  const example = typeof word.example === 'string' ? word.example.trim() : '';
  if (!example) return '';
  const escaped = word.word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
  const prompt = example.replace(pattern, '____');
  return prompt !== example ? prompt : '';
}

function setLabPractice(entries, pool, style) {
  const cycle = ['typing', 'choice', 'reverse', ...('speechSynthesis' in window ? ['listen'] : []), 'blank'];
  const questions = entries.map((entry, index) => {
    let kind = style === 'mixed' ? cycle[index % cycle.length] : style;
    const blank = kind === 'blank' ? labBlank(entry.word) : '';
    const choices = ['choice', 'reverse'].includes(kind) ? labChoices(entry, pool, kind === 'reverse') : [];
    if ((kind === 'blank' && !blank) || (['choice', 'reverse'].includes(kind) && !choices.length)) kind = 'typing';
    return { entry, kind, choices, blank };
  });
  vocabularyLab.practice = { style, questions, pool, index: 0, checked: null, missed: [] };
}

function renderLabPractice(practice) {
  const { questions, index, checked, missed } = practice;
  const question = questions[index];
  if (!question) return `
    <p role="status" class="text-xl font-bold">Đã hoàn thành ${questions.length} câu luyện</p>
    <p class="text-sm text-slate-600">${questions.length - missed.length} đúng · ${missed.length} cần ôn thêm</p>
    <div class="flex flex-wrap gap-2">
      ${missed.length ? `<button data-action="retry-practice" class="${labPrimary}">Luyện lại ${missed.length} câu sai</button>` : ''}
      <button data-action="reset" class="${labButton}">Chọn lượt luyện mới</button>
    </div>`;

  const { word, location } = question.entry;
  const labels = { choice: 'Chọn nghĩa tiếng Việt', reverse: 'Chọn từ tiếng Anh', typing: 'Gõ từ tiếng Anh', listen: 'Nghe rồi gõ tiếng Anh', blank: 'Điền từ vào câu ví dụ' };
  const prompt = question.kind === 'choice' ? word.word : question.kind === 'blank' ? question.blank : word.meaning;
  return `
    <p class="text-sm text-slate-600">Câu ${index + 1}/${questions.length} · ${labels[question.kind]}</p>
    ${question.kind === 'listen'
      ? `<button data-action="speak" class="${labButton}">🔊 Nghe phát âm</button> <button data-action="speak-slow" class="${labButton}">Nghe chậm</button>`
      : `<h3 class="break-words py-2 text-xl font-bold sm:text-2xl">${escapeHTML(prompt)}</h3>`}
    ${checked ? `
      <div role="status" class="rounded-xl border p-4 ${checked.correct ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}">
        <p class="font-semibold">${checked.correct ? '✓ Đúng' : '✕ Chưa đúng'}</p>
        ${!checked.correct ? `<p class="mt-1 text-sm">Bạn trả lời ${escapeHTML(checked.answer)}</p>` : ''}
        <p class="mt-1"><strong>${escapeHTML(word.word)}</strong> ${escapeHTML(word.phonetic || '')} — ${escapeHTML(word.meaning)}</p>
        ${word.example ? `<p class="mt-1 text-sm">${escapeHTML(word.example)}</p>` : ''}
        <p class="mt-1 text-xs text-slate-600">${escapeHTML(location)}</p>
      </div>
      <button data-action="practice-next" class="${labPrimary}">${index + 1 === questions.length ? 'Xem kết quả luyện' : 'Câu tiếp →'}</button>`
      : question.choices.length ? labOptionButtons(question.choices) : `
        <form id="labTyping" class="flex flex-wrap items-end gap-2">
          <label class="min-w-0 flex-1 space-y-1 text-sm font-semibold">
            <span>Từ hoặc cụm từ tiếng Anh</span>
            <input class="${labInput}" name="answer" required autocomplete="off" autocapitalize="off" spellcheck="false">
          </label>
          <button class="${labPrimary}">Kiểm tra</button>
        </form>`}
  `;
}

function renderVocabularyLab() {
  const panel = document.getElementById('vocabularyLab');
  const session = vocabularyLab.practice;
  panel.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 tabindex="-1" class="text-xl font-bold sm:text-2xl">Luyện từ vựng</h2>
      ${session && session.index < session.questions.length
        ? `<button data-action="reset" class="${labButton}">Đổi cách luyện</button>` : ''}
    </div>
    <div class="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      ${session ? renderLabPractice(session) : renderLabSetup()}
    </div>`;
}

function updateLabPanel(selector = 'h2') {
  renderVocabularyLab();
  document.getElementById('vocabularyLab').querySelector(selector)?.focus();
}

function checkLabPractice(answer) {
  const practice = vocabularyLab.practice;
  const question = practice.questions[practice.index];
  if (!question || practice.checked || !labKey(answer)) return;
  const expected = question.kind === 'choice' ? question.entry.word.meaning : question.entry.word.word;
  const correct = labKey(answer) === labKey(expected);
  practice.checked = { correct, answer };
  if (!correct) practice.missed.push(question.entry);
  updateLabPanel('[data-action="practice-next"]');
}

const labPanel = document.getElementById('vocabularyLab');
labPanel.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'labSetup') startLabSession(event.target);
  if (event.target.id === 'labTyping') checkLabPractice(new FormData(event.target).get('answer'));
});

labPanel.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const index = Number(button.dataset.index);
  const { practice } = vocabularyLab;
  if (action === 'reset') {
    vocabularyLab.practice = null;
    vocabularyLab.error = '';
    updateLabPanel();
    return;
  }
  if (!practice) return;
  if (action === 'retry-practice') {
    setLabPractice(shuffleLabItems(practice.missed), practice.pool, practice.style);
    updateLabPanel();
    return;
  }
  const question = practice.questions[practice.index];
  if (!question) return;
  if (action === 'answer') checkLabPractice(question.choices[index]);
  if (action === 'speak') speakWord(question.entry.word.word);
  if (action === 'speak-slow') speakWord(question.entry.word.word, 0.72);
  if (action === 'practice-next') {
    practice.index++;
    practice.checked = null;
    updateLabPanel();
  }
});
