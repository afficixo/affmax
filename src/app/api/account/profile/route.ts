import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getCorsHeaders } from '@/config/cors'
import { getTokenFromCookie, getUserFromToken } from '@/lib/auth'
import { prisma } from '@/lib/db/prisma'
import { ensurePublisherNumber } from '@/lib/db/user'
import {
  getMarketplaceEpcSettings,
  normalizeMarketplaceEpcLimitsByGeo,
  type MarketplaceEpcLimitsByGeo,
} from '@/lib/marketplace-epc'

function splitFullName(fullName?: string | null) {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return { firstName: '', lastName: '' }
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') }
}

function cleanText(value: unknown, max = 200) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().slice(0, max)
  return trimmed || null
}

async function requireUser(request: Request) {
  const origin = request.headers.get('origin') || null
  const token = getTokenFromCookie(request.headers.get('cookie') || '')
  if (!token) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: getCorsHeaders(origin) }) }
  }
  const user = await getUserFromToken(token)
  if (!user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: getCorsHeaders(origin) }) }
  }
  return { user, origin }
}

const profileSelect = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  firstName: true,
  lastName: true,
  address: true,
  city: true,
  state: true,
  zipCode: true,
  country: true,
  companyName: true,
  companyAddress: true,
  companyCity: true,
  companyState: true,
  companyZipCode: true,
  companyCountry: true,
  leadNotifications: true,
  campaignEmailUpdates: true,
  publisherNumber: true,
  role: true,
  createdAt: true,
  lastLogin: true,
} as const

/** Split legacy "street, city, state, zip, country" blobs into Crack Bounty fields. */
function expandPackedAddress(fields: {
  address: string
  city: string
  state: string
  zipCode: string
  country: string
}) {
  if (fields.city || fields.state || fields.zipCode || fields.country) return fields
  const parts = fields.address.split(',').map((part) => part.trim()).filter(Boolean)
  if (parts.length < 2) return fields

  const country = parts[parts.length - 1] || ''
  const maybeZip = parts[parts.length - 2] || ''
  const hasZip = /^\d{3,12}[a-zA-Z0-9\- ]*$/.test(maybeZip) && /\d/.test(maybeZip)
  const zipCode = hasZip ? maybeZip : ''
  const state = hasZip ? (parts[parts.length - 3] || '') : (parts[parts.length - 2] || '')
  const cityIndex = hasZip ? parts.length - 4 : parts.length - 3
  const city = cityIndex >= 0 ? (parts[cityIndex] || '') : ''
  const addressParts = parts.slice(0, Math.max(0, cityIndex))
  const address = addressParts.join(', ') || (cityIndex < 0 ? parts[0] : '')

  return {
    address: address || fields.address,
    city,
    state,
    zipCode,
    country,
  }
}

function serializeProfile(user: {
  id: string
  username: string
  email: string
  fullName: string | null
  firstName: string | null
  lastName: string | null
  address: string | null
  city: string | null
  state: string | null
  zipCode: string | null
  country: string | null
  companyName: string | null
  companyAddress: string | null
  companyCity: string | null
  companyState: string | null
  companyZipCode: string | null
  companyCountry: string | null
  leadNotifications: boolean
  campaignEmailUpdates: boolean
  publisherNumber: number | null
  role: string
  createdAt: Date
  lastLogin: Date | null
}, epcSetting?: {
  enabled: boolean
  limitsByGeo: MarketplaceEpcLimitsByGeo
  available: boolean
}) {
  const split = splitFullName(user.fullName)
  const location = expandPackedAddress({
    address: user.address || '',
    city: user.city || '',
    state: user.state || '',
    zipCode: user.zipCode || '',
    country: user.country || '',
  })
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    firstName: user.firstName || split.firstName,
    lastName: user.lastName || split.lastName,
    address: location.address,
    city: location.city,
    state: location.state,
    zipCode: location.zipCode,
    country: location.country,
    companyName: user.companyName || '',
    companyAddress: user.companyAddress || '',
    companyCity: user.companyCity || '',
    companyState: user.companyState || '',
    companyZipCode: user.companyZipCode || '',
    companyCountry: user.companyCountry || '',
    leadNotifications: user.leadNotifications,
    campaignEmailUpdates: user.campaignEmailUpdates,
    ...(user.role === 'MANAGER'
      ? {
          marketplaceEpcLimitsByGeo: epcSetting?.limitsByGeo ?? {},
          marketplaceEpcGeoLimitsEnabled: epcSetting?.enabled ?? false,
          marketplaceEpcLimitsAvailable: epcSetting?.available ?? false,
        }
      : {}),
    publisherNumber: user.publisherNumber,
    role: user.role,
    createdAt: user.createdAt,
    lastLogin: user.lastLogin,
  }
}

