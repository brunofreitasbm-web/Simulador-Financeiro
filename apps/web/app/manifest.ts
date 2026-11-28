import type { MetadataRoute } from 'next'

/** PWA do operador: abre direto na tela de lançamento. Os ícones ficam em public/icons. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lançar custos · Saúde Financeira',
    short_name: 'Lançar custos',
    description: 'Lançamento mensal de custos operacionais por operação.',
    start_url: '/lancar',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f5f7f8',
    theme_color: '#0f6b62',
    lang: 'pt-BR',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
