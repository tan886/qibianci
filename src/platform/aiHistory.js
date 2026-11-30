const SESSIONS_KEY = 'qibianci.ai.sessions.v1';
const CURRENT_KEY = 'qibianci.ai.currentSession.v1';
const MAX_SESSIONS = 30;
const MAX_MESSAGES = 60;

function readSessions() {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function writeSessions(list) {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(list.slice(-MAX_SESSIONS)));
  } catch (err) {
    // 忽略配额错误
  }
}

export function listSessions() {
  return readSessions()
    .map((s) => ({
      id: s.id,
      title: s.title || '未命名对话',
      createdAt: s.createdAt || 0,
      updatedAt: s.updatedAt || 0,
      modelId: s.modelId || '',
      messageCount: Array.isArray(s.messages) ? s.messages.length : 0,
    }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getSession(id) {
  return readSessions().find((s) => s.id === id) || null;
}

export function createSession({ modelId = '', mode = 'beginner', title = '' } = {}) {
  const now = Date.now();
  const session = {
    id: `s-${now}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    createdAt: now,
    updatedAt: now,
    modelId,
    mode,
    messages: [],
  };
  const list = readSessions();
  list.push(session);
  writeSessions(list);
  setCurrentSessionId(session.id);
  return session;
}

export function saveSession(session) {
  if (!session?.id) return null;
  const list = readSessions();
  const idx = list.findIndex((s) => s.id === session.id);
  const next = {
    ...session,
    messages: Array.isArray(session.messages) ? session.messages.slice(-MAX_MESSAGES) : [],
    updatedAt: Date.now(),
  };
  if (!next.title) next.title = titleFromMessages(next.messages);
  if (idx >= 0) list[idx] = next;
  else list.push(next);
  writeSessions(list);
  return next;
}

export function deleteSession(id) {
  const list = readSessions().filter((s) => s.id !== id);
  writeSessions(list);
  if (getCurrentSessionId() === id) {
    setCurrentSessionId(list.length ? list[list.length - 1].id : '');
  }
}

export function getCurrentSessionId() {
  try {
    return localStorage.getItem(CURRENT_KEY) || '';
  } catch (err) {
    return '';
  }
}

export function setCurrentSessionId(id) {
  try {
    localStorage.setItem(CURRENT_KEY, id || '');
  } catch (err) {
    // ignore
  }
}

export function ensureCurrentSession({ modelId = '', mode = 'beginner' } = {}) {
  const current = getCurrentSessionId();
  const existing = current ? getSession(current) : null;
  if (existing) return existing;
  return createSession({ modelId, mode });
}

export function titleFromMessages(messages = []) {
  const firstUser = messages.find((m) => m.role === 'user' && m.content);
  if (!firstUser) return '新对话';
  const text = String(firstUser.content).replace(/\s+/g, ' ').trim();
  return text.slice(0, 18) + (text.length > 18 ? '…' : '');
}

export function clearAllSessions() {
  try {
    localStorage.removeItem(SESSIONS_KEY);
    localStorage.removeItem(CURRENT_KEY);
  } catch (err) {
    // ignore
  }
}
