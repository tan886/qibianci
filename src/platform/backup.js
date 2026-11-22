import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { exportAll, importAll } from '../data/db.js';
import { now } from '../core/clock.js';
import { dateKey } from '../core/dates.js';

function fileName() {
  return `qibianci-backup-${dateKey(now())}.json`;
}

export async function exportBackup() {
  const data = await exportAll();
  const json = JSON.stringify(data, null, 2);
  const name = fileName();

  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.writeFile({
      path: name,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    try {
      await Share.share({
        title: '七遍词备份',
        text: '七遍词数据备份',
        files: [result.uri],
        dialogTitle: '保存或分享备份',
      });
    } catch (err) {
      // 用户取消分享不算失败
    }
    return { native: true, fileName: name, json };
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { native: false, fileName: name, json };
}

export async function restoreBackupFromText(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error('备份文件不是有效的 JSON');
  }
  if (!data || data.app !== 'qibianci') {
    throw new Error('这不是七遍词的备份文件');
  }
  await importAll(data);
  return data;
}
