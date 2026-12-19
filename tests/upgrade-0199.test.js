import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  exportAll,
  kvGet,
  kvSet,
  listBanks,
  getTrack,
} from '../src/data/db.js';
import { importTtsEntries, listTtsEntries } from '../src/data/ttsCache.js';
import { buildBackupZipBlob, restoreBackupFromBuffer } from '../src/platform/backup.js';
import {
  normalizeWebDavBaseUrl,
  normalizeRemoteDir,
  joinWebDavUrl,
  parseWebDavListXml,
} from '../src/platform/webdav.js';
import {
  DEFAULT_WEBDAV_CONFIG,
  dailyBackupFileName,
  pinnedBackupFileName,
  classifyBackupFileName,
  selectSnapshotsToPrune,
  shouldRunAutoBackup,
  mergeManifestAndRemoteFiles,
  normalizeRetentionCount,
  AUTO_RETRY_COOLDOWN_MS,
} from '../src/platform/cloudBackup.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.9 home bug fixes (tabbar, trend theme colors, zero bars)', () => {
  it('remounts tabController when home shell persists across refresh after cleanup', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    expect(homeJs).toMatch(/if\s*\(!shellEl\)\s*\{[\s\S]*?\}\s*const navEl = shellEl\.querySelector\('\[data-home-tabs\]'\);\s*if\s*\(!tabController && navEl\)/);
  });

  it('hides zero values and zero bars on 7-day trend chart', () => {
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    expect(homeJs).toContain('const showValue = total > 0 && (!dense || isSelected);');
    expect(homeJs).toContain('${total > 0 ? `<span class="trend-bar" style="height:${h}px"></span>` : \'\'}');
  });

  it('uses theme variables instead of hardcoded colors for trend bubble, today label, and progress track', () => {
    const css = readFileSync(resolve('src/styles.css'), 'utf8');
    expect(css).toMatch(/\.progress-track\s*\{[^}]*background:\s*var\(--panel\)/);
    expect(css).not.toMatch(/\.progress-track\s*\{[^}]*#30313a/);
    expect(css).toMatch(/\.trend-bubble\s*\{[^}]*background:\s*var\(--card-2\)/);
    expect(css).not.toMatch(/\.trend-bubble\s*\{[^}]*#1f2433/);
    expect(css).toMatch(/\.trend-xlabel\.today\s*\{[^}]*color:\s*var\(--primary\)/);
    expect(css).toMatch(/\.trend-caret\s*\{[^}]*color:\s*var\(--primary\)/);
    expect(css).not.toContain('html[data-theme="light"] .trend-xlabel.today');
  });
});

