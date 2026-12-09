// =====================================================================
// UYGULAMA DURUMU
// Tek paylaşılan durum nesnesi. Modüller bu nesnenin alanlarını değiştirir;
// nesnenin kendisi yeniden atanmaz, böylece tüm içe aktaranlar aynı referansı görür.
// =====================================================================

import { STORAGE_WORKER_KEY, DEFAULT_WORKER_URL, STORAGE_SCALE_KEY } from './dataService.js?v=20261209a1';
import { DEFAULT_LONG_ONLY, DEFAULT_PORTFOLIO_PROFILE } from './strategyConfig.js?v=20261209a1';
import { STORAGE_AI_PROVIDER_KEY } from './aiAnalyst.js?v=20261209a1';
import { loadPatternReportStore } from './patternReportCard.js?v=20261209a1';

export const state = {
    symbol: 'NVDA',
    symbolInfo: null,
    timeframe: '1d',
    forecastHorizon: 10,
    radarPreset: 'ready',
    radarDirFilter: DEFAULT_LONG_ONLY ? 'bull' : 'all',
    radarSortBy: 'smart',
    portfolioProfile: DEFAULT_PORTFOLIO_PROFILE,
    hybridExit4h: false,
    flexibleMacroShield: null,
    sourceMode: 'yahoo',
    patternReportStore: loadPatternReportStore(),
    activePatternReportCard: null,
    activeSource: 'Worker / Yahoo',
    scaleMode: localStorage.getItem(STORAGE_SCALE_KEY) || 'log',
    mode: 'auto',
    pivotN: 5,
    rsiPeriod: 14,
    workerUrl: (localStorage.getItem(STORAGE_WORKER_KEY) || DEFAULT_WORKER_URL).trim(),
    favorites: [],
    binanceCatalog: [],
    bars: [],
    hasVolume: true,
    mtfData: null,
    benchData: null,
    benchBars: null,
    usTripleRegime: null,
    sectorReport: null,
    sectorCompassOpen: false,
    impactFeed: {
        loading: false,
        macroMap: {},
        fearGreed: null,
        fundingRate: null,
        newsData: null
    },
    impactTab: 'all',
    impactExpanded: false,
    manualPoints: [],
    analysis: null,
    loadSeq: 0,
    refreshTimer: null,
    countdownTimer: null,
    nextRefreshAt: 0,
    isSilentRefreshing: false,
    lastUpdatedTs: 0,
    acItems: [],
    acIndex: -1,
    acDebounce: null,
    acSeq: 0,
    glossaryCat: 'Tümü',
    charts: null,
    drawings: null,
    radarUniverse: 'nasdaq200',
    radarLastByCat: { favorites: 'favorites', us_core: 'nasdaq200', us_growth: 'us_thematic', us_etf: 'us_sectors' },
    radarResults: [],
    radarScanning: false,
    radarSeq: 0,
    radarAutoTimer: null,
    radarAlertedKeys: new Set(),
    radarBarsCache: new Map(),
    radarViewMode: 'live',
    radarAgentRunning: false,
    radarAgentSeq: 0,
    radarAgentSteps: [],
    radarAgentResult: null,
    batchBtEntries: [],
    batchBtBenchTimelines: {},
    batchBtVixTimeline: [],
    radarRegimeInfo: null,
    portfolioBtCfg: { exitMode: 'runner', maxConcurrent: 5, maxPerSector: 2, riskPct: 0.85, initialCapital: 10000, regimeGate: 'flexible', vixMax: 0, dirFilter: 'bull', minQuality: 0, minVolRatio: 1.2 },
    riskEquity: 1000,
    riskPct: 1,
    riskSizingMode: 'budget',
    riskScalingApplied: null,
    journal: [],
    journalViewMode: 'list',
    tradeCoachRunning: false,
    tradeCoachSeq: 0,
    tradeCoachSteps: [],
    tradeCoachResult: null,
    auditRecords: [],
    auditTab: 'summary',
    auditVerifying: false,
    auditAdvisorRunning: false,
    auditAdvisorResult: null,
    journalSnapshots: {},
    trackedFilter: 'all',
    expandedCardId: null,
    aiProvider: (() => {
        try {
            const p = localStorage.getItem(STORAGE_AI_PROVIDER_KEY);
            return ['auto', 'gemini', 'openai'].includes(p) ? p : 'auto';
        } catch (e) {
            return 'auto';
        }
    })(),
    aiLoading: false,
    aiMode: 'committee',
    aiProgressText: '',
    aiSeq: 0,
    aiCache: new Map(),
    committeeCache: new Map(),
    aiLastError: null
};
