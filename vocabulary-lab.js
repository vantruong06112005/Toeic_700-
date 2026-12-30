const vocabularyLab = {
  mode: 'exam',
  exam: null,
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

function openVocabularyLab(mode) {
  vocabularyLab.mode = mode;
  setStudyNavigation(mode);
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
  const exam = vocabularyLab.mode === 'exam';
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
      ${exam ? '<p class="text-sm text-slate-600">Tối đa 50 từ khác nhau. Đáp án chỉ hiện sau khi nộp bài.</p>' : `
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
      `}
      ${vocabularyLab.error ? `<p role="alert" class="text-sm text-rose-700">${escapeHTML(vocabularyLab.error)}</p>` : ''}
      <button class="${labPrimary}" ${vocabularyLab.loading || !tests.length ? 'disabled' : ''}>${vocabularyLab.loading ? 'Đang tải từ vựng…' : exam ? 'Bắt đầu thi' : 'Bắt đầu luyện'}</button>
    </form>`;
}

async function startLabSession(form) {
  if (vocabularyLab.loading) return;
  const mode = vocabularyLab.mode;
  const settings = new FormData(form);
  vocabularyLab.scope = settings.get('scope') || '';
  if (mode === 'practice') {
    vocabularyLab.source = settings.get('source') || 'random';
    vocabularyLab.style = settings.get('style') || 'mixed';
  }
  vocabularyLab.loading = true;
  vocabularyLab.error = '';
  renderVocabularyLab();
  try {
    const entries = await loadLabVocabulary(vocabularyLab.scope);
    const pool = uniqueLabWords(shuffleLabItems(entries));
    if (mode === 'exam') {
      const questions = pool.slice(0, 50).map(entry => ({ entry, choices: labChoices(entry, pool) }));
      if (!questions.length || questions.some(question => !question.choices.length)) {
        throw new Error('Cần ít nhất bốn nghĩa khác nhau trong phạm vi này. Hãy chọn thêm Test hoặc dùng Luyện từ.');
      }
      const scopeName = appState.tests.find(test => String(test.id) === vocabularyLab.scope)?.name || 'Tất cả Test';
      vocabularyLab.exam = { questions, pool, scopeName, index: 0, answers: Array(questions.length).fill(null), submitted: false };
    } else {
      const candidates = vocabularyLab.source === 'marked' ? entries.filter(entry => appState.reviewMarks.has(entry.mark)) : entries;
      const available = vocabularyLab.style === 'blank' ? candidates.filter(entry => labBlank(entry.word)) : candidates;
      const picked = uniqueLabWords(shuffleLabItems(available)).slice(0, 15);
      if (!picked.length) throw new Error('Chưa có từ phù hợp với nhóm từ và dạng luyện đã chọn.');
      setLabPractice(picked, pool, vocabularyLab.style, 'Luyện từ vựng');
    }
  } catch (error) {
    vocabularyLab.error = error instanceof Error && /^(Cần|Chưa)/.test(error.message)
      ? error.message : 'Không tải được dữ liệu từ vựng. Hãy thử lại.';
  } finally {
    vocabularyLab.loading = false;
    const panel = document.getElementById('vocabularyLab');
    if (vocabularyLab.mode === mode && !panel.classList.contains('hidden')) updateLabPanel();
    else renderVocabularyLab();
  }
}

function labOptionButtons(choices, selected) {
  return `<div class="grid gap-2 sm:grid-cols-2">${choices.map((value, index) => `
    <button type="button" data-action="answer" data-index="${index}" aria-pressed="${selected === index}" class="${labButton} break-words text-left ${selected === index ? 'ring-2 ring-indigo-600' : ''}">
      <span class="mr-2 text-indigo-700">${String.fromCharCode(65 + index)}.</span>${escapeHTML(value)}
    </button>`).join('')}</div>`;
}

function renderLabExam(exam) {
  if (exam.submitted) {
    const mistakes = labExamMistakes(exam);
    const skipped = exam.answers.filter(answer => answer === null).length;
    return `
      <p class="text-xl font-bold" role="status">${exam.questions.length - mistakes.length}/${exam.questions.length} câu đúng</p>
      <p class="text-sm text-slate-600">${escapeHTML(exam.scopeName)} · ${mistakes.length - skipped} sai · ${skipped} bỏ qua</p>
      <div class="flex flex-wrap gap-2">
        ${mistakes.length ? `<button data-action="review-exam" class="${labPrimary}">Ôn câu sai và bỏ qua (${mistakes.length})</button>` : ''}
        <button data-action="reset" class="${labButton}">Tạo đề mới</button>
      </div>
      <details class="rounded-xl border border-slate-200 p-3" ${mistakes.length ? 'open' : ''}>
        <summary class="cursor-pointer text-sm font-semibold">Xem đáp án</summary>
        <ol class="mt-2 divide-y divide-slate-200">
          ${exam.questions.map(({ entry, choices }, index) => {
            const selected = exam.answers[index];
            const correct = choices[selected] === entry.word.meaning;
            return `<li class="py-2 text-sm"><span class="${correct ? 'text-emerald-700' : 'text-rose-700'}">${correct ? '✓ Đúng' : selected === null ? '– Bỏ qua' : '✕ Sai'}</span> · ${index + 1}. <strong>${escapeHTML(entry.word.word)}</strong> — ${escapeHTML(entry.word.meaning)}
              ${!correct && selected !== null ? `<p class="text-slate-600">Bạn chọn ${escapeHTML(choices[selected])}</p>` : ''}
              <p class="text-xs text-slate-600">${escapeHTML(entry.location)}</p></li>`;
          }).join('')}
        </ol>
      </details>`;
  }
  const question = exam.questions[exam.index];
  const answered = exam.answers.filter(answer => answer !== null).length;
  return `
    <div class="flex flex-wrap justify-between gap-2 text-sm text-slate-600">
      <span>Câu ${exam.index + 1}/${exam.questions.length} · ${escapeHTML(exam.scopeName)}</span>
      <span>Đã trả lời ${answered}/${exam.questions.length}</span>
    </div>
    <div class="py-3 text-center">
      <p class="text-sm text-slate-600">Chọn nghĩa tiếng Việt</p>
      <h3 class="study-word">${escapeHTML(question.entry.word.word)}</h3>
    </div>
    ${labOptionButtons(question.choices, exam.answers[exam.index])}
    <div class="flex flex-wrap gap-2">
      <button data-action="prev" class="${labButton}" ${exam.index === 0 ? 'disabled' : ''}>← Câu trước</button>
      <button data-action="next" class="${labButton}" ${exam.index === exam.questions.length - 1 ? 'disabled' : ''}>Câu tiếp →</button>
      <button data-action="submit-exam" class="${labPrimary} ml-auto">Nộp bài</button>
    </div>
    <details class="rounded-xl border border-slate-200 p-3" ${exam.gridOpen ? 'open' : ''} id="labExamGrid">
      <summary class="cursor-pointer text-sm font-semibold">Danh sách câu</summary>
      <div class="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        ${exam.answers.map((answer, index) => `<button data-action="jump" data-index="${index}" ${exam.index === index ? 'aria-current="step"' : ''} aria-label="Câu ${index + 1}, ${answer === null ? 'chưa trả lời' : 'đã trả lời'}" class="rounded-md border px-1 py-2 text-sm ${answer === null ? 'border-slate-200' : 'border-indigo-200 bg-indigo-50 text-indigo-700'} ${index === exam.index ? 'ring-2 ring-indigo-600' : ''}">${index + 1}</button>`).join('')}
      </div>
    </details>`;
}

function labExamMistakes(exam) {
  return exam.questions.filter(({ entry, choices }, index) => choices[exam.answers[index]] !== entry.word.meaning);
}

function rememberLabMistakes(exam) {
  const added = [];
  for (const { entry } of labExamMistakes(exam)) {
    if (appState.reviewMarks.has(entry.mark)) continue;
    appState.reviewMarks.add(entry.mark);
    added.push(entry.mark);
  }
  if (!added.length) return;
  try {
    localStorage.setItem(REVIEW_MARKS_KEY, JSON.stringify([...appState.reviewMarks]));
    updateReviewTabCount();
  } catch {
    added.forEach(mark => appState.reviewMarks.delete(mark));
    showToast('Không lưu được các từ cần ôn trong trình duyệt.', true);
  }
}

function labBlank(word) {
  const example = typeof word.example === 'string' ? word.example.trim() : '';
  if (!example) return '';
  const escaped = word.word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
  const prompt = example.replace(pattern, '____');
  return prompt !== example ? prompt : '';
}

function setLabPractice(entries, pool, style, title) {
  const cycle = ['typing', 'choice', 'reverse', ...('speechSynthesis' in window ? ['listen'] : []), 'blank'];
  const questions = entries.map((entry, index) => {
    let kind = style === 'mixed' ? cycle[index % cycle.length] : style;
    const blank = kind === 'blank' ? labBlank(entry.word) : '';
    const choices = ['choice', 'reverse'].includes(kind) ? labChoices(entry, pool, kind === 'reverse') : [];
    if ((kind === 'blank' && !blank) || (['choice', 'reverse'].includes(kind) && !choices.length)) kind = 'typing';
    return { entry, kind, choices, blank };
  });
  vocabularyLab.practice = { title, style, questions, pool, index: 0, checked: null, missed: [] };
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
  const exam = vocabularyLab.mode === 'exam';
  const session = exam ? vocabularyLab.exam : vocabularyLab.practice;
  const title = exam ? 'Thi thử 50 câu' : session?.title || 'Luyện từ vựng';
  panel.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 tabindex="-1" class="text-xl font-bold sm:text-2xl">${title}</h2>
      ${session && (exam ? !session.submitted : session.index < session.questions.length)
        ? `<button data-action="reset" class="${labButton}">${exam ? 'Đổi phạm vi' : 'Đổi cách luyện'}</button>` : ''}
    </div>
    <div class="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      ${session ? exam ? renderLabExam(session) : renderLabPractice(session) : renderLabSetup()}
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
  const { exam, practice } = vocabularyLab;
  if (action === 'reset') {
    if (vocabularyLab.mode === 'exam' && !exam.submitted && exam.answers.some(answer => answer !== null)
        && !window.confirm('Bạn muốn bỏ lượt thi hiện tại và chọn lại phạm vi?')) return;
    vocabularyLab[vocabularyLab.mode] = null;
    vocabularyLab.error = '';
    updateLabPanel();
  } else if (action === 'review-exam') {
    const missed = labExamMistakes(exam).map(question => question.entry);
    setLabPractice(shuffleLabItems(missed), exam.pool, 'mixed', 'Ôn câu sai và câu bỏ qua');
    openVocabularyLab('practice');
  } else if (action === 'retry-practice') {
    setLabPractice(shuffleLabItems(practice.missed), practice.pool, practice.style, practice.title);
    updateLabPanel();
  } else if (vocabularyLab.mode === 'practice') {
    const question = practice?.questions[practice.index];
    if (!question) return;
    if (action === 'answer') checkLabPractice(question.choices[index]);
    if (action === 'speak') speakWord(question.entry.word.word);
    if (action === 'speak-slow') speakWord(question.entry.word.word, 0.72);
    if (action === 'practice-next') {
      practice.index++;
      practice.checked = null;
      updateLabPanel();
    }
  } else if (exam && !exam.submitted) {
    exam.gridOpen = document.getElementById('labExamGrid')?.open;
    if (action === 'answer') {
      exam.answers[exam.index] = index;
      updateLabPanel(`[data-action="answer"][data-index="${index}"]`);
      return;
    }
    if (action === 'prev') exam.index--;
    if (action === 'next') exam.index++;
    if (action === 'jump') exam.index = index;
    if (action === 'submit-exam') {
      const skipped = exam.answers.filter(answer => answer === null).length;
      if (skipped && !window.confirm(`Còn ${skipped} câu chưa trả lời. Bạn muốn nộp bài?`)) return;
      exam.submitted = true;
      rememberLabMistakes(exam);
    }
    updateLabPanel();
  }
});
