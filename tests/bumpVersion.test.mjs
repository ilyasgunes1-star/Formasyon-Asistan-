import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nextVersion, readCurrentVersion, rewriteHtml, rewriteJs, applyVersion } from '../scripts/bumpVersion.mjs';

test('nextVersion: yeni gün 1\'den başlar, aynı gün sırayı artırır', () => {
    const day = new Date('2026-12-09T10:00:00Z');
    assert.equal(nextVersion('20261208b1', day), '20261209a1');
    assert.equal(nextVersion('20261209a1', day), '20261209a2');
    assert.equal(nextVersion('20261209a9', day), '20261209a10');
    assert.equal(nextVersion(null, day), '20261209a1');
});

test('rewriteHtml yalnızca yerel bağlantıların sürümünü değiştirir', () => {
    const html = [
        '<script type="module" src="js/app.js?v=OLD"></script>',
        '<link rel="stylesheet" href="css/tailwind.css?v=OLD">',
        '<script src="https://cdn.example.com/lib.js?v=3"></script>',
        '<a href="//cdn.example.com/x.css?v=9">'
    ].join('\n');
    const out = rewriteHtml(html, 'NEW');
    assert.match(out, /js\/app\.js\?v=NEW/);
    assert.match(out, /css\/tailwind\.css\?v=NEW/);
    assert.match(out, /lib\.js\?v=3/);
    assert.match(out, /x\.css\?v=9/);
    assert.equal(readCurrentVersion(out), 'NEW');
});

test('rewriteJs statik ve dinamik göreli import\'ları günceller, paket import\'larına dokunmaz', () => {
    const src = [
        "import { a } from './a.js?v=OLD';",
        "import {\n    b\n} from '../ui/b.js?v=OTHER';",
        "const m = await import('./lazy.js?v=OLD');",
        "import x from 'node:fs';",
        "const s = 'metin ./a.js?v=OLD';"
    ].join('\n');
    const out = rewriteJs(src, 'NEW');
    assert.match(out, /'\.\/a\.js\?v=NEW'/);
    assert.match(out, /'\.\.\/ui\/b\.js\?v=NEW'/);
    assert.match(out, /'\.\/lazy\.js\?v=NEW'/);
    assert.match(out, /'node:fs'/);
    assert.match(out, /'metin \.\/a\.js\?v=OLD'/, 'import olmayan metin değişmemeli');
});

test('applyVersion tüm dosyaları tutarlı hale getirir ve tekrar çalıştırınca değişiklik yapmaz', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bump-'));
    fs.mkdirSync(path.join(root, 'js/features'), { recursive: true });
    fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="js/app.js?v=A"></script>');
    fs.writeFileSync(path.join(root, 'js/app.js'), "import { f } from './features/f.js?v=A';");
    fs.writeFileSync(path.join(root, 'js/features/f.js'), "import { g } from '../g.js?v=STALE';\nexport const f = 1;");
    fs.writeFileSync(path.join(root, 'js/g.js'), 'export const g = 1;');

    assert.deepEqual(applyVersion(root, 'A', { dryRun: true }), ['js/features/f.js'], '--check eski etiketi bulmalı');
    const changed = applyVersion(root, 'B');
    assert.deepEqual(changed.sort(), ['index.html', 'js/app.js', 'js/features/f.js']);
    assert.match(fs.readFileSync(path.join(root, 'js/features/f.js'), 'utf8'), /g\.js\?v=B/);
    assert.deepEqual(applyVersion(root, 'B'), []);
    assert.throws(() => applyVersion(root, 'kötü sürüm!'));
});
