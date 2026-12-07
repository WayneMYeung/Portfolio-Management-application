import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return NextResponse.json({
    data: {
      aiProvider: process.env.AI_PROVIDER || 'mock',
      fxProvider: process.env.EXCHANGE_RATE_API_KEY ? 'exchangerate-api.com' : 'frankfurter.app',
      cronConfigured: Boolean(process.env.CRON_SECRET?.trim()),
      alertWebhookConfigured: Boolean(process.env.ALERT_WEBHOOK_URL?.trim()),
    },
  })
}
