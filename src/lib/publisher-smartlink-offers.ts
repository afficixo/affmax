import { prisma } from '@/lib/db/prisma'
import { LEGACY_CRACK_BOUNTY_DEMO_OFFER_IDS } from '@/lib/campaign-offers'
import {
  availableSmartlinkOfferIds,
  publisherSmartlinkOffersConfigId,
  PUBLISHER_SMARTLINK_OFFERS_CONFIG_KIND,
  resolveSmartlinkOfferIds,
} from '@/lib/smartlink'

const legacyOfferIds = new Set<string>(LEGACY_CRACK_BOUNTY_DEMO_OFFER_IDS)

export type PublisherSmartlinkAvailableOffer = {
  id: string
  country: string
  countries: string[]
  offerLink: string
}

export type PublisherSmartlinkOfferSettings = {
  availableOfferIds: string[]
  offerIds: string[]
  availableOffers: PublisherSmartlinkAvailableOffer[]
}

async function getAvailableOffers(publisherId: string): Promise<PublisherSmartlinkAvailableOffer[]> {
  const [offers, applications] = await Promise.all([
    prisma.campaignOffer.findMany({
      where: { status: 'ACTIVE', placement: 'STANDARD' },
      select: {
        id: true,
        status: true,
        placement: true,
        offerLink: true,
        country: true,
        countries: true,
      },
    }),
    prisma.offerApplication.findMany({
      where: { publisherId, status: 'APPROVED' },
      select: { campaignId: true },
    }),
  ])
  const availableOfferIds = new Set(availableSmartlinkOfferIds(
    offers.filter((offer) => !legacyOfferIds.has(offer.id)),
    applications.map((application) => application.campaignId),
  ))
  return offers.flatMap(({ id, country, countries, offerLink }) => (
    availableOfferIds.has(id) && typeof offerLink === 'string'
      ? [{ id, country, countries, offerLink }]
      : []
  ))
}

export async function getPublisherSmartlinkOfferSettings(
  publisherId: string,
): Promise<PublisherSmartlinkOfferSettings> {
  const configId = publisherSmartlinkOffersConfigId(publisherId)
  const [config, availableOffers] = await Promise.all([
    prisma.incentiveTool.findUnique({
      where: { id: configId },
      select: { ownerId: true, kind: true, selectedOfferIds: true },
    }),
    getAvailableOffers(publisherId),
  ])
  if (config && (config.ownerId !== publisherId || config.kind !== PUBLISHER_SMARTLINK_OFFERS_CONFIG_KIND)) {
    throw new Error('Publisher Smartlink offer settings are not configured correctly.')
  }

  const availableOfferIds = availableOffers.map((offer) => offer.id)
  const configuredOfferIds = resolveSmartlinkOfferIds(
    Boolean(config),
    config?.selectedOfferIds,
    availableOfferIds,
  )
  if (!configuredOfferIds) {
    throw new Error('Stored publisher Smartlink offer selections are invalid.')
  }
  return {
    availableOfferIds,
    offerIds: configuredOfferIds,
    availableOffers,
  }
}

export async function savePublisherSmartlinkOfferSettings(
  publisherId: string,
  offerIds: string[],
): Promise<PublisherSmartlinkOfferSettings | null> {
  const availableOffers = await getAvailableOffers(publisherId)
  const availableOfferIds = availableOffers.map((offer) => offer.id)
  const availableIds = new Set(availableOfferIds)
  if (offerIds.some((id) => !availableIds.has(id))) return null

  const configId = publisherSmartlinkOffersConfigId(publisherId)
  const existing = await prisma.incentiveTool.findUnique({
    where: { id: configId },
    select: { ownerId: true, kind: true },
  })
  if (existing && (existing.ownerId !== publisherId || existing.kind !== PUBLISHER_SMARTLINK_OFFERS_CONFIG_KIND)) {
    throw new Error('Publisher Smartlink offer settings are not configured correctly.')
  }
  await prisma.incentiveTool.upsert({
    where: { id: configId },
    create: {
      id: configId,
      kind: PUBLISHER_SMARTLINK_OFFERS_CONFIG_KIND,
      name: 'Publisher Smartlink offer selection',
      fields: {},
      toggles: {},
      selectedOfferIds: offerIds,
      isPublished: false,
      ownerId: publisherId,
    },
    update: { selectedOfferIds: offerIds },
  })
  return { availableOfferIds, offerIds, availableOffers }
}
