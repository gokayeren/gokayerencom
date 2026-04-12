import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Gökay Eren — Full-Stack & AI Developer',
  description: 'Web geliştirme, Linux yönetimi, yapay zeka entegrasyonu ve otomasyon sistemleri.',
  icons: {
    icon: '/favicon.svg',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  )
}