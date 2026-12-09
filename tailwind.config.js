// Tailwind derleme ayarı. index.html'deki eski CDN yapılandırmasıyla birebir aynı.
// CSS'i yeniden üretmek için: npm run build:css (index.html veya js/ altında sınıf değiştiğinde).
export default {
    content: ['./index.html', './js/**/*.js'],
    darkMode: 'class',
    theme: {
        extend: {
            fontFamily: {
                sans: ['Inter', 'system-ui', 'sans-serif'],
                mono: ['JetBrains Mono', 'ui-monospace', 'monospace']
            },
            colors: {
                appbg: '#0b1120',
                panel: '#111827',
                card: '#162033',
                hoverc: '#1e2c45',
                borderc: '#1e293b'
            }
        }
    }
};
