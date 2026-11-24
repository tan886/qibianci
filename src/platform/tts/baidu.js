import {
  getBaiduKeys,
  saveBaiduKeys,
  getAccessToken,
  synthesizeBaiduSegment,
  splitTextForTts,
} from '../baiduTts.js';
import { ttsParams } from '../../data/ttsCache.js';

export const BAIDU_PROVIDER_ID = 'baidu';
export const BAIDU_PROVIDER_LABEL = '百度语音';

export async function getBaiduConfig(settings = {}) {
  const keys = await getBaiduKeys();
  const p = ttsParams(settings);
  return {
    apiKey: keys.apiKey,
    secretKey: keys.secretKey,
    per: p.per,
    spd: p.spd,
    pit: p.pit,
    vol: p.vol,
  };
}

export function isBaiduConfigured(config) {
  return !!(config?.apiKey && config?.secretKey);
}

export function splitBaiduText(text) {
  return splitTextForTts(text, 900);
}

export async function synthesizeBaidu(text, config) {
  return synthesizeBaiduSegment(text, {
    per: config.per,
    spd: config.spd,
    pit: config.pit,
    vol: config.vol,
  });
}

export async function testBaiduConnection() {
  await getAccessToken({ force: true });
  return true;
}

export function baiduCacheParams(config) {
  return {
    voiceId: String(config.per),
    speed: config.spd,
    volume: config.vol,
    pitch: config.pit,
    language: 'zh',
    format: 'mp3',
    legacyBaidu: {
      per: config.per,
      spd: config.spd,
      pit: config.pit,
      vol: config.vol,
    },
  };
}

export function baiduSummary(config) {
  return `per ${config.per} · spd ${config.spd} · pit ${config.pit} · vol ${config.vol}`;
}

export { getBaiduKeys, saveBaiduKeys };
