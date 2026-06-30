import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { getActiveApiUrl } from './network'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function resolveImageUrl(path?: string | null): string {
  if (!path) return ''
  if (/^https?:\/\//.test(path)) return path
  if (path.startsWith('/uploads/')) {
    const apiUrl = typeof window !== 'undefined' ? getActiveApiUrl() : ''
    if (apiUrl) {
      return `${apiUrl.replace(/\/api$/, '')}${path}`
    }
  }
  return path
}

export function todayLocal(): string {
  return new Date().toLocaleDateString('en-CA')
}

export function localDayRange(dateStr: string): { from: string; to: string } {
  return {
    from: new Date(`${dateStr}T00:00:00`).toISOString(),
    to: new Date(`${dateStr}T23:59:59.999`).toISOString(),
  }
}
