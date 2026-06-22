import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { AuthProvider } from '@/components/auth-provider'
import { Navbar } from '@/components/navbar'
import { Toaster } from '@/components/ui/sonner'
import { OfflineBanner } from '@/components/offline-banner'
import { ErrorBoundary } from '@/components/error-boundary'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import './globals.css'
import './print.css'

const _geist = Geist({ subsets: ["latin"] });
const _geistMono = Geist_Mono({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: 'RestoPro - Sistema de Restaurante',
  description: 'Sistema de gestión de restaurante - Mesas, Cocina, Inventario y Reportes',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'RestoPro',
  },
}

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es" className="bg-background">
      <head>
        <link rel="apple-touch-icon" href="/icon-192.png" />
      </head>
      <body className="font-sans antialiased min-h-screen">
        <AuthProvider>
          <OfflineBanner />
          <ErrorBoundary>
            <Navbar />
            <main className="pt-2">{children}</main>
          </ErrorBoundary>
          <Toaster richColors position="top-right" />
          <ServiceWorkerRegister />
        </AuthProvider>
      </body>
    </html>
  )
}
