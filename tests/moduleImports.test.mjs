import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Tarayıcıda bir modül, hedefte bulunmayan bir ismi içe aktarırsa tüm modül zinciri
// yüklenmez ve uygulama hiç açılmaz. ESLint'in no-undef kuralı bunu yakalamaz.
// Bu test, js/ altındaki her göreli `import { a, b } from './x.js'` için
// hedef modülün o isimleri gerçekten dışa aktardığını doğrular.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function listJsFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return listJsFiles(p);
        return e.name.endsWith('.js') ? [p] : [];
    });
}

function stripComments(src) {
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function exportsOf(src) {
    const names = new Set();
    const s = stripComments(src);
    for (const m of s.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
    for (const m of s.matchAll(/^export\s*\{([^}]*)\}/gm)) {
        for (const part of m[1].split(',')) {
            const p = part.trim();
            if (!p) continue;
            const asMatch = p.match(/\bas\s+([A-Za-z_$][\w$]*)$/);
            names.add(asMatch ? asMatch[1] : p);
        }
    }
    if (/^export\s+default\b/m.test(s)) names.add('default');
    return names;
}

test('js/ altındaki tüm göreli içe aktarmalar hedef modülde dışa aktarılmıştır', () => {
    const files = listJsFiles(path.join(root, 'js'));
    const exportCache = new Map();
    const problems = [];
    for (const file of files) {
        const src = stripComments(fs.readFileSync(file, 'utf8'));
        for (const m of src.matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
            const target = path.resolve(path.dirname(file), m[2].split('?')[0]);
            if (!fs.existsSync(target)) {
                problems.push(`${path.relative(root, file)}: hedef dosya yok → ${m[2]}`);
                continue;
            }
            if (!exportCache.has(target)) exportCache.set(target, exportsOf(fs.readFileSync(target, 'utf8')));
            const exported = exportCache.get(target);
            for (const part of m[1].split(',')) {
                const name = part.trim().split(/\s+as\s+/)[0].trim();
                if (name && !exported.has(name)) {
                    problems.push(`${path.relative(root, file)}: '${name}' → ${path.relative(root, target)} içinde dışa aktarılmamış`);
                }
            }
        }
    }
    assert.deepEqual(problems, []);
});
