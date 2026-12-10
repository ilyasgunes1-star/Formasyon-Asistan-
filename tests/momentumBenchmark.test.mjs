import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseMomentumArgs, runMomentumBenchmark } from '../scripts/momentumBenchmark.mjs';
import { TUNE_MAX_TIME } from '../scripts/archiveBenchmark.mjs';

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/** 25 hisse + SPY, 2008–2026 iş günleri; hisse başına farklı eğilim ve rastgele yürüyüş. */
function makeArchive() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mom-arsiv-'));
    const start = Date.UTC(2008, 0, 2) / 1000;
    const end = Date.UTC(2026, 5, 30) / 1000;
    const times = [];
    for (let t = start; t <= end; t += 86400) {
        const wd = new Date(t * 1000).getUTCDay();
        if (wd !== 0 && wd !== 6) times.push(t);
    }
    const write = (sym, drift, seed) => {
        const rnd = lcg(seed);
        let c = 50;
        const rows = times.map(t => {
            const prev = c;
            const shock = (rnd() - 0.5) * 0.04 + (rnd() < 0.004 ? (rnd() < 0.5 ? -0.08 : 0.08) : 0);
            c = Math.max(1, prev * (1 + drift + shock));
            const o = prev * (1 + (c / prev - 1) * 0.5);
            const h = Math.max(o, c) * (1 + rnd() * 0.01);
            const l = Math.min(o, c) * (1 - rnd() * 0.01);
            const v = Math.round(1e6 * (1 + rnd()) * (Math.abs(shock) > 0.05 ? 4 : 1));
            return [t, +o.toFixed(4), +h.toFixed(4), +l.toFixed(4), +c.toFixed(4), v];
        });
        fs.writeFileSync(path.join(dir, `${sym}.json`), JSON.stringify(rows));
    };
    for (let k = 0; k < 25; k++) write(`T${String(k).padStart(2, '0')}`, (k - 10) * 0.00006, 100 + k);
    write('SPY', 0.0003, 7);
    return dir;
}

const ARCHIVE = makeArchive();

function candidateFile(ids) {
    const p = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mom-aday-')), 'aday.json');
    fs.writeFileSync(p, JSON.stringify({ ids }));
    return p;
}

const lockDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mom-kilit-'));

test('parseMomentumArgs: bayraklar', () => {
    const a = parseMomentumArgs(['--dir', 'x', '--split', 'forward', '--from', '2027-01-01', '--candidate', 'c.json', '--min-bars', '600', '--force-final', '--out', 'o', '--bootstrap', '50', '--symbols-file', 's.txt', '--exclude-file', 'e.txt']);
    assert.equal(a.dir, 'x');
    assert.equal(a.split, 'forward');
    assert.equal(a.from, '2027-01-01');
    assert.equal(a.candidate, 'c.json');
    assert.equal(a.minBars, 600);
    assert.equal(a.forceFinal, true);
    assert.equal(a.out, 'o');
    assert.equal(a.bootstrap, 50);
    assert.equal(a.symbolsFile, 's.txt');
    assert.equal(a.excludeFile, 'e.txt');
    assert.equal(parseMomentumArgs(['--dir', 'x']).split, 'tune');
    assert.throws(() => parseMomentumArgs(['--split', 'oos']), /split/);
});

test('tune: 2023 sonrası işlem yok, aday alanı var', async () => {
    const { report, markdown } = await runMomentumBenchmark({ dir: ARCHIVE, split: 'tune', bootstrap: 50, silent: true, lockDir: lockDir() });
    assert.equal(report.meta.split, 'tune');
    assert.equal(report.variants.length, 14);
    for (const v of report.variants) {
        for (const t of v.sampleTrades || []) assert.ok(t.entryTime < TUNE_MAX_TIME);
        assert.ok(v.lastEntryTime === null || v.lastEntryTime < TUNE_MAX_TIME);
    }
    assert.ok(report.variants.some(v => v.stats.all.trades > 0));
    assert.deepEqual(Object.keys(report.candidates).sort(), ['G', 'M']);
    assert.match(markdown, /## Varyantlar/);
    assert.match(markdown, /## Seçilen aday/);
    assert.match(markdown, /## Klasik momentum portföyü/);
});

test('final: aday dosyası yoksa başlamaz', async () => {
    await assert.rejects(runMomentumBenchmark({ dir: ARCHIVE, split: 'final', bootstrap: 20, silent: true, lockDir: lockDir() }), /Aday dosyası gerekli/);
});

test('final: ikinci koşu kilitle reddedilir', async () => {
    const ld = lockDir();
    const cand = candidateFile(['m_126_20_enter']);
    const { report, markdown } = await runMomentumBenchmark({ dir: ARCHIVE, split: 'final', candidate: cand, bootstrap: 20, silent: true, lockDir: ld });
    assert.ok(fs.existsSync(path.join(ld, '.final-1d-momentum.lock')));
    assert.deepEqual(report.variants.map(v => v.id), ['m_126_20_enter']);
    assert.ok(report.verdict.m_126_20_enter);
    assert.match(markdown, /## Başarı ölçütü/);
    await assert.rejects(runMomentumBenchmark({ dir: ARCHIVE, split: 'final', candidate: cand, bootstrap: 20, silent: true, lockDir: ld }), /son sınav zaten koşuldu/);
});

test('final: ızgarada olmayan aday reddedilir', async () => {
    await assert.rejects(runMomentumBenchmark({ dir: ARCHIVE, split: 'final', candidate: candidateFile(['yok']), bootstrap: 20, silent: true, lockDir: lockDir() }), /ızgarada yok/);
});

test('forward: 30\'dan az işlemde yetersiz veri', async () => {
    const ld = lockDir();
    const { report } = await runMomentumBenchmark({ dir: ARCHIVE, split: 'forward', from: '2026-06-01', candidate: candidateFile(['m_126_20_enter']), bootstrap: 20, silent: true, lockDir: ld });
    const v = report.verdict.m_126_20_enter;
    assert.equal(v.passed, false);
    assert.equal(v.insufficient, true);
    assert.ok(fs.existsSync(path.join(ld, '.final-1d-momentum-forward.lock')));
    await assert.rejects(runMomentumBenchmark({ dir: ARCHIVE, split: 'forward', candidate: candidateFile(['m_126_20_enter']), bootstrap: 20, silent: true, lockDir: lockDir() }), /--from/);
});
