import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice, formatChange, pricePrecision } from '../js/format.js';

test('fiyat binlik nokta, ondalık virgül', () => {
    assert.equal(formatPrice(1234.5), '1.234,50');
    assert.equal(formatPrice(46297.03), '46.297,03');
    assert.equal(formatPrice(3.2), '3,20');
});
test('küçük fiyat anlamlı basamak', () => {
    assert.equal(formatPrice(0.5432), '0,5432');
    assert.equal(formatPrice(0.00001234), '0,00001234');
    assert.equal(pricePrecision(0.00001234), 8);
    assert.equal(pricePrecision(0.5432), 4);
    assert.equal(pricePrecision(12), 2);
});
test('geçersiz fiyat tire', () => {
    assert.equal(formatPrice(NaN), '—');
    assert.equal(formatPrice(null), '—');
});
test('negatif fiyat eksi işaretiyle', () => {
    assert.equal(formatPrice(-2.5), '−2,50');
});
test('değişim işaretli yüzde', () => {
    assert.deepEqual(formatChange(0.0125), { metin: '+1,25%', yon: 'yukari' });
    assert.deepEqual(formatChange(-0.0347), { metin: '−3,47%', yon: 'asagi' });
    assert.deepEqual(formatChange(0), { metin: '0,00%', yon: 'notr' });
    assert.deepEqual(formatChange(null), { metin: '—', yon: 'notr' });
    assert.deepEqual(formatChange(-0.00001), { metin: '0,00%', yon: 'notr' });
});

test('sabit hassasiyetle fiyat (eksen için)', () => {
    assert.equal(formatPrice(1, 4), '1,0000');
    assert.equal(formatPrice(0.999, 4), '0,9990');
    assert.equal(formatPrice(1234.5, 2), '1.234,50');
});
