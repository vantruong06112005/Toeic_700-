const vocabularyLab = {
  exam: null,
  scope: '',
  loading: false,
  error: '',
};

const labButton = 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40';
const labPrimary = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';
const labInput = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

function openVocabularyLab() {
  setStudyNavigation('exam');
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

function labChoices(entry, pool) {
  const values = new Set([labKey(entry.word.meaning)]);
  const choices = [entry.word.meaning];
  const prompt = labKey(entry.word.word);
  for (const candidate of shuffleLabItems(pool)) {
    const value = candidate.word.meaning;
    if (labKey(candidate.word.word) === prompt || values.has(labKey(value))) continue;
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
      <p class="text-sm text-slate-600">Tối đa 50 từ khác nhau. Đáp án chỉ hiện sau khi nộp bài.</p>
      ${vocabularyLab.error ? `<p role="alert" class="text-sm text-rose-700">${escapeHTML(vocabularyLab.error)}</p>` : ''}
      <button class="${labPrimary}" ${vocabularyLab.loading || !tests.length ? 'disabled' : ''}>${vocabularyLab.loading ? 'Đang tải từ vựng…' : 'Bắt đầu thi'}</button>
    </form>`;
}

async function startLabSession(form) {
  if (vocabularyLab.loading) return;
  const settings = new FormData(form);
  vocabularyLab.scope = settings.get('scope') || '';
  vocabularyLab.loading = true;
  vocabularyLab.error = '';
  renderVocabularyLab();
  try {
    const entries = await loadLabVocabulary(vocabularyLab.scope);
    const pool = uniqueLabWords(shuffleLabItems(entries));
    const questions = pool.slice(0, 50).map(entry => ({ entry, choices: labChoices(entry, pool) }));
    if (!questions.length || questions.some(question => !question.choices.length)) {
      throw new Error('Cần ít nhất bốn nghĩa khác nhau trong phạm vi này. Hãy chọn phạm vi có nhiều từ hơn.');
    }
    const scopeName = appState.tests.find(test => String(test.id) === vocabularyLab.scope)?.name || 'Tất cả Test';
    vocabularyLab.exam = { questions, scopeName, index: 0, answers: Array(questions.length).fill(null), submitted: false };
  } catch (error) {
    vocabularyLab.error = error instanceof Error && error.message.startsWith('Cần')
      ? error.message : 'Không tải được dữ liệu từ vựng. Hãy thử lại.';
  } finally {
    vocabularyLab.loading = false;
    const panel = document.getElementById('vocabularyLab');
    if (!panel.classList.contains('hidden')) updateLabPanel();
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
        ${mistakes.length ? `<button data-action="review-exam" class="${labPrimary}">Làm lại câu sai và bỏ qua (${mistakes.length})</button>` : ''}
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

function renderVocabularyLab() {
  const panel = document.getElementById('vocabularyLab');
  const session = vocabularyLab.exam;
  panel.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 tabindex="-1" class="text-xl font-bold sm:text-2xl">${session?.isRetry ? 'Làm lại câu sai và bỏ qua' : 'Thi thử 50 câu'}</h2>
      ${session && !session.submitted
        ? `<button data-action="reset" class="${labButton}">Đổi phạm vi</button>` : ''}
    </div>
    <div class="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      ${session ? renderLabExam(session) : renderLabSetup()}
    </div>`;
}

function updateLabPanel(selector = 'h2') {
  renderVocabularyLab();
  document.getElementById('vocabularyLab').querySelector(selector)?.focus();
}

const labPanel = document.getElementById('vocabularyLab');
labPanel.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'labSetup') startLabSession(event.target);
});

labPanel.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const index = Number(button.dataset.index);
  const { exam } = vocabularyLab;
  if (action === 'reset') {
    if (!exam.submitted && exam.answers.some(answer => answer !== null)
        && !window.confirm('Bạn muốn bỏ lượt thi hiện tại và chọn lại phạm vi?')) return;
    vocabularyLab.exam = null;
    vocabularyLab.error = '';
    updateLabPanel();
  } else if (action === 'review-exam' && exam?.submitted) {
    const questions = shuffleLabItems(labExamMistakes(exam)).map(question => ({
      ...question,
      choices: shuffleLabItems(question.choices),
    }));
    if (!questions.length) return;
    vocabularyLab.exam = {
      ...exam,
      questions,
      index: 0,
      answers: Array(questions.length).fill(null),
      submitted: false,
      gridOpen: false,
      isRetry: true,
    };
    updateLabPanel();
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
