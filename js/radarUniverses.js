// =====================================================================
// PİYASA TARAMA EVRENLERİ — KÜRESEL STANDART ENDEKSLER (14 EVREN / 5 KATEGORİ)
// =====================================================================

// 1) NASDAQ-100 (Resmî NDX — 100 hisse)
const RAW_NASDAQ_100 = [
    'AAPL', 'MSFT', 'NVDA', 'AMZN', 'META', 'AVGO', 'GOOGL', 'GOOG', 'TSLA', 'COST',
    'NFLX', 'AMD', 'TMUS', 'CSCO', 'PEP', 'LIN', 'ADBE', 'QCOM', 'TXN', 'INTU',
    'ISRG', 'AMGN', 'CMCSA', 'AMAT', 'HON', 'BKNG', 'VRTX', 'PANW', 'ADP', 'SBUX',
    'GILD', 'MU', 'ADI', 'LRCX', 'MELI', 'KLAC', 'SNPS', 'CDNS', 'REGN', 'MDLZ',
    'PYPL', 'CRWD', 'MAR', 'ASML', 'CTAS', 'ORLY', 'CSX', 'FTNT', 'PCAR', 'CHTR',
    'ABNB', 'ROP', 'NXPI', 'MRNA', 'MNST', 'AEP', 'PAYX', 'FANG', 'ROST', 'KDP',
    'FAST', 'ODFL', 'EA', 'CCEP', 'VRSK', 'EXC', 'XEL', 'KHC', 'DDOG', 'IDXX',
    'TEAM', 'BKR', 'GEHC', 'CTSH', 'CSGP', 'ON', 'DXCM', 'CDW', 'GFS', 'BIIB',
    'TTWO', 'WBD', 'ILMN', 'MCHP', 'ZS', 'TTD', 'MDB', 'PDD', 'AZN', 'ARM',
    'CEG', 'DASH', 'PLTR', 'APP', 'MSTR', 'AXON', 'SHOP', 'COIN', 'INTC', 'MRVL'
];

// 2) NASDAQ NEXT GENERATION 100 (Resmî NGX / QQQJ — NDX dışındaki en büyük 100 Nasdaq hissesi)
const RAW_NASDAQ_NEXT_100 = [
    'ALNY', 'NTAP', 'CHRW', 'DKNG', 'DOCU', 'DOX', 'DUOL', 'ENPH', 'ENTG', 'ERIE',
    'EWBC', 'EXPE', 'EXAS', 'EXEL', 'FFIV', 'FSLR', 'FTAI', 'GEN', 'GLPI', 'GNTX',
    'GRAB', 'HAS', 'HBAN', 'HOLX', 'HOOD', 'HQY', 'HSIC', 'IBKR', 'ICLR', 'INCY',
    'INSM', 'JBHT', 'JD', 'JKHY', 'LAMR', 'LNT', 'LOGI', 'LPLA', 'LSCC', 'LULU',
    'MANH', 'MAT', 'MEDP', 'MKSI', 'MKTX', 'MNDY', 'MPWR', 'NDAQ', 'NBIX', 'NTNX',
    'NTRS', 'NWSA', 'NXST', 'OKTA', 'OLED', 'ONB', 'OTEX', 'PAA', 'PCTY', 'PEGA',
    'PFG', 'PODD', 'POOL', 'PTC', 'REG', 'RGEN', 'RIVN', 'RKLB', 'RMBS', 'ROKU',
    'RPRX', 'RVMD', 'SAIA', 'SBAC', 'SFM', 'SIRI', 'SLM', 'SMCI', 'SMMT', 'SOFI',
    'SSNC', 'STLD', 'STX', 'SWKS', 'TECH', 'TER', 'TCOM', 'TLN', 'TROW', 'TRMB',
    'TSCO', 'TXRH', 'UAL', 'ULTA', 'UTHR', 'VRSN', 'VTRS', 'WDC', 'WWD', 'ZBRA'
];

// 3) S&P 100 (Resmî OEX — ABD'nin en büyük 100 dev şirketi)
const RAW_SP100_OEX = [
    'AAPL', 'ABBV', 'ABT', 'ACN', 'ADBE', 'AIG', 'AMD', 'AMGN', 'AMT', 'AMZN',
    'AVGO', 'AXP', 'BA', 'BAC', 'BK', 'BKNG', 'BLK', 'BMY', 'BRK-B', 'C',
    'CAT', 'CHTR', 'CL', 'CMCSA', 'COF', 'COP', 'COST', 'CRM', 'CSCO', 'CVS',
    'CVX', 'DE', 'DHR', 'DIS', 'DUK', 'EMR', 'FDX', 'GD', 'GE', 'GILD',
    'GM', 'GOOG', 'GOOGL', 'GS', 'HD', 'HON', 'IBM', 'INTC', 'INTU', 'ISRG',
    'JNJ', 'JPM', 'KHC', 'KO', 'LIN', 'LLY', 'LMT', 'LOW', 'MA', 'MCD',
    'MDLZ', 'MDT', 'MET', 'META', 'MMM', 'MO', 'MRK', 'MS', 'MSFT', 'NEE',
    'NFLX', 'NKE', 'NOW', 'NVDA', 'ORCL', 'PEP', 'PFE', 'PG', 'PLTR', 'PM',
    'PYPL', 'QCOM', 'RTX', 'SBUX', 'SCHW', 'SO', 'SPG', 'T', 'TGT', 'TMO',
    'TMUS', 'TSLA', 'TXN', 'UNH', 'UNP', 'UPS', 'USB', 'V', 'VZ', 'WMT'
];

