import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Tarayıcı modülleri URL'ye göre tanır: aynı dosya farklı ?v= ekiyle içe aktarılırsa
// iki ayrı kopya yüklenir ve modül içi önbellek/durum bölünür.
// Bu test, js/ altındaki tüm göreli içe aktarmaların index.html'deki sürümü kullandığını doğrular.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function listJsFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return listJsFiles(p);
        return e.name.endsWith('.js') ? [p] : [];
    });
}

test('tüm modül içe aktarmaları index.html ile aynı ?v= sürümünü kullanır', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const m = html.match(/js\/app\.js\?v=([\w.-]+)/);
    assert.ok(m, 'index.html içinde app.js?v= bulunamadı');
    const version = m[1];

    const problems = [];
    for (const file of listJsFiles(path.join(root, 'js'))) {
        const src = fs.readFileSync(file, 'utf8');
        const re = /(?:from\s*|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
        let mm;
        while ((mm = re.exec(src))) {
            const spec = mm[1];
            const v = (spec.match(/\?v=([\w.-]+)/) || [])[1];
            if (v !== version) problems.push(`${path.relative(root, file)}: ${spec}`);
        }
    }
    assert.deepEqual(problems, [], `Sürümü ${version} olmayan içe aktarmalar bulundu`);
});
