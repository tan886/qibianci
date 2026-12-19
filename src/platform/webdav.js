import { Capacitor, registerPlugin } from '@capacitor/core';

const nativeWebDav = registerPlugin('WebDav');

export const DEFAULT_WEBDAV_URL = 'https://dav.jianguoyun.com/dav/';
export const DEFAULT_WEBDAV_DIR = 'qibianci-backups';

export function normalizeWebDavBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return DEFAULT_WEBDAV_URL;
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function normalizeRemoteDir(rawDir) {
  const parts = String(rawDir || '')
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/') || DEFAULT_WEBDAV_DIR;
}

export function joinWebDavUrl(baseUrl, ...parts) {
  const base = normalizeWebDavBaseUrl(baseUrl);
  const segs = [];
  for (const part of parts) {
    for (const seg of String(part || '').replace(/\\/g, '/').split('/')) {
      const clean = seg.trim();
      if (!clean || clean === '.' || clean === '..') continue;
      segs.push(encodeURIComponent(clean));
    }
  }
  return segs.length ? `${base}${segs.join('/')}` : base;
}

function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractTagText(block, tagName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-zA-Z0-9_-]+:)?${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : '';
}

function safeDecodeSegment(seg) {
  try {
    return decodeURIComponent(seg);
  } catch (err) {
    return seg;
  }
}

/**
 * 解析标准 WebDAV PROPFIND multistatus XML（兼容 d:/D:/无前缀命名空间）。
 * 仅返回文件节点，排除目录本身。
 */
export function parseWebDavListXml(xmlText) {
  const xml = String(xmlText || '');
  if (!xml) return [];
  const respRe = /<(?:[a-zA-Z0-9_-]+:)?response(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?response>/gi;
  const items = [];
  let match;
  while ((match = respRe.exec(xml)) !== null) {
    const block = match[1];
    const href = extractTagText(block, 'href');
    if (!href) continue;
    const isCollection = /<(?:[a-zA-Z0-9_-]+:)?collection(?:\s[^>]*)?\/?\s*>/i.test(block);
    if (isCollection || href.endsWith('/')) continue;

    const cleanHref = href.split('?')[0].split('#')[0];
    const segs = cleanHref.split('/').filter(Boolean);
    if (!segs.length) continue;
    const fileName = safeDecodeSegment(segs[segs.length - 1]);
    if (!fileName) continue;

    const sizeRaw = extractTagText(block, 'getcontentlength');
    const size = Number.parseInt(sizeRaw, 10);
    const lastModifiedStr = extractTagText(block, 'getlastmodified');
    const lastModified = lastModifiedStr ? Date.parse(lastModifiedStr) : 0;

    items.push({
      fileName,
      href,
      size: Number.isFinite(size) && size >= 0 ? size : 0,
      lastModified: Number.isFinite(lastModified) ? lastModified : 0,
    });
  }
  return items;
}

export function isWebDavSupported() {
  return Capacitor.isNativePlatform();
}

function assertNative() {
  if (!isWebDavSupported()) {
    throw new Error('WebDAV 云端直连需在 Android 客户端内使用');
  }
}

export function getWebDavClient() {
  return {
    async getNetworkStatus() {
      if (!isWebDavSupported()) {
        return {
          connected: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
          isWifi: true,
        };
      }
      return nativeWebDav.getNetworkStatus();
    },
    async testConnection(params) {
      assertNative();
      return nativeWebDav.testConnection(params);
    },
    async ensureDir(params) {
      assertNative();
      return nativeWebDav.ensureDir(params);
    },
    async listFiles(params) {
      assertNative();
      return nativeWebDav.listFiles(params);
    },
    async uploadText(params) {
      assertNative();
      return nativeWebDav.uploadText(params);
    },
    async downloadText(params) {
      assertNative();
      return nativeWebDav.downloadText(params);
    },
    async uploadCacheFile(params) {
      assertNative();
      return nativeWebDav.uploadCacheFile(params);
    },
    async downloadToCacheFile(params) {
      assertNative();
      return nativeWebDav.downloadToCacheFile(params);
    },
    async deleteFile(params) {
      assertNative();
      return nativeWebDav.deleteFile(params);
    },
    async copyFile(params) {
      assertNative();
      return nativeWebDav.copyFile(params);
    },
  };
}