// 4) S&P 500 TAM LİSTE (Resmî S&P 500 endeks bileşenleri — ~500 aktif Yahoo Finance hissesi)
const RAW_SP500_FULL = [
    'A', 'AAPL', 'ABBV', 'ABNB', 'ABT', 'ACGL', 'ACN', 'ADBE', 'ADI', 'ADM',
    'ADP', 'ADSK', 'AEE', 'AEP', 'AES', 'AFL', 'AIG', 'AIZ', 'AJG', 'AKAM',
    'ALB', 'ALGN', 'ALL', 'ALLE', 'AMAT', 'AMCR', 'AMD', 'AME', 'AMGN', 'AMP',
    'AMT', 'AMZN', 'ANET', 'AON', 'AOS', 'APA', 'APD', 'APH', 'APO', 'APTV',
    'ARE', 'ATO', 'AVB', 'AVGO', 'AVY', 'AWK', 'AXON', 'AXP', 'AZO', 'BA',
    'BAC', 'BALL', 'BAX', 'BBY', 'BDX', 'BEN', 'BF-B', 'BG', 'BIIB', 'BK',
    'BKNG', 'BKR', 'BLDR', 'BLK', 'BMY', 'BR', 'BRK-B', 'BRO', 'BSX', 'BX',
    'BXP', 'C', 'CAG', 'CAH', 'CARR', 'CAT', 'CB', 'CBOE', 'CBRE', 'CCI',
    'CCL', 'CDNS', 'CDW', 'CE', 'CEG', 'CF', 'CFG', 'CHD', 'CHRW', 'CHTR',
    'CI', 'CINF', 'CL', 'CLX', 'CMCSA', 'CME', 'CMG', 'CMI', 'CMS', 'CNC',
    'CNP', 'COF', 'COIN', 'COO', 'COP', 'COR', 'COST', 'CPAY', 'CPB', 'CPRT',
    'CPT', 'CRL', 'CRM', 'CRWD', 'CSCO', 'CSGP', 'CSX', 'CTAS', 'CTRA', 'CTSH',
    'CTVA', 'CVS', 'CVX', 'CZR', 'D', 'DAL', 'DASH', 'DAY', 'DD', 'DDOG',
    'DE', 'DECK', 'DELL', 'DG', 'DGX', 'DHI', 'DHR', 'DIS', 'DLR', 'DLTR',
    'DOC', 'DOV', 'DOW', 'DPZ', 'DRI', 'DTE', 'DUK', 'DVA', 'DVN', 'DXCM',
    'EA', 'EBAY', 'ECL', 'ED', 'EFX', 'EG', 'EIX', 'EL', 'ELV', 'EMN',
    'EMR', 'ENPH', 'EOG', 'EPAM', 'EQIX', 'EQR', 'EQT', 'ERIE', 'ES', 'ESS',
    'ETN', 'ETR', 'EVRG', 'EW', 'EXC', 'EXE', 'EXPD', 'EXPE', 'EXR', 'F',
    'FANG', 'FAST', 'FCX', 'FDS', 'FDX', 'FE', 'FFIV', 'FI', 'FICO', 'FIS',
    'FITB', 'FMC', 'FOX', 'FOXA', 'FRT', 'FSLR', 'FTNT', 'FTV', 'GD', 'GDDY',
    'GE', 'GEHC', 'GEN', 'GEV', 'GILD', 'GIS', 'GL', 'GLW', 'GM', 'GNRC',
    'GOOG', 'GOOGL', 'GPC', 'GPN', 'GRMN', 'GS', 'GWW', 'HAL', 'HAS', 'HBAN',
    'HCA', 'HD', 'HIG', 'HII', 'HLT', 'HOLX', 'HON', 'HPE', 'HPQ', 'HRL',
    'HSIC', 'HST', 'HSY', 'HUBB', 'HUM', 'HWM', 'IBM', 'ICE', 'IDXX', 'IEX',
    'IFF', 'INCY', 'INTC', 'INTU', 'INVH', 'IP', 'IQV', 'IR', 'IRM', 'ISRG',
    'IT', 'ITW', 'IVZ', 'J', 'JBHT', 'JBL', 'JCI', 'JKHY', 'JNJ', 'JPM',
    'KDP', 'KEY', 'KEYS', 'KHC', 'KIM', 'KKR', 'KLAC', 'KMB', 'KMI', 'KMX',
    'KO', 'KR', 'KVUE', 'L', 'LDOS', 'LEN', 'LH', 'LHX', 'LII', 'LIN',
    'LKQ', 'LLY', 'LMT', 'LNT', 'LOW', 'LRCX', 'LULU', 'LUV', 'LVS', 'LW',
    'LYB', 'LYV', 'MA', 'MAA', 'MAR', 'MAS', 'MCD', 'MCHP', 'MCK', 'MCO',
    'MDLZ', 'MDT', 'MET', 'META', 'MGM', 'MHK', 'MKC', 'MKTX', 'MLM', 'MMC',
    'MMM', 'MNST', 'MO', 'MOH', 'MOS', 'MPC', 'MPWR', 'MRK', 'MRNA', 'MS',
    'MSCI', 'MSFT', 'MSI', 'MTB', 'MTCH', 'MTD', 'MU', 'NCLH', 'NDAQ', 'NDSN',
    'NEE', 'NEM', 'NFLX', 'NI', 'NKE', 'NOC', 'NOW', 'NRG', 'NSC', 'NTAP',
    'NTRS', 'NUE', 'NVDA', 'NVR', 'NWS', 'NWSA', 'NXPI', 'O', 'ODFL', 'OKE',
    'OMC', 'ON', 'ORCL', 'ORLY', 'OTIS', 'OXY', 'PANW', 'PAYC', 'PAYX', 'PCAR',
    'PCG', 'PEG', 'PEP', 'PFE', 'PFG', 'PG', 'PGR', 'PH', 'PHM', 'PKG',
    'PLD', 'PLTR', 'PM', 'PNC', 'PNR', 'PNW', 'PODD', 'POOL', 'PPG', 'PPL',
    'PRU', 'PSA', 'PSX', 'PTC', 'PWR', 'PYPL', 'QCOM', 'RCL', 'REG', 'REGN',
    'RF', 'RJF', 'RL', 'RMD', 'ROK', 'ROL', 'ROP', 'ROST', 'RSG', 'RTX',
    'RVTY', 'SBAC', 'SBUX', 'SCHW', 'SHW', 'SJM', 'SLB', 'SMCI', 'SNA', 'SNPS',
    'SO', 'SOLV', 'SPG', 'SPGI', 'SRE', 'STE', 'STLD', 'STT', 'STX', 'STZ',
    'SW', 'SWK', 'SWKS', 'SYF', 'SYK', 'SYY', 'T', 'TAP', 'TDG', 'TDY',
    'TECH', 'TEL', 'TER', 'TFC', 'TFX', 'TGT', 'TJX', 'TKO', 'TMO', 'TMUS',
    'TPL', 'TPR', 'TRGP', 'TRMB', 'TROW', 'TRV', 'TSCO', 'TSLA', 'TSN', 'TT',
    'TTD', 'TTWO', 'TXN', 'TXT', 'TYL', 'UAL', 'UBER', 'UDR', 'UHS', 'ULTA',
    'UNH', 'UNP', 'UPS', 'URI', 'USB', 'V', 'VICI', 'VLO', 'VLTO', 'VMC',
    'VRSK', 'VRSN', 'VRTX', 'VST', 'VTR', 'VTRS', 'VZ', 'WAB', 'WAT', 'WBD',
    'WDAY', 'WDC', 'WEC', 'WELL', 'WFC', 'WM', 'WMB', 'WMT', 'WRB', 'WSM',
    'WST', 'WTW', 'WY', 'WYNN', 'XEL', 'XOM', 'XYL', 'YUM', 'ZBH', 'ZBRA',
    'ZTS'
];

