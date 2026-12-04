import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { NextResponse } from 'next/server'
import { getCorsHeaders } from '@/config/cors'
import { getTokenFromCookie, getUserFromToken } from '@/lib/auth'
import { prisma } from '@/lib/db/prisma'
import {
  normalizeSmartlinkOfferIds,
  publisherSmartlinkTrackingCode,
  PUBLISHER_SMARTLINK_KIND,
} from '@/lib/smartlink'
import { getManagerSmartlinkOfferSettings } from '@/lib/manager-smartlink-offers'
import {
  ensurePublisherSmartlinkSubId,
  generatePublisherSmartlinkSubId,
} from '@/lib/smartlink-subid'
import {
  getPublisherSmartlinkOfferSettings,
  savePublisherSmartlinkOfferSettings,
} from '@/lib/publisher-smartlink-offers'

const MAX_SMARTLINK_NAME_LENGTH = 80
const MAX_SUBID_CREATION_ATTEMPTS = 8

async function requireSmartlinkUser(request: Request) {
  const origin = request.headers.get('origin') || null
  const token = getTokenFromCookie(request.headers.get('cookie') || '')
  if (!token) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: getCorsHeaders(origin) }) }
  }

  const user = await getUserFromToken(token)
  if (
    !user
    || user.status !== 'ACTIVE'
    || (user.role !== 'PUBLISHER' && user.role !== 'MANAGER')
  ) {
    return { error: NextResponse.json({ error: 'Active manager or publisher access is required' }, { status: 403, headers: getCorsHeaders(origin) }) }
  }
  return { user, origin }
}

async function createPublisherSmartlink(name: string, ownerId: string) {
  for (let attempt = 0; attempt < MAX_SUBID_CREATION_ATTEMPTS; attempt += 1) {
    const id = randomUUID()
    const matchingReportCode = await prisma.incentiveTool.findFirst({
      where: {
        id: { startsWith: publisherSmartlinkTrackingCode(id) },
        kind: PUBLISHER_SMARTLINK_KIND,
      },
      select: { id: true },
    })
    if (matchingReportCode) continue

    try {
      return await prisma.incentiveTool.create({
        data: {
          id,
          kind: PUBLISHER_SMARTLINK_KIND,
          publisherSubId: generatePublisherSmartlinkSubId(),
          name,
          fields: {},
          toggles: {},
          selectedOfferIds: [],
          isPublished: true,
          ownerId,
        },
        select: {
          id: true,
          name: true,
          createdAt: true,
          publisherSubId: true,
          geoReportCode: true,
          clickReportCode: true,
        },
      })
    } catch (error) {
      const isPublisherSubIdCollision = error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === 'P2002'
      if (!isPublisherSubIdCollision || attempt === MAX_SUBID_CREATION_ATTEMPTS - 1) throw error
    }
  }

  throw new Error('Unable to allocate a unique Smartlink SubID')
}

