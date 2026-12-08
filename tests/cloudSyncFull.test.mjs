import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    DEFAULT_OPTS,
    DEFAULT_RADAR_PREFS,
    DEFAULT_PORTFOLIO_BT_CFG,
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
        forecastHorizon: 20,
        opts: { supertrend: false, trend: true, rogue: true },
        radarPrefs: {
            universe: 'US_SECTORS',
            preset: 'double',
            dirFilter: 'all',
            sortBy: 'mcEdge',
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
    assert.equal(clean.aiMode, 'fast');
    assert.equal(clean.forecastHorizon, 20);
    assert.equal(clean.opts.supertrend, false);
    assert.equal('rogue' in clean.opts, false);
    assert.deepEqual(clean.radarPrefs, {
        universe: 'us_sectors',
        preset: 'double',
        dirFilter: 'all',
        sortBy: 'mcEdge'
    });
    assert.deepEqual(clean.portfolioBtCfg, {
        exitMode: 'fixed',
        maxConcurrent: 8,
        maxPerSector: 3,
        riskPct: 1.5,
        initialCapital: 25000,
        regimeGate: 'strict',
        vixMax: 25,
        dirFilter: 'bull',
        minQuality: 80,
        minVolRatio: 1.2
    });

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
        },
        portfolioBtCfg: {
            exitMode: 'yolo',
            maxConcurrent: 999,
            maxPerSector: -5,
            riskPct: 50,
            initialCapital: 5,
            regimeGate: 'invalid',
            vixMax: 500,
            dirFilter: 'none',
            minQuality: 200
        }
    }, 'uid_test_2');

    assert.equal(invalid.portfolioProfile, 'P1_BALANCED');
    assert.equal(invalid.hybridExit4h, false);
    assert.equal(invalid.riskSizingMode, 'budget');
    assert.equal(invalid.aiMode, 'committee');
    assert.equal(invalid.forecastHorizon, 10);
    assert.equal(invalid.opts.supertrend, true);
    assert.deepEqual(invalid.radarPrefs, DEFAULT_RADAR_PREFS);
    assert.deepEqual(invalid.portfolioBtCfg, {
        exitMode: 'runner',
        maxConcurrent: 50,
        maxPerSector: 0,
        riskPct: 10,
        initialCapital: 100,
        regimeGate: 'flexible',
        vixMax: 100,
        dirFilter: 'bull',
        minQuality: 98,
        minVolRatio: 1.2
    });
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
        forecastHorizon: 5,
        radarPrefs: { universe: 'sp500_top', preset: 'all', dirFilter: 'bull', sortBy: 'rr' },
        portfolioBtCfg: { ...DEFAULT_PORTFOLIO_BT_CFG, maxPerSector: 3, exitMode: 'fixed' }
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
    assert.equal(merged.resolved.aiMode, 'fast');
    assert.equal(merged.resolved.forecastHorizon, 5);
    assert.equal(merged.resolved.radarPrefs.universe, 'sp500_top');
    assert.equal(merged.resolved.portfolioBtCfg.maxPerSector, 3);

    // Merging a legacy cloud doc with empty local settings fills all safe defaults
    const mergedDefaults = mergeSettingsWithCloud({}, legacyCloud);
    assert.equal(mergedDefaults.resolved.opts.supertrend, true);
    assert.equal(mergedDefaults.resolved.portfolioProfile, 'P1_BALANCED');
    assert.equal(mergedDefaults.resolved.hybridExit4h, false);
    assert.equal(mergedDefaults.resolved.riskSizingMode, 'budget');
    assert.equal(mergedDefaults.resolved.aiMode, 'committee');
    assert.equal(mergedDefaults.resolved.forecastHorizon, 10);
    assert.deepEqual(mergedDefaults.resolved.radarPrefs, DEFAULT_RADAR_PREFS);
    assert.deepEqual(mergedDefaults.resolved.portfolioBtCfg, DEFAULT_PORTFOLIO_BT_CFG);

    // stripExtendedSettings removes all extended keys for legacy Firestore rules fallback
    const clean = sanitizeSettingsPayload(merged.resolved, 'uid_legacy');
    const stripped = stripExtendedSettings(clean);
    assert.equal('supertrend' in stripped.opts, false);
    assert.equal('forecastCone' in stripped.opts, false);
    for (const k of ['aiProvider', 'portfolioProfile', 'hybridExit4h', 'riskSizingMode', 'aiMode', 'forecastHorizon', 'radarPrefs', 'portfolioBtCfg']) {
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
        { ...base, aiMode: 'fast' },
        { ...base, forecastHorizon: 20 },
        { ...base, opts: { ...base.opts, supertrend: false } },
        { ...base, radarPrefs: { ...base.radarPrefs, universe: 'sp500_top' } },
        { ...base, portfolioBtCfg: { ...base.portfolioBtCfg, maxPerSector: 3 } }
    ];

    for (const m of mutations) {
        assert.notEqual(settingsFingerprint(m), baseFp);
    }

    // Verify firestore.rules permits all new fields
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rulesText = fs.readFileSync(rulesPath, 'utf8');
    for (const key of ['supertrend', 'portfolioProfile', 'hybridExit4h', 'riskSizingMode', 'aiMode', 'forecastHorizon', 'radarPrefs', 'portfolioBtCfg']) {
        assert.ok(rulesText.includes(`'${key}'`), `firestore.rules must allow '${key}'`);
    }
});
