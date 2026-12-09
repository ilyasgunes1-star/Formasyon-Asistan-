import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONCEPTS, GLOSSARY_CATS } from '../js/glossaryData.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readAllSources() {
    const jsDir = path.join(ROOT, 'js');
    const files = fs.readdirSync(jsDir, { recursive: true }).filter(f => String(f).endsWith('.js'));
    return [
        fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'),
        ...files.map(f => fs.readFileSync(path.join(jsDir, String(f)), 'utf8'))
    ].join('\n');
}

test('her kavram başlık, geçerli kategori ve üç açıklama alanı taşır', () => {
    const cats = new Set(GLOSSARY_CATS.filter(c => c !== 'Tümü'));
    for (const [key, c] of Object.entries(CONCEPTS)) {
        assert.ok(c.title && c.title.trim(), `${key}: başlık yok`);
        assert.ok(cats.has(c.category), `${key}: bilinmeyen kategori "${c.category}"`);
        for (const f of ['nedir', 'neSoyler', 'nasil']) {
            assert.ok(typeof c[f] === 'string' && c[f].trim().length > 10, `${key}: ${f} boş`);
        }
    }
});

test('her kategoride en az bir kavram var', () => {
    for (const cat of GLOSSARY_CATS.filter(c => c !== 'Tümü')) {
        assert.ok(Object.values(CONCEPTS).some(c => c.category === cat), `${cat} kategorisi boş`);
    }
});

test('arayüzdeki her (?) yardım düğmesi sözlükte var olan bir kavrama bağlanır', () => {
    const src = readAllSources();
    const used = new Set([...src.matchAll(/data-concept="([a-z0-9_]+)"/g)].map(m => m[1]));
    assert.ok(used.size > 20);
    const missing = [...used].filter(k => !CONCEPTS[k]);
    assert.deepEqual(missing, []);
});

test('kaldırılan kullanım rehberi paneli sayfada kalmadı', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.ok(!html.includes('glossaryPlaybookPanel'));
    assert.ok(!html.includes('glossaryModePlaybookBtn'));
    assert.ok(html.includes('id="glossaryConceptsPanel"'));
});