export async function GET(request: Request) {
  const auth = await requireUser(request)
  if ('error' in auth) return auth.error

  const { user, origin } = auth
  try {
    if (user.role === 'PUBLISHER' || user.role === 'MANAGER') {
      await ensurePublisherNumber(user.id)
    }

    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: profileSelect,
    })
    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404, headers: getCorsHeaders(origin) })
    }

    const epcSetting = user.role === 'MANAGER'
      ? await getMarketplaceEpcSettings(user.id)
      : undefined
    return NextResponse.json(
      { profile: serializeProfile(profile, epcSetting) },
      { headers: getCorsHeaders(origin) },
    )
  } catch (error) {
    console.error('Load account profile failed:', error)
    return NextResponse.json({ error: 'Unable to load profile' }, { status: 503, headers: getCorsHeaders(origin) })
  }
}

export async function PATCH(request: Request) {
  const auth = await requireUser(request)
  if ('error' in auth) return auth.error

  const { user, origin } = auth
  try {
    const body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid profile data' }, { status: 400, headers: getCorsHeaders(origin) })
    }

    const hasIdentityField = ['firstName', 'lastName', 'email'].some((field) => (
      Object.prototype.hasOwnProperty.call(body, field)
    ))
    const hasMarketplaceEpcLimitsByGeo = Object.prototype.hasOwnProperty.call(body, 'marketplaceEpcLimitsByGeo')
    const hasMarketplaceEpcGeoLimitsEnabled = Object.prototype.hasOwnProperty.call(body, 'marketplaceEpcGeoLimitsEnabled')
    const marketplaceEpcLimitsByGeo = hasMarketplaceEpcLimitsByGeo
      ? normalizeMarketplaceEpcLimitsByGeo(body.marketplaceEpcLimitsByGeo)
      : null
    const identityData: Prisma.UserUpdateInput = {}
    if (hasIdentityField && user.role !== 'MANAGER') {
      return NextResponse.json(
        { error: 'Only managers can update name and e-mail details' },
        { status: 403, headers: getCorsHeaders(origin) },
      )
    }
    if ((hasMarketplaceEpcLimitsByGeo || hasMarketplaceEpcGeoLimitsEnabled) && user.role !== 'MANAGER') {
      return NextResponse.json(
        { error: 'Only managers can update marketplace EPC limits' },
        { status: 403, headers: getCorsHeaders(origin) },
      )
    }
    if (
      hasMarketplaceEpcGeoLimitsEnabled
      && typeof body.marketplaceEpcGeoLimitsEnabled !== 'boolean'
    ) {
      return NextResponse.json(
        { error: 'Marketplace GEO EPC enforcement must be enabled or disabled' },
        { status: 400, headers: getCorsHeaders(origin) },
      )
    }
    if (hasMarketplaceEpcLimitsByGeo && !marketplaceEpcLimitsByGeo) {
      return NextResponse.json(
        { error: 'GEO EPC limits must use two-letter country codes and non-negative numbers' },
        { status: 400, headers: getCorsHeaders(origin) },
      )
    }

    const epcSetting = user.role === 'MANAGER'
      ? await getMarketplaceEpcSettings(user.id)
      : undefined
    if (
      (hasMarketplaceEpcLimitsByGeo || hasMarketplaceEpcGeoLimitsEnabled)
      && !epcSetting?.available
    ) {
      return NextResponse.json(
        { error: 'Marketplace EPC limit is unavailable until the database schema is updated.' },
        { status: 503, headers: getCorsHeaders(origin) },
      )
    }

    if (hasIdentityField) {
      const current = await prisma.user.findUnique({
        where: { id: user.id },
        select: { email: true, firstName: true, lastName: true, fullName: true },
      })
      if (!current) {
        return NextResponse.json({ error: 'Profile not found' }, { status: 404, headers: getCorsHeaders(origin) })
      }

      const existingName = splitFullName(current.fullName)
      const firstNameValue = Object.prototype.hasOwnProperty.call(body, 'firstName')
        ? body.firstName
        : current.firstName ?? existingName.firstName
      const lastNameValue = Object.prototype.hasOwnProperty.call(body, 'lastName')
        ? body.lastName
        : current.lastName ?? existingName.lastName
      if (
        typeof firstNameValue !== 'string'
        || firstNameValue.trim().length > 100
        || typeof lastNameValue !== 'string'
        || lastNameValue.trim().length > 100
      ) {
        return NextResponse.json({ error: 'Names must be 100 characters or fewer' }, { status: 400, headers: getCorsHeaders(origin) })
      }

      const firstName = firstNameValue.trim()
      const lastName = lastNameValue.trim()
      identityData.firstName = firstName || null
      identityData.lastName = lastName || null
      identityData.fullName = [firstName, lastName].filter(Boolean).join(' ') || null

      if (Object.prototype.hasOwnProperty.call(body, 'email')) {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
        if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
          return NextResponse.json({ error: 'Enter a valid e-mail address' }, { status: 400, headers: getCorsHeaders(origin) })
        }

        const duplicate = await prisma.user.findFirst({
          where: {
            id: { not: user.id },
            email: { equals: email, mode: 'insensitive' },
          },
          select: { id: true },
        })
        if (duplicate) {
          return NextResponse.json({ error: 'That e-mail address is already in use' }, { status: 409, headers: getCorsHeaders(origin) })
        }

        identityData.email = email
        if (email.toLowerCase() !== current.email.toLowerCase()) {
          identityData.googleEmailVerified = false
          identityData.googleEmailVerifiedAt = null
        }
      }
    }

    const address = cleanText(body?.address, 300)
    const city = cleanText(body?.city, 100)
    const state = cleanText(body?.state, 100)
    const zipCode = cleanText(body?.zipCode, 40)
    const country = cleanText(body?.country, 100)
    const companyName = cleanText(body?.companyName, 150)
    const companyAddress = cleanText(body?.companyAddress, 300)
    const companyCity = cleanText(body?.companyCity, 100)
    const companyState = cleanText(body?.companyState, 100)
    const companyZipCode = cleanText(body?.companyZipCode, 40)
    const companyCountry = cleanText(body?.companyCountry, 100)
    const leadNotifications = typeof body?.leadNotifications === 'boolean' ? body.leadNotifications : undefined
    const campaignEmailUpdates = typeof body?.campaignEmailUpdates === 'boolean' ? body.campaignEmailUpdates : undefined

    const updateData: Prisma.UserUpdateInput = {
      ...identityData,
      address,
      city,
      state,
      zipCode,
      country,
      companyName,
      companyAddress,
      companyCity,
      companyState,
      companyZipCode,
      companyCountry,
      ...(leadNotifications === undefined ? {} : { leadNotifications }),
      ...(campaignEmailUpdates === undefined ? {} : { campaignEmailUpdates }),
    }
    if (hasMarketplaceEpcLimitsByGeo && marketplaceEpcLimitsByGeo) {
      updateData.marketplaceEpcLimitsByGeo = marketplaceEpcLimitsByGeo
    }
    if (hasMarketplaceEpcGeoLimitsEnabled) {
      updateData.marketplaceEpcGeoLimitsEnabled = body.marketplaceEpcGeoLimitsEnabled
    }
    const profile = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
      select: profileSelect,
    })

    const nextEpcSetting = epcSetting
      ? {
          ...epcSetting,
          ...(hasMarketplaceEpcLimitsByGeo && marketplaceEpcLimitsByGeo
            ? { limitsByGeo: marketplaceEpcLimitsByGeo }
            : {}),
          ...(hasMarketplaceEpcGeoLimitsEnabled
            ? { enabled: body.marketplaceEpcGeoLimitsEnabled }
            : {}),
        }
      : undefined
    return NextResponse.json(
      { profile: serializeProfile(profile, nextEpcSetting) },
      { headers: getCorsHeaders(origin) },
    )
  } catch (error) {
    console.error('Update account profile failed:', error)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'That e-mail address is already in use' }, { status: 409, headers: getCorsHeaders(origin) })
    }
    return NextResponse.json({ error: 'Unable to save profile' }, { status: 503, headers: getCorsHeaders(origin) })
  }
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get('origin') || '*'
  return new NextResponse(null, { status: 204, headers: getCorsHeaders(origin) })
}
