#!/usr/bin/env node
// Önbellek kırıcı sürüm etiketini (?v=…) tek komutla günceller.
//
// Tarayıcılar ve GitHub Pages dosyaları önbelleğe alır; JS/CSS değiştiğinde kullanıcının yeni
// sürümü alması için index.html'deki ve tüm göreli import'lardaki ?v= ekinin değişmesi gerekir.
// Ayrıca aynı modül farklı eklerle içe aktarılırsa tarayıcı onu iki kez yükler (bkz.
// tests/moduleVersions.test.mjs). Bu betik hepsini tek seferde ve tutarlı biçimde günceller.
//
// Kullanım:
//   npm run bump-version              → bugünün tarihine göre yeni sürüm (ör. 20261209a1, aynı gün tekrar: 20261209a2)
//   npm run bump-version -- 20261224x → belirtilen sürüm
//   npm run bump-version -- --check   → yalnızca denetle; tutarsızlık varsa hata koduyla çık
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION_RE = /^[\w.-]+$/;

/** index.html'deki app.js etiketinden geçerli sürümü okur. */
export function readCurrentVersion(html) {
    const m = html.match(/js\/app\.js\?v=([\w.-]+)/);
    return m ? m[1] : null;
}

/** Bugünün tarihine göre bir sonraki sürüm: YYYYMMDD + 'a' + sıra. Aynı gün içinde sıra artar. */
export function nextVersion(current, now = new Date()) {
    const day = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
    const m = String(current || '').match(/^(\d{8})a(\d+)$/);
    const seq = m && m[1] === day ? Number(m[2]) + 1 : 1;
    return `${day}a${seq}`;
}

/** index.html içindeki yerel dosya bağlantılarının (src/href) ?v= ekini değiştirir. */
export function rewriteHtml(html, version) {
    return html.replace(/((?:src|href)=["'](?!https?:|\/\/)[^"'?]+)\?v=[\w.-]+/g, `$1?v=${version}`);
}

/** Bir JS dosyasındaki göreli import'ların (statik ve dinamik) ?v= ekini değiştirir. */
export function rewriteJs(src, version) {
    return src.replace(/((?:from\s*|import\s*\(\s*)['"]\.{1,2}\/[^'"?]+)\?v=[\w.-]+/g, `$1?v=${version}`);
}

function listJsFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return listJsFiles(p);
        return e.name.endsWith('.js') ? [p] : [];
    });
}

/** Tüm dosyalara sürümü uygular; değişen dosya listesini döndürür. dryRun'da yazmaz. */
export function applyVersion(root, version, { dryRun = false } = {}) {
    if (!VERSION_RE.test(version)) throw new Error(`Geçersiz sürüm: ${version}`);
    const changed = [];
    const targets = [[path.join(root, 'index.html'), rewriteHtml], ...listJsFiles(path.join(root, 'js')).map(f => [f, rewriteJs])];
    for (const [file, fn] of targets) {
        const before = fs.readFileSync(file, 'utf8');
        const after = fn(before, version);
        if (after !== before) {
            changed.push(path.relative(root, file));
            if (!dryRun) fs.writeFileSync(file, after);
        }
    }
    return changed;
}

function main(argv) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const current = readCurrentVersion(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
    if (!current) {
        console.error('index.html içinde js/app.js?v=… bulunamadı.');
        return 1;
    }
    if (argv.includes('--check')) {
        const stale = applyVersion(root, current, { dryRun: true });
        if (stale.length) {
            console.error(`Sürümü ${current} olmayan etiketler var:\n  ${stale.join('\n  ')}\nDüzeltmek için: npm run bump-version`);
            return 1;
        }
        console.log(`Tüm etiketler tutarlı: ${current}`);
        return 0;
    }
    const version = argv.find(a => !a.startsWith('-')) || nextVersion(current);
    const changed = applyVersion(root, version);
    console.log(`Sürüm ${current} → ${version} (${changed.length} dosya güncellendi)`);
    return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