// 5) ABD ORTA / KÜÇÜK ÖLÇEK LİDERLERİ (Russell 2000 & S&P MidCap 400 — 250 yüksek likiditeli büyüme/momentum hissesi)
const RAW_US_MID_SMALL_100 = [
    'AFRM', 'AI', 'ALAB', 'ANF', 'APPF', 'AR', 'AROC', 'ASTS', 'ATI', 'AVAV',
    'AXSM', 'BROS', 'BURL', 'BWXT', 'CART', 'CAVA', 'CELH', 'CFLT', 'CHWY', 'CLF',
    'CLSK', 'CNX', 'COHR', 'CRDO', 'CRS', 'CRSP', 'CVNA', 'CW', 'CYBR', 'DINO',
    'DT', 'ELF', 'EME', 'ENVX', 'ESTC', 'EXLS', 'FICO', 'FIX', 'FIVE', 'FLEX',
    'FN', 'FROG', 'GME', 'GTLB', 'HIMS', 'HL', 'HUT', 'IOT', 'IONQ', 'IREN',
    'JOBY', 'KBH', 'KNSL', 'KTOS', 'KVYO', 'LITE', 'LNTH', 'LUNR', 'LYFT', 'MARA',
    'MHO', 'MOD', 'MP', 'MTZ', 'NET', 'NVT', 'NXT', 'OKLO', 'ONON', 'OSCR',
    'PATH', 'PCVX', 'PINS', 'PIPR', 'PL', 'PSN', 'QBTS', 'QUBT', 'RDDT', 'RGTI',
    'RIOT', 'ROIV', 'RXRX', 'S', 'SAIC', 'SE', 'SHAK', 'SMR', 'SNAP', 'SNOW',
    'SOUN', 'SPOT', 'XYZ', 'TOST', 'TREX', 'TWLO', 'U', 'UPST', 'WING', 'XPO'
];

const RAW_US_MID_SMALL_NEXT_150 = [
    // Sanayi, Altyapı, Havacılık & Enerji Ekipmanları (30)
    'AA', 'AAON', 'ACHR', 'ACM', 'AGCO', 'AIR', 'ALV', 'APG', 'ARLP', 'ASGN',
    'ATKR', 'AYI', 'BC', 'BE', 'BWA', 'CAR', 'CCJ', 'CENX', 'CLH', 'CMC',
    'CNM', 'CWAN', 'DY', 'ENS', 'ESE', 'FLNC', 'FLR', 'FLS', 'LEU', 'UEC',
    // Yarı İletken, Donanım, Optik & Bulut Altyapısı (30)
    'ACLS', 'AMBA', 'AMKR', 'APLD', 'ASAN', 'BILL', 'BOX', 'BRZE', 'CAMT', 'CCCS',
    'CIFR', 'CLS', 'CNXC', 'CORZ', 'DBX', 'DOCN', 'DOCU', 'FOUR', 'FRSH', 'FSLY',
    'GCT', 'GLOB', 'HLIT', 'KLIC', 'LASR', 'LSCC', 'MATX', 'MTSI', 'MXL', 'ONTO',
    // Yazılım, Siber Güvenlik, İnternet & Depolama (30)
    'NBIS', 'NCNO', 'NTNX', 'NYT', 'OKTA', 'PAYO', 'PCTY', 'PEGA', 'PLTK', 'PRGS',
    'QLYS', 'RBLX', 'RBRK', 'RMBS', 'RNG', 'ROKU', 'RPAY', 'SANM', 'SITM', 'SMTC',
    'SN', 'SNDK', 'SPT', 'TENB', 'TTMI', 'TWST', 'UI', 'VECO', 'VRT', 'WULF',
    // Finans, Fintech & Yatırım Bankacılığı (20)
    'AFG', 'ALLY', 'AMG', 'ARES', 'AX', 'BHF', 'BOKF', 'CADE', 'CBSH', 'CFR',
    'CMA', 'COLB', 'EWBC', 'FNB', 'HLI', 'HLNE', 'HOOD', 'IBKR', 'JEF', 'LPLA',
    // Sağlık, MedTech & Biyoteknoloji (20)
    'ACAD', 'ACHC', 'ADMA', 'ALKS', 'ARWR', 'BBIO', 'BEAM', 'BMRN', 'CORT', 'CYTK',
    'DOCS', 'EXAS', 'EXEL', 'FOLD', 'GKOS', 'HALO', 'INSP', 'IONS', 'KRYS', 'VKTX',
    // Tüketim, Perakende, Madencilik & Enerji Üretimi (20)
    'AEO', 'AN', 'ARMK', 'ASO', 'BOOT', 'CASY', 'CROX', 'DKS', 'EAT', 'FND',
    'KGC', 'LAD', 'MTDR', 'NU', 'OVV', 'PAAS', 'PR', 'RRC', 'SFM', 'UUUU'
];

// 5B) ABD TEMATİK & MOMENTUM LİDERLERİ (AI, Çip, Uzay, Savunma, Nükleer, Fintech & Küresel ADR — 120 hisse)
const RAW_US_THEMATIC_120 = [
    // AI, Veri Merkezi & Bulut Altyapısı (24)
    'NVDA', 'PLTR', 'APP', 'NBIS', 'VRT', 'CLS', 'SMCI', 'DELL', 'ANET', 'NET',
    'SNOW', 'DDOG', 'MDB', 'CRWD', 'PANW', 'ZS', 'S', 'AI', 'SOUN', 'TEM',
    'APLD', 'CORZ', 'IREN', 'CIFR',
    // Yarı İletken, Depolama & Optik Ağ (20)
    'AVGO', 'AMD', 'TSM', 'ASML', 'ARM', 'MU', 'MRVL', 'INTC', 'SNDK', 'WDC',
    'STX', 'ALAB', 'CRDO', 'COHR', 'LITE', 'FN', 'CAMT', 'ONTO', 'LSCC', 'MPWR',
    // Uzay, Havacılık & Yeni Nesil Savunma (16)
    'RKLB', 'ASTS', 'LUNR', 'PL', 'JOBY', 'ACHR', 'KTOS', 'AVAV', 'LHX', 'RTX',
    'LMT', 'NOC', 'HWM', 'AXON', 'BWXT', 'LDOS',
    // Nükleer, Güç Şebekesi & Temiz Enerji (16)
    'OKLO', 'SMR', 'CCJ', 'LEU', 'UEC', 'VST', 'CEG', 'GEV', 'TLN', 'NRG',
    'BE', 'FSLR', 'ENPH', 'NXT', 'FLNC', 'ETN',
    // Fintech, Kripto Hisseleri & Dijital Platform (20)
    'COIN', 'MSTR', 'HOOD', 'SOFI', 'AFRM', 'UPST', 'NU', 'XYZ', 'TOST', 'IBKR',
    'MARA', 'RIOT', 'CLSK', 'WULF', 'HUT', 'RDDT', 'SPOT', 'DUOL', 'RBLX', 'DKNG',
    // Büyüme Tüketim, Sağlık & Biyoteknoloji (12)
    'HIMS', 'CAVA', 'ELF', 'ONON', 'BROS', 'WING', 'CVNA', 'TSLA', 'VKTX', 'ALNY',
    'INSM', 'NVO',
    // Küresel ABD ADR Liderleri (12)
    'MELI', 'SE', 'SHOP', 'BABA', 'PDD', 'JD', 'BIDU', 'FUTU', 'TCOM', 'GRAB',
    'XPEV', 'LI'
];

// 6) BIST 30 (Resmî BIST 30 / VİOP ana hisseleri — 30 hisse)
const RAW_BIST_30 = [
    'AKBNK.IS', 'ALARK.IS', 'ASELS.IS', 'ASTOR.IS', 'BIMAS.IS', 'BRSAN.IS', 'DOAS.IS', 'EKGYO.IS', 'ENKAI.IS', 'EREGL.IS',
    'FROTO.IS', 'GARAN.IS', 'GUBRF.IS', 'HEKTS.IS', 'ISCTR.IS', 'KCHOL.IS', 'KONTR.IS', 'KOZAL.IS', 'KRDMD.IS', 'MGROS.IS',
    'OYAKC.IS', 'PETKM.IS', 'PGSUS.IS', 'SAHOL.IS', 'SASA.IS', 'SISE.IS', 'TCELL.IS', 'THYAO.IS', 'TOASO.IS', 'TUPRS.IS'
];

