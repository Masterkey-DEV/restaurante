'use client'

import { useEffect, useRef } from 'react'

/**
 * Runs a callback at a fixed interval while the document is visible.
 * Pauses automatically when the tab is hidden to save resources.
 */
export function useInterval(callback: () => void, delay: number | null) {
  const savedCallback = useRef(callback)

  useEffect(() => {
    savedCallback.current = callback
  }, [callback])

  useEffect(() => {
    if (delay === null) return

    let intervalId: ReturnType<typeof setInterval> | null = null

    const tick = () => savedCallback.current()
    const start = () => {
      if (intervalId) return
      intervalId = setInterval(tick, delay)
    }
    const stop = () => {
      if (intervalId) {
        clearInterval(intervalId)
        intervalId = null
      }
    }

    start()
    const handleVisibility = () => {
      if (document.hidden) stop()
      else start()
    }

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [delay])
}
