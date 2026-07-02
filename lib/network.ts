'use client'

const LOCAL_SERVER_URL_KEY = 'restopro_local_server_url'
const DEFAULT_LOCAL_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api'

export type ConnectionMode = 'local' | 'offline'

export interface NetworkState {
  isOnline: boolean
  mode: ConnectionMode
  localServerUrl: string | null
  pendingSyncCount: number
}

type Listener = (state: NetworkState) => void

const listeners = new Set<Listener>()
let currentState: NetworkState = {
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  mode: 'local',
  localServerUrl: typeof window !== 'undefined' ? localStorage.getItem(LOCAL_SERVER_URL_KEY) || DEFAULT_LOCAL_URL : DEFAULT_LOCAL_URL,
  pendingSyncCount: 0,
}

function notifyListeners() {
  listeners.forEach((fn) => fn({ ...currentState }))
}

export function getLocalServerUrl(): string | null {
  if (typeof window === 'undefined') return DEFAULT_LOCAL_URL
  return localStorage.getItem(LOCAL_SERVER_URL_KEY) || DEFAULT_LOCAL_URL
}

export function setLocalServerUrl(url: string | null) {
  if (typeof window === 'undefined') return
  if (url) {
    localStorage.setItem(LOCAL_SERVER_URL_KEY, url)
  } else {
    localStorage.removeItem(LOCAL_SERVER_URL_KEY)
  }
  currentState.localServerUrl = url || DEFAULT_LOCAL_URL
  lastDetectionTime = 0
  detectMode(true)
}

async function pingUrl(url: string, timeout = 3000): Promise<boolean> {
  try {
    const controller = new AbortController()
    const id = setTimeout(() => controller.abort(), timeout)
    const res = await fetch(url, { method: 'GET', signal: controller.signal })
    clearTimeout(id)
    return res.ok || res.status < 500
  } catch {
    return false
  }
}

let lastDetectionTime = 0
let lastDetectionPromise: Promise<ConnectionMode> | null = null
const DETECTION_TTL_MS = 5000

async function detectModeInternal(): Promise<ConnectionMode> {
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true
  currentState.isOnline = online

  const localUrl = getLocalServerUrl()
  if (localUrl) {
    const localAlive = await pingUrl(`${localUrl}/health`, 2000)
    if (localAlive) {
      currentState.mode = 'local'
      currentState.localServerUrl = localUrl
      notifyListeners()
      return 'local'
    }
  }

  currentState.mode = 'offline'
  notifyListeners()
  return 'offline'
}

export async function detectMode(force = false): Promise<ConnectionMode> {
  // Use cached result for a few seconds to avoid a /health ping on every API call.
  if (!force && Date.now() - lastDetectionTime < DETECTION_TTL_MS && lastDetectionTime > 0) {
    return currentState.mode
  }
  // If a detection is already in flight, share its result.
  if (lastDetectionPromise) return lastDetectionPromise

  lastDetectionPromise = detectModeInternal().finally(() => {
    lastDetectionTime = Date.now()
    lastDetectionPromise = null
  })
  return lastDetectionPromise
}

export function getActiveApiUrl(): string {
  return currentState.localServerUrl || DEFAULT_LOCAL_URL
}

export function setPendingSyncCount(count: number) {
  currentState.pendingSyncCount = count
  notifyListeners()
}

export function onNetworkChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function getNetworkState(): NetworkState {
  return { ...currentState }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    currentState.isOnline = true
    detectMode(true)
  })
  window.addEventListener('offline', () => {
    currentState.isOnline = false
    detectMode(true)
  })
}