// 7) BIST 100 (Resmî BIST 100 endeksi — 100 hisse)
const RAW_BIST_100 = [
    'THYAO.IS', 'GARAN.IS', 'AKBNK.IS', 'YKBNK.IS', 'ISCTR.IS', 'KCHOL.IS', 'SAHOL.IS', 'TUPRS.IS', 'ASELS.IS', 'BIMAS.IS',
    'EREGL.IS', 'SISE.IS', 'FROTO.IS', 'TOASO.IS', 'TCELL.IS', 'TTKOM.IS', 'PGSUS.IS', 'MGROS.IS', 'AEFES.IS', 'CCOLA.IS',
    'ENKAI.IS', 'SASA.IS', 'HEKTS.IS', 'PETKM.IS', 'KRDMD.IS', 'KOZAL.IS', 'KOZAA.IS', 'IPEKE.IS', 'GUBRF.IS', 'VESTL.IS',
    'ARCLK.IS', 'TAVHL.IS', 'DOAS.IS', 'TTRAK.IS', 'OTKAR.IS', 'ULKER.IS', 'SOKM.IS', 'ASTOR.IS', 'KONTR.IS', 'ALFAS.IS',
    'GESAN.IS', 'SMRTG.IS', 'CWENE.IS', 'EUPWR.IS', 'MIATK.IS', 'ENJSA.IS', 'AKSEN.IS', 'ODAS.IS', 'ZOREN.IS', 'AYDEM.IS',
    'EKGYO.IS', 'ISGYO.IS', 'TRGYO.IS', 'ALARK.IS', 'DOHOL.IS', 'TKFEN.IS', 'AGHOL.IS', 'BERA.IS', 'BRYAT.IS', 'BRSAN.IS',
    'CIMSA.IS', 'AKCNS.IS', 'OYAKC.IS', 'BUCIM.IS', 'KONYA.IS', 'EGEEN.IS', 'KCAER.IS', 'ISDMR.IS', 'VESBE.IS', 'KORDS.IS',
    'MAVI.IS', 'VAKBN.IS', 'HALKB.IS', 'TSKB.IS', 'SKBNK.IS', 'ISMEN.IS', 'ANHYT.IS', 'AKGRT.IS', 'TURSG.IS', 'AGESA.IS',
    'MPARK.IS', 'LKMNH.IS', 'DEVA.IS', 'ECILC.IS', 'SELEC.IS', 'LOGO.IS', 'ARDYZ.IS', 'REEDR.IS', 'TABGD.IS', 'KLSER.IS',
    'KMPUR.IS', 'CANTE.IS', 'BSOKE.IS', 'BTCIM.IS', 'YEOTK.IS', 'SDTTR.IS', 'CLEBI.IS', 'RGYAS.IS', 'GWIND.IS', 'BIOEN.IS'
];

// 8) BIST GENİŞ EK 100 (BIST 100 dışındaki en likit 100 Borsa İstanbul hissesi -> Toplam BIST Geniş 200)
const RAW_BIST_NEXT_100 = [
    'AFYON.IS', 'AHGAZ.IS', 'AKENR.IS', 'AKFGY.IS', 'AKFYE.IS', 'ALBRK.IS', 'ALCAR.IS', 'ALGYO.IS', 'ALKIM.IS', 'ALTNY.IS',
    'ASGYO.IS', 'ATATP.IS', 'AVPGY.IS', 'AYGAZ.IS', 'BAGFS.IS', 'BANVT.IS', 'BASGZ.IS', 'BIENY.IS', 'BIZIM.IS', 'BJKAS.IS',
    'BOBET.IS', 'BOSSA.IS', 'BRISA.IS', 'CEMTS.IS', 'CVKMD.IS', 'DAPGM.IS', 'DARDL.IS', 'DESA.IS', 'DGATE.IS', 'DGNMO.IS',
    'EBEBK.IS', 'ECZYT.IS', 'EGGUB.IS', 'EGPRO.IS', 'EKOS.IS', 'ENERY.IS', 'ERBOS.IS', 'ESEN.IS', 'EUREN.IS', 'FENER.IS',
    'FORTE.IS', 'GEDIK.IS', 'GENIL.IS', 'GEREL.IS', 'GLYHO.IS', 'GOKNR.IS', 'GOLTS.IS', 'GOODY.IS', 'GOZDE.IS', 'GRSEL.IS',
    'GSDHO.IS', 'GSRAY.IS', 'HATSN.IS', 'HLGYO.IS', 'HTTBT.IS', 'HUNER.IS', 'INDES.IS', 'INFO.IS', 'INVEO.IS', 'INVES.IS',
    'ISFIN.IS', 'IZENR.IS', 'IZMDC.IS', 'JANTS.IS', 'KAREL.IS', 'KARSN.IS', 'KARTN.IS', 'KAYSE.IS', 'KBORU.IS', 'KFEIN.IS',
    'KLGYO.IS', 'KLKIM.IS', 'KLMSN.IS', 'KLRHO.IS', 'KRVGD.IS', 'KTLEV.IS', 'KUTPO.IS', 'KUYAS.IS', 'LILAK.IS', 'LINK.IS',
    'LMKDC.IS', 'MAGEN.IS', 'MEGMT.IS', 'MOGAN.IS', 'NETAS.IS', 'NTGAZ.IS', 'NTHOL.IS', 'NUHCM.IS', 'OBAMS.IS', 'ODINE.IS',
    'ORGE.IS', 'OZKGY.IS', 'PAPIL.IS', 'PARSN.IS', 'PASEU.IS', 'PATEK.IS', 'PENTA.IS', 'PNLSN.IS', 'POLHO.IS', 'QUAGR.IS'
];

// 9) KRİPTO TOP 50 (Binance en yüksek likidite)
const RAW_CRYPTO_50 = [
    'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'TRXUSDT', 'AVAXUSDT', 'LINKUSDT',
    'SHIBUSDT', 'TONUSDT', 'XLMUSDT', 'SUIUSDT', 'DOTUSDT', 'HBARUSDT', 'BCHUSDT', 'LTCUSDT', 'UNIUSDT', 'NEARUSDT',
    'APTUSDT', 'ICPUSDT', 'AAVEUSDT', 'RENDERUSDT', 'FETUSDT', 'TAOUSDT', 'ARBUSDT', 'OPUSDT', 'FILUSDT', 'ATOMUSDT',
    'ETCUSDT', 'INJUSDT', 'VETUSDT', 'ALGOUSDT', 'IMXUSDT', 'STXUSDT', 'GRTUSDT', 'SEIUSDT', 'TIAUSDT', 'WLDUSDT',
    'JUPUSDT', 'PYTHUSDT', 'LDOUSDT', 'RUNEUSDT', 'PENDLEUSDT', 'ONDOUSDT', 'ENAUSDT', 'PEPEUSDT', 'WIFUSDT', 'BONKUSDT'
];

