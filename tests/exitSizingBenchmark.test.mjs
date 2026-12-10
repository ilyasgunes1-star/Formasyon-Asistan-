import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseExitSizingArgs, runExitSizingBenchmark, FORWARD_MIN_TRADES } from '../scripts/exitSizingBenchmark.mjs';
import { TUNE_MAX_TIME } from '../scripts/archiveBenchmark.mjs';

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/** 25 hisse + SPY, 2008–2026 iş günleri. */
function makeArchive() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-arsiv-'));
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
            const shock = (rnd() - 0.5) * 0.04;
            c = Math.max(1, prev * (1 + drift + shock));
            const o = prev * (1 + (c / prev - 1) * 0.5);
            const h = Math.max(o, c) * (1 + rnd() * 0.01);
            const l = Math.min(o, c) * (1 - rnd() * 0.01);
            return [t, +o.toFixed(4), +h.toFixed(4), +l.toFixed(4), +c.toFixed(4), 1e6];
        });
        fs.writeFileSync(path.join(dir, `${sym}.json`), JSON.stringify(rows));
    };
    for (let k = 0; k < 25; k++) write(`T${String(k).padStart(2, '0')}`, (k - 10) * 0.00006, 100 + k);
    write('SPY', 0.0003, 7);
    return dir;
}

const ARCHIVE = makeArchive();
const tmp = prefix => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
function candidateFile(obj) {
    const p = path.join(tmp('cb-aday-'), 'aday.json');
    fs.writeFileSync(p, JSON.stringify(obj));
    return p;
}
const CAND = { exitId: 'e0_mevcut', riskPct: 0.01, slots: 4, selectedAt: '2026-12-10' };

test('parseExitSizingArgs: bayraklar ve geçersiz split', () => {
    const a = parseExitSizingArgs(['--dir', 'x', '--split', 'pre', '--candidate', 'c.json', '--write-candidate', 'w.json', '--min-bars', '600', '--force-final', '--out', 'o', '--bootstrap', '50', '--symbols-file', 's.txt', '--exclude-file', 'e.txt', '--from', '2027-01-01', '--lock-dir', 'L']);
    assert.deepEqual(
        [a.dir, a.split, a.candidate, a.writeCandidate, a.minBars, a.forceFinal, a.out, a.bootstrap, a.symbolsFile, a.excludeFile, a.from, a.lockDir],
        ['x', 'pre', 'c.json', 'w.json', 600, true, 'o', 50, 's.txt', 'e.txt', '2027-01-01', 'L']
    );
    assert.equal(parseExitSizingArgs(['--dir', 'x']).split, 'tune');
    assert.throws(() => parseExitSizingArgs(['--split', 'final']), /split/);
});

test('tune: 6 çıkış, SPY ve SPY + 200 GO satırları, 2023 sonrası işlem yok; Aşama 2 yalnız çıkış seçildiyse', async () => {
    const { report, markdown } = await runExitSizingBenchmark({ dir: ARCHIVE, split: 'tune', bootstrap: 50, silent: true, lockDir: tmp('cb-kilit-') });
    assert.deepEqual(report.stage1.rows.map(r => r.exitId), ['e0_mevcut', 'h10', 'h20', 'h45', 't_atr', 't_st']);
    for (const r of report.stage1.rows) {
        assert.ok(r.stats.all.trades > 0, r.exitId);
        assert.ok(r.lastEntryTime < TUNE_MAX_TIME, r.exitId);
    }
    assert.ok(report.compare.spyBuyHold.union.cagr !== null);
    assert.ok(report.compare.spyTrend.union.cagr !== null);
    assert.equal(report.stage2 === null, report.stage1.selected === null);
    if (report.stage2) assert.equal(report.stage2.rows.length, 20);
    for (const h of ['## Sonuç', '## Aşama 1 — Çıkış teşhisi', '## Aşama 2 — Pozisyon büyüklüğü', '## Karşılaştırma', '## Ön sınav nasıl koşulur']) {
        assert.ok(markdown.includes(h), h);
    }
    if (!report.stage2) assert.match(markdown, /koşulmadı/);
});

test('tune: --write-candidate aday yoksa dosya yazmaz, varsa yazar; var olan dosyanın üzerine yazmaz', async () => {
    const out = path.join(tmp('cb-w-'), 'aday.json');
    const { report } = await runExitSizingBenchmark({ dir: ARCHIVE, split: 'tune', bootstrap: 20, silent: true, writeCandidate: out });
    const cand = report.stage2 ? report.stage2.candidate : null;
    assert.equal(fs.existsSync(out), Boolean(cand));
    if (cand) {
        const json = JSON.parse(fs.readFileSync(out, 'utf8'));
        assert.equal(json.exitId, report.stage1.selected);
        assert.equal(json.riskPct, cand.riskPct);
        await assert.rejects(runExitSizingBenchmark({ dir: ARCHIVE, split: 'tune', bootstrap: 20, silent: true, writeCandidate: out }), /zaten var/);
    }
});

test('pre: aday dosyası yoksa başlamaz; ızgarada olmayan aday reddedilir', async () => {
    await assert.rejects(runExitSizingBenchmark({ dir: ARCHIVE, split: 'pre', bootstrap: 20, silent: true, lockDir: tmp('cb-kilit-') }), /Aday dosyası gerekli/);
    await assert.rejects(runExitSizingBenchmark({ dir: ARCHIVE, split: 'pre', candidate: candidateFile({ ...CAND, slots: 5 }), silent: true, lockDir: tmp('cb-kilit-') }), /ızgarada yok/);
    await assert.rejects(runExitSizingBenchmark({ dir: ARCHIVE, split: 'pre', candidate: candidateFile({ ...CAND, exitId: 'h10' }), silent: true, lockDir: tmp('cb-kilit-') }), /ızgarada yok/);
});

test('pre: 2023 sonrası girişlerle bir kez koşar, kilit yazar; ikinci koşu reddedilir', async () => {
    const ld = tmp('cb-kilit-');
    const cand = candidateFile(CAND);
    const { report, markdown } = await runExitSizingBenchmark({ dir: ARCHIVE, split: 'pre', candidate: cand, silent: true, lockDir: ld });
    assert.ok(fs.existsSync(path.join(ld, '.final-1d-buyukluk-on.lock')));
    assert.ok(report.result.trades > 0);
    assert.ok(report.result.firstEntryTime >= TUNE_MAX_TIME);
    assert.deepEqual(report.verdict.checks.map(c => c.id), ['dd', 'sharpe', 'cagr']);
    assert.match(markdown, /## Sonuç/);
    await assert.rejects(runExitSizingBenchmark({ dir: ARCHIVE, split: 'pre', candidate: cand, silent: true, lockDir: ld }), /zaten koşuldu/);
});

test('forward: --from yoksa hata; az işlemde yetersiz veri', async () => {
    await assert.rejects(runExitSizingBenchmark({ dir: ARCHIVE, split: 'forward', candidate: candidateFile(CAND), silent: true, lockDir: tmp('cb-kilit-') }), /--from/);
    const ld = tmp('cb-kilit-');
    const { report } = await runExitSizingBenchmark({ dir: ARCHIVE, split: 'forward', from: '2026-06-01', candidate: candidateFile(CAND), silent: true, lockDir: ld });
    assert.equal(FORWARD_MIN_TRADES, 60);
    assert.equal(report.verdict.pass, false);
    assert.match(report.verdict.checks.find(c => c.id === 'count').detail, /yetersiz veri/);
    assert.ok(fs.existsSync(path.join(ld, '.final-1d-buyukluk-forward.lock')));
});
