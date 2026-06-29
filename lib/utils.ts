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