// 10) KRİPTO EK 100 (Binance aktif USDT pariteleri -> Toplam Kripto Top 150)
const RAW_CRYPTO_NEXT_100 = [
    'FLOKIUSDT', 'POLUSDT', 'SUSDT', 'MKRUSDT', 'CRVUSDT', 'SNXUSDT', 'COMPUSDT', 'SUSHIUSDT', '1INCHUSDT', 'DYDXUSDT',
    'GMXUSDT', 'CAKEUSDT', 'ENSUSDT', 'QNTUSDT', 'EGLDUSDT', 'FLOWUSDT', 'MINAUSDT', 'ROSEUSDT', 'KAVAUSDT', 'ZECUSDT',
    'DASHUSDT', 'THETAUSDT', 'TFUELUSDT', 'CHZUSDT', 'SANDUSDT', 'MANAUSDT', 'AXSUSDT', 'GALAUSDT', 'APEUSDT', 'GMTUSDT',
    'BLURUSDT', 'MAGICUSDT', 'ILVUSDT', 'YGGUSDT', 'BEAMXUSDT', 'PIXELUSDT', 'PORTALUSDT', 'XAIUSDT', 'RONINUSDT', 'SUPERUSDT',
    'GUSDT', 'CFXUSDT', 'CKBUSDT', 'STRKUSDT', 'ZKUSDT', 'MANTAUSDT', 'ALTUSDT', 'DYMUSDT', 'SAGAUSDT', 'OMNIUSDT',
    'EIGENUSDT', 'ETHFIUSDT', 'REZUSDT', 'BBUSDT', 'NOTUSDT', 'IOUSDT', 'LISTAUSDT', 'ZROUSDT', 'BANANAUSDT', 'DOGSUSDT',
    'NEIROUSDT', 'TURBOUSDT', 'BOMEUSDT', 'MEMEUSDT', 'ORDIUSDT', '1000SATSUSDT', 'JASMYUSDT', 'IOTXUSDT', 'ANKRUSDT', 'ONEUSDT',
    'ZILUSDT', 'IOTAUSDT', 'ICXUSDT', 'ONTUSDT', 'QTUMUSDT', 'NEOUSDT', 'GASUSDT', 'KSMUSDT', 'CELOUSDT', 'SKLUSDT',
    'MASKUSDT', 'API3USDT', 'BANDUSDT', 'UMAUSDT', 'TRBUSDT', 'RSRUSDT', 'COTIUSDT', 'CHRUSDT', 'HOTUSDT', 'STORJUSDT',
    'ARUSDT', 'AKTUSDT', 'LPTUSDT', 'GLMUSDT', 'NMRUSDT', 'WOOUSDT', 'JTOUSDT', 'TNSRUSDT', 'WUSDT', 'TRUMPUSDT'
];

// 11) AVRUPA DEVLERİ (Euro Stoxx 50 + DAX 40 + İsviçre/İngiltere/İskandinav liderleri — 50 dev hisse)
const RAW_EUROPE_50 = [
    // Almanya (XETRA .DE)
    'SAP.DE', 'SIE.DE', 'ALV.DE', 'DTE.DE', 'MUV2.DE', 'AIR.DE', 'MBG.DE', 'BMW.DE', 'VOW3.DE', 'IFX.DE',
    'ADS.DE', 'BAS.DE', 'BAYN.DE', 'DB1.DE', 'DBK.DE', 'DHL.DE', 'RHM.DE', 'ENR.DE', 'HEN3.DE', 'BEI.DE',
    // Fransa (Euronext Paris .PA)
    'MC.PA', 'OR.PA', 'RMS.PA', 'SU.PA', 'TTE.PA', 'SAN.PA', 'SAF.PA', 'AI.PA', 'BNP.PA', 'CS.PA',
    'DG.PA', 'EL.PA', 'BN.PA', 'SGO.PA', 'KER.PA',
    // Hollanda, İspanya, İtalya, Finlandiya, Belçika
    'ASML.AS', 'INGA.AS', 'ADYEN.AS', 'PHIA.AS', 'ITX.MC', 'SAN.MC', 'IBE.MC', 'BBVA.MC', 'UCG.MI', 'ISP.MI',
    'ENEL.MI', 'RACE.MI', 'NOKIA.HE', 'ABI.BR',
    // Danimarka & İsviçre
    'NOVO-B.CO'
];

// 12) KÜRESEL EMTİA, DÖVİZ, ENDEKS & ABD SEKTÖR ETF'LERİ (50 makro gösterge)
const RAW_GLOBAL_MACRO_50 = [
    // Değerli Metaller & Emtialar
    'GC=F', 'SI=F', 'PL=F', 'HG=F', 'CL=F', 'BZ=F', 'NG=F',
    // Majör Döviz & TL Pariteleri
    'EURUSD=X', 'GBPUSD=X', 'USDJPY=X', 'USDCHF=X', 'AUDUSD=X', 'TRY=X', 'EURTRY=X', 'DX-Y.NYB',
    // Küresel Ana Endeksler
    '^GSPC', '^NDX', '^DJI', '^RUT', '^GDAXI', '^STOXX50E', 'XU100.IS', '^VIX',
    // 11 Resmî ABD S&P Sektör ETF'i (Sektör Rotasyonu)
    'XLK', 'XLF', 'XLE', 'XLV', 'XLI', 'XLY', 'XLP', 'XLU', 'XLB', 'XLRE', 'XLC',
    // Majör Endeks, Tematik, Tahvil & Emtia ETF'leri
    'SPY', 'QQQ', 'IWM', 'DIA', 'SMH', 'IGV', 'XBI', 'KRE', 'ITA', 'ARKK',
    'GLD', 'SLV', 'GDX', 'USO', 'TLT', 'TUR'
];

function dedupeSymbols(list) {
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        const s = String(raw || '').toUpperCase().trim();
        if (!s || seen.has(s)) continue;
        seen.add(s);
        out.push(s);
    }
    return out;
}

export const RADAR_CATEGORIES = [
    { id: 'favorites', label: '⭐ Favoriler' },
    { id: 'us', label: '🇺🇸 ABD' },
    { id: 'bist', label: '🇹🇷 BIST' },
    { id: 'crypto', label: '🪙 Kripto' },
    { id: 'global', label: '🌍 Avrupa & Makro' }
];

