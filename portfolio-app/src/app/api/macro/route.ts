// src/app/api/macro/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getMacroSnapshot } from '@/lib/macro-data'

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const rangeParam = searchParams.get('range')?.toUpperCase()
  const range: '3M' | '1Y' = rangeParam === '1Y' ? '1Y' : '3M'
  const forceRefresh = searchParams.get('refresh') === '1'

  const snapshot = await getMacroSnapshot(range, forceRefresh)
  return NextResponse.json({ data: snapshot })
}
