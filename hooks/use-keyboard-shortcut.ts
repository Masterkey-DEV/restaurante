'use client'

import { useEffect } from 'react'

const INPUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

export type ShortcutMap = Record<string, () => void>

export function useKeyboardShortcut(shortcuts: ShortcutMap) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return

      // Ignorar cuando el foco esta en un campo de formulario o contenteditable
      if (INPUT_TAGS.has(target.tagName)) return
      if (target.isContentEditable) return

      const parts: string[] = []
      if (e.ctrlKey || e.metaKey) parts.push('ctrl')
      if (e.altKey) parts.push('alt')
      if (e.shiftKey) parts.push('shift')

      // Normalizar Shift+Dígito a su número para atajos tipo Ctrl+Shift+1
      let key = e.key.toLowerCase()
      if (e.shiftKey && e.code.startsWith('Digit')) {
        key = e.code.replace('Digit', '')
      }
      parts.push(key)

      const combo = parts.join('+')
      const action = shortcuts[combo]
      if (action) {
        e.preventDefault()
        e.stopPropagation()
        action()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [shortcuts])
}
