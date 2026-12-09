import test from 'node:test';
import assert from 'node:assert/strict';

import { fmtPrice, fmtVol, fmtDate, escHtml, safeExternalUrl, fmtTimeAgo, fmtMoney, fmtQty } from '../js/ui/format.js';

test('escHtml: HTML özel karakterlerini kaçışlar, null/undefined boş döner', () => {
    assert.equal(escHtml(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
    assert.equal(escHtml(null), '');
    assert.equal(escHtml(undefined), '');
    assert.equal(escHtml(42), '42');
});

test('safeExternalUrl: yalnızca http(s) bağlantılarına izin verir', () => {
    assert.equal(safeExternalUrl('https://example.com/a'), 'https://example.com/a');
    assert.equal(safeExternalUrl('  http://x.y  '), 'http://x.y');
    assert.equal(safeExternalUrl('javascript:alert(1)'), '');
    assert.equal(safeExternalUrl('data:text/html,x'), '');
    assert.equal(safeExternalUrl(null), '');
});

test('fmtPrice: büyüklüğe göre ondalık hassasiyet', () => {
    assert.equal(fmtPrice(12345.678), '12,345.68');
    assert.equal(fmtPrice(12.3456), '12.35');
    assert.equal(fmtPrice(0.12345), '0.1235');
    assert.equal(fmtPrice(0.00012345), '0.000123');
    assert.equal(fmtPrice(NaN), '-');
});

test('fmtVol: K/M/B kısaltmaları', () => {
    assert.equal(fmtVol(1500), '1.5K');
    assert.equal(fmtVol(2_500_000), '2.50M');
    assert.equal(fmtVol(3_000_000_000), '3.00B');
    assert.equal(fmtVol(0), '-');
});

test('fmtDate: günlük ve gün içi biçimler', () => {
    const sec = new Date(2026, 0, 5, 9, 7).getTime() / 1000;
    assert.equal(fmtDate(sec, false), '05.01.2026');
    assert.equal(fmtDate(sec, true), '05.01 09:07');
    assert.equal(fmtDate(NaN), '-');
});

test('fmtTimeAgo: dakika/saat/gün', () => {
    const now = Date.now() / 1000;
    assert.equal(fmtTimeAgo(now - 5 * 60), '5dk önce');
    assert.equal(fmtTimeAgo(now - 3 * 3600), '3sa önce');
    assert.equal(fmtTimeAgo(now - 2 * 86400), '2g önce');
    assert.equal(fmtTimeAgo(0), '');
});

test('fmtMoney / fmtQty: para ve adet biçimleri', () => {
    assert.equal(fmtMoney(1234.5), '1,234.50');
    assert.equal(fmtMoney(NaN), '-');
    assert.equal(fmtQty(1234.567), '1,234.57');
    assert.equal(fmtQty(15.8254), '15.825');
    assert.equal(fmtQty(0.123456), '0.12346');
    assert.equal(fmtQty(Infinity), '-');
});
