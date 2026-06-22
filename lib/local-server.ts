'use client'

import { getLocalServerUrl, setLocalServerUrl, detectMode } from './network'

const DEFAULT_PORT = 3001

export function getLocalServerBaseUrl(): string {
  return getLocalServerUrl() || ''
}

export function configureLocalServer(ip: string, port: number = DEFAULT_PORT) {
  const url = `http://${ip}:${port}/api`
  setLocalServerUrl(url)
  return url
}

export function getConfiguredLocalServer(): { ip: string; port: number } | null {
  const url = getLocalServerUrl()
  if (!url) return null
  try {
    const u = new URL(url)
    const port = parseInt(u.port) || DEFAULT_PORT
    return { ip: u.hostname, port }
  } catch {
    return null
  }
}

export async function discoverLocalServer(): Promise<string | null> {
  const stored = getLocalServerUrl()
  if (stored) {
    try {
      const controller = new AbortController()
      const id = setTimeout(() => controller.abort(), 2000)
      const res = await fetch(`${stored}/auth/me`, {
        method: 'HEAD',
        signal: controller.signal,
      })
      clearTimeout(id)
      if (res.ok || res.status === 401) return stored
    } catch {}
  }

  const baseIp = getBaseNetworkIp()
  if (!baseIp) return null

  for (let i = 1; i <= 254; i++) {
    const testUrl = `http://${baseIp}${i}:${DEFAULT_PORT}/api`
    try {
      const controller = new AbortController()
      const tid = setTimeout(() => controller.abort(), 400)
      const res = await fetch(`${testUrl}/health`, {
        method: 'GET',
        signal: controller.signal,
      })
      clearTimeout(tid)
      if (res.ok) {
        setLocalServerUrl(testUrl)
        await detectMode()
        return testUrl
      }
    } catch {}
  }

  return null
}

function getBaseNetworkIp(): string | null {
  return null
}
