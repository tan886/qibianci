import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect, vi } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { saveSettings } from '../src/data/settings.js';
import { triggerRatingHaptic, resetHapticGuard } from '../src/platform/haptics.js';

const vibrate = vi.fn(() => true);

beforeEach(async () => {
  await deleteDB();
  resetHapticGuard();
  vibrate.mockClear();
  vi.stubGlobal('navigator', { vibrate });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await deleteDB();
});

describe('评价按钮震动', () => {
  it('默认开启，三种评价分别触发一次短震动', async () => {
    resetHapticGuard();
    expect(await triggerRatingHaptic('unfamiliar')).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith(10);
    resetHapticGuard();
    expect(await triggerRatingHaptic('fuzzy')).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith(16);
    resetHapticGuard();
    expect(await triggerRatingHaptic('remember')).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith(28);
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it('关闭设置后不震动', async () => {
    await saveSettings({ haptics: false });
    resetHapticGuard();
    expect(await triggerRatingHaptic('remember')).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('90ms 内重复调用只触发一次', async () => {
    resetHapticGuard();
    expect(await triggerRatingHaptic('remember')).toBe(true);
    expect(await triggerRatingHaptic('remember')).toBe(false);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});
