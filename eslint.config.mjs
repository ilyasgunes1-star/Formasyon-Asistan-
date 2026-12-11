import globals from 'globals';

// Uygulama derlemesiz, tarayıcıda ES modülü olarak çalışır.
// Kurallar gerçek hataları yakalamaya odaklıdır (tanımsız ad, import'a atama vb.).
export default [
    { ignores: ['node_modules/**', 'vendor/**'] },
    {
        files: ['js/**/*.js'],
        languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.browser } },
        rules: {
            'no-undef': 'error',
            'no-import-assign': 'error',
            'no-dupe-keys': 'error',
            'no-unreachable': 'error',
            'no-unused-vars': ['warn', { vars: 'all', args: 'none', caughtErrors: 'none' }]
        }
    },
    {
        files: ['worker/**/*.js'],
        languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.serviceworker } },
        rules: {
            'no-undef': 'error',
            'no-import-assign': 'error',
            'no-dupe-keys': 'error',
            'no-unreachable': 'error',
            'no-unused-vars': ['warn', { vars: 'all', args: 'none', caughtErrors: 'none' }]
        }
    },
    {
        files: ['tests/**/*.mjs', 'scripts/**/*.mjs', '*.mjs'],
        languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
        rules: { 'no-undef': 'error', 'no-import-assign': 'error' }
    }
];
