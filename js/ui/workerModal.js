// Worker Ayarla penceresi: adres, test, kaydet, Worker kodunu kopyala.
import { createWorkerClient, parseWorkerUrl } from '../data/workerClient.js?v=20261211a12';
import { $, showToast } from './dom.js?v=20261211a12';

const CODE_URL = new URL('../../worker/index.js', import.meta.url);
const HATA = {
    'worker-yok': 'Geçerli bir https:// adresi yazın.',
    ag: "Worker'a ulaşılamadı. Adres doğru mu, Deploy edildi mi?",
    http: 'Worker hata döndürdü. Kod güncel mi, bu site için izin var mı?',
    bulunamadi: 'Worker yanıt verdi ama Yahoo verisi gelmedi.'
};

export function bindWorkerModal({ getUrl, onSave }) {
    const modal = $('workerModal');
    const input = $('workerUrlInput');
    const result = $('workerTestResult');
    let code = null;

    function setResult(text, ok) {
        result.textContent = text;
        result.className = `text-xs min-h-[1rem] ${ok === true ? 'text-emerald-400' : ok === false ? 'text-rose-400' : 'text-slate-500'}`;
    }
    function close() {
        modal.classList.add('hidden');
    }
    function open() {
        input.value = getUrl() || '';
        setResult('', null);
        $('workerCodeText').classList.add('hidden');
        modal.classList.remove('hidden');
        modal.querySelector('[role="dialog"]').focus();
        if (code === null) {
            fetch(CODE_URL, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : null)).then(t => { code = t; }).catch(() => {});
        }
    }
    function showCode() {
        const ta = $('workerCodeText');
        ta.value = code || 'Kod yüklenemedi; worker/index.js dosyasını depodan alın.';
        ta.classList.remove('hidden');
        ta.focus();
        ta.select();
    }

    $('workerBtn').addEventListener('click', open);
    $('workerCloseBtn').addEventListener('click', close);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.classList.contains('hidden')) close(); });

    $('workerTestBtn').addEventListener('click', async () => {
        const url = parseWorkerUrl(input.value);
        const client = createWorkerClient({ getUrl: () => url });
        setResult('Deneniyor…', null);
        try {
            const h = await client.health();
            const r = await client.chart('SPY', '1d', '5d');
            if (!r.bars.length) throw Object.assign(new Error(), { kod: 'bulunamadi' });
            setResult(`Çalışıyor (sürüm ${String(h?.surum ?? '?')})`, true);
        } catch (e) {
            setResult(HATA[e?.kod] || HATA.ag, false);
        }
    });
    $('workerSaveBtn').addEventListener('click', () => {
        const raw = input.value.trim();
        const url = parseWorkerUrl(raw);
        if (raw && !url) { setResult(HATA['worker-yok'], false); return; }
        onSave(url);
        close();
        showToast(url ? 'Worker adresi kaydedildi.' : 'Worker adresi silindi.');
    });
    $('workerCopyBtn').addEventListener('click', () => {
        // Safari: panoya yazma tıklamayla aynı görevde olmalı; kod pencere açılırken önceden okundu.
        if (!code || !navigator.clipboard?.writeText) { showCode(); return; }
        navigator.clipboard.writeText(code).then(() => showToast('Worker kodu kopyalandı.'), showCode);
    });

    return { open };
}
