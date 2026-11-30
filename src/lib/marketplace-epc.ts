import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export const DEFAULT_MARKETPLACE_EPC_LIMIT = 0.16

let marketplaceEpcLimitColumnAvailable: boolean | undefined

async function hasMarketplaceEpcLimitColumn(): Promise<boolean> {
  if (marketplaceEpcLimitColumnAvailable !== undefined) {
    return marketplaceEpcLimitColumnAvailable
  }
  const rows = await prisma.$queryRaw<Array<{ available: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'users'
        AND column_name = 'marketplaceEpcLimit'
    ) AS "available"
  `
  const result = rows[0]
  if (!result) throw new Error('Unable to verify marketplace EPC setting schema.')
  marketplaceEpcLimitColumnAvailable = result.available
  return result.available
}

export function evaluateMarketplaceEpc(
  revenue: number,
  uniqueClicks: number,
  epcLimit: number,
): { publisherEpc: number; suppressed: boolean } {
  const publisherEpc = uniqueClicks > 0 ? revenue / uniqueClicks : 0
  return { publisherEpc, suppressed: publisherEpc > epcLimit }
}

export function isMissingMarketplaceEpcLimitColumn(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2022') {
    return false
  }
  const column = error.meta?.column
  return typeof column === 'string'
    && column.replaceAll('"', '').split('.').pop() === 'marketplaceEpcLimit'
}

export async function getMarketplaceEpcLimit(managerId: string): Promise<{
  limit: number
  available: boolean
}> {
  if (!await hasMarketplaceEpcLimitColumn()) {
    return { limit: DEFAULT_MARKETPLACE_EPC_LIMIT, available: false }
  }
  try {
    const manager = await prisma.user.findUnique({
      where: { id: managerId },
      select: { marketplaceEpcLimit: true },
    })
    if (!manager) throw new Error('Marketplace EPC settings manager was not found.')
    return { limit: manager.marketplaceEpcLimit, available: true }
  } catch (error) {
    if (!isMissingMarketplaceEpcLimitColumn(error)) throw error
    marketplaceEpcLimitColumnAvailable = false
    return { limit: DEFAULT_MARKETPLACE_EPC_LIMIT, available: false }
  }
}
