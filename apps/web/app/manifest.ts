import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Otwetiri Football Tournament',
    short_name: 'Otwetiri Football',
    description: 'Matchday operations and official tournament information.',
    start_url: '/admin/live',
    display: 'standalone',
    background_color: '#f7f8f7',
    theme_color: '#102b24',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
  };
}
