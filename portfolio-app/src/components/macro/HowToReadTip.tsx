'use client'

import { useState } from 'react'
import { HelpCircle, ChevronUp } from 'lucide-react'

interface Props {
  title?: string
  what: string
  zones: string
  action: string
}

export default function HowToReadTip({ title = 'How to read this', what, zones, action }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
      >
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <HelpCircle className="w-3.5 h-3.5" />}
        {open ? 'Hide guide' : title}
      </button>

      {open && (
        <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 space-y-1.5 leading-relaxed">
          <p>
            <span className="font-bold text-slate-900 dark:text-white">What it tracks: </span>
            {what}
          </p>
          <p>
            <span className="font-bold text-slate-900 dark:text-white">Key zones: </span>
            {zones}
          </p>
          <p>
            <span className="font-bold text-slate-900 dark:text-white">Portfolio tip: </span>
            {action}
          </p>
        </div>
      )}
    </div>
  )
}
