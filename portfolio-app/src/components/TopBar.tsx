'use client'
// src/components/TopBar.tsx
import { useSession, signOut } from 'next-auth/react'
import { Sun, Moon, Monitor, LogOut, RefreshCw, Bell, AlertTriangle, Info } from 'lucide-react'
import { useTheme } from './ThemeProvider'
import { useEffect, useRef, useState } from 'react'
import type { PortfolioAlert } from '@/lib/alerts'

export default function TopBar() {
  const { data: session } = useSession()
  const { theme, setTheme } = useTheme()
  const [refreshing, setRefreshing] = useState(false)
  const [refreshNote, setRefreshNote] = useState<string | null>(null)
  const [alerts, setAlerts] = useState<PortfolioAlert[]>([])
  const [alertsOpen, setAlertsOpen] = useState(false)
  const bellRef = useRef<HTMLDivElement>(null)

  const themeIcons: Record<string, typeof Sun> = { light: Sun, dark: Moon, system: Monitor }
  const ThemeIcon = themeIcons[theme] ?? Monitor

  const fetchAlerts = () => {
    fetch('/api/alerts')
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (json?.data) setAlerts(json.data)
      })
      .catch(() => {})
  }

  useEffect(() => {
    fetchAlerts()
    const handler = () => fetchAlerts()
    window.addEventListener('wealthapp:prices-refreshed', handler)
    return () => window.removeEventListener('wealthapp:prices-refreshed', handler)
  }, [])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setAlertsOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const toggleTheme = () => {
    if (theme === 'system') setTheme('light')
    else if (theme === 'light') setTheme('dark')
    else setTheme('system')
  }

  const refreshPrices = async () => {
    setRefreshing(true)
    setRefreshNote(null)
    try {
      const res = await fetch('/api/market-data', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: { 'Content-Type': 'application/json' },
      })
      const json = await res.json()
      const updated = json?.data?.updated ?? 0
      setRefreshNote(`Updated ${updated} quote${updated === 1 ? '' : 's'}`)
      window.dispatchEvent(new CustomEvent('wealthapp:prices-refreshed'))
      setTimeout(() => setRefreshNote(null), 3000)
    } finally {
      setRefreshing(false)
    }
  }

  const role = (session?.user as { role?: string } | undefined)?.role

  return (
    <header className="h-16 flex items-center justify-between px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md sticky top-0 z-30">
      {/* Left: date/info */}
      <div className="flex items-center gap-4">
        <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest hidden sm:block">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
        </div>
        {refreshNote && (
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
            {refreshNote}
          </span>
        )}
      </div>

      {/* Right: actions */}
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          onClick={refreshPrices}
          disabled={refreshing}
          className="btn-ghost w-10 h-10 p-0 rounded-xl text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
          title="Refresh market prices"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>

        {/* Alerts Bell */}
        <div className="relative" ref={bellRef}>
          <button
            onClick={() => setAlertsOpen(o => !o)}
            className="btn-ghost w-10 h-10 p-0 rounded-xl text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors relative"
            title="Portfolio alerts"
            aria-label="Portfolio alerts"
          >
            <Bell className="w-4 h-4" />
            {alerts.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                {alerts.length > 9 ? '9+' : alerts.length}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Portfolio Alerts ({alerts.length})
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Live checks</span>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {alerts.length === 0 ? (
                  <p className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    All portfolios look healthy — no active alerts.
                  </p>
                ) : (
                  alerts.map(a => (
                    <div key={a.id} className="p-3.5 flex items-start gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      {a.severity === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                          {a.message}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button
          onClick={toggleTheme}
          className="btn-ghost w-10 h-10 p-0 rounded-xl text-slate-500 dark:text-slate-400 hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
          title="Toggle color theme (Light/Dark/System)"
        >
          <ThemeIcon className="w-4 h-4" />
        </button>

        <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 mx-1" />

        <div className="flex items-center gap-3 pl-2">
          <div className="flex-col items-end hidden md:flex">
            <span className="text-sm font-bold text-slate-900 dark:text-white leading-none">
              {session?.user?.name}
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium capitalize">
              {role === 'admin' ? 'Admin' : 'Family Member'}
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 shadow-sm">
            {session?.user?.name?.[0]?.toUpperCase() ?? 'U'}
          </div>
        </div>

        <button
          onClick={() => signOut({ callbackUrl: '/login' })}
          className="btn-ghost w-10 h-10 p-0 rounded-xl text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          title="Sign out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  )
}
