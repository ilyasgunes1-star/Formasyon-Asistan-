import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    DEFAULT_OPTS,
    DEFAULT_RADAR_PREFS,
    sanitizeSettingsPayload,
    stripExtendedSettings,
    settingsFingerprint,
    mergeSettingsWithCloud
} from '../js/cloudSyncUtils.js';

test('Full Cloud Sync: sanitizes all Faz 4 & UI preferences with strict bounds and safe defaults', () => {
    const dirty = {
        portfolioProfile: 'p2_growth',
        hybridExit4h: true,
        riskSizingMode: 'EQUITY',
        aiMode: 'FAST',
        aiProvider: 'gemini',
        forecastHorizon: 20,
        opts: { supertrend: false, trend: true, rogue: true },
        radarPrefs: {
            universe: 'US_SECTORS',
            preset: 'watchlist',
            dirFilter: 'all',
            sortBy: 'volRatio',
            extra: 'ignored'
        },
        portfolioBtCfg: {
            exitMode: 'fixed',
            maxConcurrent: 8,
            maxPerSector: 3,
            riskPct: 1.5,
            initialCapital: 25000,
            regimeGate: 'strict',
            vixMax: 25,
            dirFilter: 'bull',
            minQuality: 80,
            hack: 999
        }
    };

    const clean = sanitizeSettingsPayload(dirty, 'uid_test_1');
    assert.equal(clean.portfolioProfile, 'P2_GROWTH');
    assert.equal(clean.hybridExit4h, true);
    assert.equal(clean.riskSizingMode, 'equity');
    assert.equal('aiMode' in clean, false, 'aiMode artık senkronize edilmez');
    assert.equal('aiProvider' in clean, false, 'aiProvider artık senkronize edilmez');
    assert.equal('forecastHorizon' in clean, false, 'tahmin ufku artık senkronize edilmez');
    assert.equal(clean.opts.supertrend, false);
    assert.equal('rogue' in clean.opts, false);
    assert.deepEqual(clean.radarPrefs, {
        universe: 'us_sectors',
        preset: 'watchlist',
        dirFilter: 'all',
        sortBy: 'volRatio'
    });
    assert.equal('portfolioBtCfg' in clean, false, 'portföy simülasyonu ayarı artık senkronize edilmez');

    // Invalid / out-of-range values fall back safely
    const invalid = sanitizeSettingsPayload({
        portfolioProfile: 'P9_INVALID',
        hybridExit4h: 'yes',
        riskSizingMode: 'margin',
        aiMode: 'ultra',
        forecastHorizon: 99,
        opts: { supertrend: 'nope' },
        radarPrefs: {
            universe: '../bad$slug!',
            preset: 'unknown',
            dirFilter: 'sideways',
            sortBy: 'random'
        }
    }, 'uid_test_2');

    assert.equal(invalid.portfolioProfile, 'P1_BALANCED');
    assert.equal(invalid.hybridExit4h, false);
    assert.equal(invalid.riskSizingMode, 'budget');
    assert.equal(invalid.opts.supertrend, true);
    assert.deepEqual(invalid.radarPrefs, DEFAULT_RADAR_PREFS);
});

test('Full Cloud Sync: backwards compatibility with legacy cloud records and stripExtendedSettings fallback', () => {
    const legacyCloud = {
        favorites: ['AAPL', 'MSFT'],
        workerUrl: 'https://example.workers.dev',
        scaleMode: 'log',
        riskEquity: 20000,
        riskPct: 1,
        pivotN: 5,
        rsiPeriod: 14,
        opts: {
            trend: true, candle: true, rsiDiv: true, plan: true, mtf: true,
            mtfWalls: true, ema: true, pocVwap: true, bench: true, impact: true,
            strictTouches: false
        }
    };

    const localSettings = {
        favorites: ['NVDA'],
        scaleMode: 'log',
        riskEquity: 10000,
        riskPct: 1,
        pivotN: 5,
        rsiPeriod: 14,
        opts: { ...DEFAULT_OPTS, supertrend: false },
        portfolioProfile: 'P2_GROWTH',
        hybridExit4h: true,
        riskSizingMode: 'equity',
        aiMode: 'fast',
        radarPrefs: { universe: 'sp500_top', preset: 'all', dirFilter: 'bull', sortBy: 'rr2' }
    };

    // Merging a legacy cloud doc (missing new fields) preserves local preferences & defaults without crashing
    const merged = mergeSettingsWithCloud(localSettings, legacyCloud);
    assert.equal(merged.shouldUploadInitial, false);
    assert.equal(merged.shouldPatchCloud, true);
    assert.deepEqual(merged.resolved.favorites, ['AAPL', 'MSFT']);
    assert.equal(merged.resolved.opts.supertrend, false);
    assert.equal(merged.resolved.portfolioProfile, 'P2_GROWTH');
    assert.equal(merged.resolved.hybridExit4h, true);
    assert.equal(merged.resolved.riskSizingMode, 'equity');
    assert.equal('aiMode' in merged.resolved, false);
    assert.equal(merged.resolved.radarPrefs.universe, 'sp500_top');
    assert.equal(merged.resolved.radarPrefs.sortBy, 'rr2');

    // Merging a legacy cloud doc with empty local settings fills all safe defaults
    const mergedDefaults = mergeSettingsWithCloud({}, legacyCloud);
    assert.equal(mergedDefaults.resolved.opts.supertrend, true);
    assert.equal(mergedDefaults.resolved.portfolioProfile, 'P1_BALANCED');
    assert.equal(mergedDefaults.resolved.hybridExit4h, false);
    assert.equal(mergedDefaults.resolved.riskSizingMode, 'budget');
    assert.deepEqual(mergedDefaults.resolved.radarPrefs, DEFAULT_RADAR_PREFS);

    // stripExtendedSettings removes all extended keys for legacy Firestore rules fallback
    const clean = sanitizeSettingsPayload(merged.resolved, 'uid_legacy');
    const stripped = stripExtendedSettings(clean);
    assert.equal('supertrend' in stripped.opts, false);
    for (const k of ['portfolioProfile', 'hybridExit4h', 'riskSizingMode', 'radarPrefs']) {
        assert.equal(k in stripped, false, `stripExtendedSettings must remove ${k}`);
    }
});

test('Full Cloud Sync: settingsFingerprint reflects changes in every new preference and firestore.rules allows them', () => {
    const base = sanitizeSettingsPayload({}, 'uid_fp');
    const baseFp = settingsFingerprint(base);

    const mutations = [
        { ...base, portfolioProfile: 'P2_GROWTH' },
        { ...base, hybridExit4h: true },
        { ...base, riskSizingMode: 'equity' },
        { ...base, opts: { ...base.opts, supertrend: false } },
        { ...base, radarPrefs: { ...base.radarPrefs, universe: 'sp500_top' } },
        { ...base, radarPrefs: { ...base.radarPrefs, sortBy: 'rr2' } }
    ];

    for (const m of mutations) {
        assert.notEqual(settingsFingerprint(m), baseFp);
    }

    // Verify firestore.rules permits all new fields
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rulesText = fs.readFileSync(rulesPath, 'utf8');
    for (const key of ['supertrend', 'portfolioProfile', 'hybridExit4h', 'riskSizingMode', 'radarPrefs']) {
        assert.ok(rulesText.includes(`'${key}'`), `firestore.rules must allow '${key}'`);
    }
});
