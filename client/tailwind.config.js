/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      colors: {
        pitch: {
          50: '#ecfdf8',
          100: '#d1fae9',
          200: '#a7f3d5',
          400: '#10b981',
          500: '#00a87e',
          600: '#009270',
          700: '#007a5e',
          800: '#005f48',
          900: '#024636',
        },
        surface: {
          DEFAULT: '#eef1f4',
          subtle: '#f6f8fa',
          card: '#ffffff',
          line: '#e2e8f0',
        },
        cricket: {
          four: '#009270',
          six: '#6d28d9',
          wicket: '#dc2626',
          extra: '#d97706',
          ind: '#1a66cc',
          aus: '#d99a00',
        },
        stadium: {
          950: '#0f172a',
          900: '#1e293b',
          800: '#334155',
          700: '#475569',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.05), 0 1px 3px rgba(15, 23, 42, 0.06)',
        elevated: '0 4px 16px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.05)',
        header: '0 2px 10px rgba(0, 95, 72, 0.18)',
      },
      animation: {
        'pulse-live': 'pulseLive 1.6s ease-in-out infinite',
        'slide-in': 'slideIn 260ms cubic-bezier(0.16, 1, 0.3, 1)',
        'score-pop': 'scorePop 320ms ease-out',
      },
      keyframes: {
        pulseLive: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(1.2)' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateY(-8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scorePop: {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.04)' },
          '100%': { transform: 'scale(1)' },
        },
      },
    },
  },
  plugins: [],
};