export const RADAR_UNIVERSES = [
    {
        id: 'favorites',
        category: 'favorites',
        label: '⭐ Favorilerim',
        shortLabel: 'Favoriler',
        description: 'Kendi favori listenizdeki tüm semboller',
        sourceHint: 'auto',
        symbols: null
    },
    {
        id: 'nasdaq100',
        category: 'us',
        label: '🇺🇸 Nasdaq 100',
        shortLabel: 'Nasdaq 100',
        description: 'Resmî Nasdaq-100 endeksindeki 100 büyük teknoloji ve büyüme hissesi',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_NASDAQ_100)
    },
    {
        id: 'nasdaq200',
        category: 'us',
        label: '🇺🇸 Nasdaq 200 (NDX + Next Gen)',
        shortLabel: 'Nasdaq 200',
        description: 'Resmî Nasdaq-100 + Nasdaq Next Generation 100 (ilk 200 Nasdaq büyüme lideri)',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols([...RAW_NASDAQ_100, ...RAW_NASDAQ_NEXT_100])
    },
    {
        id: 'sp500_top',
        category: 'us',
        label: '🏛️ S&P 100 (OEX Devler)',
        shortLabel: 'S&P 100',
        description: 'Resmî S&P 100 (OEX) endeksindeki en büyük 100 ABD şirketi (hızlı tarama)',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_SP100_OEX)
    },
    {
        id: 'sp500',
        category: 'us',
        label: '🏛️ S&P 500 Tamamı',
        shortLabel: 'S&P 500',
        description: 'Resmî S&P 500 endeksinin tamamı (geniş kapsamlı ABD kurumsal piyasa taraması)',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_SP500_FULL)
    },
    {
        id: 'us_mid_small',
        category: 'us',
        label: '🚀 ABD Orta/Küçük (Mid/Small 250)',
        shortLabel: 'Mid/Small 250',
        description: 'Russell 2000 & S&P MidCap 400 içindeki en yüksek hacimli 250 büyüme/momentum hissesi',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols([...RAW_US_MID_SMALL_100, ...RAW_US_MID_SMALL_NEXT_150])
    },
    {
        id: 'us_thematic',
        category: 'us',
        label: '⚡ ABD Tematik & Momentum (120)',
        shortLabel: 'Tematik 120',
        description: 'AI, veri merkezi, yarı iletken, uzay/savunma, nükleer, fintech ve küresel ABD ADR liderleri (120 hisse)',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_US_THEMATIC_120)
    },
    {
        id: 'bist30',
        category: 'bist',
        label: '🇹🇷 BIST 30',
        shortLabel: 'BIST 30',
        description: 'Borsa İstanbul 30 (VİOP & en likit ana hisseler — saniyeler içinde tarar)',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_BIST_30)
    },
    {
        id: 'bist100',
        category: 'bist',
        label: '🇹🇷 BIST 100',
        shortLabel: 'BIST 100',
        description: 'Borsa İstanbul 100 endeksindeki 100 hisse',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_BIST_100)
    },
    {
        id: 'bist200',
        category: 'bist',
        label: '🇹🇷 BIST Geniş 200',
        shortLabel: 'BIST 200',
        description: 'BIST 100 + en aktif 100 yan tahta (toplam 200 Borsa İstanbul hissesi)',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols([...RAW_BIST_100, ...RAW_BIST_NEXT_100])
    },
    {
        id: 'crypto50',
        category: 'crypto',
        label: '🪙 Kripto Top 50',
        shortLabel: 'Kripto 50',
        description: 'Binance üzerinde en yüksek likiditeye sahip 50 kripto para',
        sourceHint: 'binance',
        symbols: dedupeSymbols(RAW_CRYPTO_50)
    },
    {
        id: 'crypto150',
        category: 'crypto',
        label: '🪙 Kripto Top 150',
        shortLabel: 'Kripto 150',
        description: 'Binance üzerinde en aktif 150 USDT spot paritesi (yüksek hızda tarama)',
        sourceHint: 'binance',
        symbols: dedupeSymbols([...RAW_CRYPTO_50, ...RAW_CRYPTO_NEXT_100])
    },
    {
        id: 'europe50',
        category: 'global',
        label: '🇪🇺 Avrupa Devleri (Euro Stoxx / DAX)',
        shortLabel: 'Avrupa 50',
        description: 'Euro Stoxx 50, DAX 40 ve Avrupa liderlerinden 50 küresel dev hisse',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_EUROPE_50)
    },
    {
        id: 'global_macro',
        category: 'global',
        label: '🌍 Emtia, Döviz & Sektör ETF',
        shortLabel: 'Makro 50',
        description: 'Altın, Gümüş, Petrol, Döviz (USD/TRY), küresel endeksler ve 11 ABD sektör ETF’i',
        sourceHint: 'yahoo',
        symbols: dedupeSymbols(RAW_GLOBAL_MACRO_50)
    }
];

export function getRadarUniverse(universeId) {
    return RADAR_UNIVERSES.find(u => u.id === universeId) || RADAR_UNIVERSES[0];
}

export function getRadarUniversesByCategory(categoryId) {
    return RADAR_UNIVERSES.filter(u => u.category === categoryId);
}

export function getRadarUniverseSymbols(universeId, favorites = []) {
    const u = getRadarUniverse(universeId);
    if (u.id === 'favorites') {
        return dedupeSymbols(Array.isArray(favorites) ? favorites : []);
    }
    return u.symbols ? [...u.symbols] : [];
}

/**
 * Geniş evrenlerde (200–500 sembol) veri kaynağı kısıtına (HTTP 429) takılmadan
 * dengeli hızda taramak için eşzamanlılık, bekleme ve otomatik tekrar ayarlarını döndürür.
 */
export function getRadarScanThrottle(universe, symbolCount = 0) {
    const isBinance = universe && universe.sourceHint === 'binance';
    if (isBinance) {
        return { concurrency: 6, delayMs: 0, maxRetries: 1, retryDelayMs: 450 };
    }
    if (symbolCount > 250) {
        return { concurrency: 3, delayMs: 110, maxRetries: 1, retryDelayMs: 700 };
    }
    if (symbolCount > 100) {
        return { concurrency: 4, delayMs: 80, maxRetries: 1, retryDelayMs: 600 };
    }
    if (symbolCount > 35) {
        return { concurrency: 4, delayMs: 60, maxRetries: 1, retryDelayMs: 550 };
    }
    return { concurrency: 4, delayMs: 25, maxRetries: 1, retryDelayMs: 450 };
}

const STALE_STATUS_CODES = new Set(['tp1_hit', 'tp2_hit', 'sl_zone', 'late_entry']);

/**
 * Bir radar sonucunun hâlâ taze ve işleme uygun olup olmadığını denetler.
 * TP1/TP2'ye ulaşmış, stop seviyesi ihlal edilmiş, geç giriş bölgesine kaçmış
 * veya R:R oranı düşük (<1.5) kurulumları eler.
 */
export function isRadarItemActionable(item) {
    if (!item || item.error) return false;
    if (item.pat === null) return false;
    const code = item.statusCode || (item.plan && item.plan.priceStatus && item.plan.priceStatus.code) || null;
    if (code && STALE_STATUS_CODES.has(code)) return false;
    if (item.plan && item.plan.lowRR) return false;
    return true;
}

/**
 * Mevcut barlardan ek API isteği yapmadan üst zaman dilimi (MTF) barları üretir.
 * 15m -> 1h, 1h -> 4h, 4h -> 1d (UTC gün), 1d -> 1w (Pazartesi bazlı hafta), 1w -> 1w.
 */
