import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Painel de Vagas',
    short_name: 'Vagas',
    description: 'Acompanhamento privado de vagas e candidaturas.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f4f5f8',
    theme_color: '#3b45c4',
    lang: 'pt-BR',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
