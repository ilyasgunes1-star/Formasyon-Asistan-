// V5 (docs/mantik-denetimi.md): endeks önbelleği 15m grafikte 15 dk tutuluyor, son mum sembolden geride kalıyordu
import test from 'node:test';
import assert from 'node:assert/strict';
import { benchCacheTtlMs } from '../js/dataService.js';

test('V5: 15m grafikte endeks önbelleği mum süresinin üçte birini aşmaz', () => {
    assert.equal(benchCacheTtlMs('15m'), 5 * 60 * 1000);
    assert.equal(benchCacheTtlMs('1d'), 15 * 60 * 1000);
    assert.equal(benchCacheTtlMs('bilinmeyen'), 15 * 60 * 1000);
});