describe('0.19.9 WebDAV cloud backup, credential isolation, retention, and full ZIP roundtrip', () => {
  it('defaults to cellular+Wi-Fi auto backup and keeping last 30 daily snapshots', () => {
    expect(DEFAULT_WEBDAV_CONFIG.wifiOnly).toBe(false);
    expect(DEFAULT_WEBDAV_CONFIG.retentionCount).toBe(30);
    expect(DEFAULT_WEBDAV_CONFIG.url).toBe('https://dav.jianguoyun.com/dav/');
    expect(normalizeRetentionCount(0)).toBe(0);
    expect(normalizeRetentionCount(365)).toBe(365);
    expect(normalizeRetentionCount(-5)).toBe(30);
  });

  it('always strips webdavConfig and cloudBackupState, and strips TTS keys when includeKeys=false', async () => {
    await createBankFromItems('unit1', [{ word: 'hello', meaning: '你好' }]);
    await kvSet('tencentTtsKeys', { secretId: 'sid', secretKey: 'skey' });
    await kvSet('baiduKeys', { apiKey: 'ak', secretKey: 'sk' });
    await kvSet('webdavConfig', { ...DEFAULT_WEBDAV_CONFIG, username: 'a@b.com', password: 'secret' });
    await kvSet('cloudBackupState', { lastSuccessDate: '2026-12-19' });

    const safeExport = await exportAll({ includeKeys: false });
    const safeKeys = safeExport.kv.map((r) => r.key);
    expect(safeKeys).not.toContain('tencentTtsKeys');
    expect(safeKeys).not.toContain('baiduKeys');
    expect(safeKeys).not.toContain('webdavConfig');
    expect(safeKeys).not.toContain('cloudBackupState');

    const fullExport = await exportAll({ includeKeys: true });
    const fullKeys = fullExport.kv.map((r) => r.key);
    expect(fullKeys).toContain('tencentTtsKeys');
    expect(fullKeys).toContain('baiduKeys');
    expect(fullKeys).not.toContain('webdavConfig');
    expect(fullKeys).not.toContain('cloudBackupState');
  });

  it('packs full ZIP with words + audio while excluding secrets, and preserves local secrets on restore', async () => {
    const { bank } = await createBankFromItems('lesson1', [
      { word: 'apple', meaning: '苹果' },
      { word: 'orange', meaning: '橙子' },
    ]);
    await importTtsEntries([{
      key: 'tts2_test_apple',
      blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/mpeg' }),
      meta: { text: 'apple', size: 4, createdAt: 1000 },
    }]);
    await kvSet('tencentTtsKeys', { secretId: 'local-t-id', secretKey: 'local-t-key' });
    await kvSet('baiduKeys', { apiKey: 'local-b-ak', secretKey: 'local-b-sk' });
    await kvSet('webdavConfig', { ...DEFAULT_WEBDAV_CONFIG, username: 'me@qq.com', password: 'app-password' });

    const { blob, count, summary } = await buildBackupZipBlob({ includeTts: true, includeKeys: false });
    expect(count).toBe(1);
    expect(summary).toEqual({ bankCount: 1, wordCount: 2, audioCount: 1 });

    const zipBytes = new Uint8Array(await blob.arrayBuffer());

    // 模拟设备重装/清空数据后仅保留本机密钥与网盘凭据
    await deleteDB();
    await kvSet('tencentTtsKeys', { secretId: 'new-local-t-id', secretKey: 'new-local-t-key' });
    await kvSet('baiduKeys', { apiKey: 'new-local-b-ak', secretKey: 'new-local-b-sk' });
    await kvSet('webdavConfig', { ...DEFAULT_WEBDAV_CONFIG, username: 'new@qq.com', password: 'new-app-password' });

    const res = await restoreBackupFromBuffer(zipBytes, { fileName: 'qibianci-daily-2026-12-19.zip' });
    expect(res.kind).toBe('zip');
    expect(res.audio.imported).toBe(1);

    const banks = await listBanks();
    expect(banks).toHaveLength(1);
    expect(banks[0].id).toBe(bank.id);
    expect((await getTrack(bank.id)).words).toHaveLength(2);
    expect(await listTtsEntries()).toHaveLength(1);

    // 恢复后必须保留本机密钥与坚果云凭据
    expect(await kvGet('tencentTtsKeys')).toEqual({ secretId: 'new-local-t-id', secretKey: 'new-local-t-key' });
    expect(await kvGet('baiduKeys')).toEqual({ apiKey: 'new-local-b-ak', secretKey: 'new-local-b-sk' });
    expect((await kvGet('webdavConfig')).password).toBe('new-app-password');
  });

  it('normalizes WebDAV URLs and parses Jianguoyun PROPFIND XML safely', () => {
    expect(normalizeWebDavBaseUrl('https://dav.jianguoyun.com/dav')).toBe('https://dav.jianguoyun.com/dav/');
    expect(normalizeRemoteDir('/qibianci-backups/../sub/')).toBe('qibianci-backups/sub');
    expect(joinWebDavUrl('https://dav.jianguoyun.com/dav/', 'qibianci-backups', 'qibianci-daily-2026-12-19.zip'))
      .toBe('https://dav.jianguoyun.com/dav/qibianci-backups/qibianci-daily-2026-12-19.zip');

    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <d:multistatus xmlns:d="DAV:">
        <d:response>
          <d:href>/dav/qibianci-backups/</d:href>
          <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>
        </d:response>
        <d:response>
          <d:href>/dav/qibianci-backups/qibianci-daily-2026-12-19.zip</d:href>
          <d:propstat><d:prop>
            <d:resourcetype/>
            <d:getcontentlength>5242880</d:getcontentlength>
            <d:getlastmodified>Sat, 19 Dec 2026 06:00:00 GMT</d:getlastmodified>
          </d:prop></d:propstat>
        </d:response>
        <D:response>
          <D:href>/dav/qibianci-backups/qibianci-pin-2026-12-10-120000.zip</D:href>
          <D:propstat><D:prop>
            <D:getcontentlength>4194304</D:getcontentlength>
            <D:getlastmodified>Thu, 10 Dec 2026 04:00:00 GMT</D:getlastmodified>
          </D:prop></d:propstat>
        </D:response>
      </d:multistatus>`;

    const files = parseWebDavListXml(xml);
    expect(files).toHaveLength(2);
    expect(files[0].fileName).toBe('qibianci-daily-2026-12-19.zip');
    expect(files[0].size).toBe(5242880);
    expect(files[1].fileName).toBe('qibianci-pin-2026-12-10-120000.zip');
    expect(classifyBackupFileName(dailyBackupFileName('2026-12-19'))).toEqual({ kind: 'daily', date: '2026-12-19' });
    expect(classifyBackupFileName(pinnedBackupFileName(Date.UTC(2026, 11, 19, 8, 30, 0))).kind).toBe('pin');
  });

  it('prunes only oldest daily snapshots and never removes pinned snapshots or when retentionCount=0', () => {
    const snapshots = [
      { fileName: 'qibianci-pin-2026-01-01-000000.zip', kind: 'pin', date: '2026-01-01' },
      ...Array.from({ length: 35 }, (_, i) => {
        const day = String(i + 1).padStart(2, '0');
        return {
          fileName: `qibianci-daily-2026-11-${day}.zip`,
          kind: 'daily',
          date: `2026-11-${day}`,
        };
      }),
    ];

    expect(selectSnapshotsToPrune(snapshots, 0)).toEqual([]);
    expect(selectSnapshotsToPrune(snapshots, 365)).toEqual([]);

    const pruned30 = selectSnapshotsToPrune(snapshots, 30);
    expect(pruned30).toHaveLength(5);
    expect(pruned30.some((s) => s.kind === 'pin')).toBe(false);
    expect(pruned30.map((s) => s.date)).toEqual([
      '2026-11-05',
      '2026-11-04',
      '2026-11-03',
      '2026-11-02',
      '2026-11-01',
    ]);

    const merged = mergeManifestAndRemoteFiles(
      [{ fileName: 'qibianci-pin-2026-01-01-000000.zip', kind: 'pin', note: '里程碑', wordCount: 500 }],
      snapshots.slice(0, 3).map((s) => ({ fileName: s.fileName, size: 1024, lastModified: 1000 })),
    );
    expect(merged[0].kind).toBe('pin');
    expect(merged[0].note).toBe('里程碑');
    expect(merged[0].wordCount).toBe(500);
  });

  it('evaluates auto-backup gates accurately for cellular default, Wi-Fi-only toggle, same-day dedup, and cooldown', () => {
    const baseCfg = {
      ...DEFAULT_WEBDAV_CONFIG,
      enabled: true,
      username: 'u@qq.com',
      password: 'pw',
      wifiOnly: false,
    };

    // 默认允许流量自动传
    expect(shouldRunAutoBackup({ config: baseCfg, state: {}, today: '2026-12-19', online: true, isWifi: false }))
      .toEqual({ ok: true, reason: 'due' });

    // 开启仅 Wi-Fi 后，流量跳过
    expect(shouldRunAutoBackup({ config: { ...baseCfg, wifiOnly: true }, state: {}, today: '2026-12-19', online: true, isWifi: false }))
      .toEqual({ ok: false, reason: 'wifi_only' });

    // 当天已成功备份跳过
    expect(shouldRunAutoBackup({ config: baseCfg, state: { lastSuccessDate: '2026-12-19' }, today: '2026-12-19', online: true, isWifi: true }))
      .toEqual({ ok: false, reason: 'already_backed_up' });

    // 失败冷却 15 分钟内跳过，超过后允许重试
    expect(shouldRunAutoBackup({ config: baseCfg, state: { lastFailedAt: 1000 }, today: '2026-12-19', nowMs: 1000 + 5 * 60 * 1000, online: true, isWifi: true }))
      .toEqual({ ok: false, reason: 'cooldown' });
    expect(shouldRunAutoBackup({ config: baseCfg, state: { lastFailedAt: 1000 }, today: '2026-12-19', nowMs: 1000 + AUTO_RETRY_COOLDOWN_MS + 1, online: true, isWifi: true }))
      .toEqual({ ok: true, reason: 'due' });
  });
});
