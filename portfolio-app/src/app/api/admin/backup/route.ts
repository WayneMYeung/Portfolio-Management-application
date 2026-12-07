import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { promises as fs } from 'fs'
import path from 'path'
import { authOptions } from '@/lib/auth'

function resolveSqlitePath(): string | null {
  const url = process.env.DATABASE_URL?.trim()
  if (!url || !url.startsWith('file:')) return null
  const raw = url.slice('file:'.length).split('?')[0]
  if (!raw) return null
  if (path.isAbsolute(raw)) return raw
  // Prisma resolves relative SQLite URLs relative to prisma/
  return path.resolve(process.cwd(), 'prisma', raw)
}

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if ((session.user as { role?: string }).role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const dbPath = resolveSqlitePath()
  if (!dbPath) {
    return NextResponse.json(
      { error: 'SQLite backup download is only available when DATABASE_URL uses file:' },
      { status: 400 }
    )
  }

  try {
    const buffer = await fs.readFile(dbPath)
    const stamp = new Date().toISOString().split('T')[0]
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/x-sqlite3',
        'Content-Disposition': `attachment; filename="wealthapp-backup-${stamp}.db"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return NextResponse.json({ error: 'Database file not found' }, { status: 404 })
  }
}
