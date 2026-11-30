const KEY = 'qibianci.ai.modelAliases.v1';

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (err) {
    return {};
  }
}

export function getModelAlias(modelId) {
  return read()[modelId] || '';
}

export function setModelAlias(modelId, alias) {
  const all = read();
  const name = String(alias || '').trim().slice(0, 24);
  if (name) all[modelId] = name;
  else delete all[modelId];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch (err) {
    // ignore
  }
  return name;
}

export function modelTitle(model) {
  if (!model) return '';
  return getModelAlias(model.modelId || model.id) || model.shortName || model.name || '';
}
