import { NextResponse } from 'next/server'
import { getCorsHeaders } from '@/config/cors'
import { getTokenFromCookie, getUserFromToken } from '@/lib/auth'
import { prisma } from '@/lib/db/prisma'
import { PUBLISHER_SMARTLINK_KIND } from '@/lib/smartlink'

type RouteContext = {
  params: Promise<{ id: string }>
}

const MAX_SMARTLINK_NAME_LENGTH = 80

async function requireSmartlinkOwner(request: Request) {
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

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSmartlinkOwner(request)
  if ('error' in auth) return auth.error

  const { id: routeId } = await context.params
  const id = routeId?.trim()
  if (!id) {
    return NextResponse.json({ error: 'Smartlink id is required' }, {
      status: 400,
      headers: getCorsHeaders(auth.origin),
    })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'A valid Smartlink update is required' }, {
      status: 400,
      headers: getCorsHeaders(auth.origin),
    })
  }

  const action = body && typeof body === 'object' && 'action' in body
    ? body.action
    : null
  if (action === 'resetClicks') {
    try {
      const smartlink = await prisma.incentiveTool.findFirst({
        where: {
          id,
          ownerId: auth.user.id,
          kind: PUBLISHER_SMARTLINK_KIND,
          isPublished: true,
        },
        select: { fields: true },
      })
      if (!smartlink) {
        return NextResponse.json({ error: 'Smartlink not found' }, {
          status: 404,
          headers: getCorsHeaders(auth.origin),
        })
      }
      const existingFields = smartlink.fields && typeof smartlink.fields === 'object' && !Array.isArray(smartlink.fields)
        ? smartlink.fields as Record<string, unknown>
        : {}
      await prisma.incentiveTool.updateMany({
        where: {
          id,
          ownerId: auth.user.id,
          kind: PUBLISHER_SMARTLINK_KIND,
          isPublished: true,
        },
        data: {
          fields: {
            ...existingFields,
            clickReportResetAt: new Date().toISOString(),
          },
        },
      })
      return NextResponse.json({ ok: true }, {
        headers: getCorsHeaders(auth.origin),
      })
    } catch (error) {
      console.error('Reset Smartlink click report failed:', error)
      return NextResponse.json({ error: 'Unable to reset the click report' }, {
        status: 503,
        headers: getCorsHeaders(auth.origin),
      })
    }
  }

  const name = body && typeof body === 'object' && 'name' in body && typeof body.name === 'string'
    ? body.name.trim()
    : ''
  if (!name || name.length > MAX_SMARTLINK_NAME_LENGTH) {
    return NextResponse.json({ error: `Enter a name up to ${MAX_SMARTLINK_NAME_LENGTH} characters` }, {
      status: 400,
      headers: getCorsHeaders(auth.origin),
    })
  }

  try {
    const updated = await prisma.incentiveTool.updateMany({
      where: {
        id,
        ownerId: auth.user.id,
        kind: PUBLISHER_SMARTLINK_KIND,
        isPublished: true,
      },
      data: { name },
    })
    if (!updated.count) {
      return NextResponse.json({ error: 'Smartlink not found' }, {
        status: 404,
        headers: getCorsHeaders(auth.origin),
      })
    }

    return NextResponse.json({ link: { id, name } }, {
      headers: getCorsHeaders(auth.origin),
    })
  } catch (error) {
    console.error('Update Smartlink failed:', error)
    return NextResponse.json({ error: 'Unable to update your Smartlink' }, {
      status: 503,
      headers: getCorsHeaders(auth.origin),
    })
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireSmartlinkOwner(request)
  if ('error' in auth) return auth.error

  const { id: routeId } = await context.params
  const id = routeId?.trim()
  if (!id) {
    return NextResponse.json({ error: 'Smartlink id is required' }, {
      status: 400,
      headers: getCorsHeaders(auth.origin),
    })
  }

  try {
    const deleted = await prisma.incentiveTool.deleteMany({
      where: {
        id,
        ownerId: auth.user.id,
        kind: PUBLISHER_SMARTLINK_KIND,
        isPublished: true,
      },
    })
    if (!deleted.count) {
      return NextResponse.json({ error: 'Smartlink not found' }, {
        status: 404,
        headers: getCorsHeaders(auth.origin),
      })
    }

    return NextResponse.json({ ok: true }, {
      headers: getCorsHeaders(auth.origin),
    })
  } catch (error) {
    console.error('Delete Smartlink failed:', error)
    return NextResponse.json({ error: 'Unable to remove your Smartlink' }, {
      status: 503,
      headers: getCorsHeaders(auth.origin),
    })
  }
}