export function resampleToUpperTf(bars, tf) {
    if (!Array.isArray(bars) || !bars.length) return [];
    if (tf === '1w') return bars;

    const bucketOf = ts => {
        if (tf === '15m') return Math.floor(ts / 3600);
        if (tf === '1h') return Math.floor(ts / (4 * 3600));
        if (tf === '4h') return Math.floor(ts / 86400);
        // 1d -> 1w: Unix epoch (1970-01-01) Perşembe; +3 gün ekleyerek Pazartesi-Pazar haftası oluştur
        return Math.floor((Math.floor(ts / 86400) + 3) / 7);
    };

    const out = [];
    let curBucket = null;
    let cur = null;

    for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const bk = bucketOf(b.time);
        if (bk !== curBucket) {
            if (cur) out.push(cur);
            curBucket = bk;
            cur = {
                time: b.time,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                volume: b.volume || 0
            };
        } else {
            if (b.high > cur.high) cur.high = b.high;
            if (b.low < cur.low) cur.low = b.low;
            cur.close = b.close;
            cur.volume += (b.volume || 0);
        }
    }
    if (cur) out.push(cur);
    return out;
}

export const RADAR_READY_MIN_SCORE = 70;

/**
 * Bir radar sonucunun "Çifte Onaylı" (70+ onaylı kırılım + Tahmin Motoru A/B aynı yönde) olup olmadığını denetler.
 */
export function isRadarItemDoubleConfirmed(item) {
    if (!isRadarItemActionable(item)) return false;
    if (Number(item.totalScore) < RADAR_READY_MIN_SCORE || !item.hasBreakout) return false;
    const grade = item.forecastGrade || (item.forecast && item.forecast.confidenceGrade) || null;
    const fDir = item.forecastDir || null;
    return (grade === 'A' || grade === 'B') && Boolean(item.dir && fDir && fDir === item.dir);
}

/**
 * Bir radar sonucunun "Kırılım Eşiğinde (İzleme Listesi)" olup olmadığını denetler.
 * Kırılmamış yapılara 64-68 güvenlik tavanı uygulandığı için 58+ puanlı temiz kurulumları ayırır.
 */
export function isRadarItemWatchlist(item) {
    if (!isRadarItemActionable(item)) return false;
    const code = item.statusCode || (item.plan && item.plan.priceStatus && item.plan.priceStatus.code) || null;
    return code === 'awaiting_breakout' && Number(item.totalScore) >= 58;
}

/**
 * Taranan piyasanın tek bakışta genel röntgenini (Piyasa Nabzı) çıkarır.
 */
export function calcRadarMarketPulse(results = []) {
    const list = Array.isArray(results) ? results.filter(x => x && !x.error) : [];
    const scanned = list.length;
    let readyCount = 0;
    let readyLong = 0;
    let readyShort = 0;
    let watchlistCount = 0;
    let doubleConfirmedCount = 0;
    let bullTilt = 0;
    let bearTilt = 0;

    for (const item of list) {
        const actionable = isRadarItemActionable(item);
        if (actionable && Number(item.totalScore) >= RADAR_READY_MIN_SCORE) {
            readyCount++;
            if (item.dir === 'bull') readyLong++;
            else if (item.dir === 'bear') readyShort++;
        }
        if (isRadarItemWatchlist(item)) watchlistCount++;
        if (isRadarItemDoubleConfirmed(item)) doubleConfirmedCount++;

        if (item.dir === 'bull' && Number(item.totalScore) >= 55) bullTilt++;
        else if (item.dir === 'bear' && Number(item.totalScore) >= 55) bearTilt++;
    }

    const dirTotal = bullTilt + bearTilt;
    const bullBiasPct = dirTotal > 0 ? Math.round((bullTilt / dirTotal) * 100) : 50;
    const bearBiasPct = 100 - bullBiasPct;
    const marketTiltLabel = dirTotal < 2
        ? 'Dengeli / Nötr'
        : bullBiasPct >= 62
        ? `%${bullBiasPct} Boğa Ağırlıklı`
        : bearBiasPct >= 62
        ? `%${bearBiasPct} Ayı Ağırlıklı`
        : `Dengeli (%${bullBiasPct} Boğa)`;

    return {
        scanned,
        readyCount,
        readyLong,
        readyShort,
        watchlistCount,
        doubleConfirmedCount,
        bullBiasPct,
        bearBiasPct,
        marketTiltLabel
    };
}

/**
 * 460 piyasalık Yalın-5 doğrulamasında kanıtlanmış Akıllı Öncelik puanı:
 * Doygunlaşan 95–100 skor yerine yüksek R:R, pozitif Monte Carlo avantajı (TP1% - SL%)
 * ve Retest teyidini öne çıkararak en yüksek Kâr Faktörlü fırsatları en üste taşır.
 */
export function calcRadarSmartPriority(item) {
    if (!item || item.error) return -9999;
    const rr2 = (item.plan && Number.isFinite(item.plan.rr2)) ? Math.max(0, item.plan.rr2) : 0;
    const hasTpSl = Number.isFinite(item.forecastTp1Pct) && Number.isFinite(item.forecastSlPct);
    const mcEdge = hasTpSl
        ? Math.max(-15, Math.min(35, item.forecastTp1Pct - item.forecastSlPct))
        : (Number.isFinite(item.forecastTp1Pct) ? Math.max(-10, Math.min(20, item.forecastTp1Pct - 45)) : 0);
    const retestBonus = item.retestConfirmed ? 4 : 0;
    const readyBonus = (item.hasBreakout && Number(item.totalScore) >= RADAR_READY_MIN_SCORE && isRadarItemActionable(item)) ? 6 : 0;
    const scoreTie = (Number(item.totalScore) || 0) * 0.1;
    return Number((Math.min(4.5, rr2) * 14 + mcEdge * 0.7 + retestBonus + readyBonus + scoreTie).toFixed(2));
}

/**
 * Radar sonuçlarını seçili sekme (ready/watchlist/double/all), yön (all/bull/bear)
 * ve akıllı sıralamaya (smart/rr2/mcEdge/score/tp1Prob/asymmetry) göre süzer ve sıralar.
 * Varsayılan olarak yalnızca 70+ ve taze/işleme uygun fırsatları döndürür.
 */
