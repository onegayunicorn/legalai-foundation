// Workspace state: persisted cases, settings, and small UI helpers.

const KEY = 'caseboard.workspace.v1';

export const t = (key, values) => {
  const tr = window.miniappI18n;
  if (!tr || typeof tr.t !== 'function') return key;
  try {
    return tr.t(key, values);
  } catch (error) {
    return key;
  }
};

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const listeners = new Set();
let state = null;
let loading = null;

const DEFAULT_SETTINGS = {
  theme: 'light',
  face: 0,
  grid: true,
  custom: {
    surface: '#ffffff',
    frame: '#c8cdd1',
    text: '#252a30',
    line: '#2878d0',
  },
};

function seedCase() {
  const matter = uid();
  return {
    id: matter,
    ref: 'LA-2026-014',
    title: 'Riverside Tenants v. Northside Property',
    summary:
      'A household is responding to a notice to vacate. Organize service details, the lease, and the response timeline before the intake meeting.',
    category: 'Housing · Eviction defense',
    client: 'M. Rivera · sample',
    status: 'Active intake',
    nextDate: 'Dec 18, 2026',
    createdAt: new Date().toISOString(),
    tasks: [
      {
        id: uid(),
        title: 'Collect the notice to vacate and proof of service',
        detail: 'Ask for the original envelope, the date it was received, and any witness notes.',
        priority: 'high',
        done: false,
        due: 'Dec 12',
      },
      {
        id: uid(),
        title: 'Confirm the lease term and rent history',
        detail: 'Gather receipts and bank records that show payments for the past twelve months.',
        priority: 'normal',
        done: true,
        due: 'Dec 10',
      },
      {
        id: uid(),
        title: 'Draft a response timeline for the intake meeting',
        detail: 'Order the events so the advocate can review dates quickly.',
        priority: 'urgent',
        done: false,
        due: 'Dec 16',
      },
      {
        id: uid(),
        title: 'Request interpreter support for the intake call',
        detail: 'Confirm the language preference and whether a family member will attend.',
        priority: 'normal',
        done: false,
        due: 'Dec 14',
      },
    ],
    notes: [
      {
        id: uid(),
        text: 'Intake call scheduled for Dec 12 at 10:00. Confirm interpreter before the meeting.',
        at: new Date().toISOString(),
      },
      {
        id: uid(),
        text: 'Tenant reports the notice was taped to the door, not handed over in person.',
        at: new Date().toISOString(),
      },
    ],
    files: [
      {
        id: uid(),
        name: 'Notice-to-vacate-scan.pdf',
        size: 284000,
        kind: 'pdf',
        uploadedAt: new Date().toISOString(),
        sample: true,
      },
      {
        id: uid(),
        name: 'Lease-agreement-2025.pdf',
        size: 512000,
        kind: 'pdf',
        uploadedAt: new Date().toISOString(),
        sample: true,
      },
    ],
    nodes: [
      { id: matter, label: 'Matter', kind: 'matter', x: 50, y: 50 },
      { id: 'n1', label: 'Proof of service', kind: 'task', x: 20, y: 22 },
      { id: 'n2', label: 'Lease terms', kind: 'task', x: 80, y: 20 },
      { id: 'n3', label: 'Response timeline', kind: 'task', x: 20, y: 78 },
      { id: 'n4', label: 'Interpreter', kind: 'task', x: 80, y: 80 },
      { id: 'n5', label: 'Notice scan', kind: 'file', x: 50, y: 12 },
      { id: 'n6', label: 'Lease 2025', kind: 'file', x: 50, y: 90 },
    ],
  };
}

function seedState() {
  const first = seedCase();
  return {
    cases: [first],
    activeId: first.id,
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
  };
}

function normalize(raw) {
  const base = seedState();
  if (!raw || typeof raw !== 'object') return base;
  const cases = Array.isArray(raw.cases) && raw.cases.length ? raw.cases : base.cases;
  const clean = cases.map((item) => ({
    ...item,
    id: item.id || uid(),
    tasks: Array.isArray(item.tasks) ? item.tasks : [],
    notes: Array.isArray(item.notes) ? item.notes : [],
    files: Array.isArray(item.files) ? item.files : [],
    nodes: Array.isArray(item.nodes) ? item.nodes : [],
  }));
  const activeId = clean.some((c) => c.id === raw.activeId) ? raw.activeId : clean[0].id;
  const settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  settings.custom = { ...DEFAULT_SETTINGS.custom, ...((raw.settings && raw.settings.custom) || {}) };
  return { cases: clean, activeId, settings };
}

export async function initStore() {
  if (state) return state;
  if (loading) return loading;
  loading = (async () => {
    let raw = null;
    try {
      const stored = await window.miniappsAI?.storage?.getItem(KEY);
      raw = stored ? JSON.parse(stored) : null;
    } catch (error) {
      raw = null;
    }
    state = normalize(raw);
    return state;
  })();
  return loading;
}

export function getState() {
  return state;
}

export function getSettings() {
  return state ? state.settings : { ...DEFAULT_SETTINGS };
}

export function patchSettings(patch) {
  if (!state) return;
  state.settings = { ...state.settings, ...patch };
  commit();
}

export function getCases() {
  return state ? state.cases : [];
}

export function activeCase() {
  if (!state) return null;
  return state.cases.find((c) => c.id === state.activeId) || state.cases[0] || null;
}

