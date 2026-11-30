import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export type MarketplaceEpcLimitsByGeo = Record<string, number>

let marketplaceEpcSettingsColumnsAvailable: boolean | undefined

async function hasMarketplaceEpcSettingsColumns(): Promise<boolean> {
  if (marketplaceEpcSettingsColumnsAvailable !== undefined) {
    return marketplaceEpcSettingsColumnsAvailable
  }
  const rows = await prisma.$queryRaw<Array<{ available: boolean }>>`
    SELECT COUNT(*) = 2 AS "available"
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'users'
      AND column_name IN ('marketplaceEpcLimitsByGeo', 'marketplaceEpcGeoLimitsEnabled')
  `
  const result = rows[0]
  if (!result) throw new Error('Unable to verify marketplace EPC setting schema.')
  marketplaceEpcSettingsColumnsAvailable = result.available
  return result.available
}

export function normalizeMarketplaceEpcLimitsByGeo(value: unknown): MarketplaceEpcLimitsByGeo | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const normalized: MarketplaceEpcLimitsByGeo = {}
  for (const [rawGeo, limit] of Object.entries(value)) {
    const geo = rawGeo.trim().toUpperCase()
    if (
      !/^[A-Z]{2}$/.test(geo)
      || geo === 'XX'
      || Object.prototype.hasOwnProperty.call(normalized, geo)
      || typeof limit !== 'number'
      || !Number.isFinite(limit)
      || limit < 0
    ) {
      return null
    }
    normalized[geo] = limit
  }
  return normalized
}

export function getMarketplaceEpcLimitForGeo(
  enabled: boolean,
  limitsByGeo: MarketplaceEpcLimitsByGeo,
  geo: string,
): number | undefined {
  if (!enabled) return undefined
  const normalizedGeo = geo.trim().toUpperCase()
  return Object.prototype.hasOwnProperty.call(limitsByGeo, normalizedGeo)
    ? limitsByGeo[normalizedGeo]
    : undefined
}

export function evaluateMarketplaceEpc(
  revenue: number,
  uniqueClicks: number,
  epcLimit: number,
): { publisherEpc: number; suppressed: boolean } {
  const publisherEpc = uniqueClicks > 0 ? revenue / uniqueClicks : 0
  return { publisherEpc, suppressed: publisherEpc > epcLimit }
}

export function isMissingMarketplaceEpcGeoLimitsColumn(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2022') {
    return false
  }
  const column = error.meta?.column
  if (typeof column !== 'string') return false
  const field = column.replaceAll('"', '').split('.').pop()
  return field === 'marketplaceEpcLimitsByGeo' || field === 'marketplaceEpcGeoLimitsEnabled'
}

export async function getMarketplaceEpcSettings(managerId: string): Promise<{
  enabled: boolean
  limitsByGeo: MarketplaceEpcLimitsByGeo
  available: boolean
}> {
  if (!await hasMarketplaceEpcSettingsColumns()) {
    return { enabled: false, limitsByGeo: {}, available: false }
  }
  try {
    const manager = await prisma.user.findUnique({
      where: { id: managerId },
      select: { marketplaceEpcLimitsByGeo: true, marketplaceEpcGeoLimitsEnabled: true },
    })
    if (!manager) throw new Error('Marketplace EPC settings manager was not found.')
    const limitsByGeo = normalizeMarketplaceEpcLimitsByGeo(manager.marketplaceEpcLimitsByGeo)
    if (!limitsByGeo) throw new Error('Stored marketplace EPC GEO limits are invalid.')
    return {
      enabled: manager.marketplaceEpcGeoLimitsEnabled,
      limitsByGeo,
      available: true,
    }
  } catch (error) {
    if (!isMissingMarketplaceEpcGeoLimitsColumn(error)) throw error
    marketplaceEpcSettingsColumnsAvailable = false
    return { enabled: false, limitsByGeo: {}, available: false }
  }
}
