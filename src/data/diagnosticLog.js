/**
 * R11.2.2 诊断日志（APP 内可查看 / 复制 / 导出，重启后保留）。
 *
 * 设计：
 * - localStorage 环形缓冲，最多 1500 条或约 1.5MB，超出丢弃最旧记录；
 * - 结构化字段固定，便于导出后排查；
 * - 默认不记录用户聊天正文/Prompt 全文，只记录长度、token 数和错误详情。
 */

const KEY = 'qibianci.diagnostic.log.v1';
const MAX_ENTRIES = 1500;
const MAX_BYTES = 1.5 * 1024 * 1024;

export const LOG_LEVELS = ['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'];

function now() {
  return Date.now();
}

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

function writeAll(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch (err) {
    // 配额不足时裁掉一半再试一次，仍失败就放弃本条，不能影响聊天。
    try {
      localStorage.setItem(KEY, JSON.stringify(list.slice(-Math.floor(list.length / 2))));
    } catch (err2) {
      // ignore
    }
  }
}

function trim(list) {
  let out = list;
  if (out.length > MAX_ENTRIES) out = out.slice(-MAX_ENTRIES);
  let bytes = 0;
  for (const item of out) bytes += JSON.stringify(item).length;
  while (out.length > 1 && bytes > MAX_BYTES) {
    bytes -= JSON.stringify(out[0]).length;
    out = out.slice(1);
  }
  return out;
}

/**
 * 追加一条日志。details 允许任意可 JSON 序列化对象，会自动截断到 1200 字符。
 */
export function logEvent(entry = {}) {
  const level = LOG_LEVELS.includes(entry.level) ? entry.level : 'INFO';
  let details = entry.details;
  if (details != null && typeof details !== 'string') {
    try {
      details = JSON.stringify(details);
    } catch (err) {
      details = String(details);
    }
  }
  if (typeof details === 'string' && details.length > 1200) {
    details = `${details.slice(0, 1200)}…`;
  }
  const record = {
    timestamp: entry.timestamp || now(),
    level,
    tag: entry.tag || 'App',
    stage: entry.stage || '',
    code: entry.code || '',
    message: String(entry.message == null ? '' : entry.message).slice(0, 600),
    details: details || '',
    operationId: entry.operationId || 0,
    requestId: entry.requestId || '',
    modelId: entry.modelId || '',
    backendMode: entry.backendMode || '',
    actualBackend: entry.actualBackend || '',
  };
  const list = trim([...readAll(), record]);
  writeAll(list);
  return record;
}

export function listLogs({ level, tag, code, limit = 500 } = {}) {
  let list = readAll();
  if (level) list = list.filter((x) => x.level === level);
  if (tag) list = list.filter((x) => x.tag === tag);
  if (code) list = list.filter((x) => x.code === code);
  return list.slice(-limit).reverse();
}

export function logStats() {
  const list = readAll();
  const errors = list.filter((x) => x.level === 'ERROR' || x.level === 'FATAL').length;
  return {
    count: list.length,
    errors,
    bytes: JSON.stringify(list).length,
    firstAt: list[0]?.timestamp || 0,
    lastAt: list[list.length - 1]?.timestamp || 0,
  };
}

export function clearLogs() {
  try {
    localStorage.removeItem(KEY);
    return true;
  } catch (err) {
    return false;
  }
}

function fmtTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(ts % 1000).padStart(3, '0')}`;
}

export function formatLogLine(item) {
  const parts = [
    `[${fmtTime(item.timestamp)}]`,
    `[${item.level}]`,
    `[${item.tag}]`,
    item.stage ? `stage=${item.stage}` : '',
    item.code ? `code=${item.code}` : '',
    item.requestId ? `req=${item.requestId}` : '',
    item.modelId ? `model=${item.modelId}` : '',
    item.backendMode ? `mode=${item.backendMode}` : '',
    item.actualBackend ? `backend=${item.actualBackend}` : '',
    item.message || '',
  ].filter(Boolean);
  const line = parts.join(' ');
  return item.details ? `${line} | ${item.details}` : line;
}

/**
 * 生成可导出的诊断文本：设备信息 + 当前状态 + 全部日志（最新在前）。
 */
export function buildDiagnosticText(context = {}) {
  const { appVersion = '', system = {}, status = {}, backendInfo = {}, memory = {}, extra = '' } = context;
  const stats = logStats();
  const lines = [];
  lines.push('七遍词 诊断日志');
  lines.push(`导出时间: ${fmtTime(now())}`);
  lines.push(`APP 版本: ${appVersion || '未知'}`);
  lines.push(`Android: ${system.androidVersion || '未知'}  SDK: ${system.sdkInt || '未知'}`);
  lines.push(`机型: ${system.model || '未知'} (${system.manufacturer || '未知'})`);
  lines.push(`CPU 架构: ${system.abi || '未知'}`);
  lines.push(`RAM 总量: ${memory.totalMem || 0}  可用: ${memory.availMem || 0}`);
  lines.push('');
  lines.push('--- 当前状态 ---');
  lines.push(`state=${status.state || ''} model=${status.modelId || ''} mode=${status.backendMode || ''}`);
  lines.push(`backend=${status.backend || ''} gpuLayers=${status.gpuLayersEffective ?? status.gpuLayers ?? ''} modelLayers=${status.modelLayers || ''}`);
  lines.push(`ctx=${status.contextSize || ''} threads=${status.threads || ''} batch=${status.batchSize || ''}`);
  lines.push(`vulkanCompiled=${backendInfo.vulkanCompiled ? 'yes' : 'no'} api=${backendInfo.vulkanApiVersion || ''} device=${backendInfo.gpuDevice || ''}`);
  lines.push(`gpuFallback=${status.gpuFallback ? 'yes' : 'no'} reason=${status.gpuFallbackReason || backendInfo.gpuFallbackReason || ''}`);
  lines.push(`lastError=${status.lastErrorCode || ''} ${status.lastErrorMessage || ''}`);
  if (status.lastErrorDetail) lines.push(`lastErrorDetail=${typeof status.lastErrorDetail === 'string' ? status.lastErrorDetail : JSON.stringify(status.lastErrorDetail)}`);
  lines.push('');
  lines.push(`--- 日志（共 ${stats.count} 条，错误 ${stats.errors} 条） ---`);
  for (const item of listLogs({ limit: 1500 })) {
    lines.push(formatLogLine(item));
  }
  if (extra) {
    lines.push('');
    lines.push('--- 附加信息 ---');
    lines.push(extra);
  }
  return lines.join('\n');
}