export function setActiveCase(id) {
  if (!state) return;
  if (!state.cases.some((c) => c.id === id)) return;
  state.activeId = id;
  commit();
}

export function caseProgress(item) {
  const tasks = (item && item.tasks) || [];
  if (!tasks.length) return 0;
  const done = tasks.filter((task) => task.done).length;
  return Math.round((done / tasks.length) * 100);
}

export function updateCase(patch) {
  const current = activeCase();
  if (!current) return;
  Object.assign(current, patch);
  commit();
}

export function createCase(data) {
  if (!state) return null;
  const year = new Date().getFullYear();
  const count = state.cases.length + 13;
  const item = {
    id: uid(),
    ref: `LA-${year}-${String(count).padStart(3, '0')}`,
    title: data.title || 'Untitled matter',
    summary: data.description || '',
    category: data.category || 'General intake',
    client: data.client || 'Unassigned · sample',
    status: 'Active intake',
    nextDate: data.nextDate || 'Not set',
    createdAt: new Date().toISOString(),
    tasks: [],
    notes: [],
    files: [],
    nodes: [],
  };
  item.nodes.push({ id: item.id, label: item.title.slice(0, 22) || 'Matter', kind: 'matter', x: 50, y: 50 });
  state.cases.unshift(item);
  state.activeId = item.id;
  commit();
  return item;
}

export function deleteCase(id) {
  if (!state) return;
  state.cases = state.cases.filter((c) => c.id !== id);
  if (!state.cases.length) {
    const fresh = seedCase();
    state.cases = [fresh];
    state.activeId = fresh.id;
  } else if (state.activeId === id) {
    state.activeId = state.cases[0].id;
  }
  commit();
}

export function addTask(task) {
  const current = activeCase();
  if (!current) return;
  const entry = {
    id: uid(),
    title: task.title || 'New objective',
    detail: task.detail || '',
    priority: task.priority || 'normal',
    done: false,
    due: task.due || 'No date',
  };
  current.tasks.push(entry);
  current.nodes.push({
    id: entry.id,
    label: entry.title.slice(0, 20),
    kind: 'task',
    x: 16 + Math.random() * 68,
    y: 16 + Math.random() * 68,
  });
  commit();
  return entry;
}

export function updateTask(id, patch) {
  const current = activeCase();
  if (!current) return;
  const task = current.tasks.find((item) => item.id === id);
  if (!task) return;
  Object.assign(task, patch);
  const node = current.nodes.find((n) => n.id === id);
  if (node && patch.title) node.label = patch.title.slice(0, 20);
  commit();
}

export function toggleTask(id) {
  const current = activeCase();
  if (!current) return;
  const task = current.tasks.find((item) => item.id === id);
  if (!task) return;
  task.done = !task.done;
  commit();
}

export function deleteTask(id) {
  const current = activeCase();
  if (!current) return;
  current.tasks = current.tasks.filter((item) => item.id !== id);
  current.nodes = current.nodes.filter((node) => node.id !== id);
  commit();
}

export function addNote(text) {
  const current = activeCase();
  if (!current || !text) return;
  current.notes.unshift({ id: uid(), text, at: new Date().toISOString() });
  commit();
}

export function deleteNote(id) {
  const current = activeCase();
  if (!current) return;
  current.notes = current.notes.filter((item) => item.id !== id);
  commit();
}

export function addFile(entry) {
  const current = activeCase();
  if (!current) return null;
  const record = { id: uid(), uploadedAt: new Date().toISOString(), ...entry };
  current.files.unshift(record);
  if (!current.nodes.some((node) => node.id === record.id)) {
    current.nodes.push({
      id: record.id,
      label: String(record.name || 'File').slice(0, 18),
      kind: 'file',
      x: 16 + Math.random() * 68,
      y: 16 + Math.random() * 68,
    });
  }
  commit();
  return record;
}

export function deleteFile(id) {
  const current = activeCase();
  if (!current) return;
  current.files = current.files.filter((item) => item.id !== id);
  current.nodes = current.nodes.filter((node) => node.id !== id);
  commit();
}

export function moveNode(id, x, y) {
  const current = activeCase();
  if (!current) return;
  const node = current.nodes.find((item) => item.id === id);
  if (!node) return;
  node.x = Math.max(6, Math.min(94, x));
  node.y = Math.max(6, Math.min(94, y));
  commit();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let saveTimer = null;

function commit() {
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch (error) {
      /* keep one broken listener from stopping the rest */
    }
  });
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 220);
}

async function persist() {
  try {
    await window.miniappsAI?.storage?.setItem(KEY, JSON.stringify(state));
  } catch (error) {
    toast(t('toast.saveFailed'), 'error');
  }
}

export function toast(message, kind = 'info') {
  const el = document.getElementById('toast');
  if (!el || !message) return;
  el.textContent = message;
  el.className = `toast${kind === 'error' ? ' is-error' : kind === 'success' ? ' is-success' : ''}`;
  el.hidden = false;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => {
    el.hidden = true;
  }, 3400);
}

export function formatSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileKind(name) {
  const parts = String(name || '').split('.');
  const ext = parts.length > 1 ? parts.pop().toLowerCase() : '';
  return ext || 'file';
}

export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch (error) {
    return String(value);
  }
}