export async function GET(request: Request) {
  const auth = await requireSmartlinkUser(request)
  if ('error' in auth) return auth.error

  try {
    const offerSettings = auth.user.role === 'MANAGER'
      ? await getManagerSmartlinkOfferSettings()
      : await getPublisherSmartlinkOfferSettings(auth.user.id)
    const links = await prisma.incentiveTool.findMany({
      where: {
        ownerId: auth.user.id,
        kind: PUBLISHER_SMARTLINK_KIND,
        isPublished: true,
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
        publisherSubId: true,
        geoReportCode: true,
        clickReportCode: true,
        fields: true,
      },
      orderBy: { createdAt: 'desc' },
    })
    const linksWithSubIds = await Promise.all(links.map(async (link) => {
      const publisherSubId = await ensurePublisherSmartlinkSubId(link.id, link.publisherSubId)
      return publisherSubId ? { ...link, publisherSubId } : null
    }))
    const validLinks = linksWithSubIds.filter((link) => link !== null)
    const subIds = validLinks.map((link) => link.publisherSubId)
    const smartlinkIds = validLinks.map((link) => link.id)
    const [availableEarnings, latestPendingInvoice, usAllTimeClicks] = await Promise.all([
      subIds.length
        ? prisma.conversionLead.groupBy({
            by: ['sub3'],
            where: {
              userId: auth.user.id,
              sub3: { in: subIds },
              publisherInvoiceId: null,
              payout: { not: null },
              OR: [{ status: { not: 'Reversed' } }, { status: null }],
            },
            _sum: { payout: true },
          })
        : Promise.resolve([]),
      subIds.length
        ? prisma.publisherPaymentInvoice.findFirst({
            where: {
              publisherId: auth.user.id,
              status: 'PENDING',
            },
            select: { id: true },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          })
        : Promise.resolve(null),
      smartlinkIds.length
        ? prisma.offerClick.findMany({
            where: {
              smartlinkId: { in: smartlinkIds },
              countryCode: 'US',
              isUnique: true,
            },
            select: { smartlinkId: true, createdAt: true },
          })
        : Promise.resolve([]),
    ])
    const pendingEarnings = latestPendingInvoice
      ? await prisma.conversionLead.groupBy({
          by: ['sub3'],
          where: {
            userId: auth.user.id,
            sub3: { in: subIds },
            publisherInvoiceId: latestPendingInvoice.id,
            payout: { not: null },
            OR: [{ status: { not: 'Reversed' } }, { status: null }],
          },
          _sum: { payout: true },
        })
      : []
    const earningsBySubId = (rows: typeof availableEarnings) => new Map(
      rows
        .filter((row) => row.sub3 !== null)
        .map((row) => [row.sub3!, Number(row._sum.payout ?? 0)]),
    )
    const availableEarningsBySubId = earningsBySubId(availableEarnings)
    const pendingEarningsBySubId = earningsBySubId(pendingEarnings)
    const resetAtBySmartlinkId = new Map(validLinks.map((link) => {
      const fields = link.fields && typeof link.fields === 'object' && !Array.isArray(link.fields)
        ? link.fields as Record<string, unknown>
        : {}
      const resetValue = typeof fields.clickReportResetAt === 'string'
        ? fields.clickReportResetAt
        : ''
      const resetDate = resetValue ? new Date(resetValue) : null
      return [link.id, resetDate && !Number.isNaN(resetDate.getTime()) ? resetDate : null] as const
    }))
    const usAllTimeClicksBySmartlinkId = new Map(validLinks.map((link) => [link.id, 0]))
    for (const row of usAllTimeClicks) {
      if (!row.smartlinkId) continue
      const resetDate = resetAtBySmartlinkId.get(row.smartlinkId)
      if (resetDate && row.createdAt < resetDate) continue
      usAllTimeClicksBySmartlinkId.set(
        row.smartlinkId,
        (usAllTimeClicksBySmartlinkId.get(row.smartlinkId) ?? 0) + 1,
      )
    }

    return NextResponse.json({
      links: validLinks.map((link) => ({
        ...link,
        earningsSinceLastInvoice: availableEarningsBySubId.get(link.publisherSubId) ?? 0,
        pendingEarnings: pendingEarningsBySubId.get(link.publisherSubId) ?? 0,
        usAllTimeClicks: usAllTimeClicksBySmartlinkId.get(link.id) ?? 0,
      })),
      availableOfferIds: offerSettings.availableOfferIds,
      offerIds: offerSettings.offerIds,
    }, {
      headers: { ...getCorsHeaders(auth.origin), 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('List Smartlinks failed:', error)
    return NextResponse.json(
      { error: 'Unable to load your Smartlinks' },
      { status: 503, headers: getCorsHeaders(auth.origin) },
    )
  }
}

export async function POST(request: Request) {
  const auth = await requireSmartlinkUser(request)
  if ('error' in auth) return auth.error

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: 'A Smartlink name is required' },
      { status: 400, headers: getCorsHeaders(auth.origin) },
    )
  }

  const name = body && typeof body === 'object' && 'name' in body && typeof body.name === 'string'
    ? body.name.trim()
    : ''
  if (!name || name.length > MAX_SMARTLINK_NAME_LENGTH) {
    return NextResponse.json(
      { error: `Enter a name up to ${MAX_SMARTLINK_NAME_LENGTH} characters` },
      { status: 400, headers: getCorsHeaders(auth.origin) },
    )
  }

  try {
    const offerSettings = auth.user.role === 'MANAGER'
      ? await getManagerSmartlinkOfferSettings()
      : await getPublisherSmartlinkOfferSettings(auth.user.id)
    if (!offerSettings.availableOfferIds.length) {
      return NextResponse.json(
        {
          error: auth.user.role === 'MANAGER'
            ? 'No active standard offers are currently available for Smartlink.'
            : 'No active Smartlink offers approved for your account are currently available.',
        },
        { status: 409, headers: getCorsHeaders(auth.origin) },
      )
    }
    if (!offerSettings.offerIds.length) {
      return NextResponse.json(
        {
          error: auth.user.role === 'MANAGER'
            ? 'Activate at least one standard offer for Smartlink before creating one.'
            : 'Select at least one approved offer for your Smartlinks before creating one.',
        },
        { status: 409, headers: getCorsHeaders(auth.origin) },
      )
    }

    const link = await createPublisherSmartlink(name, auth.user.id)
    return NextResponse.json({
      link: {
        ...link,
        earningsSinceLastInvoice: 0,
        pendingEarnings: 0,
        usAllTimeClicks: 0,
      },
    }, {
      status: 201,
      headers: { ...getCorsHeaders(auth.origin), 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('Create Smartlink failed:', error)
    return NextResponse.json(
      { error: 'Unable to create your Smartlink' },
      { status: 503, headers: getCorsHeaders(auth.origin) },
    )
  }
}

export async function PUT(request: Request) {
  const auth = await requireSmartlinkUser(request)
  if ('error' in auth) return auth.error
  if (auth.user.role !== 'PUBLISHER') {
    return NextResponse.json(
      { error: 'Managers must update Smartlink offers through the manager offer settings' },
      { status: 403, headers: getCorsHeaders(auth.origin) },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: 'A valid offer selection is required' },
      { status: 400, headers: getCorsHeaders(auth.origin) },
    )
  }

  const rawOfferIds = body && typeof body === 'object' && 'offerIds' in body
    ? body.offerIds
    : undefined
  const offerIds = normalizeSmartlinkOfferIds(rawOfferIds)
  if (!offerIds) {
    return NextResponse.json(
      { error: 'The selected offer list is invalid' },
      { status: 400, headers: getCorsHeaders(auth.origin) },
    )
  }

  try {
    const settings = await savePublisherSmartlinkOfferSettings(auth.user.id, offerIds)
    if (!settings) {
      return NextResponse.json(
        { error: 'One or more selected offers is no longer available or approved for your account' },
        { status: 409, headers: getCorsHeaders(auth.origin) },
      )
    }
    return NextResponse.json({
      availableOfferIds: settings.availableOfferIds,
      offerIds: settings.offerIds,
    }, {
      headers: { ...getCorsHeaders(auth.origin), 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('Save publisher Smartlink offer selection failed:', error)
    return NextResponse.json(
      { error: 'Unable to save your Smartlink offer selection' },
      { status: 503, headers: getCorsHeaders(auth.origin) },
    )
  }
}
