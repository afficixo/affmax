import { NextResponse, userAgent } from 'next/server'
import { getCorsHeaders } from '@/config/cors'
import { getTokenFromCookie, getUserFromToken } from '@/lib/auth'
import { prisma } from '@/lib/db/prisma'
import { sanitizeClickReferrer } from '@/lib/tracking'
import { PUBLISHER_SMARTLINK_KIND } from '@/lib/smartlink'

const PAGE_SIZE = 50

function getClientDetails(value: string | null) {
  const parsed = userAgent(new Request('http://localhost', {
    headers: { 'user-agent': value ?? '' },
  }))
  const deviceModel = [parsed.device.vendor, parsed.device.model].filter(Boolean).join(' ')
  const deviceType = parsed.device.type
    ? `${parsed.device.type[0].toUpperCase()}${parsed.device.type.slice(1)}`
    : 'Desktop'

  return {
    device: deviceModel ? `${deviceType} (${deviceModel})` : deviceType,
    browser: parsed.browser.name
      ? `${parsed.browser.name}${parsed.browser.version ? ` ${parsed.browser.version}` : ''}`
      : 'Unknown',
    operatingSystem: parsed.os.name
      ? `${parsed.os.name}${parsed.os.version ? ` ${parsed.os.version}` : ''}`
      : 'Unknown',
  }
}

export async function GET(request: Request) {
  const origin = request.headers.get('origin') || null
  const token = getTokenFromCookie(request.headers.get('cookie') || '')
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, {
      status: 401,
      headers: getCorsHeaders(origin),
    })
  }

  const user = await getUserFromToken(token)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, {
      status: 401,
      headers: getCorsHeaders(origin),
    })
  }
  if (
    user.status !== 'ACTIVE'
    || (user.role !== 'PUBLISHER' && user.role !== 'MANAGER')
  ) {
    return NextResponse.json({ error: 'Active manager or publisher access is required' }, {
      status: 403,
      headers: getCorsHeaders(origin),
    })
  }

  const cursor = new URL(request.url).searchParams.get('cursor')
  if (cursor && !/^[a-zA-Z0-9_-]{1,64}$/.test(cursor)) {
    return NextResponse.json({ error: 'Invalid click-log cursor' }, {
      status: 400,
      headers: getCorsHeaders(origin),
    })
  }

  try {
    const rows = await prisma.offerClick.findMany({
      where: {
        smartlink: {
          is: {
            ownerId: user.id,
            kind: PUBLISHER_SMARTLINK_KIND,
          },
        },
      },
      select: {
        id: true,
        sub1: true,
        sub2: true,
        sub3: true,
        countryCode: true,
        userAgent: true,
        referrer: true,
        createdAt: true,
        smartlink: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })

    const hasMore = rows.length > PAGE_SIZE
    const page = rows.slice(0, PAGE_SIZE)
    const clicks = page.map((click) => ({
      id: click.id,
      smartlinkName: click.smartlink?.name ?? 'Deleted Smartlink',
      sub1: click.sub1,
      sub2: click.sub2,
      sub3: click.sub3,
      countryCode: click.countryCode,
      ...getClientDetails(click.userAgent),
      referrer: sanitizeClickReferrer(click.referrer),
      createdAt: click.createdAt,
    }))

    return NextResponse.json({
      clicks,
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    }, {
      headers: { ...getCorsHeaders(origin), 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('List Smartlink click logs failed:', error)
    return NextResponse.json({ error: 'Unable to load Smartlink click logs' }, {
      status: 503,
      headers: getCorsHeaders(origin),
    })
  }
}
