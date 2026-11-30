import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activeOfferReportGeoCountryCodes,
  offerGeoCountryCode,
  offerMatchesVisitorCountry,
  offerReportGeoCountryCode,
  visitorCountryCodeFromHeaders,
} from '../src/lib/offer-geo'

test('uses the offer target GEO instead of an unrelated lead country', () => {
  const leadCountry = 'CA'
  const offerGeo = offerGeoCountryCode({ country: 'GLOBAL', countries: ['US'] })

  assert.equal(offerGeo, 'US')
  assert.notEqual(offerGeo, leadCountry)
})

test('falls back to the offer country when no target country code is available', () => {
  assert.equal(offerGeoCountryCode({ country: 'US', countries: ['GLOBAL'] }), 'US')
})

test('does not convert a global offer into a visitor country', () => {
  assert.equal(offerGeoCountryCode({ country: 'GLOBAL', countries: ['GLOBAL'] }), null)
})

test('uses Geo report target-GEO precedence for EPC attribution', () => {
  assert.equal(offerReportGeoCountryCode({ country: 'US', countries: ['JP'] }), 'US')
  assert.equal(offerReportGeoCountryCode({ country: 'GLOBAL', countries: ['jp', 'CA'] }), 'JP')
  assert.equal(offerReportGeoCountryCode({ country: 'GLOBAL', countries: ['GLOBAL'] }), null)
})

test('lists unique report GEOs only from active offers', () => {
  assert.deepEqual(activeOfferReportGeoCountryCodes([
    { country: 'US', countries: ['US'], status: 'ACTIVE' },
    { country: 'US', countries: ['US'], status: 'ACTIVE' },
    { country: 'JP', countries: ['JP'], status: 'PAUSED' },
    { country: 'CA', countries: ['CA'], placement: 'INCENTIVE', incentiveActive: false },
    { country: 'GLOBAL', countries: ['GLOBAL'], status: 'ACTIVE' },
    { country: 'GLOBAL', countries: ['DE'], status: 'ACTIVE' },
  ]), ['DE', 'US'])
})

test('matches offers against any of their configured countries', () => {
  const offer = { country: 'US', countries: ['US', 'JP'] }

  assert.equal(offerMatchesVisitorCountry(offer, 'jp'), true)
  assert.equal(offerMatchesVisitorCountry(offer, 'CA'), false)
})

test('keeps global offers and does not geo-filter when visitor location is unknown', () => {
  assert.equal(offerMatchesVisitorCountry({ country: 'Global' }, 'CA'), true)
  assert.equal(offerMatchesVisitorCountry({ country: 'JP' }, null), true)
  assert.equal(offerMatchesVisitorCountry({ country: '' }, 'CA'), true)
})

test('reads valid visitor country codes from platform geo headers', () => {
  assert.equal(visitorCountryCodeFromHeaders(new Headers({
    'x-vercel-ip-country': 'jp',
    'cf-ipcountry': 'CA',
  })), 'JP')
  assert.equal(visitorCountryCodeFromHeaders(new Headers({ 'cf-ipcountry': 'CA' })), 'CA')
  assert.equal(visitorCountryCodeFromHeaders(new Headers({ 'cf-ipcountry': 'XX' })), null)
})
