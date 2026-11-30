let offsetMs = 0;

/** 所有业务时间判断都用它：真实时间 + 开发选项里的偏移 */
export function now() {
  return Date.now() + offsetMs;
}

export function getTimeOffset() {
  return offsetMs;
}

export function setTimeOffset(ms) {
  offsetMs = Number(ms) || 0;
}

export function formatOffset(ms) {
  const abs = Math.abs(ms);
  const sign = ms < 0 ? '-' : '+';
  if (abs >= 24 * 3_600_000) return `${sign}${Math.round(abs / 86_400_000)} 天`;
  if (abs >= 3_600_000) return `${sign}${Math.round(abs / 3_600_000)} 小时`;
  return `${sign}${Math.round(abs / 60_000)} 分钟`;
}
