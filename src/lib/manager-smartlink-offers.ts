import { prisma } from '@/lib/db/prisma'
import { LEGACY_CRACK_BOUNTY_DEMO_OFFER_IDS } from '@/lib/campaign-offers'
import {
  availableSmartlinkOfferIds,
  normalizeSmartlinkOfferIds,
  resolveSmartlinkOfferIds,
  SMARTLINK_OFFERS_CONFIG_ID,
  SMARTLINK_OFFERS_CONFIG_KIND,
} from '@/lib/smartlink'

const legacyOfferIds = new Set<string>(LEGACY_CRACK_BOUNTY_DEMO_OFFER_IDS)

export type ManagerSmartlinkAvailableOffer = {
  id: string
  country: string
  countries: string[]
  offerLink: string
}

export type ManagerSmartlinkOfferSettings = {
  availableOfferIds: string[]
  offerIds: string[]
  availableOffers: ManagerSmartlinkAvailableOffer[]
}

async function getAvailableOffers(): Promise<ManagerSmartlinkAvailableOffer[]> {
  const offers = await prisma.campaignOffer.findMany({
    where: { status: 'ACTIVE', placement: 'STANDARD' },
    select: {
      id: true,
      status: true,
      placement: true,
      offerLink: true,
      country: true,
      countries: true,
    },
  })
  const availableOfferIds = new Set(availableSmartlinkOfferIds(
    offers.filter((offer) => !legacyOfferIds.has(offer.id)),
    offers.map((offer) => offer.id),
  ))

  return offers.flatMap(({ id, country, countries, offerLink }) => (
    availableOfferIds.has(id) && typeof offerLink === 'string'
      ? [{ id, country, countries, offerLink }]
      : []
  ))
}

export async function getManagerSmartlinkOfferSettings(): Promise<ManagerSmartlinkOfferSettings> {
  const [config, availableOffers] = await Promise.all([
    prisma.incentiveTool.findUnique({
      where: { id: SMARTLINK_OFFERS_CONFIG_ID },
      select: { kind: true, selectedOfferIds: true },
    }),
    getAvailableOffers(),
  ])
  if (config && config.kind !== SMARTLINK_OFFERS_CONFIG_KIND) {
    throw new Error('Smartlink offer settings are not configured correctly.')
  }

  const availableOfferIds = availableOffers.map((offer) => offer.id)
  const offerIds = resolveSmartlinkOfferIds(Boolean(config), config?.selectedOfferIds, availableOfferIds)
  if (!offerIds) {
    throw new Error('Stored Smartlink offer selections are invalid.')
  }

  return { availableOfferIds, offerIds, availableOffers }
}

export async function saveManagerSmartlinkOfferSettings(
  offerIds: string[],
  ownerId: string,
): Promise<ManagerSmartlinkOfferSettings | null> {
  const normalizedIds = normalizeSmartlinkOfferIds(offerIds)
  if (!normalizedIds) return null

  const availableOffers = await getAvailableOffers()
  const availableOfferIds = availableOffers.map((offer) => offer.id)
  const availableIds = new Set(availableOfferIds)
  if (normalizedIds.some((id) => !availableIds.has(id))) return null

  const existing = await prisma.incentiveTool.findUnique({
    where: { id: SMARTLINK_OFFERS_CONFIG_ID },
    select: { kind: true },
  })
  if (existing && existing.kind !== SMARTLINK_OFFERS_CONFIG_KIND) {
    throw new Error('Smartlink offer settings are not configured correctly.')
  }

  await prisma.incentiveTool.upsert({
    where: { id: SMARTLINK_OFFERS_CONFIG_ID },
    create: {
      id: SMARTLINK_OFFERS_CONFIG_ID,
      kind: SMARTLINK_OFFERS_CONFIG_KIND,
      name: 'Smartlink offer activation',
      fields: {},
      toggles: {},
      selectedOfferIds: normalizedIds,
      isPublished: false,
      ownerId,
    },
    update: { selectedOfferIds: normalizedIds },
  })

  return { availableOfferIds, offerIds: normalizedIds, availableOffers }
}
