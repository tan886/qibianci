import { Capacitor, registerPlugin } from '@capacitor/core';

const nativeAppIcon = registerPlugin('AppIcon');

export const PRESET_ICONS = [
  { id: 'default', name: '经典默认', desc: '原版图标', bg: '#eff6ff', fg: '#38bdf8', dot: '#0ea5e9' },
  { id: 'purple', name: '曜石夜紫', desc: '暗夜霓虹', bg: '#1a1b2e', fg: '#a5b4fc', dot: '#ffffff' },
  { id: 'claude', name: 'Claude 暖陶', desc: '温暖米陶', bg: '#f5efe6', fg: '#c96442', dot: '#262420' },
  { id: 'forest', name: '森林墨绿', desc: '护眼松绿', bg: '#0f241d', fg: '#34d399', dot: '#a7f3d0' },
  { id: 'glass', name: '液态冰透', desc: '晴空冰蓝', bg: '#e0f2fe', fg: '#0284c7', dot: '#ffffff' },
  { id: 'obsidian', name: '极简黑金', desc: '曜黑琥珀', bg: '#111113', fg: '#f5b942', dot: '#fff3c4' },
];

const VALID_IDS = new Set(PRESET_ICONS.map((x) => x.id));

export function normalizePresetIconId(iconId) {
  const id = String(iconId || '').trim().toLowerCase();
  return VALID_IDS.has(id) ? id : 'default';
}

export function isAppIconSupported() {
  return Capacitor.isNativePlatform();
}

export async function getAppIconState() {
  if (!isAppIconSupported()) {
    return { native: false, iconId: 'default', canPinShortcut: false };
  }
  try {
    const res = await nativeAppIcon.getIconState();
    return {
      native: true,
      iconId: normalizePresetIconId(res?.iconId),
      canPinShortcut: Boolean(res?.canPinShortcut),
    };
  } catch (err) {
    return { native: true, iconId: 'default', canPinShortcut: false };
  }
}

export async function setPresetAppIcon(iconId) {
  const id = normalizePresetIconId(iconId);
  if (!isAppIconSupported()) {
    return { native: false, ok: false, iconId: id };
  }
  const res = await nativeAppIcon.setPresetIcon({ iconId: id });
  return { native: true, ok: Boolean(res?.ok), iconId: id };
}

export async function pinCustomAppShortcut({ label = '七遍词', imageBase64 = '' } = {}) {
  if (!isAppIconSupported()) {
    throw new Error('自定义桌面图标需在 Android 客户端内使用');
  }
  return nativeAppIcon.pinCustomShortcut({
    label: String(label || '七遍词').trim() || '七遍词',
    imageBase64: String(imageBase64 || ''),
  });
}

/** 将用户选择的任意图片居中裁切为正方形 PNG DataURL（默认 256×256） */
export async function cropImageFileToSquareBase64(file, size = 256) {
  if (!file) throw new Error('请先选择图片');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('图片格式不支持'));
    el.src = dataUrl;
  });

  const side = Math.min(img.width || size, img.height || size);
  const sx = Math.max(0, Math.floor((img.width - side) / 2));
  const sy = Math.max(0, Math.floor((img.height - side) / 2));

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/png');
}
