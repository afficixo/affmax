import type { IncentiveWidgetOffer } from './incentive-tools'

const GLOBAL_GEO_CODES = new Set(['ALL', 'GLOBAL', 'INTL', 'INTERNATIONAL', 'WORLD', 'WORLDWIDE'])

function normalizeCountryCode(value: string | null | undefined) {
  const countryCode = value?.trim().toUpperCase()
  return countryCode && /^[A-Z]{2}$/.test(countryCode) && countryCode !== 'XX'
    ? countryCode
    : null
}

export function offerGeoCountryCode(
  offer: Pick<IncentiveWidgetOffer, 'country' | 'countries'>,
): string | null {
  const country = offer.countries?.find((code) => normalizeCountryCode(code))
  return normalizeCountryCode(country) || normalizeCountryCode(offer.country)
}

export function offerReportGeoCountryCode(
  offer: Pick<IncentiveWidgetOffer, 'country' | 'countries'>,
): string | null {
  return normalizeCountryCode(offer.country)
    || normalizeCountryCode(offer.countries?.[0])
}

export function activeOfferReportGeoCountryCodes(
  offers: ReadonlyArray<Pick<IncentiveWidgetOffer, 'country' | 'countries'> & {
    status?: string
    placement?: string
    incentiveActive?: boolean
  }>,
): string[] {
  return [...new Set(offers
    .filter((offer) => (
      offer.status !== 'PAUSED'
      && (offer.placement !== 'INCENTIVE' || offer.incentiveActive !== false)
    ))
    .map(offerReportGeoCountryCode)
    .filter((geo): geo is string => geo !== null))]
    .sort()
}

export function visitorCountryCodeFromHeaders(headers: Headers): string | null {
  return normalizeCountryCode(headers.get('x-vercel-ip-country'))
    || normalizeCountryCode(headers.get('cf-ipcountry'))
}

export function offerMatchesVisitorCountry(
  offer: Pick<IncentiveWidgetOffer, 'country' | 'countries'>,
  visitorCountryCode: string | null,
): boolean {
  const countryCode = normalizeCountryCode(visitorCountryCode)
  if (!countryCode) return true

  const targets = offer.countries?.length ? offer.countries : [offer.country]
  return targets.some((target) => {
    const geo = target.trim().toUpperCase()
    return !geo || GLOBAL_GEO_CODES.has(geo) || geo === countryCode
  })
}
