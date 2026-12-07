'use client'
// src/app/(dashboard)/settings/page.tsx
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { User, Palette, Database, Shield, KeyRound, Users, UserPlus, Trash2, Download } from 'lucide-react'
import { useTheme } from '@/components/ThemeProvider'

interface FamilyUser {
  id: string
  email: string
  name: string
  role: string
  createdAt: string
  _count?: { portfolios: number }
}

interface ServerStatus {
  aiProvider: string
  fxProvider: string
  cronConfigured: boolean
  alertWebhookConfigured?: boolean
}

export default function SettingsPage() {
  const { data: session } = useSession()
  const { theme, setTheme } = useTheme()
  const currentUser = session?.user as { id?: string; name?: string | null; email?: string | null; role?: string } | undefined
  const isAdmin = currentUser?.role === 'admin'

  // Password change state
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [pwSaving, setPwSaving] = useState(false)
  const [pwMessage, setPwMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Server status state
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null)

  // Admin users state
  const [users, setUsers] = useState<FamilyUser[]>([])
  const [userForm, setUserForm] = useState({ name: '', email: '', password: '', role: 'user' as 'user' | 'admin' })
  const [userSaving, setUserSaving] = useState(false)
  const [userMessage, setUserMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    fetch('/api/settings/status')
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (json?.data) setServerStatus(json.data)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!isAdmin) return
    fetch('/api/admin/users')
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (json?.data) setUsers(json.data)
      })
      .catch(() => {})
  }, [isAdmin])

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwMessage(null)

    if (pwForm.newPassword.length < 8) {
      setPwMessage({ type: 'err', text: 'New password must be at least 8 characters.' })
      return
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwMessage({ type: 'err', text: 'New passwords do not match.' })
      return
    }

    setPwSaving(true)
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to update password')
      }
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
      setPwMessage({ type: 'ok', text: 'Password updated successfully.' })
    } catch (err: any) {
      setPwMessage({ type: 'err', text: err.message ?? 'Failed to update password' })
    } finally {
      setPwSaving(false)
    }
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setUserMessage(null)
    setUserSaving(true)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userForm),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to create user')
      }
      setUsers(prev => [...prev, json.data])
      setUserForm({ name: '', email: '', password: '', role: 'user' })
      setUserMessage({ type: 'ok', text: `Created account for ${json.data.email}.` })
    } catch (err: any) {
      setUserMessage({ type: 'err', text: err.message ?? 'Failed to create user' })
    } finally {
      setUserSaving(false)
    }
  }

  const handleDeleteUser = async (u: FamilyUser) => {
    if (!confirm(`Delete user ${u.email} and all their portfolios?`)) return
    setUserMessage(null)
    const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' })
    const json = await res.json()
    if (!res.ok) {
      setUserMessage({ type: 'err', text: json.error ?? 'Failed to delete user' })
      return
    }
    setUsers(prev => prev.filter(x => x.id !== u.id))
    setUserMessage({ type: 'ok', text: `Removed ${u.email}.` })
  }

  const aiLabel = serverStatus?.aiProvider ? serverStatus.aiProvider.toUpperCase() : 'MOCK'

  return (
    <div className="space-y-6 animate-fade-in max-w-2xl pb-12">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Settings</h1>
        <p className="text-sm text-slate-500">Manage account, family access, and application preferences</p>
      </div>

      {/* Account */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-slate-500" />
            <h2 className="font-semibold text-slate-800 dark:text-slate-200">Account</h2>
          </div>
          {currentUser?.role && (
            <span className="badge bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 uppercase text-[10px]">
              {currentUser.role}
            </span>
          )}
        </div>
        <div className="card-body space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Display Name</label>
              <input className="input" defaultValue={currentUser?.name ?? ''} readOnly />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" defaultValue={currentUser?.email ?? ''} readOnly />
            </div>
          </div>

          <form onSubmit={handlePasswordChange} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
              <KeyRound className="w-4 h-4 text-slate-400" />
              Change Password
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                className="input text-sm"
                placeholder="Current password"
                required
                value={pwForm.currentPassword}
                onChange={e => setPwForm(p => ({ ...p, currentPassword: e.target.value }))}
              />
              <input
                type="password"
                className="input text-sm"
                placeholder="New password (8+ chars)"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={e => setPwForm(p => ({ ...p, newPassword: e.target.value }))}
              />
              <input
                type="password"
                className="input text-sm"
                placeholder="Confirm new password"
                required
                minLength={8}
                value={pwForm.confirmPassword}
                onChange={e => setPwForm(p => ({ ...p, confirmPassword: e.target.value }))}
              />
            </div>
            {pwMessage && (
              <p className={`text-xs ${pwMessage.type === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                {pwMessage.text}
              </p>
            )}
            <button type="submit" disabled={pwSaving} className="btn-secondary text-sm">
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>

      {/* Admin: Family Users */}
      {isAdmin && (
        <div className="card">
          <div className="card-header flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500" />
            <h2 className="font-semibold text-slate-800 dark:text-slate-200">Family Users (Admin)</h2>
          </div>
          <div className="card-body space-y-4">
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-100 dark:border-slate-800">
              {users.map(u => (
                <div key={u.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {u.name}{' '}
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 ml-1">
                        {u.role}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {u.email} · {u._count?.portfolios ?? 0} portfolio(s)
                    </p>
                  </div>
                  {u.id !== currentUser?.id && (
                    <button
                      onClick={() => handleDeleteUser(u)}
                      className="btn-ghost p-1.5 text-red-500"
                      title="Delete user"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleCreateUser} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
                <UserPlus className="w-4 h-4 text-slate-400" />
                Add Family Member Login
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  className="input text-sm"
                  placeholder="Name"
                  required
                  value={userForm.name}
                  onChange={e => setUserForm(f => ({ ...f, name: e.target.value }))}
                />
                <input
                  type="email"
                  className="input text-sm"
                  placeholder="Email"
                  required
                  value={userForm.email}
                  onChange={e => setUserForm(f => ({ ...f, email: e.target.value }))}
                />
                <input
                  type="password"
                  className="input text-sm"
                  placeholder="Initial password (8+ chars)"
                  required
                  minLength={8}
                  value={userForm.password}
                  onChange={e => setUserForm(f => ({ ...f, password: e.target.value }))}
                />
                <select
                  className="input text-sm"
                  value={userForm.role}
                  onChange={e => setUserForm(f => ({ ...f, role: e.target.value as 'user' | 'admin' }))}
                >
                  <option value="user">Standard User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              {userMessage && (
                <p className={`text-xs ${userMessage.type === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                  {userMessage.text}
                </p>
              )}
              <button type="submit" disabled={userSaving} className="btn-primary text-sm">
                <UserPlus className="w-4 h-4" />
                {userSaving ? 'Creating...' : 'Create User'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Appearance */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Palette className="w-4 h-4 text-slate-500" />
          <h2 className="font-semibold text-slate-800 dark:text-slate-200">Appearance</h2>
        </div>
        <div className="card-body">
          <label className="label">Theme</label>
          <div className="grid grid-cols-3 gap-2">
            {(['light', 'dark', 'system'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTheme(t)}
                className={`py-3 px-4 rounded-xl border-2 text-sm font-medium capitalize transition-all ${
                  theme === t
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                }`}
              >
                {t === 'light' ? '☀️' : t === 'dark' ? '🌙' : '💻'} {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Data & Refresh */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Database className="w-4 h-4 text-slate-500" />
          <h2 className="font-semibold text-slate-800 dark:text-slate-200">Data & Market Prices</h2>
        </div>
        <div className="card-body space-y-4">
          <div className="flex items-start justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Market Data Source</p>
              <p className="text-xs text-slate-500 mt-0.5">Yahoo Finance (free, no API key required)</p>
            </div>
            <span className="badge bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">Active</span>
          </div>
          <div className="flex items-start justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">FX Rates</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {serverStatus?.fxProvider ?? 'frankfurter.app'} (1h DB cache)
              </p>
            </div>
            <span className="badge bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">Active</span>
          </div>
          <div className="flex items-start justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">AI Insights</p>
              <p className="text-xs text-slate-500 mt-0.5">Configured via AI_PROVIDER (mock | openai | anthropic)</p>
            </div>
            <span
              className={`badge ${
                aiLabel === 'MOCK'
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                  : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
              }`}
            >
              {aiLabel}
            </span>
          </div>
          <div className="flex items-start justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Scheduled Cron Refresh</p>
              <p className="text-xs text-slate-500 mt-0.5">POST /api/market-data/scheduled</p>
            </div>
            <span
              className={`badge ${
                serverStatus?.cronConfigured
                  ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                  : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
              }`}
            >
              {serverStatus?.cronConfigured ? 'Configured' : 'Unset'}
            </span>
          </div>
          <div className="flex items-start justify-between p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
            <div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Alert Webhook</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Optional ALERT_WEBHOOK_URL for cron alert notifications</p>
            </div>
            <span
              className={`badge ${
                serverStatus?.alertWebhookConfigured
                  ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                  : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
              }`}
            >
              {serverStatus?.alertWebhookConfigured ? 'Configured' : 'Unset'}
            </span>
          </div>
          {isAdmin && (
            <div className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
              <div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Database Backup (SQLite)</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Download a point-in-time snapshot of your local database</p>
              </div>
              <a href="/api/admin/backup" className="btn-secondary text-xs shrink-0">
                <Download className="w-3.5 h-3.5" /> Download .db
              </a>
            </div>
          )}
        </div>
      </div>

      {/* PWA */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Shield className="w-4 h-4 text-slate-500" />
          <h2 className="font-semibold text-slate-800 dark:text-slate-200">PWA & Installation</h2>
        </div>
        <div className="card-body space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            This application is installable as a Progressive Web App on iOS and Android.
          </p>
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 rounded-xl p-3">
            <p className="text-sm font-medium text-blue-800 dark:text-blue-300">iOS Installation</p>
            <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
              Safari → Share button → &quot;Add to Home Screen&quot;
            </p>
          </div>
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 rounded-xl p-3">
            <p className="text-sm font-medium text-blue-800 dark:text-blue-300">Android Installation</p>
            <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
              Chrome → Three-dot menu → &quot;Add to Home Screen&quot; or &quot;Install App&quot;
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
