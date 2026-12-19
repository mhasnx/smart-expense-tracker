import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Amar Hisab',
    short_name: 'Amar Hisab',
    description: 'Amar Hisab — আয়-ব্যয়ের সহজ, নিরাপদ হিসাব।',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f7f6',
    theme_color: '#064e3b',
    icons: [{ src: '/logo.png', sizes: '512x512', type: 'image/png' }],
  }
}
