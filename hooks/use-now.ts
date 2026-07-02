'use client'

import { useEffect, useState } from 'react'

/**
 * Returns a timestamp that updates every `interval` milliseconds.
 * Useful for showing live elapsed timers without creating one interval per component.
 * Pauses when the document is hidden to save CPU.
 */
export function useNow(interval = 1000) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null

    const tick = () => setNow(Date.now())
    const start = () => {
      if (timer) return
      timer = setInterval(tick, interval)
    }
    const stop = () => {
      if (timer) {
        clearInterval(timer)
        timer = null
      }
    }

    start()
    const handleVisibility = () => {
      if (document.hidden) stop()
      else { tick(); start() }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [interval])

  return now
}