export function filterAndSortRadarResults(
    results,
    {
        onlyStrong70 = true,
        onlyActionable = true,
        minScore = RADAR_READY_MIN_SCORE,
        preset = null,
        dirFilter = 'all',
        sortBy = 'score'
    } = {}
) {
    let list = Array.isArray(results) ? [...results] : [];

    if (preset === 'ready') {
        list = list.filter(x => !x.error && Number(x.totalScore) >= minScore && isRadarItemActionable(x));
    } else if (preset === 'watchlist') {
        list = list.filter(isRadarItemWatchlist);
    } else if (preset === 'double') {
        list = list.filter(isRadarItemDoubleConfirmed);
    } else {
        if (onlyStrong70) {
            list = list.filter(x => !x.error && Number(x.totalScore) >= minScore);
        }
        if (onlyActionable) {
            list = list.filter(isRadarItemActionable);
        }
    }

    if (dirFilter === 'bull' || dirFilter === 'bear') {
        list = list.filter(x => !x.error && x.dir === dirFilter);
    }

    const metricOf = item => {
        if (sortBy === 'smart') return calcRadarSmartPriority(item);
        if (sortBy === 'mcEdge') {
            if (Number.isFinite(item.forecastTp1Pct) && Number.isFinite(item.forecastSlPct)) {
                return item.forecastTp1Pct - item.forecastSlPct;
            }
            return Number.isFinite(item.forecastTp1Pct) ? item.forecastTp1Pct - 50 : -999;
        }
        if (sortBy === 'tp1Prob') return Number.isFinite(item.forecastTp1Pct) ? item.forecastTp1Pct : -1;
        if (sortBy === 'rr2') return (item.plan && Number.isFinite(item.plan.rr2)) ? item.plan.rr2 : -1;
        if (sortBy === 'asymmetry') {
            if (!Number.isFinite(item.forecastAsymmetry)) return -1;
            return item.dir === 'bear'
                ? (1 / Math.max(item.forecastAsymmetry, 0.1))
                : item.forecastAsymmetry;
        }
        return Number(item.totalScore) || 0;
    };

    list.sort((a, b) => {
        if (a.error && !b.error) return 1;
        if (!a.error && b.error) return -1;
        const ma = metricOf(a);
        const mb = metricOf(b);
        if (mb !== ma) return mb - ma;
        const pa = calcRadarSmartPriority(a);
        const pb = calcRadarSmartPriority(b);
        if (pb !== pa) return pb - pa;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return Number(b.hasBreakout) - Number(a.hasBreakout);
    });

    return list;
}

/**
 * Sinyal Radarındaki en güçlü ilk 5 fırsatı harici Yapay Zeka sohbetine (Gemini, ChatGPT, Claude)
 * karşılaştırma yaptırmak için hazır Türkçe metne dönüştürür.
 */
export function buildRadarBatchChatPrompt(items = [], { universeLabel = 'Piyasa Radarı', timeframe = '1D', pulse = null } = {}) {
    const top = (Array.isArray(items) ? items : []).filter(x => x && !x.error).slice(0, 5);
    const fmt = v => {
        if (!Number.isFinite(v)) return '-';
        if (Math.abs(v) >= 100) return v.toFixed(2);
        if (Math.abs(v) >= 1) return v.toFixed(3);
        return v.toFixed(5);
    };

    const lines = [
        'Sen deneyimli, disiplinli ve gerçekçi bir teknik analiz ve risk yönetimi uzmanısın.',
        `Aşağıda ${universeLabel} (${String(timeframe).toUpperCase()}) taramasından süzülen en güçlü ${top.length} fırsat yer alıyor.`,
        '',
        'GÖREVİN:',
        '1) Bu fırsatları risk/ödül (R:R), kırılım kalitesi, stop güvenliği ve Monte Carlo olasılık avantajı açısından birbirleriyle kıyasla.',
        '2) Bugün en temiz, en düşük tuzak riskli 1–2 tanesini öncelik sırasına koy ve nedenlerini net açıkla.',
        '3) Diğerlerinde gördüğün gizli riskleri veya "bekle / pas geç" sebeplerini kısa maddelerle belirt.',
        '4) Tamamen sade, anlaşılır Türkçe ile yanıt ver.',
        ''
    ];

    if (pulse && pulse.scanned > 0) {
        lines.push(`=== PİYASA NABZI (${universeLabel}) ===`);
        lines.push(`Taranan: ${pulse.scanned} | İşleme Hazır (${RADAR_READY_MIN_SCORE}+): ${pulse.readyCount} (${pulse.readyLong} LONG / ${pulse.readyShort} SHORT) | Kırılım Eşiğinde: ${pulse.watchlistCount} | Çifte Onaylı: ${pulse.doubleConfirmedCount} | Genel Eğilim: ${pulse.marketTiltLabel}`);
        lines.push('');
    }

    lines.push(`=== EN GÜÇLÜ ${top.length} RADAR FIRSATI ===`);
    top.forEach((it, idx) => {
        const dirTxt = it.dir === 'bull' ? 'LONG (Alış)' : it.dir === 'bear' ? 'SHORT (Satış)' : 'NÖTR';
        const curSym = (it.symbolInfo && (it.symbolInfo.currencySign || it.symbolInfo.currencySymbol)) || '';
        const nameTxt = (it.symbolInfo && it.symbolInfo.name) ? ` (${it.symbolInfo.name})` : '';
        const patName = it.pat ? it.pat.name : 'Formasyon Yok';
        const cdlName = it.candle && it.candle.found ? it.candle.name : 'Mum Teyidi Yok';
        lines.push(`\n${idx + 1}. ${it.symbol}${nameTxt} — ${dirTxt} | Skor: ${it.totalScore}/100 | Fiyat: ${curSym}${fmt(it.price)}`);
        lines.push(`   • Formasyon & Mum: ${patName} | ${cdlName} | Durum: ${it.statusText || it.statusCode || '-'}`);
        if (it.plan) {
            const slInfo = it.slMeta ? ` (${it.slMeta.anchorLabel}, ${it.slMeta.atrMultiple}×ATR${it.slMeta.roundProtected ? `, ${it.slMeta.roundProtected} korumalı` : ''})` : '';
            lines.push(`   • Plan: Giriş ${curSym}${fmt(it.plan.entry)} | Stop ${curSym}${fmt(it.plan.sl)}${slInfo} | TP1 ${curSym}${fmt(it.plan.tp1)} (1:${it.plan.rr1.toFixed(2)}) | TP2 ${curSym}${fmt(it.plan.tp2)} (1:${it.plan.rr2.toFixed(2)})`);
            if (it.plan.trailingRunner && it.plan.trailingRunner.ready) {
                const tr = it.plan.trailingRunner;
                const lockTxt = tr.aboveBreakeven && tr.lockedR > 0 ? ` (+${tr.lockedR}R kilitli)` : ' (Başabaş tabanı)';
                lines.push(`   • TP1 Sonrası Kalan %50 Takip (Supertrend 10, 3): ${curSym}${fmt(tr.activeStop)}${lockTxt}`);
            }
        }
        if (it.forecastGrade) {
            const fDirTxt = it.forecastDir === 'bull' ? `Yükseliş %${it.forecastUpPct}` : it.forecastDir === 'bear' ? `Düşüş %${it.forecastDownPct}` : `Kararsız %${it.forecastUpPct}/%${it.forecastDownPct}`;
            const tpSlTxt = Number.isFinite(it.forecastTp1Pct) ? ` | Önce TP1 %${it.forecastTp1Pct} vs Stop %${it.forecastSlPct}` : '';
            const invTxt = Number.isFinite(it.forecastInvalidation) ? ` | İptal Eşiği: ${curSym}${fmt(it.forecastInvalidation)}` : '';
            lines.push(`   • Tahmin Motoru (${it.forecastHorizon || 10}m): Güven ${it.forecastGrade} (${fDirTxt})${tpSlTxt} | Asimetri: ${it.forecastAsymmetry || '-'}x${invTxt}`);
        }
        if (Array.isArray(it.capReasons) && it.capReasons.length) {
            lines.push(`   • Dikkat / Güvenlik Tavanı: ${it.capReasons.join(', ')}`);
        }
    });

    return lines.join('\n');
}
