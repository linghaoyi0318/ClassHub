/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{vue,js,ts,jsx,tsx}'
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        crdb: {
          bg: '#0f1115',
          card: '#171a21',
          card2: '#1e222b',
          line: '#2a2f3a',
          text: '#e6e8ec',
          dim: '#9aa1ad'
        }
      }
    }
  },
  plugins: []
}