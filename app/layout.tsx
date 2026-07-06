import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { AuthProvider } from '@/components/auth-provider'
import { Navbar } from '@/components/navbar'
import { Toaster } from '@/components/ui/sonner'
import { ConnectionNotifier } from '@/components/connection-notifier'
import { ErrorBoundary } from '@/components/error-boundary'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import { ThemeProvider } from '@/components/theme-provider'
import './globals.css'
import './print.css'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
})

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
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable} bg-background`} suppressHydrationWarning>
      <body className="font-sans antialiased h-screen w-screen overflow-hidden" suppressHydrationWarning>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <AuthProvider>
            <ConnectionNotifier />
            <ErrorBoundary>
              <div className="flex h-full w-full flex-col overflow-hidden">
                <Navbar />
                <main className="relative flex-1 overflow-hidden bg-background min-h-0">{children}</main>
              </div>
            </ErrorBoundary>
            <Toaster richColors position="top-right" />
            <ServiceWorkerRegister />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
