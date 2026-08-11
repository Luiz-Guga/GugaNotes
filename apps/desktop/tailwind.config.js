/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'obsidian-bg': '#1e1e1e',
        'obsidian-sidebar': '#181818',
        'obsidian-text': '#d4d4d4',
        'obsidian-accent': '#68217a', // Roxinho bonito do Guga
      },
      typography: {
        DEFAULT: {
          css: {
            color: '#d4d4d4',
            a: {
              color: '#68217a',
              textDecoration: 'none',
              fontWeight: '600',
              '&:hover': {
                textDecoration: 'underline',
              },
            },
            h1: { color: '#ffffff', fontWeight: '700' },
            h2: { color: '#ffffff', fontWeight: '600', marginTop: '1.5em', marginBottom: '0.5em', borderBottom: '1px solid #333', paddingBottom: '0.3em' },
            h3: { color: '#ffffff', fontWeight: '600' },
            h4: { color: '#ffffff', fontWeight: '600' },
            strong: { color: '#ffffff' },
            blockquote: {
              borderLeftColor: '#68217a',
              color: '#a0a0a0',
              fontStyle: 'normal',
              backgroundColor: 'rgba(104, 33, 122, 0.1)',
              padding: '0.5em 1em',
              borderRadius: '0 4px 4px 0',
            },
            code: {
              color: '#e06c75',
              backgroundColor: '#282c34',
              padding: '0.2em 0.4em',
              borderRadius: '4px',
              fontWeight: '400',
            },
            'code::before': { content: '""' },
            'code::after': { content: '""' },
            pre: {
              backgroundColor: '#1e1e1e',
              border: '1px solid #333',
            },
            hr: { borderColor: '#333' },
            ul: {
              listStyleType: 'disc',
            },
            'ul > li::marker': {
              color: '#68217a',
            },
            'ol > li::marker': {
              color: '#68217a',
            },
          },
        },
      }
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
