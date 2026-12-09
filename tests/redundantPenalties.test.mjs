import test from 'node:test';
import assert from 'node:assert/strict';
import { applySignalSafetyCaps, calcSignalQualityModifiers } from '../js/patternEngine.js';
import { RADAR_READY_MIN_SCORE, isRadarItemActionable } from '../js/radarUniverses.js';
import { SIGNAL_SCORE_COMPONENTS } from '../js/signalPipeline.js';

// Testere (−6), tükeniş (−8), kırılım sonrası ters mum (−8) ve geçmiş test geri bildirimi (±4) puan
// katkıları kaldırıldı. Bu test, kaldırmanın güvenli olduğu varsayımını kilitler: bu durumlardaki sinyaller
// güvenlik tavanları / "geç giriş" kuralıyla ham puandan bağımsız olarak 70+ eşiğinin altında kalır.
const pat = { breakoutIdx: 25, breakoutDir: 'bull', isWeakBreakout: false, isWeakCloseTrap: false, isExhaustionBreakout: false };

test('Gereksiz cezalar: tavanlar 70+ eşiğini ham puandan bağımsız olarak engeller', () => {
    const exhaustion = applySignalSafetyCaps({ rawScore: 100, pat: { ...pat, isExhaustionBreakout: true } });
    const chop = applySignalSafetyCaps({ rawScore: 100, pat, qualMods: { chopShieldTriggered: true, isMeanRevertingChop: true } });
    const counterCandle = applySignalSafetyCaps({ rawScore: 100, pat, candle: { postBreakoutWarning: { name: 'Ayı Yutan' } } });
    for (const capped of [exhaustion, chop, counterCandle]) {
        assert.ok(capped.totalScore < RADAR_READY_MIN_SCORE, `tavan ${capped.totalScore} < ${RADAR_READY_MIN_SCORE}`);
    }
});

test('Gereksiz cezalar: tükeniş kırılımı "geç giriş" durumunda olduğu için radarda işleme alınmaz', () => {
    const item = { error: null, pat: { ...pat, isExhaustionBreakout: true }, plan: { priceStatus: { code: 'late_entry' } }, statusCode: 'late_entry' };
    assert.equal(isRadarItemActionable(item), false);
});

test('Gereksiz cezalar: bayraklar korunur, puan katkısı yoktur; ablasyon listesinde yer almazlar', () => {
    const chopProfile = { ready: true, isMeanReverting: true, er: 0.1, vr: 0.6 };
    const flagged = calcSignalQualityModifiers({
        pat: { ...pat, isExhaustionBreakout: true },
        dir: 'bull',
        adxLast: { adx: 15, dir: 'bull' },
        chopProfile,
        postBreakoutCandleWarning: true,
        btFeedback: { mod: -4, status: 'weak', label: '⚠ Formasyon Geçmişi Zayıf' }
    });
    const plain = calcSignalQualityModifiers({ pat, dir: 'bull', adxLast: { adx: 15, dir: 'bull' } });
    assert.equal(flagged.chopShieldTriggered, true);
    assert.equal(flagged.isExhaustionBreakout, true);
    assert.equal(flagged.postBreakoutCandleWarning, true);
    assert.equal(flagged.btStatus, 'weak');
    assert.equal(flagged.btMod, 0);
    assert.equal(flagged.regimeMod, plain.regimeMod);
    assert.equal(flagged.qualityMod, plain.qualityMod);
    assert.equal(flagged.totalMod, plain.totalMod);
    const keys = SIGNAL_SCORE_COMPONENTS.map(c => c.key);
    for (const k of ['chopPenalty', 'exhaustion', 'postBreakoutCandle', 'btFeedback']) assert.ok(!keys.includes(k), k);
});
