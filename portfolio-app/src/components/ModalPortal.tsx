'use client'
// src/components/ModalPortal.tsx
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  children: ReactNode
}

/**
 * Renders modal overlays directly into document.body so parent spacing utilities
 * (like `space-y-6`) and scroll/stacking containers never offset or clip the backdrop.
 */
export default function ModalPortal({ children }: Props) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) return null
  return createPortal(children, document.body)
}
