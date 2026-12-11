import * as Store from './js/store.js';
import { initWorkspaceAccount } from './js/account.js';
import { GitHubClient } from './js/github.js';
import { initVoice } from './js/voice.js';

const MODEL_ID = 'dc2db118-7888-466a-a8d1-bf9d96bab4b6';
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const $ = (id) => document.getElementById(id);
const state = { face: 0, zoom: 1, panning: false, dragging: null, rotationTimer: null, modal: null, github: null, profile: null, pendingInstall: null, fileContents: new Map(), chat: [], overviewChat: [], overviewBusy: false, mapDrag: null };
const faces = ['overview', 'points', 'mapping', 'documents'];
const faceCaptions = ['Front · Overview', 'Right · Points', 'Back · Mapping', 'Left · Documents'];
const allowedExtensions = new Set(['pdf','doc','docx','txt','md','json','csv','xlsx','pptx','zip','html','js','css','png','jpg','jpeg','svg','webp']);

function toast(key, kind = 'info') { Store.toast(t(key), kind); }
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}
function active() { return Store.activeCase(); }
function cases() { return Store.getCases(); }
function setFace(face) {
  const index = typeof face === 'number' ? ((face % 4) + 4) % 4 : faces.indexOf(face);
  if (index < 0) return;
  state.face = index;
  const rotator = $('boardRotator');
  if (rotator) rotator.style.transform = `rotateY(${-index * 90}deg)`;
  document.querySelectorAll('[data-face-panel]').forEach((panel) => {
    const shown = panel.dataset.facePanel === faces[index];
    panel.classList.toggle('is-visible', shown);
    panel.setAttribute('aria-hidden', String(!shown));
  });
  document.querySelectorAll('.face-tab').forEach((tab) => {
    const selected = tab.dataset.face === faces[index];
    tab.classList.toggle('is-selected', selected);
    tab.setAttribute('aria-selected', String(selected));
  });
  const caption = $('faceCaption');
  if (caption) caption.textContent = faceCaptions[index];
  Store.patchSettings({ face: index });
}
function setZoom(value) {
  state.zoom = Math.max(0.5, Math.min(2, value));
  const rig = $('boardRig');
  if (rig) rig.style.scale = String(state.zoom);
  const readout = $('zoomReadout');
  if (readout) readout.textContent = `${Math.round(state.zoom * 100)}%`;
}
function render() {
  const item = active();
  const empty = !item;
  const text = (id, value) => { const node = $(id); if (node) node.textContent = value || ''; };
  if (empty) {
    ['activeCaseRef','activeCaseCategory','activeCaseTitle','boardCaseBadge','boardProjectTitle','boardSummary','boardNextDate','detailStatus','detailName','detailDescription','detailClient','detailDate','detailCategory'].forEach((id) => text(id, ''));
    text('progressValue', '0%'); text('detailProgress', '0%'); text('objectiveCount', '0 items'); text('fileCount', '0 files'); text('noteCount', '0');
    $('taskList')?.replaceChildren(el('p', 'empty-board-state', t('generated.emptyTasks')));
    $('overviewObjectives')?.replaceChildren(el('p', 'empty-board-state', t('generated.emptyCases')));
    $('fileList')?.replaceChildren(el('p', 'empty-board-state', t('generated.emptyFiles')));
    $('notesList')?.replaceChildren(el('p', 'empty-board-state', t('generated.emptyNotes')));
    $('recentMatters')?.replaceChildren();
    if ($('recentEmpty')) $('recentEmpty').hidden = false;
    $('mapNodes')?.replaceChildren(); $('mapLines')?.replaceChildren();
    return;
  }
  text('activeCaseRef', `MATTER · ${item.ref || ''}`);
  text('activeCaseCategory', item.category || 'Legal aid');
  text('activeCaseTitle', item.title || 'Untitled matter');
  text('activeCaseStatus', item.status || 'Active');
  text('activeCaseDeadline', item.nextDate && item.nextDate !== 'Not set' ? `Next date · ${item.nextDate}` : 'Next date · Not set');
  text('boardCaseBadge', item.ref || ''); text('boardProjectTitle', item.title || 'Untitled matter');
  text('boardSummary', item.summary || 'Add a short summary to keep the matter organized.');
  text('boardNextDate', item.nextDate || 'Not set'); text('detailStatus', item.status || 'Active');
  text('detailName', item.title || 'Untitled matter'); text('detailDescription', item.summary || 'No summary added.');
  text('detailClient', item.client || 'Not assigned'); text('detailDate', item.nextDate || 'Not set');
  text('detailCategory', item.category || 'Legal aid');
  const progress = Store.caseProgress(item);
  text('progressValue', `${progress}%`); text('detailProgress', `${progress}%`);
  if ($('progressBar')) $('progressBar').style.width = `${progress}%`;
  if ($('detailProgressBar')) $('detailProgressBar').style.width = `${progress}%`;
  text('objectiveCount', `${item.tasks.length} items`); text('fileCount', `${item.files.length} files`); text('noteCount', String(item.notes.length));
  renderObjectives(item); renderTasks(item); renderFiles(item); renderNotes(item); renderMap(item); renderRecent();
}
function renderObjectives(item) {
  const host = $('overviewObjectives'); if (!host) return;
  host.replaceChildren();
  if (!item.tasks.length) { host.append(el('p', 'empty-board-state', t('generated.emptyTasks'))); return; }
  item.tasks.slice(0, 4).forEach((task, index) => {
    const row = el('div', `objective-row${task.done ? ' is-done' : ''}`);
    row.append(el('span', 'objective-index', String(index + 1)), el('span', 'objective-title', task.title || 'Objective'));
    host.append(row);
  });
}
function renderTasks(item) {
  const host = $('taskList'); if (!host) return;
  host.replaceChildren();
  if (!item.tasks.length) { host.append(el('p', 'empty-board-state', t('generated.emptyTasks'))); return; }
  item.tasks.forEach((task, index) => {
    const card = el('article', `task-entry${task.done ? ' is-done' : ''}`);
    const number = el('span', 'task-number', String(index + 1));
    const copy = el('span', 'task-copy');
    copy.append(el('strong', '', task.title || 'Objective'), el('small', '', task.detail || task.due || ''));
    const meta = el('span', 'task-meta');
    const priority = el('span', `priority-chip${task.priority === 'urgent' ? ' is-urgent' : task.priority === 'high' ? ' is-high' : ''}`, task.priority || 'normal');
    const status = el('span', `task-status${task.done ? ' is-done' : ''}`, task.done ? 'Done' : 'Open');
    meta.append(priority, status); copy.append(meta); card.append(number, copy);
    card.tabIndex = 0; card.setAttribute('role', 'button'); card.setAttribute('aria-label', `${task.title || 'Objective'} — ${t('generated.editObjective')}`);
    card.addEventListener('click', () => openModal('edit-task', task));
    card.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openModal('edit-task', task); } });
    const done = el('button', 'task-toggle', task.done ? '✓' : '○');
    done.type = 'button'; done.setAttribute('aria-label', task.done ? t('generated.taskUndone') : t('generated.taskDone'));
    done.addEventListener('click', (event) => { event.stopPropagation(); Store.toggleTask(task.id); });
    card.prepend(done);
    host.append(card);
  });
}
function renderFiles(item) {
  const host = $('fileList'); if (!host) return;
  host.replaceChildren();
  if (!item.files.length) { host.append(el('p', 'empty-board-state', t('generated.emptyFiles'))); return; }
  item.files.forEach((file) => {
    const row = el('div', 'file-entry');
    row.append(el('span', 'file-type-badge', Store.fileKind(file.name).slice(0, 5)));
    const copy = el('span', 'file-entry-copy');
    copy.append(el('strong', '', file.name || 'File'), el('small', '', `${Store.formatSize(file.size)} · ${Store.formatDate(file.uploadedAt)}`));
    const download = el('button', 'file-action', '↓'); download.type = 'button'; download.setAttribute('aria-label', t('generated.fileDownload'));
    download.addEventListener('click', () => downloadFile(file));
    const remove = el('button', 'file-action', '×'); remove.type = 'button'; remove.setAttribute('aria-label', t('generated.fileDelete'));
    remove.addEventListener('click', () => { Store.deleteFile(file.id); state.fileContents.delete(file.id); saveSmallFiles(); });
    row.append(copy, download, remove); host.append(row);
  });
}
function renderNotes(item) {
  const host = $('notesList'); if (!host) return;
  host.replaceChildren();
  if (!item.notes.length) { host.append(el('p', 'empty-board-state', t('generated.emptyNotes'))); return; }
  item.notes.slice(0, 6).forEach((note) => {
    const card = el('article', 'note-card');
    const header = el('div', 'note-heading'); header.append(el('strong', '', note.title || 'Matter note'));
    const remove = el('button', 'note-delete', '×'); remove.type = 'button'; remove.setAttribute('aria-label', t('generated.noteDelete'));
    remove.addEventListener('click', () => Store.deleteNote(note.id)); header.append(remove);
    card.append(header, el('p', '', note.text || ''), el('time', '', Store.formatDate(note.at)));
    host.append(card);
  });
}
function renderRecent() {
  const host = $('recentMatters'); if (!host) return;
  host.replaceChildren();
  cases().slice(0, 5).forEach((item) => {
    const button = el('button', 'recent-matter', item.title || 'Untitled matter');
    button.type = 'button'; button.addEventListener('click', () => { Store.setActiveCase(item.id); setFace('overview'); closeSidebar(); });
    host.append(button);
  });
  if ($('recentEmpty')) $('recentEmpty').hidden = cases().length > 0;
}
function renderMap(item) {
  const nodesHost = $('mapNodes'); const svg = $('mapLines'); if (!nodesHost || !svg) return;
  nodesHost.replaceChildren(); svg.replaceChildren();
  const items = (item.nodes || []).filter((node) => node && node.id);
  if (!items.length) return;
  const center = items.find((node) => node.kind === 'matter') || items[0];
  items.forEach((node) => {
    const x = Number.isFinite(node.x) ? node.x : 50, y = Number.isFinite(node.y) ? node.y : 50;
    if (node.id !== center.id) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String((center.x || 50) * 6)); line.setAttribute('y1', String((center.y || 50) * 3.6));
      line.setAttribute('x2', String(x * 6)); line.setAttribute('y2', String(y * 3.6)); line.setAttribute('class', 'map-edge'); svg.append(line);
    }
    const button = el('button', 'map-node', node.label || 'Item'); button.type = 'button';
    button.dataset.kind = node.kind || 'task'; button.style.left = `${x}%`; button.style.top = `${y}%`;
    button.addEventListener('click', () => { const task = item.tasks.find((entry) => entry.id === node.id); if (task) openModal('edit-task', task); else openContext(); });
    button.addEventListener('pointerdown', (event) => { event.stopPropagation(); state.mapDrag = { id: node.id, pointerId: event.pointerId }; button.setPointerCapture(event.pointerId); });
    button.addEventListener('pointermove', (event) => {
      if (state.mapDrag?.id !== node.id) return;
      const rect = $('mapCanvas').getBoundingClientRect();
      button.style.left = `${Math.max(6, Math.min(94, ((event.clientX - rect.left) / rect.width) * 100))}%`;
      button.style.top = `${Math.max(6, Math.min(94, ((event.clientY - rect.top) / rect.height) * 100))}%`;
    });
    button.addEventListener('pointerup', (event) => {
      if (state.mapDrag?.id !== node.id) return;
      const rect = $('mapCanvas').getBoundingClientRect();
      Store.moveNode(node.id, ((event.clientX - rect.left) / rect.width) * 100, ((event.clientY - rect.top) / rect.height) * 100);
      state.mapDrag = null;
    });
    nodesHost.append(button);
  });
}
function openContext(tab = 'case') {
  $('insightPanel')?.classList.add('is-open'); $('contextScrim')?.removeAttribute('hidden');
  $('contentLayout')?.classList.remove('context-hidden');
  document.querySelectorAll('[data-panel-tab]').forEach((button) => {
    const selected = button.dataset.panelTab === tab; button.classList.toggle('is-selected', selected); button.setAttribute('aria-selected', String(selected));
  });
  if ($('casePanel')) $('casePanel').hidden = tab !== 'case';
  if ($('assistantPanel')) $('assistantPanel').hidden = tab !== 'assistant';
}
function closeContext() {
  $('insightPanel')?.classList.remove('is-open'); $('contextScrim')?.setAttribute('hidden', '');
  $('contentLayout')?.classList.add('context-hidden');
}
function openSidebar() { $('sidebar')?.classList.add('is-open'); $('sidebarScrim')?.removeAttribute('hidden'); $('menuToggle')?.setAttribute('aria-expanded','true'); }
function closeSidebar() { $('sidebar')?.classList.remove('is-open'); $('sidebarScrim')?.setAttribute('hidden',''); $('menuToggle')?.setAttribute('aria-expanded','false'); }
function setTheme(theme) {
  const shell = $('appShell'); if (!shell) return;
  const valid = ['light','dark','blueprint','custom'].includes(theme) ? theme : 'light';
  shell.dataset.theme = valid;
  document.querySelectorAll('[data-theme-choice]').forEach((button) => button.classList.toggle('is-chosen', button.dataset.themeChoice === valid));
  $('customColors').hidden = valid !== 'custom';
  if (valid === 'custom') applyCustomColors();
  Store.patchSettings({ theme: valid });
  if ($('themeToggleLabel')) $('themeToggleLabel').textContent = valid === 'dark' ? 'Dark' : 'Light';
}
function applyCustomColors() {
  const shell = $('appShell'); if (!shell) return;
  shell.style.setProperty('--board-surface', $('surfaceColor')?.value || '#ffffff');
  shell.style.setProperty('--frame', $('frameColor')?.value || '#c8cdd1');
  shell.style.setProperty('--board-text', $('textColor')?.value || '#252a30');
  shell.style.setProperty('--board-grid', `${$('lineColor')?.value || '#2878d0'}22`);
}
function openModal(mode, item = null) {
  state.modal = { mode, item };
  const modal = $('modalOverlay'); modal.hidden = false;
  const title = $('modalTitle'), hint = $('modalHint'), nameGroup = $('modalNameGroup'), descGroup = $('modalDescriptionGroup'), bodyGroup = $('modalBodyGroup'), priorityGroup = $('priorityGroup'), info = $('infoOnly');
  [nameGroup,descGroup,bodyGroup,priorityGroup].forEach((group) => group.hidden = false);
  info.hidden = true; info.replaceChildren(); $('modalError').hidden = true;
  $('modalName').value = ''; $('modalDescription').value = ''; $('modalBody').value = '';
  const labels = { 'new-case':['modal.createCase','modal.createCaseHint'], 'edit-case':['modal.editCase','modal.editCaseHint'], 'add-task':['modal.addObjective','modal.addObjectiveHint'], 'edit-task':['modal.editObjective','modal.editObjectiveHint'], note:['modal.addNote','modal.addNoteHint'] };
  const keys = labels[mode] || labels['new-case'];
  title.textContent = t(keys[0]); hint.textContent = t(keys[1]);
  $('modalNameLabel').textContent = mode.includes('task') ? t('modal.objectiveName') : t('modal.caseName');
  $('modalDescriptionLabel').textContent = mode.includes('task') ? t('modal.objectiveDetail') : t('modal.caseSummary');
  $('modalBodyLabel').textContent = t('modal.noteBody');
  bodyGroup.hidden = mode !== 'note'; priorityGroup.hidden = !mode.includes('task');
  $('modalSubmit').textContent = t(mode === 'note' ? 'modal.addNote' : mode === 'add-task' ? 'modal.addObjective' : mode === 'edit-task' ? 'common.save' : 'common.save');
  if (mode === 'note') { nameGroup.hidden = true; descGroup.hidden = true; }
  if (mode === 'edit-case' && item) {
    $('modalName').value = item.title || ''; $('modalDescription').value = item.summary || '';
    info.hidden = false; const remove = el('button','is-danger',t('generated.deleteMatter')); remove.type = 'button';
    remove.addEventListener('click', () => { if (window.confirm(t('generated.confirmDeleteMatter'))) { Store.deleteCase(item.id); closeModal(); } });
    info.append(el('p','',t('generated.deleteMatterHint')), remove);
  }
  if (mode === 'edit-task' && item) {
    $('modalName').value = item.title || ''; $('modalDescription').value = item.detail || '';
    $('modalPriority').value = item.priority || 'normal'; $('modalBodyGroup').hidden = true;
  }
  if (mode === 'add-task') $('modalPriority').value = 'normal';
  modal.querySelector('#modalName')?.focus();
}
function closeModal() { $('modalOverlay').hidden = true; state.modal = null; }
function submitModal(event) {
  event.preventDefault(); const mode = state.modal?.mode; const item = state.modal?.item;
  const name = $('modalName').value.trim(), description = $('modalDescription').value.trim();
  if (mode === 'new-case') Store.createCase({ title: name, description });
  else if (mode === 'edit-case') Store.updateCase({ title: name, summary: description });
  else if (mode === 'add-task') Store.addTask({ title: name, detail: description, priority: $('modalPriority').value });
  else if (mode === 'edit-task' && item) Store.updateTask(item.id, { title: name, detail: description, priority: $('modalPriority').value });
  else if (mode === 'note') Store.addNote($('modalBody').value.trim());
  closeModal();
}
function addChatMessage(text, user = false) {
  const host = $('chatMessages'); if (!host) return;
  $('chatEmpty')?.remove();
  const bubble = el('div', `chat-message${user ? ' is-user' : ''}`);
  bubble.append(el('small','',user ? t('generated.you') : t('assistant.name')), document.createTextNode(text));
  host.append(bubble); host.scrollTop = host.scrollHeight;
}
async function sendChat(event) {
  event.preventDefault(); const input = $('chatInput'); const question = input?.value.trim();
  if (!question) return;
  addChatMessage(question, true); input.value = '';
  const status = $('chatStatus'); if (status) status.textContent = t('generated.chatWait');
  state.chat.push({ role: 'user', content: question }); state.chat = state.chat.slice(-8);
  try {
    const result = await window.miniappsAI.callModel({ modelId: MODEL_ID, messages: [
      { role: 'system', content: 'You are a careful legal-aid information assistant. Give general legal information, explain concepts plainly, ask which jurisdiction applies when needed, and never present yourself as a lawyer or give definitive case-specific advice. Encourage contacting a qualified legal aid advocate for deadlines or legal strategy. Do not request names, addresses, or confidential client details.' },
      ...state.chat,
    ], timeoutMs: 45000 });
    const answer = window.miniappsAI.extractText(result).trim() || t('generated.emptyAnswer');
    state.chat.push({ role: 'assistant', content: answer }); state.chat = state.chat.slice(-8);
    addChatMessage(answer, false); if (status) status.textContent = '';
  } catch (error) {
    if (status) status.textContent = t('generated.chatError');
    toast('generated.chatError','error');
  }
}
function toggleOverviewAssistant(open) {
  const panel = $('overviewAssistantPanel');
  const button = $('overviewAssistantToggle');
  if (!panel || !button) return;
  const wasExpanded = !panel.hidden;
  const expanded = typeof open === 'boolean' ? open : panel.hidden;
  panel.hidden = !expanded;
  button.setAttribute('aria-expanded', String(expanded));
  if (expanded) $('overviewAssistantInput')?.focus();
  else if (wasExpanded) button.focus();
}
function appendOverviewBubble(text, user = false) {
  const host = $('overviewAssistantMessages');
  if (!host) return;
  $('overviewAssistantEmpty')?.remove();
  const bubble = el('div', `overview-assistant-bubble${user ? ' is-user' : ''}`, text);
  host.append(bubble);
  host.scrollTop = host.scrollHeight;
  return bubble;
}
function addOverviewAnswerOptions(bubble, answer) {
  if (!bubble) return;
  const options = el('div', 'overview-assistant-options');
  const option = (key, action) => {
    const button = el('button', '', t(key));
    button.type = 'button';
    button.addEventListener('click', action);
    options.append(button);
  };
  option('overviewAssistant.copy', async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(answer);
      $('overviewAssistantStatus').textContent = t('overviewAssistant.copied');
    } catch (error) {
      $('overviewAssistantStatus').textContent = t('overviewAssistant.copyFailed');
    }
  });
  option('overviewAssistant.followup', () => sendOverviewQuestion(t('overviewAssistant.followupPrompt')));
  option('overviewAssistant.advocateQuestions', () => sendOverviewQuestion(t('overviewAssistant.advocatePrompt')));
  option('overviewAssistant.continue', () => { toggleOverviewAssistant(false); openContext('assistant'); });
  bubble.append(options);
  $('overviewAssistantMessages').scrollTop = $('overviewAssistantMessages').scrollHeight;
}
async function sendOverviewQuestion(rawQuestion) {
  const input = $('overviewAssistantInput');
  const status = $('overviewAssistantStatus');
  const send = $('overviewAssistantSend');
  const question = String(rawQuestion ?? input?.value ?? '').trim();
  if (!question || state.overviewBusy) return;
  state.overviewBusy = true;
  if (input) input.value = '';
  appendOverviewBubble(question, true);
  state.overviewChat.push({ role: 'user', content: question });
  state.overviewChat = state.overviewChat.slice(-8);
  if (status) status.textContent = t('overviewAssistant.thinking');
  if (send) send.disabled = true;
  try {
    if (!window.miniappsAI?.callModel) throw new Error('assistant unavailable');
    const result = await window.miniappsAI.callModel({
      modelId: MODEL_ID,
      messages: [
        { role: 'system', content: 'You are a careful legal-aid information assistant. Give general legal information, explain concepts plainly, ask which jurisdiction applies when needed, and never present yourself as a lawyer or give definitive case-specific advice. Encourage contacting a qualified legal aid advocate for deadlines or legal strategy. Do not request names, addresses, or confidential client details. Do not assume that the user provided case facts; this quick prompt is not given matter data.' },
        ...state.overviewChat,
      ],
      timeoutMs: 45000,
    });
    const answer = window.miniappsAI.extractText(result).trim() || t('generated.emptyAnswer');
    state.overviewChat.push({ role: 'assistant', content: answer });
    state.overviewChat = state.overviewChat.slice(-8);
    const bubble = appendOverviewBubble(answer);
    addOverviewAnswerOptions(bubble, answer);
    if (status) status.textContent = '';
  } catch (error) {
    state.overviewChat.pop();
    if (status) status.textContent = t('overviewAssistant.error');
  } finally {
    state.overviewBusy = false;
    if (send) send.disabled = false;
    if (input && $('overviewAssistantPanel') && !$('overviewAssistantPanel').hidden) input.focus();
  }
}
function runVoiceCommand(raw) {
  const command = raw.toLowerCase();
  if (command.includes('mapping') || command.includes('map')) setFace('mapping');
  else if (command.includes('document') || command.includes('file')) setFace('documents');
  else if (command.includes('point') || command.includes('task') || command.includes('objective')) setFace('points');
  else if (command.includes('overview') || command.includes('front') || command.includes('home')) setFace('overview');
  else if (command.includes('zoom in')) setZoom(state.zoom + 0.1);
  else if (command.includes('zoom out')) setZoom(state.zoom - 0.1);
  else if (command.includes('zoom') && command.includes('reset')) setZoom(1);
  else if (command.includes('blueprint')) setTheme('blueprint');
  else if (command.includes('dark')) setTheme('dark');
  else if (command.includes('light')) setTheme('light');
  else if (command.includes('create') && (command.includes('task') || command.includes('objective'))) openModal('add-task');
  else if (command.includes('new case') || command.includes('new project')) openModal('new-case');
  else if (command.includes('rotate left')) setFace(state.face - 1);
  else if (command.includes('rotate right') || command.includes('rotate 90')) setFace(state.face + 1);
  else { openContext('assistant'); $('chatInput').value = raw; $('chatInput').focus(); }
}
function toggleVoiceDrawer(open = true) {
  const drawer = $('voiceDrawer'), scrim = $('voiceScrim');
  drawer.hidden = !open; drawer.setAttribute('aria-hidden', String(!open));
  scrim.hidden = !open;
  if (open) voice.loadVoices(); else voice.stop();
}
let voice;
function saveSmallFiles() {
  try {
    const entries = [...state.fileContents.entries()];
    const raw = JSON.stringify(entries);
    if (raw.length < 700000) window.miniappsAI?.storage?.setItem('caseboard.files.v1', raw, { sync: false }).catch(() => {});
  } catch (error) { /* file metadata remains available; cached payload is optional */ }
}
async function restoreSmallFiles() {
  try {
    const raw = await window.miniappsAI?.storage?.getItem('caseboard.files.v1');
    if (!raw) return;
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return;
    entries.forEach(([id, dataUrl]) => { if (typeof id === 'string' && typeof dataUrl === 'string' && dataUrl.length < 500000) state.fileContents.set(id, dataUrl); });
  } catch (error) { state.fileContents.clear(); }
}
function fileDataUrl(file) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = () => reject(new Error('read failed')); reader.readAsDataURL(file); }); }
async function handleFiles(fileList) {
  const item = active(); if (!item) { toast('generated.emptyCases'); return; }
  for (const file of Array.from(fileList || [])) {
    const ext = Store.fileKind(file.name);
    if (file.size > 50 * 1024 * 1024) { toast('generated.fileTooLarge','error'); continue; }
    if (!allowedExtensions.has(ext)) { toast('generated.uploadInvalid','error'); continue; }
    if (item.files.some((saved) => saved.name === file.name && saved.size === file.size)) { toast('generated.duplicateFile'); continue; }
    if (ext === 'zip' && window.JSZip) {
      try {
        const archive = await window.JSZip.loadAsync(file);
        const saved = Store.addFile({ name: file.name, size: file.size, kind: 'zip', archive: true });
        if (saved) state.fileContents.set(saved.id, file);
        let extracted = 0;
        for (const [path, entry] of Object.entries(archive.files)) {
          if (entry.dir || extracted >= 80 || path.startsWith('__MACOSX/')) continue;
          const blob = await entry.async('blob');
          if (blob.size > 50 * 1024 * 1024) continue;
          const child = Store.addFile({ name: path, size: blob.size, kind: Store.fileKind(path), extractedFrom: file.name });
          if (child) state.fileContents.set(child.id, new File([blob], path));
          extracted += 1;
        }
        toast('generated.archiveExtracted','success');
      } catch (error) { toast('generated.archiveInvalid','error'); }
      continue;
    }
    const entry = Store.addFile({ name: file.name, size: file.size, kind: ext });
    if (!entry) continue;
    state.fileContents.set(entry.id, file);
    const used = [...state.fileContents.values()].reduce((sum, value) => sum + (value.size || 0), 0);
    if (file.size <= 350000 && used <= 550000) {
      try { state.fileContents.set(entry.id, await fileDataUrl(file)); } catch (error) { /* current session File remains usable */ }
    }
  }
  saveSmallFiles(); toast('generated.fileSaved','success');
}
function downloadFile(file) {
  const value = state.fileContents.get(file.id);
  if (!value) { toast('generated.downloadUnavailable','error'); return; }
  try {
    const url = typeof value === 'string' ? value : URL.createObjectURL(value);
    const link = el('a'); link.href = url; link.download = file.name || 'download'; link.rel = 'noopener';
    document.body.append(link); link.click(); link.remove();
    if (!String(value).startsWith('data:')) setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { toast('generated.downloadUnavailable','error'); }
}
async function exportProject() {
  if (!window.JSZip) { toast('generated.zipUnavailable','error'); return; }
  const zip = new window.JSZip();
  const item = active();
  zip.file('caseboard-export.json', JSON.stringify({ exportedAt: new Date().toISOString(), matter: item, workspace: Store.getState() }, null, 2));
  for (const file of item?.files || []) {
    const contents = state.fileContents.get(file.id);
    if (!contents) continue;
    if (typeof contents === 'string') {
      const response = await fetch(contents); zip.file(file.name, await response.blob());
    } else zip.file(file.name, contents);
  }
  try {
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob); const link = el('a'); link.href = url; link.download = `${(item?.ref || 'caseboard').replace(/[^a-z0-9_-]/gi,'-')}.zip`;
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) { toast('generated.exportFailed','error'); }
}
function renderSearch(query) {
  const results = $('searchResults'); if (!results) return;
  results.replaceChildren(); const q = query.trim().toLowerCase();
  if (!q) { results.hidden = true; return; }
  const found = [];
  cases().forEach((item) => {
    if (`${item.title} ${item.ref} ${item.summary}`.toLowerCase().includes(q)) found.push({ item, face: 'overview', label: item.title });
    item.tasks.forEach((task) => { if (`${task.title} ${task.detail}`.toLowerCase().includes(q)) found.push({ item, face: 'points', label: task.title }); });
    item.files.forEach((file) => { if ((file.name || '').toLowerCase().includes(q)) found.push({ item, face: 'documents', label: file.name }); });
  });
  if (!found.length) results.append(el('div','search-empty',t('generated.noResults')));
  found.slice(0, 8).forEach((match) => {
    const button = el('button','search-result',match.label || 'Matter'); button.type = 'button';
    button.addEventListener('click', () => { Store.setActiveCase(match.item.id); setFace(match.face); results.hidden = true; $('globalSearch').value = ''; });
    results.append(button);
  });
  results.hidden = false;
}
function setRepoStatus(text, kind = '') { const node = $('repoStatus'); if (!node) return; node.textContent = text; node.className = `repo-status${kind ? ` is-${kind}` : ''}`; }
function openAccount() { $('accountOverlay').hidden = false; $('githubToken')?.focus(); }
function closeAccount() { $('accountOverlay').hidden = true; }
function syncAccount() {
  const connected = !!state.github && !!state.profile;
  $('accountProfile').hidden = !connected; $('repoActions').hidden = !connected; $('githubConnectForm').hidden = connected;
  if (connected) {
    $('accountName').textContent = state.profile.login || state.profile.name || 'GitHub user';
    $('accountAvatar').textContent = (state.profile.login || 'GH').slice(0,2).toUpperCase();
    $('repoTarget').textContent = state.github.fullName;
  }
}
async function connectGitHub(event) {
  event.preventDefault(); const token = $('githubToken').value.trim();
  const owner = $('githubOwner').value.trim(); const repo = $('githubRepo').value.trim();
  $('githubError').hidden = true; $('githubConnectButton').disabled = true;
  const client = new GitHubClient(token, owner, repo);
  try {
    const result = await client.connect(); state.github = client; state.profile = result.profile;
    syncAccount(); setRepoStatus(t('generated.githubConnected'),'success');
  } catch (error) {
    $('githubError').textContent = error.message || t('generated.githubConnectFailed'); $('githubError').hidden = false;
  } finally { $('githubConnectButton').disabled = false; }
}
async function pushRepo() {
  if (!state.github) return;
  const button = $('pushRepoButton'); button.disabled = true; setRepoStatus(t('generated.pushing'));
  try {
    const result = await state.github.pushApp(); setRepoStatus(t('generated.commitDone',{count:result.count,branch:result.branch}), 'success');
    const link = $('publishedLink'); link.href = result.url; link.textContent = t('generated.viewCommit'); link.hidden = false;
  } catch (error) { setRepoStatus(error.message || t('generated.pushFailed'),'error'); }
  finally { button.disabled = false; }
}
async function publishRepo() {
  if (!state.github) return;
  const button = $('publishPagesButton'); button.disabled = true; setRepoStatus(t('generated.publishing'));
  try {
    const result = await state.github.publishPages();
    const link = $('publishedLink'); link.href = result.url; link.textContent = t('generated.openPublished',{url:result.url}); link.hidden = false;
    setRepoStatus(t('generated.pagesReady',{status:result.status,branch:result.branch}),'success');
  } catch (error) { setRepoStatus(error.message || t('generated.publishFailed'),'error'); }
  finally { button.disabled = false; }
}
function initPwa() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && window.top === window) {
    navigator.serviceWorker.register(new URL('service-worker.js', document.baseURI)).catch(() => {});
  }
  const alreadyInstalled = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!alreadyInstalled && location.protocol.startsWith('http') && window.top === window) $('installApp').hidden = false;
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); state.pendingInstall = event; $('installApp').hidden = false; });
  window.addEventListener('appinstalled', () => { $('installApp').hidden = true; state.pendingInstall = null; });
  $('installApp')?.addEventListener('click', async () => {
    if (!state.pendingInstall) { toast('generated.installHelp'); return; }
    try { await state.pendingInstall.prompt(); await state.pendingInstall.userChoice; state.pendingInstall = null; $('installApp').hidden = true; }
    catch (error) { toast('generated.installUnavailable'); }
  });
}
function bind() {
  $('menuToggle')?.addEventListener('click', () => $('sidebar')?.classList.contains('is-open') ? closeSidebar() : openSidebar());
  $('sidebarScrim')?.addEventListener('click', closeSidebar); $('collapseSidebar')?.addEventListener('click', () => $('contentLayout')?.classList.toggle('sidebar-collapsed'));
  $('contextToggle')?.addEventListener('click', () => $('insightPanel')?.classList.contains('is-open') ? closeContext() : openContext());
  $('contextClose')?.addEventListener('click', closeContext); $('contextScrim')?.addEventListener('click', closeContext);
  $('accountOpen')?.addEventListener('click', openAccount); $('accountClose')?.addEventListener('click', closeAccount);
  $('accountOverlay')?.addEventListener('click', (event) => { if (event.target === $('accountOverlay')) closeAccount(); });
  $('githubConnectForm')?.addEventListener('submit', connectGitHub); $('accountSignOut')?.addEventListener('click', () => { state.github = null; state.profile = null; $('githubToken').value = ''; $('publishedLink').hidden = true; syncAccount(); setRepoStatus(t('generated.signedOut')); });
  $('pushRepoButton')?.addEventListener('click', pushRepo); $('publishPagesButton')?.addEventListener('click', publishRepo);
  $('createCaseButton')?.addEventListener('click', () => openModal('new-case'));
  $('editCaseButton')?.addEventListener('click', () => active() && openModal('edit-case', active()));
  $('editCasePanelButton')?.addEventListener('click', () => active() && openModal('edit-case', active()));
  $('addTaskButton')?.addEventListener('click', () => openModal('add-task')); $('addNoteButton')?.addEventListener('click', () => openModal('note'));
  $('modalForm')?.addEventListener('submit', submitModal); $('modalClose')?.addEventListener('click', closeModal); $('modalCancel')?.addEventListener('click', closeModal);
  $('modalOverlay')?.addEventListener('click', (event) => { if (event.target === $('modalOverlay')) closeModal(); });
  document.querySelectorAll('[data-face]').forEach((button) => button.addEventListener('click', () => { setFace(button.dataset.face); closeSidebar(); }));
  document.querySelectorAll('[data-panel-tab]').forEach((button) => button.addEventListener('click', () => openContext(button.dataset.panelTab)));
  document.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => {
    const action = button.dataset.action; closeSidebar();
    if (action === 'new-case') openModal('new-case');
    else if (action === 'archive') { setFace('documents'); openContext('case'); }
    else if (action === 'assistant') openContext('assistant');
    else if (action === 'voice') toggleVoiceDrawer(true);
    else if (action === 'github') openAccount();
    else if (action === 'matters') { $('globalSearch').focus(); $('globalSearch').value = ''; renderSearch(' '); }
    else if (action === 'help') { openContext('case'); toast('generated.help'); }
  }));
  $('voiceOpen')?.addEventListener('click', () => toggleVoiceDrawer(true)); $('voiceClose')?.addEventListener('click', () => toggleVoiceDrawer(false)); $('voiceScrim')?.addEventListener('click', () => toggleVoiceDrawer(false));
  $('assistantForm')?.addEventListener('submit', sendChat);
  $('overviewAssistantToggle')?.addEventListener('click', () => toggleOverviewAssistant());
  $('overviewAssistantClose')?.addEventListener('click', () => toggleOverviewAssistant(false));
  $('overviewAssistantForm')?.addEventListener('submit', (event) => { event.preventDefault(); sendOverviewQuestion(); });
  $('overviewAssistantInput')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); sendOverviewQuestion(); }
  });
  document.querySelectorAll('[data-overview-prompt]').forEach((button) => button.addEventListener('click', () => sendOverviewQuestion(t(button.dataset.overviewPrompt))));
  $('globalSearch')?.addEventListener('input', (event) => renderSearch(event.target.value));
  $('globalSearch')?.addEventListener('keydown', (event) => { if (event.key === 'Escape') $('searchResults').hidden = true; });
  $('menuSearch')?.addEventListener('input', (event) => {
    const query = event.target.value.toLowerCase();
    document.querySelectorAll('.primary-nav .nav-item').forEach((entry) => { entry.hidden = !entry.textContent.toLowerCase().includes(query); });
  });
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('globalSearch')?.focus(); }
    if (event.key === 'Escape') { closeModal(); closeAccount(); closeSidebar(); toggleVoiceDrawer(false); toggleOverviewAssistant(false); }
  });
  $('rotateLeft')?.addEventListener('click', () => setFace(state.face - 1)); $('rotateRight')?.addEventListener('click', () => setFace(state.face + 1));
  $('rotateStep')?.addEventListener('click', () => setFace(state.face + 1)); $('boardHome')?.addEventListener('click', () => setFace('overview'));
  $('rotationToggle')?.addEventListener('click', () => {
    const button = $('rotationToggle'); const running = !!state.rotationTimer;
    if (running) { clearInterval(state.rotationTimer); state.rotationTimer = null; }
    else state.rotationTimer = setInterval(() => setFace(state.face + 1), 2600);
    button.setAttribute('aria-pressed', String(!running)); button.classList.toggle('is-on', !running);
  });
  $('zoomIn')?.addEventListener('click', () => setZoom(state.zoom + 0.1)); $('zoomOut')?.addEventListener('click', () => setZoom(state.zoom - 0.1)); $('fitBoard')?.addEventListener('click', () => setZoom(1));
  $('gridToggle')?.addEventListener('click', (event) => { const on = $('boardStage').classList.toggle('show-grid'); event.currentTarget.setAttribute('aria-pressed', String(on)); event.currentTarget.classList.toggle('is-on', on); Store.patchSettings({ grid: on }); });
  $('panToggle')?.addEventListener('click', (event) => { state.panning = !state.panning; event.currentTarget.setAttribute('aria-pressed', String(state.panning)); event.currentTarget.classList.toggle('is-on', state.panning); });
  $('fullscreenToggle')?.addEventListener('click', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('boardStage').requestFullscreen(); } catch (error) { toast('generated.fullscreenUnavailable'); } });
  $('paletteToggle')?.addEventListener('click', () => { const panel = $('themePopover'); panel.hidden = !panel.hidden; $('paletteToggle').setAttribute('aria-expanded', String(!panel.hidden)); });
  $('themePopoverClose')?.addEventListener('click', () => { $('themePopover').hidden = true; $('paletteToggle').setAttribute('aria-expanded','false'); });
  document.querySelectorAll('[data-theme-choice]').forEach((button) => button.addEventListener('click', () => setTheme(button.dataset.themeChoice)));
  ['surfaceColor','frameColor','textColor','lineColor'].forEach((id) => $(id)?.addEventListener('input', applyCustomColors));
  $('resetTheme')?.addEventListener('click', () => { $('surfaceColor').value='#ffffff'; $('frameColor').value='#c8cdd1'; $('textColor').value='#252a30'; $('lineColor').value='#2878d0'; $('appShell').style.cssText=''; setTheme('light'); });
  $('themeToggle')?.addEventListener('click', () => setTheme($('appShell').dataset.theme === 'dark' ? 'light' : 'dark'));
  $('browseFilesButton')?.addEventListener('click', () => $('fileInput').click()); $('fileInput')?.addEventListener('change', (event) => { handleFiles(event.target.files); event.target.value = ''; });
  const drop = $('dropZone');
  drop?.addEventListener('click', (event) => { if (event.target !== $('browseFilesButton')) $('fileInput').click(); });
  drop?.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('is-dragover'); });
  drop?.addEventListener('dragleave', () => drop.classList.remove('is-dragover'));
  drop?.addEventListener('drop', (event) => { event.preventDefault(); drop.classList.remove('is-dragover'); handleFiles(event.dataTransfer.files); });
  $('exportProjectButton')?.addEventListener('click', exportProject);
  $('boardStage')?.addEventListener('wheel', (event) => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); setZoom(state.zoom + (event.deltaY < 0 ? 0.05 : -0.05)); } }, { passive: false });
  $('boardStage')?.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.map-node') || event.target.closest('button')) return;
    state.dragging = { x: event.clientX, y: event.clientY, moved: false, zoom: state.zoom };
    $('boardRotator')?.classList.add('is-dragging'); $('boardStage').setPointerCapture(event.pointerId);
  });
  $('boardStage')?.addEventListener('pointermove', (event) => {
    if (!state.dragging) return;
    const dx = event.clientX - state.dragging.x, dy = event.clientY - state.dragging.y;
    if (Math.abs(dx) + Math.abs(dy) > 8) state.dragging.moved = true;
    if (state.panning) $('boardRig').style.translate = `${dx}px ${dy}px`;
    else if (state.dragging.moved) $('boardRotator').style.transform = `rotateY(${-state.face * 90 + dx * 0.55}deg) rotateX(${-dy * 0.16}deg)`;
  });
  const finishDrag = (event) => {
    if (!state.dragging) return;
    const dx = event.clientX - state.dragging.x; const moved = state.dragging.moved;
    $('boardRotator')?.classList.remove('is-dragging');
    if (!state.panning && moved) setFace(state.face + (dx < -35 ? 1 : dx > 35 ? -1 : 0));
    else if (!moved) $('boardRotator').style.transform = `rotateY(${-state.face * 90}deg)`;
    state.dragging = null;
  };
  $('boardStage')?.addEventListener('pointerup', finishDrag); $('boardStage')?.addEventListener('pointercancel', finishDrag);
  $('boardStage')?.addEventListener('dblclick', async () => { try { if (!document.fullscreenElement) await $('boardStage').requestFullscreen(); } catch (error) { toast('generated.fullscreenUnavailable'); } });
}

async function init() {
  try {
    await Store.initStore();
    await restoreSmallFiles();
    initWorkspaceAccount();
    Store.subscribe(render);
    bind(); voice = initVoice({ runCommand: runVoiceCommand, getSummary: () => { const item = active(); return item ? `${item.title}. ${item.summary || ''}. ${item.tasks.length} objectives. ${item.files.length} documents.` : t('generated.emptyCases'); } });
    const settings = Store.getSettings();
    setTheme(settings.theme || 'light');
    $('boardStage')?.classList.toggle('show-grid', settings.grid !== false);
    if ($('gridToggle')) { $('gridToggle').classList.toggle('is-on', settings.grid !== false); $('gridToggle').setAttribute('aria-pressed', String(settings.grid !== false)); }
    setFace(settings.face || 0); setZoom(1); render(); initPwa();
  } catch (error) {
    toast('generated.startFailed','error');
  }
}

document.addEventListener('DOMContentLoaded', init);
