import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { DEFAULT_SETTINGS, getSettings, saveSettings } from '../src/data/settings.js';
import {
  SOUND_PACKS,
  normalizeSoundPack,
  getSoundPackMeta,
  playFeedbackSound,
} from '../src/platform/soundEffects.js';
import { stepSpring } from '../src/ui/liquidGlass.js';
import { evaluateSwipeGesture } from '../src/ui/deckCard.js';

beforeEach(async () => {
  await deleteDB();
});

afterAll(async () => {
  await deleteDB();
});

describe('0.19.7 animation smoothness, deck swipe, and sound effects', () => {
  it('provides 4 sound packs and persists sound settings in IndexedDB', async () => {
    expect(SOUND_PACKS).toHaveLength(4);
    expect(SOUND_PACKS.map((p) => p.id)).toEqual(['vocab-classic', 'crystal', 'marimba', 'arcade-soft']);
    expect(normalizeSoundPack('unknown-pack')).toBe('vocab-classic');
    expect(getSoundPackMeta('crystal')?.name).toBe('水晶清铃');

    const initial = await getSettings();
    expect(initial.soundEffectsEnabled).toBe(true);
    expect(initial.soundEffectPack).toBe(DEFAULT_SETTINGS.soundEffectPack);

    await saveSettings({ soundEffectsEnabled: false, soundEffectPack: 'marimba' });
    const updated = await getSettings();
    expect(updated.soundEffectsEnabled).toBe(false);
    expect(updated.soundEffectPack).toBe('marimba');

    // 非浏览器环境调用 playFeedbackSound 安全降级不抛错
    expect(await playFeedbackSound('correct')).toBe(false);
  });

  it('advances CoolApk-style lens spring smoothly and settles at target', () => {
    let state = { value: 0, velocity: 0, target: 1, stiffness: 320, damping: 24 };
    for (let i = 0; i < 90; i += 1) {
      state = { ...state, ...stepSpring(state, 1 / 60) };
      if (state.settled) break;
    }
    expect(state.value).toBe(1);
    expect(state.velocity).toBe(0);
    expect(state.settled).toBe(true);
  });

  it('evaluates tap, left swipe, right swipe, velocity flick, and cancel accurately', () => {
    expect(evaluateSwipeGesture({ dx: 3, dy: -4, hasDragged: false })).toBe('tap');
    expect(evaluateSwipeGesture({ dx: -110, width: 320 })).toBe('left');
    expect(evaluateSwipeGesture({ dx: 110, width: 320 })).toBe('right');
    expect(evaluateSwipeGesture({ dx: -40, vx: -0.65, width: 320 })).toBe('left');
    expect(evaluateSwipeGesture({ dx: 40, vx: 0.65, width: 320 })).toBe('right');
    expect(evaluateSwipeGesture({ dx: 24, vx: 0.1, width: 320 })).toBe('cancel');
  });

  it('keeps persistent home shell, GPU optical lens without SVG filter, full-size deck peeks, and card.js 3D flip', () => {
    const css = readFileSync(resolve('src/styles.css'), 'utf8');
    const homeJs = readFileSync(resolve('src/ui/home.js'), 'utf8');
    const cardJs = readFileSync(resolve('src/ui/card.js'), 'utf8');
    const selfTestJs = readFileSync(resolve('src/ui/selfTest.js'), 'utf8');
    const memoryCheckJs = readFileSync(resolve('src/ui/memoryCheck.js'), 'utf8');

    // 移除掉帧的实时 SVG backdrop-filter
    expect(css).not.toContain('url(#qibianci-lg-lens)');
    // 底层堆叠卡恢复完整大小（不再写死 26px）
    expect(css).toMatch(/\.mc-deck-peek\s*\{[\s\S]*?inset:\s*0 0 22px 0/);
    expect(css).not.toMatch(/\.mc-deck-peek\s*\{[\s\S]*?height:\s*26px/);
    // 首页使用常驻壳层与内容局部替换
    expect(homeJs).toContain('data-home-shell');
    expect(homeJs).toContain('data-home-body');
    // 学习卡片也支持 3D 翻牌与堆叠划卡且未翻牌锁死
    expect(cardJs).toContain('cz-flip-card');
    expect(cardJs).toContain('attachDeckController');
    expect(cardJs).toContain('state.expanded');
    // 记忆检测未翻牌禁止误划
    expect(memoryCheckJs).toContain("cardPhase !== 'recalling'");
    // 自测采用精细对勾爆闪与答错继续排查
    expect(selfTestJs).toContain('burstCheckSparkle');
    expect(selfTestJs).toContain('currentHadMiss');
  });
});
