/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      colors: {
        ink: {
          900: '#0b0f14',
          800: '#111823',
          700: '#182231',
          600: '#1f2b3d',
          500: '#2b3a50'
        },
        brand: {
          400: '#5eb0ff',
          500: '#2b7fff',
          600: '#1a63d8'
        },
        sideA: '#2b7fff',
        sideB: '#ff6b3d'
      },
      fontFamily: {
        digit: ['DIN Alternate', 'Bahnschrift', 'Consolas', 'Menlo', 'monospace']
      }
    }
  },
  plugins: []
}
