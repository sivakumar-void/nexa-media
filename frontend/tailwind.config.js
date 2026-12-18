/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)', card: 'var(--card)', ink: 'var(--ink)', muted: 'var(--muted)',
        line: 'var(--line)', primary: '#8B5CF6', secondary: '#06B6D4',
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      backgroundImage: { 'nexa-gradient': 'linear-gradient(135deg,#8B5CF6 0%,#06B6D4 100%)' },
      boxShadow: { glow: '0 10px 40px -10px rgba(139,92,246,.6)' },
    },
  },
  plugins: [],
}
