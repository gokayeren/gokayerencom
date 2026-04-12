import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Gökay Eren',
  description: 'Otomasyon, yapay zeka ve full-stack web geliştirme alanında çalışmalar.',
  icons: { icon: '/favicon.ico' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  )
}