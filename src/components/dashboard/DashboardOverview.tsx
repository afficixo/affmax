'use client'

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import * as CountryFlags from 'country-flag-icons/react/1x1'
import {
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  CircleUserRound,
  Copy,
  CodeXml,
  Flame,
  Gauge,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  MousePointer2,
  Pencil,
  Pause,
  Plus,
  Play,
  RotateCcw,
  Search,
  SendHorizontal,
  Settings,
  ShoppingCart,
  Tags,
  Trash2,
  X,
} from 'lucide-react'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Bar } from 'react-chartjs-2'
import {
  bootIntercomMessenger,
  hasIntercomApp,
  shutdownIntercomMessenger,
} from '@/lib/intercom'
import {
  type IncentiveToolRecord,
  activeIncentiveOffersStorageKey,
  campaignOverridesStorageKey,
  contentLockersStorageKey,
  customOffersStorageKey,
  createToolId,
  dashboardNoticeStorageKey,
  deletedCampaignsStorageKey,
  defaultLockerFields,
  defaultLockerToggles,
  defaultOfferwallFields,
  defaultOfferwallToggles,
  incentiveOfferDestination,
  migrateLegacyIncentiveToolStorage,
  offerwallsStorageKey,
  parseToolList,
  toolDisplayName,
  toolEmbedCode,
  toolPublicPath,
  writeJson,
} from '@/lib/incentive-tools'
import { activeOfferReportGeoCountryCodes } from '@/lib/offer-geo'
import {
  buildPublicTrackingUrl,
  getTrackingDomainOrigin,
} from '@/lib/tracking'
import {
  generateCampaignOfferIds,
  withoutLegacyCrackBountyDemoOffers,
} from '@/lib/campaign-offers'
import { publisherSmartlinkTrackingCode } from '@/lib/smartlink'
import { toCampaignImageSource } from '@/lib/campaign-images'
import { addServerDays, getServerDateKey, SERVER_TIME_ZONE } from '@/lib/server-time'
import {
  hasRequiredMarketplacePostbackTokens,
  type MarketplacePostbackTokens,
} from '@/lib/postback-tokens'
import { applyAffminePayoutReduction, getAffmineSourceOfferId, type AffmineOffer } from '@/lib/affmine'
import ReportDateRangePicker from './ReportDateRangePicker'
import AffmineOfferPicker from './AffmineOfferPicker'
import PublisherSmartlinkClickLogs from './PublisherSmartlinkClickLogs'
import NewsUpdatesPopover from './NewsUpdatesPopover'
import PaymentDashboard from './PaymentDashboard'
import ServerTime from './ServerTime'
import styles from './Dashboard.module.css'
import { allTimeReportPreset, reportRangePresets, type ReportDatePreset } from '@/lib/report-date-presets'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler)

type MarketplacePostbackRecord = {
  id: string
  label: string
  isActive: boolean
  tokens: MarketplacePostbackTokens
  inboundUrl: string
}

const INITIAL_MARKETPLACE_POSTBACK_TOKENS: MarketplacePostbackTokens = {
  s1: '',
  s2: '',
  s3: '',
  s4: '',
  cmpid: '',
  ip: '',
}

const MARKETPLACE_POSTBACK_TOKEN_FIELDS: Array<{
  key: keyof MarketplacePostbackTokens
  label: string
  example?: string
  required?: boolean
  showRequiredAsterisk?: boolean
}> = [
  { key: 's1', label: 'SUB ID (s1)', example: '#S1#', required: true },
  { key: 's2', label: 'Sub ID 1 (s2)', example: '#S2#' },
  { key: 's3', label: 'Sub ID 2 (s3)', example: '#S3#' },
  { key: 's4', label: 'Sub ID 3 (s4)', example: '#S4#' },
  { key: 'cmpid', label: 'Marketplace Offer ID', required: true, showRequiredAsterisk: false },
  { key: 'ip', label: 'Conversion IP', example: '#IP#' },
]

/** Crack Bounty Daily Reports only — Chart.js grouped bar (`#canvas` in `#container`). */
function ReportDailyBarChart({
  labels,
  clicks,
  conversions,
  revenue,
}: {
  labels: string[]
  clicks?: number[]
  conversions?: number[]
  revenue?: number[]
}) {
  const zero = labels.map(() => 0)
  const series = [
    ...(clicks?.length ? clicks : zero),
    ...(conversions?.length ? conversions : zero),
    ...(revenue?.length ? revenue : zero),
  ]
  const peak = Math.max(3, ...series)
  return (
    <Bar
      data={{
        labels,
        datasets: [
          {
            label: 'Clicks',
            data: clicks?.length ? clicks : zero,
            backgroundColor: '#9da2a8',
            borderColor: '#9da2a8',
            borderWidth: 0,
          },
          {
            label: 'Conversions',
            data: conversions?.length ? conversions : zero,
            backgroundColor: '#9bd5f7',
            borderColor: '#9bd5f7',
            borderWidth: 0,
          },
          {
            label: 'Revenue',
            data: revenue?.length ? revenue : zero,
            backgroundColor: '#9df28a',
            borderColor: '#9df28a',
            borderWidth: 0,
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: {
            display: true,
            position: 'bottom',
            labels: { boxWidth: 42, boxHeight: 12, color: '#68737a', font: { size: 11 } },
          },
          tooltip: { mode: 'index', intersect: false },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#888', font: { size: 11 } },
          },
          y: {
            beginAtZero: true,
            suggestedMax: peak,
            grid: { color: 'rgba(0,0,0,0.06)' },
            ticks: {
              color: '#888',
              font: { size: 11 },
              stepSize: peak <= 3 ? 0.5 : undefined,
            },
          },
        },
      }}
    />
  )
}

type MenuItem = { label: string; href: string }
type MenuGroup = { label: string; iconClass: string; items: MenuItem[] }
type CampaignFilterOption = {
  value: string
  label: string
  triggerLabel?: string
  flag?: string
  searchText?: string
  meta?: string
}

const campaignFilterOptions: Record<'country' | 'device' | 'category' | 'type', CampaignFilterOption[]> = {
  country: [
    { value: 'All', label: 'Worlwide', triggerLabel: 'All' },
    { value: 'US', label: 'United States', flag: 'US' },
    { value: 'GB', label: 'United Kingdom', flag: 'GB' },
    { value: 'CA', label: 'Canada', flag: 'CA' },
    { value: 'DE', label: 'Germany', flag: 'DE' },
    { value: 'AU', label: 'Australia', flag: 'AU' },
    { value: 'BR', label: 'Brazil', flag: 'BR' },
    { value: 'TR', label: 'Turkey', flag: 'TR' },
    { value: 'ES', label: 'Spain', flag: 'ES' },
    { value: 'MX', label: 'Mexico', flag: 'MX' },
    { value: 'FR', label: 'France', flag: 'FR' },
    { value: 'AE', label: 'United Arab Emirates', flag: 'AE' },
    { value: 'MY', label: 'Malaysia', flag: 'MY' },
    { value: 'ID', label: 'Indonesia', flag: 'ID' },
    { value: 'JP', label: 'Japan', flag: 'JP' },
    { value: 'SA', label: 'Saudi Arabia', flag: 'SA' },
    { value: 'PH', label: 'Philippines', flag: 'PH' },
    { value: 'TH', label: 'Thailand', flag: 'TH' },
    { value: 'NL', label: 'Netherlands', flag: 'NL' },
    { value: 'DK', label: 'Denmark', flag: 'DK' },
    { value: 'NO', label: 'Norway', flag: 'NO' },
    { value: 'SE', label: 'Sweden', flag: 'SE' },
    { value: 'BE', label: 'Belgium', flag: 'BE' },
    { value: 'HK', label: 'Hong Kong', flag: 'HK' },
  ],
  device: [
    { value: 'All', label: 'All' },
    { value: 'Windows', label: 'Windows' },
    { value: 'Mac', label: 'Mac' },
    { value: 'Android', label: 'Android' },
    { value: 'iPhone', label: 'iPhone' },
    { value: 'iPad', label: 'iPad' },
    { value: 'Mobile (Other)', label: 'Mobile (Other)' },
  ],
  category: [
    { value: 'All', label: 'All' },
    { value: 'App Install', label: 'App Install' },
    { value: 'CC Submit', label: 'CC Submit' },
    { value: 'E-mail Submit', label: 'E-mail Submit' },
    { value: 'PIN Submit', label: 'PIN Submit' },
    { value: 'Survey', label: 'Survey' },
  ],
  type: [
    { value: 'All', label: 'All' },
    { value: 'SOI', label: 'SOI' },
    { value: 'DOI', label: 'DOI' },
    { value: 'Other', label: 'Other' },
  ],
}

const publisherSmartlinkSelectionFilterOptions: CampaignFilterOption[] = [
  { value: 'All', label: 'All' },
  { value: 'Selected', label: 'Selected' },
  { value: 'Not selected', label: 'Not selected' },
]

function CampaignFilterSelect({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyMessage = 'No results matched',
  disabled = false,
}: {
  id: string
  label: string
  value: string
  options: CampaignFilterOption[]
  onChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const selectedOption = options.find((option) => option.value === value)
  const normalizedSearch = searchTerm.trim().toLowerCase()
  const exactCodeMatches = options.filter((option) => option.searchText?.toLowerCase() === normalizedSearch)
  const filteredOptions = exactCodeMatches.length
    ? exactCodeMatches
    : options.filter((option) => {
      const optionSearchText = `${option.label} ${option.searchText ?? ''}`.toLowerCase()
      return optionSearchText.includes(normalizedSearch)
    })

  useEffect(() => {
    if (!open) return

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setSearchTerm('')
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setSearchTerm('')
        buttonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  useEffect(() => {
    if (open) searchRef.current?.focus()
  }, [open])

  const chooseOption = (option: CampaignFilterOption) => {
    onChange(option.value)
    setOpen(false)
    setSearchTerm('')
    buttonRef.current?.focus()
  }

  return (
    <div className={styles.filterSelect} ref={containerRef}>
      <button
        id={id}
        ref={buttonRef}
        type="button"
        className={`${styles.filterSelectButton} ${open ? styles.filterSelectButtonOpen : ''}`}
        aria-labelledby={`${id}-label`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        disabled={disabled}
        onClick={() => {
          setOpen((isOpen) => !isOpen)
          setSearchTerm('')
        }}
      >
        <span>{selectedOption?.triggerLabel ?? selectedOption?.label ?? placeholder ?? value}</span>
        <span className={styles.filterSelectCaret} aria-hidden="true" />
      </button>
      {open && (
        <div className={`${styles.filterDropdown} ${options.some((option) => option.flag) ? styles.filterDropdownWide : styles.filterDropdownCompact}`}>
          <div className={styles.filterDropdownSearch}>
            <input
              ref={searchRef}
              type="text"
              className={styles.filterSearch}
              placeholder={searchPlaceholder}
              aria-label={`Search ${label}`}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  containerRef.current?.querySelector<HTMLButtonElement>('[role="option"]')?.focus()
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  if (filteredOptions[0]) chooseOption(filteredOptions[0])
                }
              }}
            />
          </div>
          <div id={`${id}-options`} className={styles.filterOptions} role="listbox" aria-label={label}>
            {filteredOptions.map((option) => {
              const Flag = option.flag ? CountryFlags[option.flag as keyof typeof CountryFlags] : null
              const isSelected = option.value === value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`${styles.filterOption} ${isSelected ? styles.filterOptionSelected : ''}`}
                  onClick={() => chooseOption(option)}
                >
                  {Flag && <Flag className={styles.filterOptionFlag} aria-hidden="true" />}
                  <span>{option.label}</span>
                  {option.meta && <small className={styles.filterOptionMeta}>{option.meta}</small>}
                  {isSelected && <i className={`fa fa-check ${styles.filterOptionCheck}`} aria-hidden="true" />}
                </button>
              )
            })}
            {!filteredOptions.length && <div className={styles.filterNoResults}>{emptyMessage}</div>}
          </div>
        </div>
      )}
    </div>
  )
}

const menuGroups: MenuGroup[] = [
  { label: 'Offers', iconClass: 'fa fa-tags', items: [{ label: 'Browse', href: '/campaigns/browse' }, { label: 'New added', href: '/campaigns/new' }, { label: 'Incentive Offers', href: '/incentive_offers' }, { label: 'Offer Approval', href: '/campaigns/approvals' }, { label: 'Smartlink', href: '/smartlink' }] },
  { label: 'Reports', iconClass: 'fa fa-pie-chart', items: [{ label: 'Daily reports', href: '/reports/daily' }, { label: 'Campaign reports', href: '/reports/campaign' }, { label: 'Geo reports', href: '/reports/geo' }, { label: 'Tool reports', href: '/reports/tool' }, { label: 'SubID reports', href: '/reports/subid' }, { label: 'Conversions', href: '/reports/conversions' }] },
  { label: 'Incentive Tools', iconClass: 'fa fa-th-large', items: [{ label: 'Content Locker', href: '/contentlocker' }, { label: 'Offerwall', href: '/offerwall' }] },
  { label: 'Developer Tools', iconClass: 'fa fa-cogs', items: [{ label: 'Postback', href: '/tools/postback' }] },
  { label: 'Account', iconClass: 'fa fa-user', items: [{ label: 'Settings', href: '/account/settings' }, { label: 'Referral', href: '/account/referral' }, { label: 'Publishers', href: '/account/publishers' }] },
]

type OfferApplicationRecord = {
  id: string
  campaignId: string
  campaignName: string
  campaignPayout: number
  campaignCountry: string
  campaignCategory?: string | null
  campaignImage?: string | null
  publisherId: string
  publisherUsername: string
  publisherEmail?: string | null
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  reviewNote?: string | null
  reviewedByUsername?: string | null
  noticeDismissed?: boolean
  createdAt: string
  reviewedAt?: string | null
}

type PublisherAccountRecord = {
  id: string
  username: string
  email: string
  fullName?: string | null
  address?: string | null
  contractNumber?: string | null
  telegramUsername?: string | null
  source?: string | null
  publisherNumber?: number | null
  status: 'PENDING' | 'ACTIVE' | 'DISABLED' | 'REJECTED'
  createdAt: string
  lastLogin?: string | null
  referredBy?: { id: string; username: string } | null
}

type PublisherSmartlinkRecord = {
  id: string
  name: string
  createdAt: string
  publisherSubId: string
  geoReportCode: string
  clickReportCode: string
  earningsSinceLastInvoice: number
  pendingEarnings: number
  usAllTimeClicks: number
}

/** Dashboard topbar ticker strings */
const topbarUpdateStrings = [
  'Add offers from <b>Campaigns</b> or <b>Incentive Offers</b>.',
  'Contact us if you want a specific offer or need help.',
  'Our team is available 24/7 to help you.',
]

function visibleHtmlLength(html: string) {
  return html.replace(/<[^>]*>/g, '').length
}

/** Typed.js-style HTML partial: type visible chars, keep tags valid mid-string. */
function sliceHtmlByVisibleChars(html: string, charCount: number) {
  if (charCount <= 0) return ''
  let visible = 0
  let result = ''
  const openTags: string[] = []
  let i = 0
  while (i < html.length && visible < charCount) {
    if (html[i] === '<') {
      const end = html.indexOf('>', i)
      if (end === -1) break
      const tag = html.slice(i, end + 1)
      const nameMatch = tag.match(/^<\/?([a-zA-Z0-9]+)/)
      const name = nameMatch?.[1]
      if (name) {
        if (tag.startsWith('</')) openTags.pop()
        else if (!tag.endsWith('/>')) openTags.push(name)
      }
      result += tag
      i = end + 1
      continue
    }
    result += html[i]
    visible += 1
    i += 1
  }
  for (let t = openTags.length - 1; t >= 0; t -= 1) {
    result += `</${openTags[t]}>`
  }
  return result
}

function CampaignUpdateFlag({ geo, id }: { geo: string; id: string }) {
  const code = geo.toUpperCase()
  const Flag = CountryFlags[code as keyof typeof CountryFlags]
  const label = campaignCountryLabels[code] ?? code
  if (Flag) {
    return <Flag className={styles.flag} title={label} aria-label={`${label} flag`} />
  }
  return <span className={styles.flagFallback} aria-label={label}>{campaignFlagEmoji(code) || id}</span>
}

type CampaignOffer = {
  id: string
  name: string
  payout: number
  country: string
  /** Extra geos shown as flags (Crack Bounty multi-country rows). */
  countries?: string[]
  action: 'Apply' | 'Pending' | 'View'
  /** When true, publishers must apply and wait for manager approval before opening/using the offer. */
  requiresApproval?: boolean
  imageSource?: string
  offerTypes?: string[]
  category?: string
  device?: string[]
  description?: string
  offerLink?: string
  marketplaceOfferId?: string
  isHot?: boolean
  status?: 'ACTIVE' | 'PAUSED'
  placement?: 'STANDARD' | 'INCENTIVE'
  /** When false, incentive offer is off for Content Locker / OfferWall. */
  incentiveActive?: boolean
  createdAt?: string
}

type FeaturedCampaign = {
  id: string
  name: string
  payout: string
  geo: string
  country: string
  category: string
  imageSource?: string
  placement?: 'STANDARD' | 'INCENTIVE'
  action?: 'Apply' | 'Pending' | 'View'
  requiresApproval?: boolean
}

type OfferDraft = {
  id: string
  name: string
  payout: string
  imageSource: string
  offerTypes: string[]
  requiresApproval: boolean
  category?: string
  country?: string
  /** Extra geos for Crack Bounty-style multi-country incentive rows. */
  countries?: string[]
  device: string[]
  description?: string
  offerLink?: string
  marketplaceOfferId?: string
}

const allOfferDevices = ['Windows', 'Mac', 'Android', 'iPhone', 'iPad', 'Mobile (Other)'] as const

const resolvePublicTrackingOrigin = () => {
  const configured = getTrackingDomainOrigin()
  if (configured) return configured
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin
  return ''
}

const buildPublisherTrackingUrl = (input: {
  publisherId?: number | null
  offerId?: string | null
  subId1?: string
  subId2?: string
  subId3?: string
}) => {
  if (input.publisherId == null || !input.offerId) return ''
  return buildPublicTrackingUrl({
    publisherId: input.publisherId,
    offerId: input.offerId,
    subId1: input.subId1,
    subId2: input.subId2,
    subId3: input.subId3,
  }, resolvePublicTrackingOrigin())
}

const initialOfferDraft: OfferDraft = {
  id: '',
  name: '',
  payout: '',
  imageSource: '',
  offerTypes: ['CPL', 'SOI'],
  requiresApproval: true,
  category: 'E-mail Submit',
  country: 'US',
  countries: ['US'],
  device: [...allOfferDevices],
  description: '',
  offerLink: '',
  marketplaceOfferId: '',
}

const initialIncentiveOfferDraft: OfferDraft = {
  id: '',
  name: '',
  payout: '',
  imageSource: '',
  offerTypes: ['CPI'],
  requiresApproval: false,
  category: 'App Install',
  country: '',
  countries: [],
  device: ['iPhone', 'iPad', 'Mobile (Other)'],
  description: '',
  offerLink: '',
  marketplaceOfferId: '',
}

const offerRequiresApproval = (offer: Pick<CampaignOffer, 'action' | 'requiresApproval'>) => (
  offer.requiresApproval ?? offer.action !== 'View'
)

const getCampaignDevices = (campaign: Pick<CampaignOffer, 'device'>) => (
  campaign.device?.length ? campaign.device : [...allOfferDevices]
)

const formatCampaignDevices = (devices: string[]) => (
  devices.length >= allOfferDevices.length ? 'All devices' : devices.join(', ')
)

const CampaignDeviceIcons = ({ devices }: { devices: string[] }) => {
  const selected = new Set(devices)
  const showDesktop = selected.has('Windows') || selected.has('Mac')
  const showAndroid = selected.has('Android')
  const showApple = selected.has('iPhone') || selected.has('iPad')
  const showMobile = selected.has('Mobile (Other)')
  const label = [
    showDesktop ? 'Desktop' : null,
    showAndroid ? 'Android' : null,
    showApple ? 'iOS' : null,
    showMobile ? 'Other mobile' : null,
  ].filter(Boolean).join(', ') || 'No devices'

  // Crack Bounty device strip: fa-lg fa-desktop, fa-robot, fa-apple, fa-mobile-alt
  return (
    <span className={styles.deviceIcons} aria-label={label} title={formatCampaignDevices(devices)}>
      {showDesktop && <i className={`fas fa-lg fa-desktop ${styles.deviceIcon}`} title="Desktop" aria-hidden="true" />}
      {showAndroid && <i className={`fas fa-lg fa-robot ${styles.deviceIcon}`} title="Android" aria-hidden="true" />}
      {showApple && <i className={`fab fa-lg fa-apple ${styles.deviceIcon}`} title="iOS" aria-hidden="true" />}
      {showMobile && <i className={`fas fa-lg fa-mobile-alt ${styles.deviceIcon} ${styles.deviceIconMobile}`} title="Other mobile" aria-hidden="true" />}
    </span>
  )
}

type SearchableGeoOption = { value: string; label: string }

function SearchableGeoSelect({
  id,
  value,
  options,
  disabled,
  onChange,
}: {
  id: string
  value: string
  options: SearchableGeoOption[]
  disabled: boolean
  onChange: (value: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const activeOptionRef = useRef<HTMLButtonElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const selectedOption = options.find((option) => option.value === value)
  const filteredOptions = options.filter((option) => (
    `${option.value} ${option.label}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  ))

  useEffect(() => {
    if (!isOpen) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [isOpen])

  useEffect(() => {
    activeOptionRef.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, filteredOptions.length, isOpen])

  const selectOption = (option: SearchableGeoOption) => {
    onChange(option.value)
    setQuery('')
    setIsOpen(false)
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIsOpen(true)
      if (filteredOptions.length) {
        setActiveIndex((index) => index < 0 ? 0 : (index + 1) % filteredOptions.length)
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setIsOpen(true)
      if (filteredOptions.length) {
        setActiveIndex((index) => index < 0 ? filteredOptions.length - 1 : (index - 1 + filteredOptions.length) % filteredOptions.length)
      }
    } else if (event.key === 'Enter' && isOpen && filteredOptions[activeIndex]) {
      event.preventDefault()
      selectOption(filteredOptions[activeIndex])
    } else if (event.key === 'Escape') {
      setIsOpen(false)
      setQuery('')
    }
  }

  return (
    <div
      className={styles.marketplaceGeoSelect}
      ref={containerRef}
      onBlur={(event: ReactFocusEvent<HTMLDivElement>) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setIsOpen(false)
        }
      }}
    >
      <input
        id={id}
        className={styles.marketplaceGeoSelectInput}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={`${id}-options`}
        aria-activedescendant={isOpen && filteredOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
        autoComplete="off"
        placeholder="Search or select a GEO"
        value={isOpen ? query : selectedOption?.label || ''}
        disabled={disabled}
        onFocus={() => {
          setIsOpen(true)
          setQuery('')
          setActiveIndex(-1)
        }}
        onClick={() => {
          if (!isOpen) {
            setIsOpen(true)
            setQuery('')
            setActiveIndex(-1)
          }
        }}
        onChange={(event) => {
          setQuery(event.target.value)
          setActiveIndex(-1)
          setIsOpen(true)
        }}
        onKeyDown={handleKeyDown}
      />
      <ChevronDown
        className={`${styles.marketplaceGeoSelectIcon} ${isOpen ? styles.marketplaceGeoSelectIconOpen : ''}`}
        size={14}
        aria-hidden="true"
      />
      {isOpen && (
        <div
          className={styles.marketplaceGeoSelectOptions}
          id={`${id}-options`}
          role="listbox"
          aria-label="Available offer GEOs"
        >
          {filteredOptions.length ? filteredOptions.map((option, index) => (
            <button
              type="button"
              role="option"
              aria-selected={option.value === value}
              data-active={index === activeIndex}
              className={styles.marketplaceGeoSelectOption}
              id={`${id}-option-${index}`}
              key={option.value}
              ref={index === activeIndex ? activeOptionRef : undefined}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectOption(option)}
            >
              {option.label}
            </button>
          )) : (
            <p className={styles.marketplaceGeoSelectEmpty}>No matching GEOs.</p>
          )}
        </div>
      )}
    </div>
  )
}

const offerCategories = ['App Install', 'E-mail Submit', 'CC Submit', 'PIN Submit', 'Survey', 'Sweepstakes', 'Jobs', 'Rewards', 'Shopping', 'Finance', 'Gaming']
const incentiveOfferTypeOptions = ['CPI', 'CPE', 'SOI', 'CPL']
const standardOfferTypeOptions = ['CPL', 'CPE', 'CPI', 'SOI']

const campaignCountryLabels: Record<string, string> = {
  GLOBAL: 'Global',
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  BR: 'Brazil',
  TR: 'Turkey',
  MX: 'Mexico',
  AE: 'United Arab Emirates',
  MY: 'Malaysia',
  ID: 'Indonesia',
  JP: 'Japan',
  SA: 'Saudi Arabia',
  PH: 'Philippines',
  TH: 'Thailand',
  NL: 'Netherlands',
  HK: 'Hong Kong',
  DK: 'Denmark',
  NO: 'Norway',
  SE: 'Sweden',
  BE: 'Belgium',
}

/** Catalog starts empty — only manager-added offers (localStorage) appear. */
const seedCampaignOffers: CampaignOffer[] = []
const seedIncentiveOffers: CampaignOffer[] = []
const allSeedCampaignOffers = [...seedCampaignOffers, ...seedIncentiveOffers]

const mergeCampaignOverride = (source: CampaignOffer, override?: CampaignOffer): CampaignOffer => {
  if (!override) return source
  const merged = {
    ...source,
    ...override,
    isHot: override.isHot ?? source.isHot,
    status: override.status ?? source.status,
    countries: override.countries ?? source.countries,
  }
  // Prefer Crack Bounty preview_i thumbs for incentive seeds when an old campaigns/ override is stuck in localStorage.
  if (
    source.placement === 'INCENTIVE'
    && source.imageSource?.includes('/affmine/preview_i/')
    && override.imageSource?.includes('/affmine/campaigns/')
  ) {
    merged.imageSource = source.imageSource
  }
  return merged
}

const campaignFlagEmoji = (country: string) => country.toUpperCase() === 'GLOBAL'
  ? '🌐'
  : country.toUpperCase()
    .split('')
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join('')

const featuredCampaignsFromOffers = (campaigns: CampaignOffer[]): FeaturedCampaign[] => {
  const toFeatured = (campaign: CampaignOffer): FeaturedCampaign => ({
    id: campaign.id,
    name: campaign.name,
    payout: `$${campaign.payout.toFixed(2)}`,
    geo: campaignCountryLabels[campaign.country] ?? campaign.country,
    country: campaign.country,
    category: campaign.category ?? 'E-mail Submit',
    imageSource: campaign.imageSource
      || (campaign.placement === 'INCENTIVE'
        ? `/affmine/preview_i/${campaign.id}.png`
        : `/affmine/campaigns/${campaign.id}.png`),
    placement: campaign.placement ?? 'STANDARD',
    action: campaign.action,
    requiresApproval: campaign.requiresApproval,
  })

  // Featured carousel = HOT offers only (no non-HOT fallback).
  return campaigns
    .filter((campaign) => (
      campaign.isHot
      && campaign.status !== 'PAUSED'
      && campaign.placement !== 'INCENTIVE'
    ))
    .map(toFeatured)
}

const emptyHourly = Array.from({ length: 24 }, () => 0)

const PENDING_OFFER_HINT = 'Awaiting manager approval'
const pendingOfferNotice = (offerId: string) => (
  `Offer #${offerId} is awaiting manager approval.`
)
const DASHBOARD_NOTICE_KEY = dashboardNoticeStorageKey

const reportPages: Record<string, { title: string; columns: string[] }> = {
  '/reports/daily': { title: 'Daily Reports', columns: ['Date', 'Revenue', 'Clicks', 'Leads', 'EPC', 'CR'] },
  '/reports/campaign': { title: 'Campaign Reports', columns: ['Campaign', 'Revenue', 'Clicks', 'Leads', 'EPC', 'CR'] },
  '/reports/geo': { title: 'Geo Reports', columns: ['Country', 'Revenue', 'Clicks', 'Leads', 'EPC', 'CR'] },
  '/reports/tool': { title: 'Tool Reports', columns: ['Tool ID', 'Name', 'Revenue', 'Clicks', 'Leads', 'EPC', 'CR'] },
  '/reports/subid': { title: 'SubID Reports', columns: ['SubID 1', 'Revenue', 'Clicks', 'Leads', 'EPC', 'CR'] },
  '/reports/conversions': { title: 'Conversions', columns: ['Date & time', 'Campaign', 'Country', 'SubID 1', 'SubID 2', 'Revenue', 'Status'] },
}

const tablePages: Record<string, { title: string; columns: string[] }> = {
  '/campaigns/browse': { title: 'Browse campaigns', columns: ['ID', 'View', 'Name', 'Payout', 'Category', 'Geo', 'Device', 'Action'] },
  '/campaigns/new': { title: 'New campaigns', columns: ['ID', 'View', 'Name', 'Payout', 'Category', 'Geo', 'Device', 'Action'] },
  '/incentive_offers': { title: '', columns: ['Active', 'ID', 'View', 'Name', 'Payout', 'Category', 'Geo', 'Device', 'Action'] },
  '/campaigns/approvals': { title: 'Offer Approval', columns: ['ID', 'View', 'Offer', 'Publisher', 'Payout', 'Geo', 'Submitted', 'Status', 'Action'] },
  '/account/publishers': { title: 'Publishers', columns: ['Publisher', 'Email', 'Joined', 'Last login', 'Status', 'Action'] },
  '/payments': { title: 'Payments', columns: ['Period', 'Amount Paid', 'Method', 'Status', 'Invoice'] },
}

const pageTitles: Record<string, string> = {
  '/campaigns/add': 'Add offer',
  '/campaigns/approvals': 'Offer Approval',
  '/smartlink': 'Smartlink',
  '/tools/postback': 'Global Postback',
  '/contentlocker': 'Content Locker',
  '/offerwall': 'OfferWall',
  '/account/settings': 'Account',
  '/account/referral': 'Account',
  '/account/publishers': 'Publishers',
  '/support': 'Support',
  '/terms': 'Terms & Conditions',
  '/privacy': 'Privacy Policy',
}

type AccountDetailsForm = {
  firstName: string
  lastName: string
  email: string
  address: string
  city: string
  state: string
  zipCode: string
  country: string
  companyName: string
  companyAddress: string
  companyCity: string
  companyState: string
  companyZipCode: string
  companyCountry: string
  leadNotifications: boolean
  campaignEmailUpdates: boolean
  marketplaceEpcLimitsByGeo: Array<{ countryCode: string; limit: string }>
  marketplaceEpcGeoLimitsEnabled: boolean
  marketplaceEpcLimitsAvailable: boolean
}

type AccountDetailsProfile = Omit<AccountDetailsForm, 'marketplaceEpcLimitsByGeo'> & {
  marketplaceEpcLimitsByGeo?: Record<string, number>
}

type SupportMessageRecord = {
  id: string
  body: string
  createdAt: string
  senderId: string
  sender: { id: string; username: string; role: string; fullName?: string | null }
}

type SupportConversationRecord = {
  id: string
  status: string
  subject?: string | null
  createdAt: string
  updatedAt: string
  publisherId: string
  managerId?: string | null
  publisher?: { id: string; username: string; fullName?: string | null; email?: string } | null
  manager?: { id: string; username: string; fullName?: string | null } | null
  messages: SupportMessageRecord[]
}

const emptyAccountDetails: AccountDetailsForm = {
  firstName: '',
  lastName: '',
  email: '',
  address: '',
  city: '',
  state: '',
  zipCode: '',
  country: '',
  companyName: '',
  companyAddress: '',
  companyCity: '',
  companyState: '',
  companyZipCode: '',
  companyCountry: '',
  leadNotifications: true,
  campaignEmailUpdates: true,
  marketplaceEpcLimitsByGeo: [],
  marketplaceEpcGeoLimitsEnabled: false,
  marketplaceEpcLimitsAvailable: false,
}

/** Crack Bounty `#reportrange` label: "Nov 5, 2026" */
function formatReportDateLabel(value: string) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function getInitialReportDateRange() {
  const end = getServerDateKey()
  return {
    start: addServerDays(end, -6),
    end,
  }
}

function getTodayReportDateRange() {
  const date = getServerDateKey()
  return { start: date, end: date }
}

/** Crack Bounty daily table / chart axis: "11/11/2026" */
/** Crack Bounty daily table date: `YYYY-MM-DD`. */
function formatReportTableDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toISOString().slice(0, 10)
}

/** Crack Bounty conversions DATE & TIME (server time): `09/11/2026 19:31:40` (DD/MM/YYYY). */
function formatReportDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: SERVER_TIME_ZONE,
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value || ''
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`
}

function formatConversionCampaignLabel(name: string, offerId: string) {
  const cleaned = String(name || '').replace(/\s*\(#\d+\)\s*$/, '').trim()
  if (offerId && /^\d+$/.test(offerId)) {
    if (!cleaned || cleaned === `#${offerId}`) return `#${offerId}`
    return `${cleaned} (#${offerId})`
  }
  return cleaned || name || '—'
}

function formatCrackBountyMoney(value: number) {
  return `$${Number(value || 0).toFixed(2)}`
}

/** Crack Bounty CR cells: `10%` / `5.56%` (no trailing .00). */
function formatReportCr(value: number) {
  const n = Math.round((Number(value) || 0) * 100) / 100
  return Number.isInteger(n) ? `${n}%` : `${n.toFixed(2)}%`
}

function ReportCampaignFlag({ country, size = 25 }: { country: string; size?: number }) {
  const code = country.toUpperCase()
  if (!code || code === 'XX' || code === '—') return null
  const Flag = CountryFlags[code as keyof typeof CountryFlags]
  const label = campaignCountryLabels[code] ?? code
  if (Flag) {
    return (
      <Flag
        className={size <= 18 ? styles.feedFlag : styles.reportFlag}
        title={label}
        aria-label={label}
        style={size <= 18 ? { width: size, height: size } : undefined}
      />
    )
  }
  return (
    <span
      className={size <= 18 ? styles.feedFlagFallback : styles.reportFlagFallback}
      title={label}
      aria-label={label}
    >
      {code}
    </span>
  )
}

function toDateInputValue(date: Date) {
  return date.toISOString().slice(0, 10)
}

function formatSupportTime(value: string, nowMs = Date.now()) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const diffMs = Math.max(0, nowMs - date.getTime())
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return `${weeks}w`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}mo`
  const years = Math.floor(days / 365)
  return `${Math.max(1, years)}y`
}

function supportConversationTitle(conversation: SupportConversationRecord) {
  if (conversation.subject?.trim()) return conversation.subject.trim()
  const first = conversation.messages[0]?.body?.trim()
  if (first) return first.length > 48 ? `${first.slice(0, 48)}…` : first
  return 'Conversation'
}

function supportConversationPreview(conversation: SupportConversationRecord) {
  const latest = conversation.messages[conversation.messages.length - 1]
  const body = latest?.body?.trim() || 'No messages yet'
  return body.length > 64 ? `${body.slice(0, 64)}…` : body
}

function supportPublisherLabel(conversation: SupportConversationRecord) {
  return conversation.publisher?.fullName || conversation.publisher?.username || 'Publisher'
}

function isSupportWaiting(conversation: SupportConversationRecord) {
  const latest = conversation.messages[conversation.messages.length - 1]
  return Boolean(latest && latest.sender.role === 'PUBLISHER')
}

function sortSupportConversations(conversations: SupportConversationRecord[]) {
  return [...conversations].sort((first, second) => {
    const waitingDelta = Number(isSupportWaiting(second)) - Number(isSupportWaiting(first))
    if (waitingDelta !== 0) return waitingDelta
    return Date.parse(second.updatedAt) - Date.parse(first.updatedAt)
  })
}

const seedIncentiveOfferIdSet = new Set(seedIncentiveOffers.map((offer) => offer.id))
const isMenuItemActive = (pathname: string, href: string, options?: { incentiveDetail?: boolean }) => {
  if (pathname === href) return true
  if (href === '/contentlocker' && pathname.startsWith('/contentlocker/')) return true
  if (href === '/offerwall' && pathname.startsWith('/offerwall/')) return true
  const campaignMatch = pathname.match(/^\/campaigns\/(\d+)$/)
  if (!campaignMatch) return false
  const isIncentiveDetail = options?.incentiveDetail ?? seedIncentiveOfferIdSet.has(campaignMatch[1])
  if (href === '/incentive_offers') return isIncentiveDetail
  if (href === '/campaigns/browse') return !isIncentiveDetail
  return false
}

function isTouchDesktopViewport() {
  return typeof window !== 'undefined'
    && window.innerWidth > 760
    && window.matchMedia('(pointer: coarse)').matches
}

const touchDesktopSidebarHiddenAttribute = 'data-touch-desktop-sidebar-hidden'

function getInitialDesktopSidebarHidden() {
  return isTouchDesktopViewport()
    && document.documentElement.hasAttribute(touchDesktopSidebarHiddenAttribute)
}

function setTouchDesktopSidebarMarker(hidden: boolean) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (isTouchDesktopViewport() && hidden) {
    root.setAttribute(touchDesktopSidebarHiddenAttribute, 'true')
  } else {
    root.removeAttribute(touchDesktopSidebarHiddenAttribute)
  }
}

export default function DashboardOverview() {
  const router = useRouter()
  const pathname = usePathname()
  const [openGroups, setOpenGroups] = useState<string[]>([])
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [desktopSidebarHidden, setDesktopSidebarHiddenState] = useState(getInitialDesktopSidebarHidden)
  const [menuRotated, setMenuRotated] = useState(false)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [search, setSearch] = useState('')
  const [newsOpen, setNewsOpen] = useState(false)
  const [tickerHtml, setTickerHtml] = useState('')
  const [tickerTyping, setTickerTyping] = useState(true)
  const [profileOpen, setProfileOpen] = useState(false)
  const [campaignIndex, setCampaignIndex] = useState(0)
  const [previousCampaignIndex, setPreviousCampaignIndex] = useState<number | null>(null)
  const [campaignMotion, setCampaignMotion] = useState<'left' | 'right'>('left')
  const [campaignSearch, setCampaignSearch] = useState('')
  const [customCampaignOffers, setCustomCampaignOffers] = useState<CampaignOffer[]>([])
  const [managedCampaignOverrides, setManagedCampaignOverrides] = useState<CampaignOffer[]>([])
  const [deletedCampaignIds, setDeletedCampaignIds] = useState<string[]>([])
  const [selectedCampaignOfferIds, setSelectedCampaignOfferIds] = useState<string[]>([])
  const [deletingCampaignOffers, setDeletingCampaignOffers] = useState(false)
  const [showCampaignDeleteConfirm, setShowCampaignDeleteConfirm] = useState(false)
  const [campaignDeleteError, setCampaignDeleteError] = useState('')
  const deletingCampaignOffersRef = useRef(false)
  const campaignDeleteConfirmDialogRef = useRef<HTMLElement>(null)
  const campaignDeleteConfirmCancelRef = useRef<HTMLButtonElement>(null)
  const campaignDeleteConfirmTriggerRef = useRef<HTMLButtonElement>(null)
  const selectAllCampaignsRef = useRef<HTMLInputElement>(null)
  const selectAllSmartlinkOffersRef = useRef<HTMLInputElement>(null)
  const [activeIncentiveOfferIds, setActiveIncentiveOfferIds] = useState<string[]>([])
  const [openOfferActionsId, setOpenOfferActionsId] = useState<string | null>(null)
  const [offerActionMenuPosition, setOfferActionMenuPosition] = useState<{ top: number; left: number } | null>(null)
  const [offerDraft, setOfferDraft] = useState<OfferDraft>(initialOfferDraft)
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null)
  const [offerPlacement, setOfferPlacement] = useState<'STANDARD' | 'INCENTIVE'>('STANDARD')
  const [offerFormError, setOfferFormError] = useState('')
  const [affminePickerOpen, setAffminePickerOpen] = useState(false)
  const [geoSearch, setGeoSearch] = useState('')
  const [imagePreviewState, setImagePreviewState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [showCampaignFilters, setShowCampaignFilters] = useState(false)
  const [campaignFilters, setCampaignFilters] = useState({ country: 'All', device: 'All', category: 'All', type: 'All' })
  const [appliedCampaignFilters, setAppliedCampaignFilters] = useState({ country: 'All', device: 'All', category: 'All', type: 'All' })
  const [campaignSort, setCampaignSort] = useState<{ key: 'id' | 'name' | 'payout' | 'featured'; direction: 'asc' | 'desc' }>({ key: 'featured', direction: 'asc' })
  const [campaignPage, setCampaignPage] = useState(1)
  const [initialReportDates] = useState(getInitialReportDateRange)
  const [todayReportDates] = useState(getTodayReportDateRange)
  const defaultReportDates = pathname === '/reports/daily' ? initialReportDates : todayReportDates
  const [reportStartDate, setReportStartDate] = useState(defaultReportDates.start)
  const [reportEndDate, setReportEndDate] = useState(defaultReportDates.end)
  const [reportDateMode, setReportDateMode] = useState<'default' | 'range' | 'all-time'>('default')
  const [showReportDates, setShowReportDates] = useState(false)
  const [reportPresetLabel, setReportPresetLabel] = useState(
    pathname === '/reports/daily' ? 'Last 7 Days' : 'Today',
  )
  const reportRangeAnchorRef = useRef<HTMLInputElement>(null)
  const [pageSearch, setPageSearch] = useState('')
  const [postbackEnabled, setPostbackEnabled] = useState(false)
  const [postbackUrl, setPostbackUrl] = useState('')
  const [savedPostbackUrl, setSavedPostbackUrl] = useState('')
  const [postbackSaving, setPostbackSaving] = useState(false)
  const [postbackStatusUpdating, setPostbackStatusUpdating] = useState(false)
  const [postbackTesting, setPostbackTesting] = useState(false)
  const [postbackTestResult, setPostbackTestResult] = useState<{
    tone: 'success' | 'warning' | 'error'
    message: string
  } | null>(null)
  const [marketplacePostbacks, setMarketplacePostbacks] = useState<MarketplacePostbackRecord[]>([])
  const [newMarketplaceName, setNewMarketplaceName] = useState('')
  const [newMarketplaceTokens, setNewMarketplaceTokens] = useState<MarketplacePostbackTokens>(
    INITIAL_MARKETPLACE_POSTBACK_TOKENS,
  )
  const [marketplacePostbackCreating, setMarketplacePostbackCreating] = useState(false)
  const [marketplacePostbackUpdatingId, setMarketplacePostbackUpdatingId] = useState<string | null>(null)
  const [marketplacePostbackMenuId, setMarketplacePostbackMenuId] = useState<string | null>(null)
  const [editingMarketplacePostbackId, setEditingMarketplacePostbackId] = useState<string | null>(null)
  const [editingMarketplaceName, setEditingMarketplaceName] = useState('')
  const [editingMarketplaceTokens, setEditingMarketplaceTokens] = useState<MarketplacePostbackTokens>(
    INITIAL_MARKETPLACE_POSTBACK_TOKENS,
  )
  const [marketplacePostbackLoading, setMarketplacePostbackLoading] = useState(false)
  const [marketplacePostbackLoadError, setMarketplacePostbackLoadError] = useState('')
  const [marketplacePostbackCreateExpanded, setMarketplacePostbackCreateExpanded] = useState(false)
  const [dashboardStats, setDashboardStats] = useState({
    revenue: 0,
    conversions: 0,
    clicks: 0,
    avgEpc: 0,
    convRate: 0,
    monthRevenue: 0,
  })
  const [dashboardHourly, setDashboardHourly] = useState({
    clicks: emptyHourly,
    conversions: emptyHourly,
    revenue: emptyHourly,
  })
  const [recentConversions, setRecentConversions] = useState<Array<{
    id: string
    offerId: string | null
    campaign: string
    payout: number
    country: string
    subId: string
    createdAt: string
    status: string
  }>>([])
  const [reportData, setReportData] = useState<{
    rows: Array<Record<string, string | number>>
    totals: { revenue: number; clicks: number; leads: number; epc: number; cr: number } | null
    chartLabels: string[]
    chartClicks: number[]
    chartConversions: number[]
    chartRevenue: number[]
  } | null>(null)
  const [reversingConversionId, setReversingConversionId] = useState<string | null>(null)
  const [conversionToReverse, setConversionToReverse] = useState<{ id: string; payout: number } | null>(null)
  const [conversionActionNotice, setConversionActionNotice] = useState<{
    tone: 'success' | 'error'
    message: string
  } | null>(null)
  const [pageNotice, setPageNotice] = useState('')
  const [accountDetails, setAccountDetails] = useState<AccountDetailsForm>(emptyAccountDetails)
  const [accountSaving, setAccountSaving] = useState(false)
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', repeatPassword: '' })
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordNotice, setPasswordNotice] = useState('')
  const [supportConversations, setSupportConversations] = useState<SupportConversationRecord[]>([])
  const [supportConversation, setSupportConversation] = useState<SupportConversationRecord | null>(null)
  const [supportDraft, setSupportDraft] = useState('')
  const [supportSending, setSupportSending] = useState(false)
  const [supportLoading, setSupportLoading] = useState(false)
  const [selectedSupportId, setSelectedSupportId] = useState<string | null>(null)
  const [supportMessengerOpen, setSupportMessengerOpen] = useState(false)
  const [supportMessengerTab, setSupportMessengerTab] = useState<'home' | 'messages'>('home')
  const [supportManagerPane, setSupportManagerPane] = useState<'list' | 'thread'>('list')
  const [supportComposerNew, setSupportComposerNew] = useState(false)
  const [supportClockMs, setSupportClockMs] = useState(0)
  const supportThreadRef = useRef<HTMLDivElement>(null)
  const supportPopupThreadRef = useRef<HTMLDivElement>(null)
  const supportComposerRef = useRef<HTMLTextAreaElement>(null)
  const trackingUrlTextareaRef = useRef<HTMLTextAreaElement>(null)
  const [trackingSubIds, setTrackingSubIds] = useState(['', '', ''])
  const [generatedTrackingUrl, setGeneratedTrackingUrl] = useState('')
  const [trackingMessage, setTrackingMessage] = useState('')
  const [campaignPreviewOpen, setCampaignPreviewOpen] = useState(false)
  const [applyCampaignId, setApplyCampaignId] = useState<string | null>(null)
  const [applyTermsAccepted, setApplyTermsAccepted] = useState(false)
  const [applyTermsError, setApplyTermsError] = useState(false)
  const campaignDialogCloseRef = useRef<HTMLButtonElement>(null)
  const conversionReversalDialogRef = useRef<HTMLElement>(null)
  const conversionReversalCancelRef = useRef<HTMLButtonElement>(null)
  const [wizardStep, setWizardStep] = useState(0)
  const [wizardFields, setWizardFields] = useState<Record<string, string>>({})
  const [wizardToggles, setWizardToggles] = useState({ showLock: true, roundCurrency: true, hideCurrency: false })
  const [contentLockers, setContentLockers] = useState<IncentiveToolRecord[]>([])
  const [offerwalls, setOfferwalls] = useState<IncentiveToolRecord[]>([])
  const [editingToolId, setEditingToolId] = useState<string | null>(null)
  const [wizardSelectedOfferIds, setWizardSelectedOfferIds] = useState<string[]>([])
  const [copiedToolId, setCopiedToolId] = useState<string | null>(null)
  const [appOrigin, setAppOrigin] = useState('')
  const [smartlinkOfferIds, setSmartlinkOfferIds] = useState<string[]>([])
  const [showActiveSmartlinkOffersOnly, setShowActiveSmartlinkOffersOnly] = useState(false)
  const [smartlinkOffersLoading, setSmartlinkOffersLoading] = useState(false)
  const [smartlinkOffersLoaded, setSmartlinkOffersLoaded] = useState(false)
  const [smartlinkOffersSaving, setSmartlinkOffersSaving] = useState(false)
  const [smartlinkOffersError, setSmartlinkOffersError] = useState('')
  const [publisherSmartlinks, setPublisherSmartlinks] = useState<PublisherSmartlinkRecord[]>([])
  const [publisherSmartlinksLoading, setPublisherSmartlinksLoading] = useState(false)
  const [publisherSmartlinkSearch, setPublisherSmartlinkSearch] = useState('')
  const [publisherSmartlinkSort, setPublisherSmartlinkSort] = useState<'default' | 'usClicks' | 'thisWeek' | 'lastWeek'>('default')
  const [selectedPublisherSmartlinkIds, setSelectedPublisherSmartlinkIds] = useState<string[]>([])
  const [bulkResettingPublisherSmartlinks, setBulkResettingPublisherSmartlinks] = useState(false)
  const [bulkRemovingPublisherSmartlinks, setBulkRemovingPublisherSmartlinks] = useState(false)
  const [publisherSmartlinkResetRequest, setPublisherSmartlinkResetRequest] = useState<{
    links: PublisherSmartlinkRecord[]
    scope: 'single' | 'bulk'
  } | null>(null)
  const [publisherSmartlinkName, setPublisherSmartlinkName] = useState('')
  const [publisherSmartlinkRemoveRequest, setPublisherSmartlinkRemoveRequest] = useState<{
    links: PublisherSmartlinkRecord[]
    scope: 'single' | 'bulk'
  } | null>(null)
  const [publisherSmartlinkCreating, setPublisherSmartlinkCreating] = useState(false)
  const [publisherSmartlinkError, setPublisherSmartlinkError] = useState('')
  const [publisherSmartlinkAvailableOfferIds, setPublisherSmartlinkAvailableOfferIds] = useState<string[]>([])
  const [publisherSmartlinkOfferIds, setPublisherSmartlinkOfferIds] = useState<string[]>([])
  const [savedPublisherSmartlinkOfferIds, setSavedPublisherSmartlinkOfferIds] = useState<string[]>([])
  const [publisherSmartlinkOffersSaving, setPublisherSmartlinkOffersSaving] = useState(false)
  const [publisherSmartlinkOfferSaveError, setPublisherSmartlinkOfferSaveError] = useState('')
  const publisherSmartlinkOfferSaveRunningRef = useRef(false)
  const publisherSmartlinkOfferQueuedSaveRef = useRef<string[] | null>(null)
  const [publisherSmartlinkOfferSearch, setPublisherSmartlinkOfferSearch] = useState('')
  const [publisherSmartlinkOfferPage, setPublisherSmartlinkOfferPage] = useState(1)
  const [showPublisherSmartlinkFilters, setShowPublisherSmartlinkFilters] = useState(false)
  const [publisherSmartlinkFilters, setPublisherSmartlinkFilters] = useState({
    country: 'All',
    device: 'All',
    category: 'All',
    type: 'All',
    selection: 'All',
  })
  const [appliedPublisherSmartlinkFilters, setAppliedPublisherSmartlinkFilters] = useState({
    country: 'All',
    device: 'All',
    category: 'All',
    type: 'All',
    selection: 'All',
  })
  const [publisherSmartlinkView, setPublisherSmartlinkView] = useState<'links' | 'offers' | 'clicks'>('links')
  const publisherSmartlinkSelectAllRef = useRef<HTMLInputElement>(null)
  const [copiedPublisherSmartlinkId, setCopiedPublisherSmartlinkId] = useState<string | null>(null)
  const [copiedPublisherSmartlinkReportId, setCopiedPublisherSmartlinkReportId] = useState<string | null>(null)
  const [copiedPublisherSmartlinkClickReportId, setCopiedPublisherSmartlinkClickReportId] = useState<string | null>(null)
  const [openPublisherSmartlinkActionsId, setOpenPublisherSmartlinkActionsId] = useState<string | null>(null)
  const [editingPublisherSmartlinkId, setEditingPublisherSmartlinkId] = useState<string | null>(null)
  const [publisherSmartlinkEditName, setPublisherSmartlinkEditName] = useState('')
  const [savingPublisherSmartlinkId, setSavingPublisherSmartlinkId] = useState<string | null>(null)
  const [deletingPublisherSmartlinkId, setDeletingPublisherSmartlinkId] = useState<string | null>(null)
  const [resettingPublisherSmartlinkId, setResettingPublisherSmartlinkId] = useState<string | null>(null)
  const publisherSmartlinkResetDialogRef = useRef<HTMLElement>(null)
  const publisherSmartlinkResetCancelRef = useRef<HTMLButtonElement>(null)
  const publisherSmartlinkResetTriggerRef = useRef<HTMLButtonElement | null>(null)
  const publisherSmartlinkRemoveDialogRef = useRef<HTMLElement>(null)
  const publisherSmartlinkRemoveCancelRef = useRef<HTMLButtonElement>(null)
  const publisherSmartlinkRemoveTriggerRef = useRef<HTMLButtonElement | null>(null)
  const deletingPublisherSmartlinkRef = useRef(false)
  const bulkRemovingPublisherSmartlinksRef = useRef(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [error, setError] = useState('')
  const [userName, setUserName] = useState('')
  const supportFirstName = (() => {
    const raw = (userName || '').trim().split(/\s+/).filter(Boolean)[0] || ''
    const lower = raw.toLowerCase()
    if (!raw || lower === 'manager' || lower === 'publisher' || lower === 'admin' || lower === 'there') {
      return ''
    }
    return raw.charAt(0).toUpperCase() + raw.slice(1)
  })()
  const [userId, setUserId] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [userRole, setUserRole] = useState<'MANAGER' | 'PUBLISHER' | null>(null)
  const canEditAccountIdentity = userRole === 'MANAGER'
  const [accountProfile, setAccountProfile] = useState<{
    publisherNumber: number | null
    createdAt: string | null
    lastLogin: string | null
  }>({ publisherNumber: null, createdAt: null, lastLogin: null })
  const intercomEnabled = hasIntercomApp()
  const isSupportPage = pathname === '/support'
  const isAccountSettings = pathname === '/account/settings'
  const setDesktopSidebarHidden = (hidden: boolean) => {
    setTouchDesktopSidebarMarker(hidden)
    setDesktopSidebarHiddenState(hidden)
  }
  const closeNavigation = () => {
    setMobileNavOpen(false)
    if (isTouchDesktopViewport()) setDesktopSidebarHidden(true)
  }
  const openSupportMessenger = () => {
    closeNavigation()
    setSupportMessengerTab('home')
    setSupportManagerPane('list')
    setSupportComposerNew(false)
    setSupportMessengerOpen(true)
  }
  const closeSupportMessenger = () => {
    setSupportMessengerOpen(false)
    setSupportMessengerTab('home')
    setSupportManagerPane('list')
    setSupportComposerNew(false)
  }
  const openSupportCompose = () => {
    if (userRole === 'MANAGER') {
      const prioritized = sortSupportConversations(supportConversations)
      const nextId = prioritized.find((conversation) => isSupportWaiting(conversation))?.id
        || prioritized[0]?.id
        || selectedSupportId
      if (nextId) {
        setSelectedSupportId(nextId)
        setSupportManagerPane('thread')
        setSupportComposerNew(false)
      } else {
        setSupportManagerPane('list')
        setSupportComposerNew(false)
      }
    } else {
      // Crack Bounty Intercom: "Send us a message" starts a new conversation composer.
      setSelectedSupportId(null)
      setSupportConversation(null)
      setSupportComposerNew(true)
      setSupportManagerPane('thread')
    }
    setSupportMessengerTab('messages')
    window.setTimeout(() => supportComposerRef.current?.focus(), 80)
  }
  const openManagerConversation = (conversationId: string) => {
    setSelectedSupportId(conversationId)
    setSupportManagerPane('thread')
    setSupportComposerNew(false)
    setSupportMessengerTab('messages')
    window.setTimeout(() => supportComposerRef.current?.focus(), 80)
  }
  const openPublisherConversation = (conversationId: string) => {
    setSelectedSupportId(conversationId)
    setSupportComposerNew(false)
    setSupportManagerPane('thread')
    setSupportMessengerTab('messages')
  }
  const backToManagerInbox = () => {
    setSupportManagerPane('list')
    setSupportComposerNew(false)
  }
  const [dismissingNoticeId, setDismissingNoticeId] = useState<string | null>(null)
  const [offerApplications, setOfferApplications] = useState<OfferApplicationRecord[]>([])
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING')
  const [approvalCounts, setApprovalCounts] = useState({ ALL: 0, PENDING: 0, APPROVED: 0, REJECTED: 0 })
  const [approvalSearch, setApprovalSearch] = useState('')
  const [reviewingApplicationId, setReviewingApplicationId] = useState<string | null>(null)
  const [applySubmitting, setApplySubmitting] = useState(false)
  const [publisherAccounts, setPublisherAccounts] = useState<PublisherAccountRecord[]>([])
  const [publisherStatusFilter, setPublisherStatusFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE' | 'DISABLED' | 'REJECTED'>('ALL')
  const [publisherSearch, setPublisherSearch] = useState('')
  const [updatingPublisherId, setUpdatingPublisherId] = useState<string | null>(null)
  const [publisherCounts, setPublisherCounts] = useState({ ALL: 0, PENDING: 0, ACTIVE: 0, DISABLED: 0, REJECTED: 0 })

  useEffect(() => {
    let cancelled = false
    migrateLegacyIncentiveToolStorage()

    const isOffer = (offer: unknown): offer is CampaignOffer => (
      typeof (offer as CampaignOffer)?.id === 'string'
      && typeof (offer as CampaignOffer)?.name === 'string'
      && typeof (offer as CampaignOffer)?.payout === 'number'
      && typeof (offer as CampaignOffer)?.country === 'string'
    )

    const readLocalOffers = () => {
      try {
        const savedOffers = window.localStorage.getItem(customOffersStorageKey)
        const parsedOffers = savedOffers ? JSON.parse(savedOffers) as unknown : []
        return Array.isArray(parsedOffers) ? parsedOffers.filter(isOffer) : []
      } catch {
        return [] as CampaignOffer[]
      }
    }

    const applyOffers = (offers: CampaignOffer[]) => {
      setCustomCampaignOffers(offers)
      setManagedCampaignOverrides([])
      setDeletedCampaignIds([])
      const activeIds = offers
        .filter((offer) => offer.placement === 'INCENTIVE' && offer.incentiveActive !== false && offer.status !== 'PAUSED')
        .map((offer) => offer.id)
      setActiveIncentiveOfferIds(activeIds)
      try {
        window.localStorage.setItem(customOffersStorageKey, JSON.stringify(offers))
        window.localStorage.setItem(activeIncentiveOffersStorageKey, JSON.stringify(activeIds))
        window.localStorage.setItem(campaignOverridesStorageKey, JSON.stringify([]))
        window.localStorage.setItem(deletedCampaignsStorageKey, JSON.stringify([]))
      } catch { /* ignore */ }
    }

    const loadCatalog = async () => {
      try {
        const response = await fetch('/api/campaigns', { credentials: 'include', cache: 'no-store' })
        if (!response.ok) throw new Error('catalog_unavailable')
        const payload = await response.json() as { offers?: CampaignOffer[] }
        const remoteOffers = withoutLegacyCrackBountyDemoOffers(
          Array.isArray(payload.offers) ? payload.offers.filter(isOffer) : [],
        )

        // Migrate only manager-created local offers (never the old Crack Bounty demo catalog).
        const localOffers = withoutLegacyCrackBountyDemoOffers(readLocalOffers())
        if (!remoteOffers.length && localOffers.length) {
          const migrate = await fetch('/api/campaigns', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              offers: localOffers.map((offer) => ({
                ...offer,
                incentiveActive: offer.placement === 'INCENTIVE'
                  ? (offer.incentiveActive !== false)
                  : false,
              })),
            }),
          })
          if (migrate.ok) {
            const migrated = await migrate.json() as { offers?: CampaignOffer[] }
            if (!cancelled) {
              applyOffers(withoutLegacyCrackBountyDemoOffers(
                Array.isArray(migrated.offers) ? migrated.offers.filter(isOffer) : localOffers,
              ))
            }
            return
          }
        }

        if (!cancelled) applyOffers(remoteOffers)
      } catch {
        // Fall back to local-only so the manager still sees what they just created offline.
        if (!cancelled) applyOffers(withoutLegacyCrackBountyDemoOffers(readLocalOffers()))
      }
    }

    try {
      const savedLockers = window.localStorage.getItem(contentLockersStorageKey)
      const savedWalls = window.localStorage.getItem(offerwallsStorageKey)
      setContentLockers(parseToolList(savedLockers ? JSON.parse(savedLockers) as unknown : [], 'locker'))
      setOfferwalls(parseToolList(savedWalls ? JSON.parse(savedWalls) as unknown : [], 'offerwall'))
    } catch {
      setContentLockers([])
      setOfferwalls([])
    }

    void (async () => {
      try {
        const response = await fetch('/api/incentive-tools', { credentials: 'include', cache: 'no-store' })
        if (!response.ok) return
        const payload = await response.json() as { tools?: IncentiveToolRecord[] }
        const tools = Array.isArray(payload.tools) ? payload.tools : []
        const localLockers = parseToolList(
          window.localStorage.getItem(contentLockersStorageKey) ? JSON.parse(window.localStorage.getItem(contentLockersStorageKey) as string) as unknown : [],
          'locker',
        )
        const localWalls = parseToolList(
          window.localStorage.getItem(offerwallsStorageKey) ? JSON.parse(window.localStorage.getItem(offerwallsStorageKey) as string) as unknown : [],
          'offerwall',
        )
        const localTools = [...localLockers, ...localWalls]
        for (const tool of localTools) {
          if (!tools.some((savedTool) => savedTool.id === tool.id)) {
            await fetch('/api/incentive-tools', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tool }),
            })
          }
        }
        const mergedTools = [
          ...tools,
          ...localTools.filter((tool) => !tools.some((savedTool) => savedTool.id === tool.id)),
        ]
        const lockers = mergedTools.filter((tool) => tool.kind === 'locker')
        const walls = mergedTools.filter((tool) => tool.kind === 'offerwall')
        if (!cancelled) {
          setContentLockers(lockers)
          setOfferwalls(walls)
          writeJson(contentLockersStorageKey, lockers)
          writeJson(offerwallsStorageKey, walls)
        }
      } catch {
        // Browser storage remains the fallback for existing sessions.
      }
    })()

    void loadCatalog()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    setAppOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    // Match Crack Bounty: new Typed(".new-updates", { strings, typeSpeed: 70, loop: true })
    // Typed.js defaults: backSpeed: 0, backDelay: 700
    let messageIndex = 0
    let characterIndex = 0
    let deleting = false
    let timer = 0
    let cancelled = false

    const humanize = (speed: number) => Math.round(Math.random() * speed / 2) + speed

    const tick = () => {
      if (cancelled) return
      const fullHtml = topbarUpdateStrings[messageIndex]
      const fullLen = visibleHtmlLength(fullHtml)

      if (deleting) {
        characterIndex = Math.max(0, characterIndex - 1)
        setTickerHtml(sliceHtmlByVisibleChars(fullHtml, characterIndex))
        setTickerTyping(true)
        if (characterIndex === 0) {
          deleting = false
          messageIndex = (messageIndex + 1) % topbarUpdateStrings.length
          timer = window.setTimeout(tick, humanize(0))
          return
        }
        timer = window.setTimeout(tick, humanize(0))
        return
      }

      characterIndex = Math.min(fullLen, characterIndex + 1)
      setTickerHtml(sliceHtmlByVisibleChars(fullHtml, characterIndex))
      if (characterIndex === fullLen) {
        setTickerTyping(false)
        deleting = true
        timer = window.setTimeout(tick, 700)
        return
      }
      setTickerTyping(true)
      timer = window.setTimeout(tick, humanize(70))
    }

    timer = window.setTimeout(tick, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    let active = true
    const applyProfile = (profile: AccountDetailsProfile & {
      publisherNumber?: number | null
      createdAt?: string | null
      lastLogin?: string | null
    }) => {
      setAccountDetails({
        firstName: profile.firstName || '',
        lastName: profile.lastName || '',
        email: profile.email || '',
        address: profile.address || '',
        city: profile.city || '',
        state: profile.state || '',
        zipCode: profile.zipCode || '',
        country: profile.country || '',
        companyName: profile.companyName || '',
        companyAddress: profile.companyAddress || '',
        companyCity: profile.companyCity || '',
        companyState: profile.companyState || '',
        companyZipCode: profile.companyZipCode || '',
        companyCountry: profile.companyCountry || '',
        leadNotifications: profile.leadNotifications !== false,
        campaignEmailUpdates: profile.campaignEmailUpdates !== false,
        marketplaceEpcLimitsByGeo: Object.entries(profile.marketplaceEpcLimitsByGeo || {})
          .sort(([first], [second]) => first.localeCompare(second))
          .map(([countryCode, limit]) => ({ countryCode, limit: String(limit) })),
        marketplaceEpcGeoLimitsEnabled: profile.marketplaceEpcGeoLimitsEnabled === true,
        marketplaceEpcLimitsAvailable: profile.marketplaceEpcLimitsAvailable === true,
      })
      setAccountProfile({
        publisherNumber: typeof profile.publisherNumber === 'number' ? profile.publisherNumber : null,
        createdAt: profile.createdAt ?? null,
        lastLogin: profile.lastLogin ?? null,
      })
      if (profile.firstName || profile.lastName) {
        setUserName([profile.firstName, profile.lastName].filter(Boolean).join(' '))
      }
      if (profile.email) setUserEmail(profile.email)
    }

    const userRequest = fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return
        const user = await response.json() as {
          id?: string
          email?: string | null
          fullName?: string | null
          username?: string
          role?: 'MANAGER' | 'PUBLISHER'
          publisherNumber?: number | null
          createdAt?: string | null
          lastLogin?: string | null
        }
        if (!active) return
        setUserId(user.id ?? null)
        setUserEmail(user.email ?? null)
        setUserName((current) => current || user.fullName?.trim() || user.username || user.email || '')
        setUserRole(user.role === 'MANAGER' ? 'MANAGER' : 'PUBLISHER')
        setAccountProfile({
          publisherNumber: typeof user.publisherNumber === 'number' ? user.publisherNumber : null,
          createdAt: user.createdAt ?? null,
          lastLogin: user.lastLogin ?? null,
        })
        const parts = (user.fullName || '').trim().split(/\s+/).filter(Boolean)
        setAccountDetails((current) => ({
          ...current,
          firstName: current.firstName || parts[0] || '',
          lastName: current.lastName || parts.slice(1).join(' ') || '',
          email: current.email || user.email || '',
        }))
      })
    const profileRequest = fetch('/api/account/profile', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return
        const data = await response.json() as {
          profile?: AccountDetailsProfile & {
            publisherNumber?: number | null
            createdAt?: string | null
            lastLogin?: string | null
          }
        }
        if (!active || !data.profile) return
        applyProfile(data.profile)
      })
    void Promise.all([userRequest, profileRequest])
      .catch((requestError: unknown) => {
        console.error('Unable to load the dashboard account profile:', requestError)
      })
    return () => { active = false }
  }, [])

  const loadOfferApplications = async (role: 'MANAGER' | 'PUBLISHER') => {
    const response = await fetch('/api/offer-applications', {
      credentials: 'include',
      cache: 'no-store',
    })
    if (!response.ok) return
    const data = await response.json() as { applications?: OfferApplicationRecord[] }
    const applications = Array.isArray(data.applications) ? data.applications : []
    setOfferApplications(applications)
    if (role === 'MANAGER') {
      setApprovalCounts({
        ALL: applications.length,
        PENDING: applications.filter((item) => item.status === 'PENDING').length,
        APPROVED: applications.filter((item) => item.status === 'APPROVED').length,
        REJECTED: applications.filter((item) => item.status === 'REJECTED').length,
      })
    }
  }

  const loadPublisherAccounts = async () => {
    const params = new URLSearchParams()
    if (publisherSearch.trim()) params.set('q', publisherSearch.trim())
    const query = params.toString() ? `?${params.toString()}` : ''
    const response = await fetch(`/api/publishers${query}`, {
      credentials: 'include',
      cache: 'no-store',
    })
    if (!response.ok) return
    const data = await response.json() as { publishers?: PublisherAccountRecord[] }
    const publishers = Array.isArray(data.publishers) ? data.publishers : []
    setPublisherAccounts(publishers)
    setPublisherCounts({
      ALL: publishers.length,
      PENDING: publishers.filter((item) => item.status === 'PENDING').length,
      ACTIVE: publishers.filter((item) => item.status === 'ACTIVE').length,
      DISABLED: publishers.filter((item) => item.status === 'DISABLED').length,
      REJECTED: publishers.filter((item) => item.status === 'REJECTED').length,
    })
  }

  useEffect(() => {
    if (!userRole) return
    let active = true
    loadOfferApplications(userRole)
      .catch((requestError: unknown) => {
        console.error('Unable to load offer applications:', requestError)
        if (active) {
          setOfferApplications([])
          setApprovalCounts({ ALL: 0, PENDING: 0, APPROVED: 0, REJECTED: 0 })
        }
      })
    return () => { active = false }
  }, [userRole, pathname])

  useEffect(() => {
    if (userRole !== 'MANAGER' || pathname !== '/account/publishers') return
    let active = true
    loadPublisherAccounts()
      .catch((requestError: unknown) => {
        console.error('Unable to load publishers:', requestError)
        if (active) {
          setPublisherAccounts([])
          setPublisherCounts({ ALL: 0, PENDING: 0, ACTIVE: 0, DISABLED: 0, REJECTED: 0 })
        }
      })
    return () => { active = false }
  }, [userRole, pathname])

  useEffect(() => {
    if (userRole !== 'MANAGER' || pathname !== '/smartlink') return
    let active = true
    setSmartlinkOffersLoading(true)
    setSmartlinkOffersLoaded(false)
    setSmartlinkOffersError('')

    fetch('/api/smartlink-offers', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json() as { offerIds?: unknown; error?: string }
        if (!response.ok) throw new Error(payload.error || 'Unable to load Smartlink offers')
        if (active) {
          setSmartlinkOfferIds(Array.isArray(payload.offerIds)
            ? payload.offerIds.filter((id): id is string => typeof id === 'string')
            : [])
          setSmartlinkOffersLoaded(true)
        }
      })
      .catch((loadError: unknown) => {
        console.error('Unable to load Smartlink offers:', loadError)
        if (active) {
          setSmartlinkOffersError(loadError instanceof Error ? loadError.message : 'Unable to load Smartlink offers')
        }
      })
      .finally(() => {
        if (active) setSmartlinkOffersLoading(false)
      })

    return () => { active = false }
  }, [userRole, pathname])

  useEffect(() => {
    if ((userRole !== 'PUBLISHER' && userRole !== 'MANAGER') || pathname !== '/smartlink') return
    let active = true
    setPublisherSmartlinksLoading(true)
    setPublisherSmartlinkError('')
    setPublisherSmartlinkOfferSaveError('')
    setPublisherSmartlinkAvailableOfferIds([])
    setPublisherSmartlinkOfferIds([])
    setSavedPublisherSmartlinkOfferIds([])

    fetch('/api/smartlinks', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json() as {
          links?: PublisherSmartlinkRecord[]
          availableOfferIds?: unknown
          offerIds?: unknown
          error?: string
        }
        if (
          !response.ok
          || !Array.isArray(payload.links)
          || !Array.isArray(payload.availableOfferIds)
          || !Array.isArray(payload.offerIds)
        ) {
          throw new Error(payload.error || 'Unable to load your Smartlinks')
        }
        if (active) {
          const availableIds = payload.availableOfferIds.filter((id): id is string => typeof id === 'string')
          const selectedIds = payload.offerIds.filter((id): id is string => typeof id === 'string')
          setPublisherSmartlinks(payload.links)
          setPublisherSmartlinkAvailableOfferIds(availableIds)
          setPublisherSmartlinkOfferIds(selectedIds)
          setSavedPublisherSmartlinkOfferIds(selectedIds)
        }
      })
      .catch((loadError: unknown) => {
        console.error('Unable to load Smartlinks:', loadError)
        if (active) {
          setPublisherSmartlinks([])
          setPublisherSmartlinkAvailableOfferIds([])
          setPublisherSmartlinkOfferIds([])
          setSavedPublisherSmartlinkOfferIds([])
          setPublisherSmartlinkError(loadError instanceof Error ? loadError.message : 'Unable to load your Smartlinks')
        }
      })
      .finally(() => {
        if (active) setPublisherSmartlinksLoading(false)
      })

    return () => { active = false }
  }, [userRole, pathname])

  useEffect(() => {
    if (!openPublisherSmartlinkActionsId) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-publisher-smartlink-menu]')) {
        setOpenPublisherSmartlinkActionsId(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPublisherSmartlinkActionsId(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openPublisherSmartlinkActionsId])

  useEffect(() => {
    if (!publisherSmartlinkRemoveRequest) return

    const previousOverflow = document.body.style.overflow
    const previouslyFocusedElement = document.activeElement
    const removeTrigger = publisherSmartlinkRemoveTriggerRef.current
    const handleKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!deletingPublisherSmartlinkRef.current && !bulkRemovingPublisherSmartlinksRef.current) {
          setPublisherSmartlinkRemoveRequest(null)
        }
        return
      }
      if (event.key !== 'Tab') return

      const buttons = publisherSmartlinkRemoveDialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      if (!buttons?.length) return
      const firstButton = buttons[0]
      const lastButton = buttons[buttons.length - 1]
      if (event.shiftKey && (document.activeElement === firstButton || !publisherSmartlinkRemoveDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        lastButton.focus()
      } else if (!event.shiftKey && (document.activeElement === lastButton || !publisherSmartlinkRemoveDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        firstButton.focus()
      }
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyboard)
    publisherSmartlinkRemoveCancelRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyboard)
      if (removeTrigger && document.contains(removeTrigger)) {
        removeTrigger.focus()
      } else if (
        previouslyFocusedElement instanceof HTMLElement
        && previouslyFocusedElement !== document.body
        && document.contains(previouslyFocusedElement)
      ) {
        previouslyFocusedElement.focus()
      } else {
        document.querySelector<HTMLButtonElement>('[data-publisher-smartlink-menu] button[aria-haspopup="menu"]')?.focus()
      }
    }
  }, [publisherSmartlinkRemoveRequest])

  useEffect(() => {
    if (!publisherSmartlinkResetRequest) return

    const previousOverflow = document.body.style.overflow
    const previouslyFocusedElement = document.activeElement
    const resetTrigger = publisherSmartlinkResetTriggerRef.current
    const selectAllFallback = publisherSmartlinkSelectAllRef.current
    const handleKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPublisherSmartlinkResetRequest(null)
        return
      }
      if (event.key !== 'Tab') return

      const buttons = publisherSmartlinkResetDialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      if (!buttons?.length) return
      const firstButton = buttons[0]
      const lastButton = buttons[buttons.length - 1]
      if (event.shiftKey && (document.activeElement === firstButton || !publisherSmartlinkResetDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        lastButton.focus()
      } else if (!event.shiftKey && (document.activeElement === lastButton || !publisherSmartlinkResetDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        firstButton.focus()
      }
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyboard)
    publisherSmartlinkResetCancelRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyboard)
      if (resetTrigger && document.contains(resetTrigger)) {
        resetTrigger.focus()
      } else if (
        previouslyFocusedElement instanceof HTMLElement
        && previouslyFocusedElement !== document.body
        && document.contains(previouslyFocusedElement)
      ) {
        previouslyFocusedElement.focus()
      } else {
        selectAllFallback?.focus()
      }
    }
  }, [publisherSmartlinkResetRequest])

  useEffect(() => {
    const activeFeaturedCampaigns = featuredCampaignsFromOffers(
      [...seedCampaignOffers, ...seedIncentiveOffers, ...customCampaignOffers]
        .filter((campaign) => !deletedCampaignIds.includes(campaign.id))
        .map((campaign) => mergeCampaignOverride(campaign, managedCampaignOverrides.find((override) => override.id === campaign.id))),
    )
    if (activeFeaturedCampaigns.length < 2) {
      setCampaignIndex(0)
      setPreviousCampaignIndex(null)
      return
    }

    const timer = window.setTimeout(() => {
      setPreviousCampaignIndex(campaignIndex % activeFeaturedCampaigns.length)
      setCampaignMotion('left')
      setCampaignIndex((index) => (index + 1) % activeFeaturedCampaigns.length)
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [campaignIndex, customCampaignOffers, managedCampaignOverrides, deletedCampaignIds])

  useEffect(() => {
    if (previousCampaignIndex === null) return
    const timer = window.setTimeout(() => setPreviousCampaignIndex(null), 600)
    return () => window.clearTimeout(timer)
  }, [campaignIndex, previousCampaignIndex])

  useEffect(() => {
    const detailId = pathname.split('/').pop() || ''
    const incentiveDetail = customCampaignOffers.some((offer) => offer.id === detailId && offer.placement === 'INCENTIVE')
    const activeGroup = menuGroups.find(({ items }) => items.some((item) => isMenuItemActive(pathname, item.href, { incentiveDetail })))?.label
    if (activeGroup) {
      setOpenGroups((groups) => groups.includes(activeGroup) ? groups : [...groups, activeGroup])
    }
  }, [pathname, customCampaignOffers])

  useEffect(() => {
    setMobileNavOpen(false)
    if (isTouchDesktopViewport()) setDesktopSidebarHidden(true)
    try {
      const storedNotice = window.sessionStorage.getItem(DASHBOARD_NOTICE_KEY)
      if (storedNotice) {
        setPageNotice(storedNotice)
        // Keep briefly so React Strict Mode remounts still see it.
        window.setTimeout(() => {
          try { window.sessionStorage.removeItem(DASHBOARD_NOTICE_KEY) } catch { /* ignore */ }
        }, 250)
      } else {
        setPageNotice('')
      }
    } catch {
      setPageNotice('')
    }
    setTrackingSubIds(['', '', ''])
    setGeneratedTrackingUrl('')
    setTrackingMessage('')
    setCampaignPreviewOpen(false)
  }, [pathname])

  useEffect(() => {
    if (pathname === '/tools/api') {
      router.replace('/tools/postback')
    }
  }, [pathname, router])

  const toggleSidebar = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setMobileNavOpen((open) => !open)
      return
    }
    setDesktopSidebarHidden(!desktopSidebarHidden)
  }

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 760px)')
    const updateViewport = () => {
      setIsMobileViewport(mobileViewport.matches)
      setMobileNavOpen(false)
      if (mobileViewport.matches) {
        setDesktopSidebarHidden(false)
      } else if (isTouchDesktopViewport()) {
        setDesktopSidebarHidden(true)
      }
    }
    updateViewport()
    mobileViewport.addEventListener('change', updateViewport)
    return () => mobileViewport.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    if (!mobileNavOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [mobileNavOpen])

  useEffect(() => {
    if (!campaignPreviewOpen) return

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCampaignPreviewOpen(false)
      }
    }

    document.addEventListener('keydown', closeOnEscape)
    campaignDialogCloseRef.current?.focus()
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [campaignPreviewOpen])

  useEffect(() => {
    if (!conversionToReverse) return

    const previousOverflow = document.body.style.overflow
    const previouslyFocusedElement = document.activeElement
    const closeOnKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setConversionToReverse(null)
        return
      }
      if (event.key !== 'Tab') return

      const buttons = conversionReversalDialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      if (!buttons?.length) return
      const firstButton = buttons[0]
      const lastButton = buttons[buttons.length - 1]
      if (event.shiftKey && (document.activeElement === firstButton || !conversionReversalDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        lastButton.focus()
      } else if (!event.shiftKey && (document.activeElement === lastButton || !conversionReversalDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        firstButton.focus()
      }
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeOnKeyboard)
    conversionReversalCancelRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnKeyboard)
      if (previouslyFocusedElement instanceof HTMLElement) previouslyFocusedElement.focus()
    }
  }, [conversionToReverse])

  useEffect(() => {
    if (!showCampaignDeleteConfirm) return

    const previousOverflow = document.body.style.overflow
    const previouslyFocusedElement = document.activeElement
    const deleteTriggerElement = campaignDeleteConfirmTriggerRef.current
    const selectAllElement = selectAllCampaignsRef.current
    const handleKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!deletingCampaignOffersRef.current) setShowCampaignDeleteConfirm(false)
        return
      }
      if (event.key !== 'Tab') return

      const buttons = campaignDeleteConfirmDialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      if (!buttons?.length) return
      const firstButton = buttons[0]
      const lastButton = buttons[buttons.length - 1]
      if (event.shiftKey && (document.activeElement === firstButton || !campaignDeleteConfirmDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        lastButton.focus()
      } else if (!event.shiftKey && (document.activeElement === lastButton || !campaignDeleteConfirmDialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        firstButton.focus()
      }
    }

    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyboard)
    campaignDeleteConfirmCancelRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyboard)
      if (previouslyFocusedElement instanceof HTMLElement && document.contains(previouslyFocusedElement)) {
        previouslyFocusedElement.focus()
      } else if (deleteTriggerElement && document.contains(deleteTriggerElement)) {
        deleteTriggerElement.focus()
      } else {
        if (selectAllElement && document.contains(selectAllElement)) selectAllElement.focus()
      }
    }
  }, [showCampaignDeleteConfirm])

  useEffect(() => {
    setWizardStep(0)
    setPageNotice('')
    setCopiedToolId(null)

    const lockerEdit = pathname.match(/^\/contentlocker\/edit\/([^/]+)$/)
    const wallEdit = pathname.match(/^\/offerwall\/edit\/([^/]+)$/)
    const isLockerNew = pathname === '/contentlocker/new'
    const isWallNew = pathname === '/offerwall/new'

    if (lockerEdit) {
      const tool = contentLockers.find((item) => item.id === lockerEdit[1])
      setEditingToolId(tool?.id ?? null)
      setWizardFields(tool ? { ...defaultLockerFields, ...tool.fields } : { ...defaultLockerFields })
      setWizardToggles(tool?.toggles ?? { ...defaultLockerToggles })
      setWizardSelectedOfferIds(tool?.selectedOfferIds ?? [])
      return
    }
    if (wallEdit) {
      const tool = offerwalls.find((item) => item.id === wallEdit[1])
      setEditingToolId(tool?.id ?? null)
      setWizardFields(tool ? { ...defaultOfferwallFields, ...tool.fields } : { ...defaultOfferwallFields })
      setWizardToggles(tool?.toggles ?? { ...defaultOfferwallToggles })
      setWizardSelectedOfferIds(tool?.selectedOfferIds ?? [])
      return
    }
    if (isLockerNew) {
      setEditingToolId(null)
      setWizardFields({ ...defaultLockerFields })
      setWizardToggles({ ...defaultLockerToggles })
      setWizardSelectedOfferIds([])
      return
    }
    if (isWallNew) {
      setEditingToolId(null)
      setWizardFields({ ...defaultOfferwallFields })
      setWizardToggles({ ...defaultOfferwallToggles })
      setWizardSelectedOfferIds([])
      return
    }

    setEditingToolId(null)
    setWizardFields({})
    setWizardToggles({ showLock: true, roundCurrency: true, hideCurrency: false })
    setWizardSelectedOfferIds([])
  }, [pathname, contentLockers, offerwalls])

  useEffect(() => {
    if ((pathname === '/campaigns/add' || pathname === '/campaigns/approvals' || pathname === '/account/publishers') && userRole === 'PUBLISHER') {
      router.replace('/campaigns/browse')
    }
  }, [pathname, userRole, router])

  useEffect(() => {
    if ((!isSupportPage && !supportMessengerOpen) || !userRole) return
    let active = true
    setSupportLoading(true)
    const query = selectedSupportId && (userRole === 'MANAGER' || userRole === 'PUBLISHER')
      ? `?conversationId=${encodeURIComponent(selectedSupportId)}`
      : ''
    fetch(`/api/support${query}`, { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return
        const data = await response.json() as {
          conversation?: SupportConversationRecord | null
          conversations?: SupportConversationRecord[]
        }
        if (!active) return
        if (userRole === 'MANAGER') {
          if (selectedSupportId && data.conversation) {
            setSupportConversation(data.conversation)
          } else if (Array.isArray(data.conversations)) {
            setSupportConversations(data.conversations)
            if (!selectedSupportId && data.conversations[0]) {
              setSelectedSupportId(data.conversations[0].id)
            }
          }
        } else if (selectedSupportId && data.conversation) {
          setSupportConversation(data.conversation)
          setSupportConversations((current) => {
            const without = current.filter((item) => item.id !== data.conversation!.id)
            return sortSupportConversations([data.conversation!, ...without])
          })
        } else if (Array.isArray(data.conversations)) {
          setSupportConversations(data.conversations)
          if (!supportComposerNew) {
            setSupportConversation(data.conversations[0] ?? null)
          }
        } else {
          setSupportConversation(data.conversation ?? null)
        }
      })
      .catch((requestError: unknown) => {
        console.error('Unable to load support:', requestError)
      })
      .finally(() => {
        if (active) setSupportLoading(false)
      })
    return () => { active = false }
  }, [isSupportPage, supportMessengerOpen, userRole, selectedSupportId, supportComposerNew])

  useEffect(() => {
    const thread = supportPopupThreadRef.current || supportThreadRef.current
    if (!thread) return
    thread.scrollTop = thread.scrollHeight
  }, [supportConversation?.messages.length, supportMessengerOpen, supportManagerPane])

  useEffect(() => {
    if (!supportMessengerOpen) return
    const tick = () => setSupportClockMs(Date.now())
    tick()
    const timer = window.setInterval(tick, 60000)
    return () => window.clearInterval(timer)
  }, [supportMessengerOpen])

  useEffect(() => {
    if (pathname !== '/tools/postback' && pathname !== '/payments') return
    let active = true
    setMarketplacePostbackLoading(true)
    setMarketplacePostbackLoadError('')
    void fetch('/api/postback/config', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) {
          const payload = await response.json().catch(() => null) as { error?: string } | null
          throw new Error(payload?.error || 'Unable to load postback settings.')
        }
        return response.json() as Promise<{
          role?: string
          isActive?: boolean
          url?: string
          marketplaces?: MarketplacePostbackRecord[]
        }>
      })
      .then((data) => {
        if (!active || !data) return
        if (data.role === 'MANAGER') {
          setMarketplacePostbacks(data.marketplaces || [])
        }
        if (data.role === 'PUBLISHER') {
          if (typeof data.url === 'string') {
            setPostbackUrl(data.url)
            setSavedPostbackUrl(data.url)
            setPostbackEnabled(Boolean(data.url.trim()) && data.isActive !== false)
          } else {
            setPostbackEnabled(false)
          }
        }
      })
      .catch((requestError: unknown) => {
        console.error('Unable to load postback config:', requestError)
        if (active) setMarketplacePostbackLoadError('Unable to load postback settings. Refresh and try again.')
      })
      .finally(() => {
        if (active) setMarketplacePostbackLoading(false)
      })
    return () => { active = false }
  }, [pathname])

  useEffect(() => {
    const offerMatch = pathname.match(/^\/campaigns\/(\d+)$/)
    const offerId = offerMatch?.[1]
    if (!offerId || accountProfile.publisherNumber == null) return
    setGeneratedTrackingUrl(buildPublisherTrackingUrl({
      publisherId: accountProfile.publisherNumber,
      offerId,
      subId1: trackingSubIds[0],
      subId2: trackingSubIds[1],
      subId3: trackingSubIds[2],
    }))
  }, [pathname, accountProfile.publisherNumber, trackingSubIds])

  useEffect(() => {
    const textarea = trackingUrlTextareaRef.current
    const container = textarea?.parentElement
    if (!textarea || !container) return

    const resizeToContent = () => {
      textarea.style.height = 'auto'
      const borderHeight = textarea.offsetHeight - textarea.clientHeight
      textarea.style.height = `${textarea.scrollHeight + borderHeight}px`
    }

    resizeToContent()

    let containerWidth = container.getBoundingClientRect().width
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === containerWidth) return
      containerWidth = entry.contentRect.width
      resizeToContent()
    })
    observer.observe(container)

    return () => observer.disconnect()
  }, [generatedTrackingUrl])

  useEffect(() => {
    if (pathname !== '/dashboard') return
    let active = true
    void fetch('/api/analytics/overview', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null
        return response.json() as Promise<{
          today?: {
            revenue: number
            conversions: number
            clicks: number
            avgEpc: number
            convRate: number
            monthRevenue: number
          }
          hourly?: Array<{ hour: number; clicks: number; conversions: number; revenue: number }>
          recentConversions?: Array<{
            id: string
            offerId: string | null
            campaign: string
            payout: number
            country: string
            subId: string
            createdAt: string
            status: string
          }>
        }>
      })
      .then((data) => {
        if (!active || !data) return
        if (data.today) setDashboardStats(data.today)
        if (Array.isArray(data.hourly) && data.hourly.length === 24) {
          setDashboardHourly({
            clicks: data.hourly.map((row) => row.clicks),
            conversions: data.hourly.map((row) => row.conversions),
            revenue: data.hourly.map((row) => row.revenue),
          })
        }
        if (Array.isArray(data.recentConversions)) setRecentConversions(data.recentConversions)
      })
      .catch((requestError: unknown) => {
        console.error('Unable to load dashboard analytics:', requestError)
      })
    return () => { active = false }
  }, [pathname])

  useEffect(() => {
    if (!pathname.startsWith('/reports/')) return
    const defaultDates = pathname === '/reports/daily' ? initialReportDates : todayReportDates
    setReportStartDate(defaultDates.start)
    setReportEndDate(defaultDates.end)
    setReportPresetLabel(pathname === '/reports/daily' ? 'Last 7 Days' : 'Today')
    setReportDateMode('default')
    setShowReportDates(false)
  }, [pathname, initialReportDates, todayReportDates])

  useEffect(() => {
    const reportType = pathname.startsWith('/reports/')
      ? pathname.replace('/reports/', '')
      : ''
    if (!reportType) {
      setReportData(null)
      return
    }
    let active = true
    const params = new URLSearchParams({ type: reportType })
    const shouldFilterByDate = reportDateMode !== 'all-time'
    if (shouldFilterByDate) {
      params.set('from', reportStartDate)
      params.set('to', reportEndDate)
    } else {
      params.set('allTime', '1')
    }
    void fetch(`/api/analytics/reports?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) return null
        return response.json() as Promise<{
          rows?: Array<Record<string, string | number>>
          totals?: { revenue: number; clicks: number; leads: number; epc: number; cr: number } | null
          chartLabels?: string[]
          chartClicks?: number[]
          chartConversions?: number[]
          chartRevenue?: number[]
        }>
      })
      .then((data) => {
        if (!active || !data) return
        setReportData({
          rows: Array.isArray(data.rows) ? data.rows : [],
          totals: data.totals ?? null,
          chartLabels: Array.isArray(data.chartLabels) ? data.chartLabels : [],
          chartClicks: Array.isArray(data.chartClicks) ? data.chartClicks : [],
          chartConversions: Array.isArray(data.chartConversions) ? data.chartConversions : [],
          chartRevenue: Array.isArray(data.chartRevenue) ? data.chartRevenue : [],
        })
      })
      .catch((requestError: unknown) => {
        console.error('Unable to load report analytics:', requestError)
      })
    return () => { active = false }
  }, [pathname, reportStartDate, reportEndDate, reportDateMode])

  useEffect(() => {
    if (pathname === '/incentive_offers') {
      setCampaignSort({ key: 'featured', direction: 'asc' })
      setCampaignPage(1)
    } else if (pathname === '/campaigns/browse' || pathname === '/campaigns/new') {
      setCampaignSort({ key: 'id', direction: 'desc' })
      setCampaignPage(1)
    }
  }, [pathname])

  useEffect(() => {
    if (pathname !== '/campaigns/add') {
      setEditingOfferId(null)
      setOfferPlacement('STANDARD')
      return
    }

    const searchParams = new URLSearchParams(window.location.search)
    const offerId = searchParams.get('edit')
    const nextPlacement = searchParams.get('placement') === 'incentive' ? 'INCENTIVE' : 'STANDARD'
    setOfferPlacement(nextPlacement)
    setEditingOfferId(offerId)
    setOfferFormError('')
    setGeoSearch('')
    setImagePreviewState('idle')
    if (!offerId) {
      setOfferDraft(nextPlacement === 'INCENTIVE' ? initialIncentiveOfferDraft : initialOfferDraft)
    }
  }, [pathname])

  useEffect(() => {
    if (!editingOfferId) return
    if (userRole !== 'MANAGER') {
      if (userRole === 'PUBLISHER') router.replace('/campaigns/browse')
      return
    }

    const sourceOffer = [...allSeedCampaignOffers, ...customCampaignOffers].find((offer) => offer.id === editingOfferId)
    const override = managedCampaignOverrides.find((candidate) => candidate.id === editingOfferId)
    const offer = sourceOffer ? mergeCampaignOverride(sourceOffer, override) : undefined
    if (!offer || deletedCampaignIds.includes(editingOfferId)) {
      setOfferFormError('This offer is no longer available to edit.')
      return
    }

    const geos = offer.countries?.length ? offer.countries : [offer.country]
    const nextImage = offer.imageSource
      || new URL(
        offer.placement === 'INCENTIVE' ? `/affmine/preview_i/${offer.id}.png` : `/affmine/campaigns/${offer.id}.png`,
        window.location.origin,
      ).toString()
    setImagePreviewState(nextImage ? 'loading' : 'idle')
    setOfferDraft({
      ...offer,
      payout: String(offer.payout),
      offerTypes: offer.offerTypes?.length
        ? offer.offerTypes
        : (offer.placement === 'INCENTIVE' ? ['CPI'] : ['CPL', 'SOI']),
      requiresApproval: offer.placement === 'INCENTIVE' ? false : offerRequiresApproval(offer),
      device: getCampaignDevices(offer),
      country: geos[0] ?? offer.country,
      countries: geos,
      imageSource: nextImage,
      offerLink: offer.offerLink ?? '',
    })
    setOfferPlacement(offer.placement ?? (new URLSearchParams(window.location.search).get('placement') === 'incentive' ? 'INCENTIVE' : 'STANDARD'))
  }, [editingOfferId, userRole, customCampaignOffers, managedCampaignOverrides, deletedCampaignIds, router])

  useEffect(() => {
    if (!openOfferActionsId) return

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-offer-action-menu]')) {
        setOpenOfferActionsId(null)
        setOfferActionMenuPosition(null)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenOfferActionsId(null)
        setOfferActionMenuPosition(null)
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openOfferActionsId])

  useEffect(() => {
    // Crack Bounty Intercom without identity secret mounts a blank overlay that
    // blocks clicks. Tear it down and use the project Support messenger.
    shutdownIntercomMessenger()
  }, [])

  useEffect(() => {
    // Only boot Crack Bounty Intercom when identity hash is available.
    if (!intercomEnabled || !userId || !userRole) return
    let active = true
    const boot = async () => {
      let userHash: string | null = null
      try {
        const response = await fetch('/api/intercom/identity', { credentials: 'include', cache: 'no-store' })
        if (response.ok) {
          const data = await response.json() as { userHash?: string | null }
          userHash = data.userHash ?? null
        }
      } catch {
        // Identity hash required for this Intercom app; skip boot without it.
      }
      if (!active) return
      if (!userHash) {
        shutdownIntercomMessenger()
        return
      }
      bootIntercomMessenger({
        userId,
        name: userName,
        email: userEmail,
        createdAt: accountProfile.createdAt,
        publisherNumber: accountProfile.publisherNumber,
        managerName: 'John',
        totalPaid: '0',
        userHash,
      })
    }
    void boot()
    return () => { active = false }
  }, [intercomEnabled, userId, userRole, userName, userEmail, accountProfile.createdAt, accountProfile.publisherNumber])

  useEffect(() => {
    if (!isSupportPage) return
    // Crack Bounty Support opens the messenger popup (not a blank page).
    if (userRole === 'PUBLISHER') {
      router.replace('/dashboard')
    }
    window.setTimeout(() => {
      setSupportMessengerOpen(true)
    }, 80)
  }, [isSupportPage, userRole, router])

  const signOut = async () => {
    setIsSigningOut(true)
    setError('')
    try {
      shutdownIntercomMessenger()
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(result?.error || 'Unable to sign out. Please try again.')
      }
      router.replace('/login')
      router.refresh()
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Unable to sign out. Please try again.')
      setIsSigningOut(false)
    }
  }

  const toggleGroup = (label: string) => {
    setOpenGroups((groups) => groups.includes(label) ? groups.filter((group) => group !== label) : [...groups, label])
  }

  const moveCampaign = (direction: -1 | 1) => {
    if (featuredCampaigns.length < 2) return
    setPreviousCampaignIndex(campaignIndex % featuredCampaigns.length)
    setCampaignMotion(direction === 1 ? 'left' : 'right')
    setCampaignIndex((index) => (index + direction + featuredCampaigns.length) % featuredCampaigns.length)
  }

  const applyCampaignFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAppliedCampaignFilters(campaignFilters)
    setCampaignPage(1)
  }

  const resetCampaignFilters = () => {
    const emptyFilters = { country: 'All', device: 'All', category: 'All', type: 'All' }
    setCampaignFilters(emptyFilters)
    setAppliedCampaignFilters(emptyFilters)
    setCampaignSearch('')
    setCampaignPage(1)
  }

  const applyPublisherSmartlinkFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAppliedPublisherSmartlinkFilters(publisherSmartlinkFilters)
    setPublisherSmartlinkOfferPage(1)
  }

  const resetPublisherSmartlinkFilters = () => {
    const emptyFilters = { country: 'All', device: 'All', category: 'All', type: 'All', selection: 'All' }
    setPublisherSmartlinkFilters(emptyFilters)
    setAppliedPublisherSmartlinkFilters(emptyFilters)
    setPublisherSmartlinkOfferSearch('')
    setPublisherSmartlinkOfferPage(1)
  }

  const updateOfferDraft = (field: keyof OfferDraft, value: string) => {
    setOfferDraft((draft) => field === 'country'
      ? { ...draft, country: value, countries: value ? [value] : [] }
      : { ...draft, [field]: value })
    if (field === 'imageSource') setImagePreviewState(value.trim() ? 'loading' : 'idle')
  }

  const importAffmineOffer = (offer: AffmineOffer) => {
    if (offer.payout === null || offer.payout <= 0 || offer.currency !== 'USD' || !offer.trackingUrl) {
      setOfferFormError('This Affmine offer needs a valid USD payout and tracking link.')
      return
    }

    const isIncentive = offer.incentive
    const sourceDetails = `${offer.name} ${offer.category}`.toUpperCase()
    const typeOptions = isIncentive ? incentiveOfferTypeOptions : standardOfferTypeOptions
    const selectedTypes = typeOptions.filter((type) => sourceDetails.split(/[^A-Z0-9]+/).includes(type))
    const category = offerCategories.find((option) => (
      sourceDetails.toLowerCase().includes(option.toLowerCase())
    )) ?? (isIncentive ? 'App Install' : 'E-mail Submit')
    const imageSource = offer.previewUrl || (
      isIncentive
        ? `/affmine/preview_i/${encodeURIComponent(offer.id)}.png`
        : `/affmine/campaigns/${encodeURIComponent(offer.id)}.png`
    )
    const existingOffers = [...allSeedCampaignOffers, ...customCampaignOffers]
    const id = generateCampaignOfferIds(
      existingOffers.map((campaign) => campaign.id),
      1,
      [
        offer.id,
        ...existingOffers.map((campaign) => getAffmineSourceOfferId(campaign.offerLink ?? '') ?? ''),
      ],
    )[0]

    setOfferPlacement(isIncentive ? 'INCENTIVE' : 'STANDARD')
    setOfferDraft({
      ...(isIncentive ? initialIncentiveOfferDraft : initialOfferDraft),
      id,
      name: offer.name,
      payout: String(applyAffminePayoutReduction(offer.payout)),
      imageSource,
      offerTypes: selectedTypes.length ? selectedTypes : [isIncentive ? 'CPI' : 'CPL'],
      requiresApproval: !isIncentive,
      category,
      country: offer.countries[0] ?? '',
      countries: [...offer.countries],
      device: [...(isIncentive ? initialIncentiveOfferDraft.device : allOfferDevices)],
      description: offer.description,
      offerLink: offer.trackingUrl,
      marketplaceOfferId: offer.id,
    })
    setOfferFormError('')
    setImagePreviewState('loading')
    setAffminePickerOpen(false)
  }

  const importAffmineOffers = async (offers: AffmineOffer[]) => {
    if (userRole !== 'MANAGER') {
      throw new Error('Manager access is required to manage offers.')
    }

    const existingOffers = [...allSeedCampaignOffers, ...customCampaignOffers]
    const existingIds = new Set(existingOffers.map((offer) => offer.id))
    const existingAffmineIds = new Set(existingOffers.flatMap((offer) => [
      offer.id,
      getAffmineSourceOfferId(offer.offerLink ?? '') ?? '',
    ]))
    const uniqueOffers = offers.filter((offer, index): offer is AffmineOffer & { payout: number } => (
      !existingIds.has(offer.id)
      && !existingAffmineIds.has(offer.id)
      && offers.findIndex((candidate) => candidate.id === offer.id) === index
      && offer.payout !== null
      && offer.payout > 0
      && offer.currency === 'USD'
      && Boolean(offer.trackingUrl)
      && /^\d+$/.test(offer.id)
    ))
    if (!uniqueOffers.length) {
      throw new Error('No new importable offers were selected.')
    }

    const internalOfferIds = generateCampaignOfferIds(
      existingOffers.map((offer) => offer.id),
      uniqueOffers.length,
      [...existingAffmineIds, ...uniqueOffers.map((offer) => offer.id)],
    )
    const imported = uniqueOffers.map((offer, index) => {
      const isIncentive = offer.incentive
      const sourceDetails = `${offer.name} ${offer.category}`.toUpperCase()
      const types = (isIncentive ? incentiveOfferTypeOptions : standardOfferTypeOptions)
        .filter((offerType) => sourceDetails.split(/[^A-Z0-9]+/).includes(offerType))
      const category = offerCategories.find((option) => (
        sourceDetails.toLowerCase().includes(option.toLowerCase())
      )) ?? (isIncentive ? 'App Install' : 'E-mail Submit')
      const countries = offer.countries.length ? [...offer.countries] : ['GLOBAL']

      return {
        id: internalOfferIds[index],
        name: offer.name,
        payout: applyAffminePayoutReduction(offer.payout),
        country: countries[0],
        countries,
        imageSource: offer.previewUrl || (
          isIncentive
            ? `/affmine/preview_i/${encodeURIComponent(offer.id)}.png`
            : `/affmine/campaigns/${encodeURIComponent(offer.id)}.png`
        ),
        offerTypes: types.length ? types : [isIncentive ? 'CPI' : 'CPL'],
        requiresApproval: !isIncentive,
        category,
        device: isIncentive ? [...initialIncentiveOfferDraft.device] : [...allOfferDevices],
        description: offer.description,
        offerLink: offer.trackingUrl,
        marketplaceOfferId: offer.id,
        action: isIncentive ? 'View' : 'Apply',
        isHot: false,
        status: 'ACTIVE',
        placement: isIncentive ? 'INCENTIVE' : 'STANDARD',
        incentiveActive: isIncentive,
      }
    })

    const response = await fetch('/api/campaigns', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offers: imported }),
    })
    const payload = await response.json().catch(() => null) as {
      error?: string
      offers?: CampaignOffer[]
    } | null
    if (!response.ok) {
      throw new Error(payload?.error || 'Selected offers could not be saved.')
    }
    if (!Array.isArray(payload?.offers) || payload.offers.length !== imported.length) {
      throw new Error('The server did not confirm that all selected offers were added.')
    }

    const savedOffers = payload.offers
    setCustomCampaignOffers((current) => {
      const savedIds = new Set(savedOffers.map((offer) => offer.id))
      const next = [...current.filter((offer) => !savedIds.has(offer.id)), ...savedOffers]
      window.localStorage.setItem(customOffersStorageKey, JSON.stringify(next))
      return next
    })
    const savedIncentiveIds = savedOffers
      .filter((offer) => offer.placement === 'INCENTIVE' && offer.incentiveActive !== false)
      .map((offer) => offer.id)
    if (savedIncentiveIds.length) {
      setActiveIncentiveOfferIds((current) => {
        const next = [...new Set([...current, ...savedIncentiveIds])]
        window.localStorage.setItem(activeIncentiveOffersStorageKey, JSON.stringify(next))
        return next
      })
    }

    return savedOffers.length
  }

  const getDraftGeos = (draft: OfferDraft = offerDraft) => {
    if (draft.countries?.length) return draft.countries
    if (draft.country) return [draft.country]
    return []
  }

  const setDraftGeos = (geos: string[]) => {
    setOfferDraft((draft) => ({ ...draft, countries: geos, country: geos[0] ?? '' }))
  }

  const toggleDraftGeo = (geo: string) => {
    setOfferDraft((draft) => {
      const current = draft.countries?.length
        ? draft.countries
        : (draft.country ? [draft.country] : [])
      const next = current.includes(geo)
        ? current.filter((value) => value !== geo)
        : [...current, geo]
      return { ...draft, countries: next, country: next[0] ?? '' }
    })
  }

  const previewImageSrc = (() => {
    const raw = (offerDraft.imageSource ?? '').trim()
    if (!raw) return ''
    if (raw.startsWith('/') && !raw.startsWith('//')) return raw
    try {
      const parsed = new URL(raw)
      return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : ''
    } catch {
      return ''
    }
  })()

  const toggleOfferType = (type: string) => {
    setOfferDraft((draft) => ({
      ...draft,
      offerTypes: draft.offerTypes.includes(type)
        ? draft.offerTypes.filter((selectedType) => selectedType !== type)
        : [...draft.offerTypes, type],
    }))
  }

  const toggleOfferDevice = (device: string) => {
    setOfferDraft((draft) => ({
      ...draft,
      device: draft.device.includes(device)
        ? draft.device.filter((selectedDevice) => selectedDevice !== device)
        : [...draft.device, device],
    }))
  }

  const submitOffer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setOfferFormError('')

    if (userRole !== 'MANAGER') {
      setOfferFormError('Manager access is required to manage offers.')
      return
    }

    const id = offerDraft.id.trim()
    const name = offerDraft.name.trim()
    const payout = Number(offerDraft.payout)
    const imageSource = (offerDraft.imageSource ?? '').trim()
    const offerLink = (offerDraft.offerLink ?? '').trim()
    const marketplaceOfferId = (offerDraft.marketplaceOfferId ?? '').trim()
    const description = (offerDraft.description ?? '').trim()

    if (!/^\d+$/.test(id) || Number(id) <= 0) {
      setOfferFormError('Enter a numeric offer ID.')
      return
    }
    if ([...allSeedCampaignOffers, ...customCampaignOffers].some((campaign) => campaign.id === id && campaign.id !== editingOfferId)) {
      setOfferFormError('An offer with this ID already exists.')
      return
    }
    if (!name || !Number.isFinite(payout) || payout <= 0 || !description || offerDraft.device.length === 0 || !imageSource || (!editingOfferId && !offerLink)) {
      setOfferFormError('Complete the required offer details and select at least one device.')
      return
    }
    const isValidHttpOrPath = (value: string) => {
      if (value.startsWith('/') && !value.startsWith('//')) return true
      try {
        return ['http:', 'https:'].includes(new URL(value).protocol)
      } catch {
        return false
      }
    }
    if (!isValidHttpOrPath(imageSource) || (offerLink && !isValidHttpOrPath(offerLink))) {
      setOfferFormError('Enter valid image and offer URLs (https://… or /affmine/…).')
      return
    }

    const sourceOffer = [...allSeedCampaignOffers, ...customCampaignOffers].find((campaign) => campaign.id === id)
    const override = managedCampaignOverrides.find((campaign) => campaign.id === id)
    const existingOffer = sourceOffer ? mergeCampaignOverride(sourceOffer, override) : undefined
    const placement = existingOffer?.placement ?? offerPlacement
    const isIncentive = placement === 'INCENTIVE'
    // Incentive catalog is Content Locker / OfferWall only — default open View, no Apply gate.
    const requiresApproval = isIncentive ? false : offerDraft.requiresApproval
    const selectedGeos = Array.from(new Set(
      (offerDraft.countries?.length
        ? offerDraft.countries
        : (offerDraft.country ? [offerDraft.country] : []))
        .map((geo) => geo.trim().toUpperCase())
        .filter(Boolean),
    ))
    if (!selectedGeos.length) {
      setOfferFormError('Select at least one geo.')
      return
    }
    const primaryCountry = selectedGeos[0]
    const newOffer: CampaignOffer = {
      ...offerDraft,
      id,
      name,
      payout,
      imageSource,
      offerLink,
      marketplaceOfferId,
      country: primaryCountry,
      countries: selectedGeos.length > 1 ? selectedGeos : undefined,
      category: offerDraft.category ?? (isIncentive ? 'App Install' : 'E-mail Submit'),
      description,
      requiresApproval,
      // Catalog access for publishers without an application: Apply if approval is required, otherwise open View.
      action: requiresApproval ? 'Apply' : 'View',
      isHot: existingOffer?.isHot ?? false,
      status: existingOffer?.status ?? 'ACTIVE',
      placement,
      incentiveActive: isIncentive ? (existingOffer?.incentiveActive !== false) : false,
      createdAt: existingOffer?.createdAt ?? new Date().toISOString(),
    }
    try {
      const saveResponse = await fetch(
        editingOfferId ? `/api/campaigns/${encodeURIComponent(id)}` : '/api/campaigns',
        {
          method: editingOfferId ? 'PATCH' : 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newOffer),
        },
      )
      if (!saveResponse.ok) {
        const payload = await saveResponse.json().catch(() => null) as { error?: string } | null
        setOfferFormError(payload?.error || 'Offer could not be saved.')
        return
      }
      const payload = await saveResponse.json() as { offer?: CampaignOffer; offers?: CampaignOffer[] }
      const savedOffer = payload.offer
        || (Array.isArray(payload.offers) ? payload.offers[0] : undefined)
        || newOffer
      const updatedOffers = [
        ...customCampaignOffers.filter((campaign) => campaign.id !== id),
        savedOffer,
      ]
      setCustomCampaignOffers(updatedOffers)
      window.localStorage.setItem(customOffersStorageKey, JSON.stringify(updatedOffers))
      if (isIncentive && savedOffer.incentiveActive !== false) {
        const nextActive = activeIncentiveOfferIds.includes(id) ? activeIncentiveOfferIds : [...activeIncentiveOfferIds, id]
        setActiveIncentiveOfferIds(nextActive)
        window.localStorage.setItem(activeIncentiveOffersStorageKey, JSON.stringify(nextActive))
      }
    } catch {
      setOfferFormError('Offer could not be saved. Check your connection and try again.')
      return
    }

    setOfferDraft(isIncentive ? initialIncentiveOfferDraft : initialOfferDraft)
    setEditingOfferId(null)
    setCampaignSearch('')
    setAppliedCampaignFilters({ country: 'All', device: 'All', category: 'All', type: 'All' })
    setCampaignFilters({ country: 'All', device: 'All', category: 'All', type: 'All' })
    setCampaignPage(1)
    router.push(isIncentive ? '/incentive_offers' : '/campaigns/browse')
  }

  const sortCampaignsBy = (key: 'id' | 'name' | 'payout') => {
    setCampaignSort((sort) => ({
      key,
      direction: sort.key === key && sort.direction === 'desc' ? 'asc' : 'desc',
    }))
  }

  const applyReportDates = (
    start = reportStartDate,
    end = reportEndDate,
    presetLabel = reportPresetLabel,
  ) => {
    setReportStartDate(start)
    setReportEndDate(end)
    setReportPresetLabel(presetLabel)
    setReportDateMode(presetLabel === 'All Time' ? 'all-time' : 'range')
    setShowReportDates(false)
  }

  const enteringFeaturedClass = campaignMotion === 'left'
    ? styles.featuredSlideEnterFromRight
    : styles.featuredSlideEnterFromLeft
  const exitingFeaturedClass = campaignMotion === 'left'
    ? styles.featuredSlideExitToLeft
    : styles.featuredSlideExitToRight
  const reportPage = reportPages[pathname]
  const reportPresets: readonly ReportDatePreset[] = pathname === '/reports/daily'
    ? reportRangePresets
    : [allTimeReportPreset, ...reportRangePresets]
  const reportPreset = reportDateMode === 'all-time'
    ? 'All Time'
    : reportDateMode === 'default'
      ? pathname === '/reports/daily' ? 'Last 7 Days' : 'Today'
      : reportPresetLabel
  const reportRangeValue = reportPreset === 'All Time'
    ? 'All Time'
    : `${formatReportDateLabel(reportStartDate)} - ${formatReportDateLabel(reportEndDate)}`
  const tablePage = tablePages[pathname]
  const campaignDetail = pathname.match(/^\/campaigns\/(\d+)$/)
  const allCampaignOffers = [...seedCampaignOffers, ...seedIncentiveOffers, ...customCampaignOffers]
    .filter((campaign) => !deletedCampaignIds.includes(campaign.id))
    .map((campaign) => mergeCampaignOverride(campaign, managedCampaignOverrides.find((override) => override.id === campaign.id)))
  const availableMarketplaceEpcGeos = activeOfferReportGeoCountryCodes(allCampaignOffers)
  const hasUnconfiguredMarketplaceEpcGeo = availableMarketplaceEpcGeos.some((geo) => (
    !accountDetails.marketplaceEpcLimitsByGeo.some((row) => row.countryCode === geo)
  ))
  const marketplaceEpcGeoNames = new Intl.DisplayNames(['en'], { type: 'region' })
  const marketplaceEpcGeoOptions = (geos: string[]): SearchableGeoOption[] => geos.map((geo) => ({
    value: geo,
    label: `${geo} - ${marketplaceEpcGeoNames.of(geo) || geo}`,
  }))
  const campaignOffers = allCampaignOffers.filter((campaign) => {
    const isIncentiveOffer = campaign.placement === 'INCENTIVE'
    return pathname === '/incentive_offers' ? isIncentiveOffer : !isIncentiveOffer
  })
  const featuredCampaigns = featuredCampaignsFromOffers(allCampaignOffers)
  const featured = featuredCampaigns.length ? featuredCampaigns[campaignIndex % featuredCampaigns.length] : undefined
  const previousFeatured = previousCampaignIndex === null || !featuredCampaigns.length
    ? null
    : featuredCampaigns[previousCampaignIndex % featuredCampaigns.length]
  const campaignUpdates = allCampaignOffers
    .map((campaign) => ({
      ...campaign,
      geo: campaign.country,
      createdAt: campaign.createdAt ?? '1970-01-01T00:00:00.000Z',
    }))
    .filter((campaign) => campaign.status !== 'PAUSED')
    .sort((first, second) => {
      const byDate = Date.parse(second.createdAt) - Date.parse(first.createdAt)
      if (byDate !== 0) return byDate
      return Number(second.id) - Number(first.id)
    })
    .slice(0, 10)
  const detailedCampaign = campaignDetail ? allCampaignOffers.find((campaign) => campaign.id === campaignDetail[1]) : undefined
  const publisherTrackingId = accountProfile.publisherNumber
  const copyCampaignTrackingLink = async () => {
    if (publisherTrackingId == null || !detailedCampaign?.id) {
      setTrackingMessage('Publisher ID is required before generating a tracking link.')
      return
    }
    const nextUrl = buildPublisherTrackingUrl({
      publisherId: publisherTrackingId,
      offerId: detailedCampaign.id,
      subId1: trackingSubIds[0],
      subId2: trackingSubIds[1],
      subId3: trackingSubIds[2],
    })
    if (!nextUrl) {
      setTrackingMessage('Set TRACKING_DOMAIN (or open the app on a public origin) to generate links.')
      return
    }
    setGeneratedTrackingUrl(nextUrl)
    try {
      await navigator.clipboard.writeText(nextUrl)
      setTrackingMessage('Tracking URL copied.')
    } catch {
      setTrackingMessage('Copy failed — select the tracking URL and copy it manually.')
    }
  }
  const resetCampaignTrackingLink = () => {
    setTrackingSubIds(['', '', ''])
    const nextUrl = buildPublisherTrackingUrl({
      publisherId: publisherTrackingId,
      offerId: detailedCampaign?.id,
    })
    setGeneratedTrackingUrl(nextUrl)
    setTrackingMessage('Sub IDs cleared.')
  }
  const isContentLockerWizard = /^\/contentlocker\/(?:new|edit\/[^/]+)$/.test(pathname)
  const isOfferWallWizard = /^\/offerwall\/(?:new|edit\/[^/]+)$/.test(pathname)
  const isWizard = isContentLockerWizard || isOfferWallWizard
  const isDashboard = pathname === '/dashboard'
  const isCampaignBrowse = pathname === '/campaigns/browse'
  const isIncentiveOffers = pathname === '/incentive_offers'
  const isSmartlinkPage = pathname === '/smartlink'
  const isCampaignAdd = pathname === '/campaigns/add'
  const isOfferApprovals = pathname === '/campaigns/approvals'
  const isPublisherAccounts = pathname === '/account/publishers'
  const isCampaignCatalog = isCampaignBrowse || pathname === '/campaigns/new' || isIncentiveOffers || isSmartlinkPage
  const canManageOffers = userRole === 'MANAGER' && (isCampaignBrowse || isIncentiveOffers)
  const canManageSmartlinkOffers = userRole === 'MANAGER' && isSmartlinkPage
  const pageTitle = isDashboard ? 'DASHBOARD'
    : isContentLockerWizard ? (pathname.endsWith('/new') ? 'NEW CONTENT LOCKER' : 'EDIT CONTENT LOCKER')
      : isOfferWallWizard ? (pathname.endsWith('/new') ? 'NEW OFFERWALL' : 'EDIT OFFERWALL')
        : isCampaignBrowse ? 'Browse campaigns'
          : isSmartlinkPage ? 'Smartlink offers'
          : isIncentiveOffers ? ''
            : isOfferApprovals ? 'Offer Approval'
              : isPublisherAccounts ? 'Publishers'
                : isCampaignAdd
                  ? (editingOfferId
                    ? (offerPlacement === 'INCENTIVE' ? 'Edit incentive offer' : 'Edit offer')
                    : (offerPlacement === 'INCENTIVE' ? 'Add incentive offer' : 'Add offer'))
                  : reportPage?.title ?? tablePage?.title ?? pageTitles[pathname] ?? 'Account'
  const toggleIncentiveOfferActive = (campaignId: string) => {
    const currentlyActive = activeIncentiveOfferIds.includes(campaignId)
    const nextActive = !currentlyActive
    setActiveIncentiveOfferIds((current) => {
      const next = nextActive
        ? (current.includes(campaignId) ? current : [...current, campaignId])
        : current.filter((id) => id !== campaignId)
      try {
        window.localStorage.setItem(activeIncentiveOffersStorageKey, JSON.stringify(next))
      } catch { /* ignore */ }
      return next
    })
    setCustomCampaignOffers((current) => {
      const next = current.map((offer) => (
        offer.id === campaignId ? { ...offer, incentiveActive: nextActive } : offer
      ))
      try {
        window.localStorage.setItem(customOffersStorageKey, JSON.stringify(next))
      } catch { /* ignore */ }
      return next
    })
    void fetch(`/api/campaigns/${encodeURIComponent(campaignId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incentiveActive: nextActive }),
    }).catch(() => { /* keep optimistic UI */ })
  }

  const activeIncentiveCatalog = allCampaignOffers
    .filter((campaign) => campaign.placement === 'INCENTIVE' && !deletedCampaignIds.includes(campaign.id))
    .map((campaign) => {
      const override = managedCampaignOverrides.find((item) => item.id === campaign.id)
      return mergeCampaignOverride(campaign, override)
    })
    .filter((campaign) => activeIncentiveOfferIds.includes(campaign.id) && campaign.status !== 'PAUSED')
    .map((campaign) => ({
      ...campaign,
      offerLink: incentiveOfferDestination({
        id: campaign.id,
        offerLink: campaign.offerLink || '',
      }),
      imageSource: campaign.imageSource || `/affmine/preview_i/${campaign.id}.png`,
    }))

  const wizardMinimumPayout = Number(wizardFields.minimumPayout || 0)
  const wizardSelectedOffers = (wizardSelectedOfferIds.length
    ? activeIncentiveCatalog.filter((offer) => wizardSelectedOfferIds.includes(offer.id))
    : activeIncentiveCatalog
  )
  const wizardPreviewOffers = wizardSelectedOffers
    .filter((offer) => !(wizardMinimumPayout > 0) || offer.payout >= wizardMinimumPayout)
    .slice(0, Number(wizardFields.desktopMaxOffers || 5) || 5)
  const wizardBelowMinimumOffers = wizardPreviewOffers.length
    ? []
    : wizardSelectedOffers
      .filter((offer) => wizardMinimumPayout > 0 && offer.payout < wizardMinimumPayout)
      .slice(0, 1)
  const wizardPreviewCandidates = wizardPreviewOffers.length ? wizardPreviewOffers : wizardBelowMinimumOffers

  const persistTools = (kind: 'locker' | 'offerwall', next: IncentiveToolRecord[]) => {
    if (kind === 'locker') {
      setContentLockers(next)
      writeJson(contentLockersStorageKey, next)
      return
    }
    setOfferwalls(next)
    writeJson(offerwallsStorageKey, next)
  }

  const saveIncentiveTool = () => {
    const kind = isContentLockerWizard ? 'locker' as const : 'offerwall' as const
    const name = (kind === 'locker' ? wizardFields.lockerName : wizardFields.offerwallName)?.trim()
    if (!name) {
      setPageNotice(`Enter a ${kind === 'locker' ? 'content locker' : 'offerwall'} name.`)
      setWizardStep(0)
      return
    }
    if (!activeIncentiveCatalog.length) {
      setPageNotice('Activate at least one incentive offer before publishing this tool.')
      return
    }

    const now = new Date().toISOString()
    const existingId = editingToolId
    const nextTool: IncentiveToolRecord = {
      id: existingId || createToolId(),
      kind,
      name,
      createdAt: existingId
        ? ((kind === 'locker' ? contentLockers : offerwalls).find((item) => item.id === existingId)?.createdAt || now)
        : now,
      updatedAt: now,
      fields: { ...(kind === 'locker' ? defaultLockerFields : defaultOfferwallFields), ...wizardFields },
      toggles: { ...wizardToggles },
      selectedOfferIds: [...wizardSelectedOfferIds],
    }

    const current = kind === 'locker' ? contentLockers : offerwalls
    const next = existingId
      ? current.map((item) => (item.id === existingId ? nextTool : item))
      : [nextTool, ...current]
    persistTools(kind, next)
    setEditingToolId(nextTool.id)
    setPageNotice(`${kind === 'locker' ? 'Content locker' : 'OfferWall'} “${name}” is live and connected to incentive offers.`)
    setWizardStep(2)
    void fetch('/api/incentive-tools', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: nextTool }),
    }).then((response) => {
      if (!response.ok) throw new Error('tool_save_failed')
      return response.json()
    }).catch((error) => {
      console.error('Unable to publish incentive tool:', error)
      setPageNotice('Tool saved locally, but publishing failed. Please try saving again.')
    })
    router.replace(kind === 'locker' ? `/contentlocker/edit/${nextTool.id}` : `/offerwall/edit/${nextTool.id}`)
  }

  const deleteIncentiveTool = (kind: 'locker' | 'offerwall', toolId: string) => {
    const current = kind === 'locker' ? contentLockers : offerwalls
    persistTools(kind, current.filter((item) => item.id !== toolId))
    void fetch('/api/incentive-tools', {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: toolId }),
    }).catch((error) => console.error('Unable to delete published incentive tool:', error))
    setPageNotice(`${kind === 'locker' ? 'Content locker' : 'OfferWall'} deleted.`)
  }

  const copyToolEmbed = async (tool: IncentiveToolRecord) => {
    const code = toolEmbedCode(tool, appOrigin || window.location.origin)
    try {
      await navigator.clipboard.writeText(code)
      setCopiedToolId(tool.id)
      setPageNotice('Embed code copied.')
    } catch {
      setPageNotice('Could not copy embed code.')
    }
  }
  const publisherOfferActionById = new Map(
    offerApplications.map((application) => [
      application.campaignId,
      application.status === 'APPROVED' ? 'View' as const : application.status === 'PENDING' ? 'Pending' as const : null,
    ]).filter((entry): entry is [string, 'View' | 'Pending'] => Boolean(entry[1])),
  )
  const getOfferActionKind = (campaign: { id: string; action?: 'Apply' | 'Pending' | 'View'; requiresApproval?: boolean }) => {
    if (userRole === 'MANAGER') return 'View' as const
    const catalogOffer = allCampaignOffers.find((offer) => offer.id === campaign.id)
    const catalogAction = campaign.action
      ?? catalogOffer?.action
      ?? (offerRequiresApproval({
        action: campaign.action ?? 'Apply',
        requiresApproval: campaign.requiresApproval ?? catalogOffer?.requiresApproval,
      }) ? 'Apply' : 'View')
    return publisherOfferActionById.get(campaign.id) ?? catalogAction
  }
  const isIncentiveCampaign = (campaign: { placement?: 'STANDARD' | 'INCENTIVE' } | undefined) => (
    campaign?.placement === 'INCENTIVE'
  )
  /** Pending applications stay closed until a manager approves; Apply/View (and managers) may navigate. */
  const canNavigateOffer = (campaign: { id: string; action?: 'Apply' | 'Pending' | 'View'; requiresApproval?: boolean; placement?: 'STANDARD' | 'INCENTIVE' }) => (
    userRole === 'MANAGER' || getOfferActionKind(campaign) !== 'Pending'
  )
  // Lock pending offers for anyone who is not a manager — including while role is still loading —
  // so tracking URLs never flash before approval.
  const detailedCampaignLocked = Boolean(
    detailedCampaign
    && !isIncentiveCampaign(detailedCampaign)
    && userRole !== 'MANAGER'
    && getOfferActionKind(detailedCampaign) === 'Pending',
  )
  const detailedCampaignIncentiveOnly = Boolean(detailedCampaign && isIncentiveCampaign(detailedCampaign))

  useEffect(() => {
    // Pending offers cannot be opened/used until a manager approves them.
    if (!campaignDetail || !detailedCampaign || !detailedCampaignLocked) return
    if (userRole !== 'PUBLISHER') return
    try {
      window.sessionStorage.setItem(DASHBOARD_NOTICE_KEY, pendingOfferNotice(detailedCampaign.id))
    } catch { /* ignore */ }
    router.replace('/campaigns/browse')
  }, [campaignDetail, userRole, detailedCampaign, detailedCampaignLocked, router])

  const filteredOfferApplications = offerApplications
    .filter((application) => {
      if (approvalStatusFilter !== 'ALL' && application.status !== approvalStatusFilter) return false
      const term = approvalSearch.trim().toLowerCase()
      if (!term) return true
      return `${application.campaignId} ${application.campaignName} ${application.publisherUsername} ${application.publisherEmail ?? ''}`.toLowerCase().includes(term)
    })
  const approvedOfferNotices = userRole === 'PUBLISHER'
    ? offerApplications.filter((application) => application.status === 'APPROVED' && !application.noticeDismissed)
    : []
  const dismissOfferApprovalNotice = async (applicationId: string) => {
    if (dismissingNoticeId) return
    setDismissingNoticeId(applicationId)
    try {
      const response = await fetch(`/api/offer-applications/${applicationId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dismissNotice: true }),
      })
      const data = await response.json() as { application?: OfferApplicationRecord; error?: string }
      if (!response.ok || !data.application) {
        throw new Error(data.error || 'Unable to dismiss notice')
      }
      setOfferApplications((current) => current.map((item) => (
        item.id === applicationId ? { ...item, noticeDismissed: true } : item
      )))
    } catch (dismissError) {
      setPageNotice(dismissError instanceof Error ? dismissError.message : 'Unable to dismiss notice')
    } finally {
      setDismissingNoticeId(null)
    }
  }
  const saveAccountDetails = async () => {
    if (accountSaving) return
    setAccountSaving(true)
    setPageNotice('')
    try {
      const marketplaceEpcLimitsByGeo: Record<string, number> = {}
      if (
        userRole === 'MANAGER'
        && accountDetails.marketplaceEpcLimitsAvailable
        && accountDetails.marketplaceEpcGeoLimitsEnabled
      ) {
        for (const row of accountDetails.marketplaceEpcLimitsByGeo) {
          const countryCode = row.countryCode.trim().toUpperCase()
          const limit = Number(row.limit)
          if (!/^[A-Z]{2}$/.test(countryCode) || countryCode === 'XX') {
            throw new Error('Enter a valid two-letter country code for each GEO limit.')
          }
          if (!row.limit.trim() || !Number.isFinite(limit) || limit < 0) {
            throw new Error('Each GEO EPC limit must be a non-negative number.')
          }
          if (Object.prototype.hasOwnProperty.call(marketplaceEpcLimitsByGeo, countryCode)) {
            throw new Error(`The GEO limit for ${countryCode} is listed more than once.`)
          }
          marketplaceEpcLimitsByGeo[countryCode] = limit
        }
      }
      const response = await fetch('/api/account/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(canEditAccountIdentity ? {
            firstName: accountDetails.firstName,
            lastName: accountDetails.lastName,
            email: accountDetails.email,
          } : {}),
          address: accountDetails.address,
          city: accountDetails.city,
          state: accountDetails.state,
          zipCode: accountDetails.zipCode,
          country: accountDetails.country,
          companyName: accountDetails.companyName,
          companyAddress: accountDetails.companyAddress,
          companyCity: accountDetails.companyCity,
          companyState: accountDetails.companyState,
          companyZipCode: accountDetails.companyZipCode,
          companyCountry: accountDetails.companyCountry,
          leadNotifications: accountDetails.leadNotifications,
          campaignEmailUpdates: accountDetails.campaignEmailUpdates,
          ...(userRole === 'MANAGER' && accountDetails.marketplaceEpcLimitsAvailable
            ? {
                marketplaceEpcGeoLimitsEnabled: accountDetails.marketplaceEpcGeoLimitsEnabled,
                ...(accountDetails.marketplaceEpcGeoLimitsEnabled
                  ? { marketplaceEpcLimitsByGeo }
                  : {}),
              }
            : {}),
        }),
      })
      const data = await response.json() as { profile?: AccountDetailsProfile; error?: string }
      if (!response.ok || !data.profile) {
        throw new Error(data.error || 'Unable to save account details')
      }
      setAccountDetails((current) => ({
        ...current,
        ...data.profile!,
        marketplaceEpcLimitsByGeo: Object.entries(data.profile!.marketplaceEpcLimitsByGeo || {})
          .sort(([first], [second]) => first.localeCompare(second))
          .map(([countryCode, limit]) => ({ countryCode, limit: String(limit) })),
        email: data.profile!.email || current.email,
      }))
      setUserName([data.profile.firstName, data.profile.lastName].filter(Boolean).join(' ') || userName)
      setUserEmail(data.profile.email || null)
      setPageNotice('Account details saved.')
    } catch (saveError) {
      setPageNotice(saveError instanceof Error ? saveError.message : 'Unable to save account details')
    } finally {
      setAccountSaving(false)
    }
  }
  const changeAccountPassword = async () => {
    if (passwordSaving) return
    setPasswordSaving(true)
    setPasswordNotice('')
    try {
      const response = await fetch('/api/account/password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(passwordForm),
      })
      const data = await response.json() as { success?: boolean; error?: string }
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Unable to change password')
      }
      setPasswordForm({ currentPassword: '', newPassword: '', repeatPassword: '' })
      setPasswordNotice('Password changed successfully.')
    } catch (passwordError) {
      setPasswordNotice(passwordError instanceof Error ? passwordError.message : 'Unable to change password')
    } finally {
      setPasswordSaving(false)
    }
  }
  const sendSupportMessage = async () => {
    if (supportSending || !supportDraft.trim()) return
    setSupportSending(true)
    setPageNotice('')
    try {
      const response = await fetch('/api/support', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: supportDraft.trim(),
          ...(selectedSupportId && !supportComposerNew ? { conversationId: selectedSupportId } : {}),
          ...(userRole === 'PUBLISHER' && supportComposerNew ? { newConversation: true } : {}),
        }),
      })
      const data = await response.json() as { conversation?: SupportConversationRecord; error?: string }
      if (!response.ok || !data.conversation) {
        throw new Error(data.error || 'Unable to send message')
      }
      setSupportConversation(data.conversation)
      setSelectedSupportId(data.conversation.id)
      setSupportComposerNew(false)
      setSupportManagerPane('thread')
      setSupportConversations((current) => {
        const without = current.filter((item) => item.id !== data.conversation!.id)
        return sortSupportConversations([data.conversation!, ...without])
      })
      setSupportDraft('')
    } catch (supportError) {
      setPageNotice(supportError instanceof Error ? supportError.message : 'Unable to send message')
    } finally {
      setSupportSending(false)
    }
  }
  const reviewOfferApplication = async (applicationId: string, status: 'APPROVED' | 'REJECTED') => {
    if (userRole !== 'MANAGER' || reviewingApplicationId) return
    setReviewingApplicationId(applicationId)
    try {
      const response = await fetch(`/api/offer-applications/${applicationId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const data = await response.json() as { application?: OfferApplicationRecord; error?: string }
      if (!response.ok || !data.application) {
        throw new Error(data.error || 'Unable to update application')
      }
      setOfferApplications((current) => {
        const next = current.map((item) => (item.id === applicationId ? data.application! : item))
        setApprovalCounts({
          ALL: next.length,
          PENDING: next.filter((item) => item.status === 'PENDING').length,
          APPROVED: next.filter((item) => item.status === 'APPROVED').length,
          REJECTED: next.filter((item) => item.status === 'REJECTED').length,
        })
        return next
      })
      setPageNotice(status === 'APPROVED'
        ? `Approved application for #${data.application.campaignId}.`
        : `Rejected application for #${data.application.campaignId}.`)
    } catch (reviewError) {
      setPageNotice(reviewError instanceof Error ? reviewError.message : 'Unable to update application')
    } finally {
      setReviewingApplicationId(null)
    }
  }
  const visibleMenuGroups = userRole === 'MANAGER'
    ? menuGroups
    : menuGroups.map((group) => {
      if (group.label === 'Offers') {
        return { ...group, items: group.items.filter((item) => item.href !== '/campaigns/add' && item.href !== '/campaigns/approvals') }
      }
      if (group.label === 'Account') {
        return { ...group, items: group.items.filter((item) => item.href !== '/account/publishers') }
      }
      return group
    })
  const accountMenuItems = visibleMenuGroups.find((group) => group.label === 'Account')?.items ?? []
  const accountMenuActive = accountMenuItems.some((item) => isMenuItemActive(pathname, item.href))
  const accountMenuExpanded = openGroups.includes('Account') || accountMenuActive
  const saveSmartlinkOfferIds = async (offerIds: string[]) => {
    if (userRole !== 'MANAGER' || !smartlinkOffersLoaded || smartlinkOffersLoading || smartlinkOffersSaving) return

    setSmartlinkOffersSaving(true)
    setSmartlinkOffersError('')
    try {
      const response = await fetch('/api/smartlink-offers', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offerIds: [...new Set(offerIds)] }),
      })
      const payload = await response.json() as { offerIds?: unknown; error?: string }
      if (!response.ok || !Array.isArray(payload.offerIds)) {
        throw new Error(payload.error || 'Unable to save Smartlink offers')
      }

      const savedIds = payload.offerIds.filter((id): id is string => typeof id === 'string')
      setSmartlinkOfferIds(savedIds)
    } catch (saveError) {
      console.error('Unable to save Smartlink offers:', saveError)
      setSmartlinkOffersError(saveError instanceof Error ? saveError.message : 'Unable to save Smartlink offers')
    } finally {
      setSmartlinkOffersSaving(false)
    }
  }
  const createPublisherSmartlink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = publisherSmartlinkName.trim()
    const selectionIsDirty = publisherSmartlinkOfferIds.length !== savedPublisherSmartlinkOfferIds.length
      || publisherSmartlinkOfferIds.some((id) => !savedPublisherSmartlinkOfferIds.includes(id))
    if (
      (userRole !== 'PUBLISHER' && userRole !== 'MANAGER')
      || !name
      || !publisherSmartlinkOfferIds.length
      || selectionIsDirty
      || publisherSmartlinkCreating
    ) return

    setPublisherSmartlinkCreating(true)
    setPublisherSmartlinkError('')
    try {
      const response = await fetch('/api/smartlinks', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const payload = await response.json() as { link?: PublisherSmartlinkRecord; error?: string }
      if (!response.ok || !payload.link) {
        throw new Error(payload.error || 'Unable to create your Smartlink')
      }
      setPublisherSmartlinks((current) => [payload.link!, ...current])
      setPublisherSmartlinkName('')
    } catch (createError) {
      console.error('Unable to create Smartlink:', createError)
      setPublisherSmartlinkError(createError instanceof Error ? createError.message : 'Unable to create your Smartlink')
    } finally {
      setPublisherSmartlinkCreating(false)
    }
  }
  const savePublisherSmartlinkOffers = async (offerIds: string[]) => {
    if (userRole !== 'PUBLISHER' && userRole !== 'MANAGER') return

    const requestedIds = [...new Set(offerIds)]
    setPublisherSmartlinkOfferSaveError('')
    if (publisherSmartlinkOfferSaveRunningRef.current) {
      publisherSmartlinkOfferQueuedSaveRef.current = requestedIds
      return
    }

    publisherSmartlinkOfferSaveRunningRef.current = true
    setPublisherSmartlinkOffersSaving(true)
    setPublisherSmartlinkError('')
    let nextOfferIds: string[] | null = requestedIds
    try {
      while (nextOfferIds) {
        publisherSmartlinkOfferQueuedSaveRef.current = null
        try {
          const isManager = userRole === 'MANAGER'
          const response = await fetch(isManager ? '/api/smartlink-offers' : '/api/smartlinks', {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ offerIds: nextOfferIds }),
          })
          const payload = await response.json() as {
            availableOfferIds?: unknown
            offerIds?: unknown
            error?: string
          }
          const availableOfferIds = payload.availableOfferIds
          if (
            !response.ok
            || !Array.isArray(payload.offerIds)
            || (!isManager && !Array.isArray(availableOfferIds))
          ) {
            throw new Error(payload.error || 'Unable to save your Smartlink offers')
          }

          let availableIds = publisherSmartlinkAvailableOfferIds
          if (!isManager) {
            if (!Array.isArray(availableOfferIds)) {
              throw new Error('Unable to load your available Smartlink offers')
            }
            availableIds = availableOfferIds.filter((id): id is string => typeof id === 'string')
          }
          const savedIds = payload.offerIds.filter((id): id is string => typeof id === 'string')
          setPublisherSmartlinkAvailableOfferIds(availableIds)
          setSavedPublisherSmartlinkOfferIds(savedIds)
          if (isManager) setSmartlinkOfferIds(savedIds)
        } catch (saveError) {
          const queuedIds = publisherSmartlinkOfferQueuedSaveRef.current
          if (!queuedIds) throw saveError
          nextOfferIds = queuedIds
          continue
        }
        nextOfferIds = publisherSmartlinkOfferQueuedSaveRef.current
      }
    } catch (saveError) {
      console.error('Unable to save Smartlink offers:', saveError)
      const message = saveError instanceof Error ? saveError.message : 'Unable to save your Smartlink offers'
      setPublisherSmartlinkOfferSaveError(message)
      setPublisherSmartlinkError(message)
    } finally {
      publisherSmartlinkOfferSaveRunningRef.current = false
      setPublisherSmartlinkOffersSaving(false)
      const queuedIds = publisherSmartlinkOfferQueuedSaveRef.current
      if (queuedIds) {
        publisherSmartlinkOfferQueuedSaveRef.current = null
        void savePublisherSmartlinkOffers(queuedIds)
      }
    }
  }
  const togglePublisherSmartlinkOffer = (offerId: string) => {
    const nextOfferIds = publisherSmartlinkOfferIds.includes(offerId)
      ? publisherSmartlinkOfferIds.filter((id) => id !== offerId)
      : [...publisherSmartlinkOfferIds, offerId]
    setPublisherSmartlinkOfferIds(nextOfferIds)
    void savePublisherSmartlinkOffers(nextOfferIds)
  }
  const publisherSmartlinkUrl = (id: string) => {
    const origin = resolvePublicTrackingOrigin()
    return origin ? `${origin.replace(/\/$/, '')}/${publisherSmartlinkTrackingCode(id)}` : ''
  }
  const publisherSmartlinkReportPath = (code: string) => `/georeport/${code}`
  const publisherSmartlinkClickReportPath = (code: string) => `/clickreport/${code}`
  const copyPublisherSmartlink = async (link: PublisherSmartlinkRecord) => {
    const url = publisherSmartlinkUrl(link.id)
    if (!url) {
      setPublisherSmartlinkError('Unable to determine your tracking domain')
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopiedPublisherSmartlinkId(link.id)
      window.setTimeout(() => setCopiedPublisherSmartlinkId((current) => current === link.id ? null : current), 1800)
    } catch (copyError) {
      console.error('Unable to copy publisher Smartlink:', copyError)
      setPublisherSmartlinkError('Unable to copy link. Select and copy the URL manually.')
    }
  }
  const copyPublisherSmartlinkReport = async (link: PublisherSmartlinkRecord) => {
    const url = `${window.location.origin}${publisherSmartlinkReportPath(link.geoReportCode)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedPublisherSmartlinkReportId(link.id)
      window.setTimeout(() => setCopiedPublisherSmartlinkReportId((current) => current === link.id ? null : current), 1800)
    } catch (copyError) {
      console.error('Unable to copy publisher Smartlink geo report:', copyError)
      setPublisherSmartlinkError('Unable to copy report link. Select and copy the URL manually.')
    }
  }
  const copyPublisherSmartlinkClickReport = async (link: PublisherSmartlinkRecord) => {
    const url = `${window.location.origin}${publisherSmartlinkClickReportPath(link.clickReportCode)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedPublisherSmartlinkClickReportId(link.id)
      window.setTimeout(() => setCopiedPublisherSmartlinkClickReportId((current) => current === link.id ? null : current), 1800)
    } catch (copyError) {
      console.error('Unable to copy publisher Smartlink click report:', copyError)
      setPublisherSmartlinkError('Unable to copy report link. Select and copy the URL manually.')
    }
  }
  const resetPublisherSmartlinkClickReport = async (link: PublisherSmartlinkRecord) => {
    if (resettingPublisherSmartlinkId) return
    setResettingPublisherSmartlinkId(link.id)
    setPublisherSmartlinkError('')
    try {
      const response = await fetch(`/api/smartlinks/${encodeURIComponent(link.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resetClicks' }),
      })
      const payload = await response.json() as { ok?: boolean; error?: string }
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || 'Unable to reset the click report')
      }
      setPublisherSmartlinks((current) => current.map((item) => item.id === link.id
        ? { ...item, usAllTimeClicks: 0 }
        : item))
      setOpenPublisherSmartlinkActionsId(null)
    } catch (resetError) {
      console.error('Unable to reset publisher Smartlink click report:', resetError)
      setPublisherSmartlinkError(resetError instanceof Error ? resetError.message : 'Unable to reset the click report')
    } finally {
      setResettingPublisherSmartlinkId(null)
    }
  }
  const savePublisherSmartlinkName = async (event: FormEvent<HTMLFormElement>, link: PublisherSmartlinkRecord) => {
    event.preventDefault()
    const name = publisherSmartlinkEditName.trim()
    if (
      (userRole !== 'PUBLISHER' && userRole !== 'MANAGER')
      || savingPublisherSmartlinkId
      || !name
      || name.length > 80
    ) return
    if (name === link.name) {
      setEditingPublisherSmartlinkId(null)
      return
    }

    setSavingPublisherSmartlinkId(link.id)
    setPublisherSmartlinkError('')
    try {
      const response = await fetch(`/api/smartlinks/${encodeURIComponent(link.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const payload = await response.json() as { link?: { id: string; name: string }; error?: string }
      if (!response.ok || !payload.link) {
        throw new Error(payload.error || 'Unable to update your Smartlink')
      }
      const updatedName = payload.link.name
      setPublisherSmartlinks((current) => current.map((item) => item.id === link.id
        ? { ...item, name: updatedName }
        : item))
      setEditingPublisherSmartlinkId(null)
    } catch (saveError) {
      console.error('Unable to update Smartlink:', saveError)
      setPublisherSmartlinkError(saveError instanceof Error ? saveError.message : 'Unable to update your Smartlink')
    } finally {
      setSavingPublisherSmartlinkId(null)
    }
  }
  const removePublisherSmartlink = async (link: PublisherSmartlinkRecord) => {
    if (
      (userRole !== 'PUBLISHER' && userRole !== 'MANAGER')
      || deletingPublisherSmartlinkRef.current
    ) return false

    deletingPublisherSmartlinkRef.current = true
    setDeletingPublisherSmartlinkId(link.id)
    setPublisherSmartlinkError('')
    try {
      const response = await fetch(`/api/smartlinks/${encodeURIComponent(link.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      const payload = await response.json() as { error?: string }
      if (!response.ok) throw new Error(payload.error || 'Unable to remove your Smartlink')
      setPublisherSmartlinks((current) => current.filter((item) => item.id !== link.id))
      setSelectedPublisherSmartlinkIds((current) => current.filter((id) => id !== link.id))
      if (editingPublisherSmartlinkId === link.id) setEditingPublisherSmartlinkId(null)
      return true
    } catch (removeError) {
      console.error('Unable to remove Smartlink:', removeError)
      setPublisherSmartlinkError(removeError instanceof Error ? removeError.message : 'Unable to remove your Smartlink')
      return false
    } finally {
      deletingPublisherSmartlinkRef.current = false
      setDeletingPublisherSmartlinkId(null)
    }
  }
  const confirmRemovePublisherSmartlink = async () => {
    const request = publisherSmartlinkRemoveRequest
    if (
      !request
      || deletingPublisherSmartlinkRef.current
      || bulkRemovingPublisherSmartlinksRef.current
      || bulkRemovingPublisherSmartlinks
    ) return
    if (request.scope === 'bulk') {
      await removeSelectedPublisherSmartlinks(request.links)
      return
    }
    const [link] = request.links
    if (!link) return
    const removed = await removePublisherSmartlink(link)
    if (removed) setPublisherSmartlinkRemoveRequest(null)
  }
  const togglePublisherSmartlinkSelection = (id: string) => {
    setSelectedPublisherSmartlinkIds((current) => (
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id]
    ))
  }
  const toggleAllPublisherSmartlinks = () => {
    const visibleIds = filteredPublisherSmartlinks.map((link) => link.id)
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedPublisherSmartlinkIds.includes(id))
    setSelectedPublisherSmartlinkIds((current) => allVisibleSelected
      ? current.filter((id) => !visibleIds.includes(id))
      : [...new Set([...current, ...visibleIds])])
  }
  const requestPublisherSmartlinkReset = (
    links: PublisherSmartlinkRecord[],
    scope: 'single' | 'bulk',
    trigger: HTMLButtonElement | null,
  ) => {
    if (!links.length || resettingPublisherSmartlinkId || bulkResettingPublisherSmartlinks) return
    publisherSmartlinkResetTriggerRef.current = trigger
    setPublisherSmartlinkError('')
    setPublisherSmartlinkResetRequest({ links, scope })
  }
  const requestPublisherSmartlinkRemoval = (
    links: PublisherSmartlinkRecord[],
    scope: 'single' | 'bulk',
    trigger: HTMLButtonElement | null,
  ) => {
    if (
      !links.length
      || deletingPublisherSmartlinkRef.current
      || bulkRemovingPublisherSmartlinksRef.current
      || bulkRemovingPublisherSmartlinks
      || bulkResettingPublisherSmartlinks
      || resettingPublisherSmartlinkId
    ) return
    publisherSmartlinkRemoveTriggerRef.current = trigger
    setPublisherSmartlinkError('')
    setPublisherSmartlinkRemoveRequest({ links, scope })
  }
  const confirmPublisherSmartlinkReset = () => {
    const request = publisherSmartlinkResetRequest
    const [link] = request?.links ?? []
    if (!request || !link) return
    setPublisherSmartlinkResetRequest(null)
    if (request.scope === 'bulk') {
      void resetSelectedPublisherSmartlinkReports(request.links)
    } else {
      void resetPublisherSmartlinkClickReport(link)
    }
  }
  const resetSelectedPublisherSmartlinkReports = async (selectedLinks: PublisherSmartlinkRecord[]) => {
    if (!selectedLinks.length || bulkResettingPublisherSmartlinks) return
    setBulkResettingPublisherSmartlinks(true)
    setPublisherSmartlinkError('')
    try {
      const results = await Promise.all(selectedLinks.map(async (link) => {
        const response = await fetch(`/api/smartlinks/${encodeURIComponent(link.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'resetClicks' }),
        })
        const payload = await response.json() as { ok?: boolean; error?: string }
        if (!response.ok || !payload.ok) {
          return { link, error: payload.error || `Unable to reset ${link.name}` }
        }
        return { link, error: null }
      }))
      const successfulIds = new Set(results.filter((result) => !result.error).map(({ link }) => link.id))
      const failedLinks = results.filter((result) => result.error)
      setPublisherSmartlinks((current) => current.map((item) => (
        successfulIds.has(item.id) ? { ...item, usAllTimeClicks: 0 } : item
      )))
      if (failedLinks.length) {
        setPublisherSmartlinkError(`Could not reset ${failedLinks.map(({ link }) => link.name).join(', ')}. Retry those selected Smartlinks.`)
      } else {
        setSelectedPublisherSmartlinkIds([])
      }
    } catch (resetError) {
      console.error('Unable to reset selected publisher Smartlink click reports:', resetError)
      setPublisherSmartlinkError(resetError instanceof Error ? resetError.message : 'Unable to reset selected click reports')
    } finally {
      setBulkResettingPublisherSmartlinks(false)
    }
  }
  const removeSelectedPublisherSmartlinks = async (selectedLinks: PublisherSmartlinkRecord[]) => {
    if (
      !selectedLinks.length
      || deletingPublisherSmartlinkRef.current
      || bulkRemovingPublisherSmartlinksRef.current
      || bulkRemovingPublisherSmartlinks
    ) return
    setPublisherSmartlinkError('')
    bulkRemovingPublisherSmartlinksRef.current = true
    setBulkRemovingPublisherSmartlinks(true)
    try {
      for (let index = 0; index < selectedLinks.length; index += 1) {
        const removed = await removePublisherSmartlink(selectedLinks[index])
        if (!removed) {
          setPublisherSmartlinkRemoveRequest((current) => current
            ? { ...current, links: selectedLinks.slice(index) }
            : current)
          return
        }
      }
      setSelectedPublisherSmartlinkIds([])
      setPublisherSmartlinkRemoveRequest(null)
    } finally {
      bulkRemovingPublisherSmartlinksRef.current = false
      setBulkRemovingPublisherSmartlinks(false)
    }
  }
  const filteredPublisherAccounts = publisherAccounts.filter((publisher) => {
    if (publisherStatusFilter !== 'ALL' && publisher.status !== publisherStatusFilter) return false
    const term = publisherSearch.trim().toLowerCase()
    if (!term) return true
    return `${publisher.publisherNumber ?? ''} ${publisher.username} ${publisher.email} ${publisher.fullName ?? ''} ${publisher.contractNumber ?? ''}`.toLowerCase().includes(term)
  })
  const updatePublisherStatus = async (publisherId: string, status: PublisherAccountRecord['status']) => {
    if (userRole !== 'MANAGER' || updatingPublisherId) return
    setUpdatingPublisherId(publisherId)
    try {
      const response = await fetch(`/api/publishers/${publisherId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const data = await response.json() as { publisher?: PublisherAccountRecord; error?: string }
      if (!response.ok || !data.publisher) {
        throw new Error(data.error || 'Unable to update publisher')
      }
      setPublisherAccounts((current) => {
        const next = current.map((item) => (item.id === publisherId ? data.publisher! : item))
        setPublisherCounts({
          ALL: next.length,
          PENDING: next.filter((item) => item.status === 'PENDING').length,
          ACTIVE: next.filter((item) => item.status === 'ACTIVE').length,
          DISABLED: next.filter((item) => item.status === 'DISABLED').length,
          REJECTED: next.filter((item) => item.status === 'REJECTED').length,
        })
        return next
      })
      const labels: Record<PublisherAccountRecord['status'], string> = {
        ACTIVE: 'approved',
        REJECTED: 'rejected',
        DISABLED: 'disabled',
        PENDING: 'set to pending',
      }
      setPageNotice(`Publisher ${data.publisher.username} ${labels[status]}.`)
    } catch (updateError) {
      setPageNotice(updateError instanceof Error ? updateError.message : 'Unable to update publisher')
    } finally {
      setUpdatingPublisherId(null)
    }
  }
  const campaignCatalogOrder = new Map(campaignOffers.map((campaign, index) => [campaign.id, index]))
  const getCampaignGeos = (campaign: CampaignOffer) => (
    campaign.countries?.length ? campaign.countries : [campaign.country]
  )
  const activeSmartlinkOfferIdSet = new Set(smartlinkOfferIds)
  const filteredCampaigns = campaignOffers
    .filter((campaign) => {
      const searchTerm = campaignSearch.trim().toLowerCase()
      const geos = getCampaignGeos(campaign)
      return (!isSmartlinkPage || !showActiveSmartlinkOffersOnly || activeSmartlinkOfferIdSet.has(campaign.id))
        && (!searchTerm || `${campaign.id} ${campaign.name}`.toLowerCase().includes(searchTerm))
        && (appliedCampaignFilters.country === 'All' || geos.includes(appliedCampaignFilters.country))
        && (appliedCampaignFilters.device === 'All' || getCampaignDevices(campaign).includes(appliedCampaignFilters.device))
        && (appliedCampaignFilters.category === 'All' || appliedCampaignFilters.category === 'CPL SOI')
        && (appliedCampaignFilters.type === 'All' || appliedCampaignFilters.type === 'E-mail Submit')
    })
    .sort((first, second) => {
      if (campaignSort.key === 'featured') {
        return (campaignCatalogOrder.get(first.id) ?? 0) - (campaignCatalogOrder.get(second.id) ?? 0)
      }
      const order = campaignSort.key === 'id'
        ? Number(first.id) - Number(second.id)
        : campaignSort.key === 'payout'
          ? first.payout - second.payout
          : first.name.localeCompare(second.name)
      return campaignSort.direction === 'asc' ? order : -order
    })
  const campaignPageSize = pathname === '/campaigns/new' ? 100 : 50
  const campaignPageCount = Math.max(1, Math.ceil(filteredCampaigns.length / campaignPageSize))
  const visibleCampaigns = filteredCampaigns.slice((campaignPage - 1) * campaignPageSize, campaignPage * campaignPageSize)
  const publisherSmartlinkSearchTerm = publisherSmartlinkSearch.trim().toLowerCase()
  const filteredPublisherSmartlinks = publisherSmartlinks.filter((link) => (
    `${link.name} ${link.publisherSubId}`.toLowerCase().includes(publisherSmartlinkSearchTerm)
  )).sort((left, right) => {
    if (publisherSmartlinkSort === 'usClicks') {
      return right.usAllTimeClicks - left.usAllTimeClicks || left.name.localeCompare(right.name)
    }
    if (publisherSmartlinkSort === 'thisWeek') {
      return right.earningsSinceLastInvoice - left.earningsSinceLastInvoice || left.name.localeCompare(right.name)
    }
    if (publisherSmartlinkSort === 'lastWeek') {
      return right.pendingEarnings - left.pendingEarnings || left.name.localeCompare(right.name)
    }
    return 0
  })
  const publisherSmartlinkAvailableOfferIdSet = new Set(publisherSmartlinkAvailableOfferIds)
  const selectedPublisherSmartlinkOfferIdSet = new Set(publisherSmartlinkOfferIds)
  const savedPublisherSmartlinkOfferIdSet = new Set(savedPublisherSmartlinkOfferIds)
  const selectedAvailablePublisherSmartlinkOfferCount = publisherSmartlinkOfferIds.filter((id) => (
    publisherSmartlinkAvailableOfferIdSet.has(id)
  )).length
  const publisherSmartlinkOffersAreDirty = publisherSmartlinkOfferIds.length !== savedPublisherSmartlinkOfferIds.length
    || publisherSmartlinkOfferIds.some((id) => !savedPublisherSmartlinkOfferIdSet.has(id))
  const filteredPublisherSmartlinkOffers = campaignOffers
    .filter((campaign) => publisherSmartlinkAvailableOfferIdSet.has(campaign.id))
    .filter((campaign) => {
      const searchTerm = publisherSmartlinkOfferSearch.trim().toLowerCase()
      const filters = appliedPublisherSmartlinkFilters
      const geos = getCampaignGeos(campaign)
      const offerTypes = campaign.offerTypes?.length ? campaign.offerTypes : ['CPL', 'SOI']
      const matchesType = filters.type === 'All'
        || (filters.type === 'Other'
          ? !offerTypes.some((type) => type === 'SOI' || type === 'DOI')
          : offerTypes.includes(filters.type))
      const isSelected = selectedPublisherSmartlinkOfferIdSet.has(campaign.id)
      const matchesSelection = filters.selection === 'All'
        || (filters.selection === 'Selected' && isSelected)
        || (filters.selection === 'Not selected' && !isSelected)
      const matchesSearch = !searchTerm
        || `${campaign.id} ${campaign.name} ${campaign.category ?? ''} ${geos.join(' ')} ${getCampaignDevices(campaign).join(' ')} ${offerTypes.join(' ')}`
          .toLowerCase()
          .includes(searchTerm)
      return matchesSearch
        && (filters.country === 'All' || geos.some((geo) => geo.toUpperCase() === filters.country))
        && (filters.device === 'All' || getCampaignDevices(campaign).includes(filters.device))
        && (filters.category === 'All' || (campaign.category ?? 'E-mail Submit') === filters.category)
        && matchesSelection
        && matchesType
    })
    .sort((first, second) => {
      if (campaignSort.key === 'featured') {
        return (campaignCatalogOrder.get(first.id) ?? 0) - (campaignCatalogOrder.get(second.id) ?? 0)
      }
      const order = campaignSort.key === 'id'
        ? Number(first.id) - Number(second.id)
        : campaignSort.key === 'payout'
          ? first.payout - second.payout
          : first.name.localeCompare(second.name)
      return campaignSort.direction === 'asc' ? order : -order
    })
  const publisherSmartlinkOfferPageSize = 50
  const publisherSmartlinkOfferPageCount = Math.max(
    1,
    Math.ceil(filteredPublisherSmartlinkOffers.length / publisherSmartlinkOfferPageSize),
  )
  const visiblePublisherSmartlinkOffers = filteredPublisherSmartlinkOffers.slice(
    (publisherSmartlinkOfferPage - 1) * publisherSmartlinkOfferPageSize,
    publisherSmartlinkOfferPage * publisherSmartlinkOfferPageSize,
  )
  const selectedVisiblePublisherSmartlinkOfferCount = visiblePublisherSmartlinkOffers.filter((campaign) => (
    selectedPublisherSmartlinkOfferIdSet.has(campaign.id)
  )).length
  const allVisiblePublisherSmartlinkOffersSelected = visiblePublisherSmartlinkOffers.length > 0
    && selectedVisiblePublisherSmartlinkOfferCount === visiblePublisherSmartlinkOffers.length
  const someVisiblePublisherSmartlinkOffersSelected = selectedVisiblePublisherSmartlinkOfferCount > 0
  const selectedCampaignOfferIdSet = new Set(selectedCampaignOfferIds)
  const selectedVisibleCampaignCount = visibleCampaigns.filter((campaign) => selectedCampaignOfferIdSet.has(campaign.id)).length
  const allVisibleCampaignsSelected = visibleCampaigns.length > 0
    && selectedVisibleCampaignCount === visibleCampaigns.length
  const someVisibleCampaignsSelected = selectedVisibleCampaignCount > 0
  const activeVisibleSmartlinkOfferCount = visibleCampaigns.filter((campaign) => activeSmartlinkOfferIdSet.has(campaign.id)).length
  const allVisibleSmartlinkOffersActive = visibleCampaigns.length > 0
    && activeVisibleSmartlinkOfferCount === visibleCampaigns.length
  const someVisibleSmartlinkOffersActive = activeVisibleSmartlinkOfferCount > 0

  useEffect(() => {
    setSelectedCampaignOfferIds([])
    setShowCampaignDeleteConfirm(false)
    setShowActiveSmartlinkOffersOnly(false)
  }, [pathname])

  useEffect(() => {
    if (selectAllCampaignsRef.current) {
      selectAllCampaignsRef.current.indeterminate = someVisibleCampaignsSelected && !allVisibleCampaignsSelected
    }
  }, [allVisibleCampaignsSelected, someVisibleCampaignsSelected])

  useEffect(() => {
    if (selectAllSmartlinkOffersRef.current) {
      selectAllSmartlinkOffersRef.current.indeterminate = someVisibleSmartlinkOffersActive && !allVisibleSmartlinkOffersActive
    }
  }, [allVisibleSmartlinkOffersActive, someVisibleSmartlinkOffersActive])

  useEffect(() => {
    if (publisherSmartlinkSelectAllRef.current) {
      publisherSmartlinkSelectAllRef.current.indeterminate = (
        someVisiblePublisherSmartlinkOffersSelected && !allVisiblePublisherSmartlinkOffersSelected
      )
    }
  }, [allVisiblePublisherSmartlinkOffersSelected, someVisiblePublisherSmartlinkOffersSelected])

  const toggleCampaignOfferSelection = (id: string) => {
    setSelectedCampaignOfferIds((current) => (
      current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id]
    ))
  }

  const toggleVisibleCampaignOfferSelection = () => {
    const visibleIds = new Set(visibleCampaigns.map((campaign) => campaign.id))
    setSelectedCampaignOfferIds((current) => {
      if (allVisibleCampaignsSelected) {
        return current.filter((id) => !visibleIds.has(id))
      }
      return [...new Set([...current, ...visibleIds])]
    })
  }

  const toggleSmartlinkActiveOfferFilter = () => {
    setShowActiveSmartlinkOffersOnly((showActiveOffers) => !showActiveOffers)
    setCampaignPage(1)
  }

  const toggleSmartlinkCampaignOffer = (offerId: string) => {
    const nextOfferIds = new Set(smartlinkOfferIds)
    if (nextOfferIds.has(offerId)) nextOfferIds.delete(offerId)
    else nextOfferIds.add(offerId)
    setCampaignPage(1)
    void saveSmartlinkOfferIds([...nextOfferIds])
  }

  const toggleVisibleSmartlinkCampaignOffers = () => {
    const visibleIds = new Set(visibleCampaigns.map((campaign) => campaign.id))
    const nextOfferIds = new Set(smartlinkOfferIds)
    if (allVisibleSmartlinkOffersActive) {
      visibleIds.forEach((id) => nextOfferIds.delete(id))
    } else {
      visibleIds.forEach((id) => nextOfferIds.add(id))
    }
    setCampaignPage(1)
    void saveSmartlinkOfferIds([...nextOfferIds])
  }

  const deleteSelectedCampaignOffers = async () => {
    if (userRole !== 'MANAGER' || deletingCampaignOffersRef.current || !selectedCampaignOfferIds.length) return

    const selectedIds = [...selectedCampaignOfferIds]
    const selectedIdSet = new Set(selectedIds)
    setCampaignDeleteError('')
    deletingCampaignOffersRef.current = true
    setDeletingCampaignOffers(true)
    try {
      const response = await fetch('/api/campaigns', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds }),
      })
      const payload = await response.json().catch(() => null) as { error?: string; deletedCount?: number } | null
      if (!response.ok || typeof payload?.deletedCount !== 'number') {
        throw new Error(payload?.error || 'Selected offers could not be deleted.')
      }

      const updatedOffers = customCampaignOffers.filter((offer) => !selectedIdSet.has(offer.id))
      setCustomCampaignOffers(updatedOffers)
      writeJson(customOffersStorageKey, updatedOffers)
      setManagedCampaignOverrides((current) => {
        const next = current.filter((offer) => !selectedIdSet.has(offer.id))
        writeJson(campaignOverridesStorageKey, next)
        return next
      })
      setActiveIncentiveOfferIds((current) => {
        const next = current.filter((id) => !selectedIdSet.has(id))
        writeJson(activeIncentiveOffersStorageKey, next)
        return next
      })
      setSelectedCampaignOfferIds([])
      setCampaignPage(1)
      setShowCampaignDeleteConfirm(false)
      setPageNotice(payload.deletedCount === selectedIds.length
        ? `${payload.deletedCount} offer${payload.deletedCount === 1 ? '' : 's'} deleted.`
        : `${payload.deletedCount} of ${selectedIds.length} selected offers deleted.`)
    } catch (deleteError) {
      setCampaignDeleteError(deleteError instanceof Error ? deleteError.message : 'Selected offers could not be deleted.')
    } finally {
      deletingCampaignOffersRef.current = false
      setDeletingCampaignOffers(false)
    }
  }

  const deleteCampaignOffer = async (campaign: CampaignOffer) => {
    if (userRole !== 'MANAGER' || !window.confirm(`Delete offer #${campaign.id} - ${campaign.name}?`)) return

    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(campaign.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!response.ok) {
        window.alert('Offer could not be deleted.')
        return
      }
      const updatedOffers = customCampaignOffers.filter((offer) => offer.id !== campaign.id)
      window.localStorage.setItem(customOffersStorageKey, JSON.stringify(updatedOffers))
      setCustomCampaignOffers(updatedOffers)
      setSelectedCampaignOfferIds((current) => current.filter((id) => id !== campaign.id))
      setActiveIncentiveOfferIds((current) => {
        const next = current.filter((id) => id !== campaign.id)
        try {
          window.localStorage.setItem(activeIncentiveOffersStorageKey, JSON.stringify(next))
        } catch { /* ignore */ }
        return next
      })
      setCampaignPage(1)
      setPageNotice(`Offer #${campaign.id} deleted.`)
    } catch {
      window.alert('Offer could not be deleted. Check your connection and try again.')
    }
  }
  const updateCampaignOfferStatus = async (campaign: CampaignOffer, updates: Partial<Pick<CampaignOffer, 'isHot' | 'status'>>) => {
    if (userRole !== 'MANAGER') return

    const updatedOffer = { ...campaign, ...updates }
    try {
      const response = await fetch(`/api/campaigns/${encodeURIComponent(campaign.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      if (!response.ok) {
        setPageNotice('Offer status could not be saved.')
        return
      }
      const payload = await response.json() as { offer?: CampaignOffer }
      const savedOffer = payload.offer || updatedOffer
      const updatedOffers = [...customCampaignOffers.filter((offer) => offer.id !== campaign.id), savedOffer]
      window.localStorage.setItem(customOffersStorageKey, JSON.stringify(updatedOffers))
      setCustomCampaignOffers(updatedOffers)

      const notice = updates.isHot !== undefined
        ? updates.isHot ? 'Offer marked HOT.' : 'HOT label removed.'
        : updates.status === 'PAUSED' ? 'Offer paused.' : 'Offer marked active.'
      setPageNotice(notice)
    } catch {
      setPageNotice('Offer status could not be saved. Check your connection and try again.')
    }
  }
  const maxHourly = Math.max(
    1,
    ...dashboardHourly.clicks,
    ...dashboardHourly.conversions,
    ...dashboardHourly.revenue,
  )
  const scaleHourly = (value: number) => 210 - (value / maxHourly) * 200
  const chartRevenuePoints = dashboardHourly.revenue
    .map((value, index) => `${36 + index * 19.2},${scaleHourly(value)}`)
    .join(' ')
  const chartClickPoints = dashboardHourly.clicks
    .map((value, index) => `${36 + index * 19.2},${scaleHourly(value)}`)
    .join(' ')
  const chartConversionPoints = dashboardHourly.conversions
    .map((value, index) => `${36 + index * 19.2},${scaleHourly(value)}`)
    .join(' ')
  const money = (value: number) => `$${value.toFixed(value >= 100 || Number.isInteger(value) ? 0 : 2)}`
  const reverseConversion = async (conversionId: string, payout: number) => {
    setReversingConversionId(conversionId)
    setConversionActionNotice(null)
    try {
      const response = await fetch(`/api/conversions/${encodeURIComponent(conversionId)}/reverse`, {
        method: 'POST',
        credentials: 'include',
      })
      const payload = await response.json().catch(() => null) as {
        error?: string
        payoutRemoved?: number
        invoiceId?: string | null
        invoiceRemoved?: boolean
        invoiceTotal?: number | null
      } | null
      if (!response.ok || !payload) {
        setConversionActionNotice({
          tone: 'error',
          message: payload?.error || 'Unable to reverse this conversion.',
        })
        return
      }

      setReportData((current) => current ? {
        ...current,
        rows: current.rows.map((row) => String(row.id || '') === conversionId
          ? { ...row, status: 'Reversed', revenue: 0 }
          : row),
      } : current)
      const amount = formatCrackBountyMoney(Number(payload.payoutRemoved ?? payout))
      const message = payload.invoiceRemoved
        ? `Conversion reversed. ${amount} removed; the empty pending invoice was removed.`
        : payload.invoiceId
          ? `Conversion reversed. ${amount} removed from the pending invoice.`
          : `Conversion reversed. ${amount} removed from payable earnings.`
      setConversionActionNotice({ tone: 'success', message })
    } catch (error) {
      console.error('Unable to reverse conversion:', error)
      setConversionActionNotice({
        tone: 'error',
        message: 'Unable to reverse this conversion. Try again.',
      })
    } finally {
      setReversingConversionId(null)
    }
  }

  const renderFeaturedSlide = (
    campaign: FeaturedCampaign,
    key: string,
    animationClass: string,
    isOutgoing = false,
  ) => (
    <div key={key} className={`${styles.featuredSlide} ${animationClass}`} aria-hidden={isOutgoing}>
      <Image src={toCampaignImageSource(campaign.id, campaign.imageSource ?? `/affmine/campaigns/${campaign.id}.png`)} alt={`${campaign.name} offer preview`} width={200} height={124} className={styles.campaignImage} loading="eager" unoptimized={Boolean(campaign.imageSource)} />
      <div className={styles.featuredDetails}>
        <div className={styles.featuredTitle}>
          #{campaign.id}{' '}
          {canNavigateOffer(campaign) ? (
            <a href={`/campaigns/${campaign.id}`} target="_blank" rel="noreferrer"><strong>{campaign.name}</strong></a>
          ) : (
            <strong className={styles.campaignNameLocked} title={PENDING_OFFER_HINT}>{campaign.name}</strong>
          )}
        </div>
        <div className={styles.featuredMeta}>
          <b>Geo:</b> <CampaignUpdateFlag geo={campaign.country} id={campaign.id} /> <b>|</b> {campaign.category}
        </div>
        <div className={styles.featuredMeta}><b>Payout:</b> <strong className={styles.payout}>{campaign.payout}</strong></div>
      </div>
    </div>
  )

  const wizardTextField = (name: string, label: string, placeholder = '', type = 'text') => (
    <label className={styles.wizardField} key={name}>
      <span>{label}</span>
      <input type={type} value={wizardFields[name] ?? (type === 'color' ? '#ffffff' : '')} placeholder={placeholder} onChange={(event) => setWizardFields((fields) => ({ ...fields, [name]: event.target.value }))} />
    </label>
  )

  const wizardSelect = (name: string, label: string, options: string[]) => (
    <label className={styles.wizardField} key={name}>
      <span>{label}</span>
      <select value={wizardFields[name] ?? (name === 'desktopMaxOffers' ? '5' : options[0])} onChange={(event) => setWizardFields((fields) => ({ ...fields, [name]: event.target.value }))}>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  )

  const wizardToggle = (name: keyof typeof wizardToggles, label: string, description?: string) => (
    <label className={styles.wizardToggle} key={name}>
      <input type="checkbox" checked={wizardToggles[name]} onChange={(event) => setWizardToggles((toggles) => ({ ...toggles, [name]: event.target.checked }))} />
      <span><strong>{label}</strong>{description && <small>{description}</small>}</span>
      <b>{wizardToggles[name] ? 'On' : 'Off'}</b>
    </label>
  )

  return (
    <div className={styles.app}>
      <header className={styles.topbar}>
        <Link href="/dashboard" className={styles.brand} aria-label="Crack Bounty dashboard">
          <Image src="/logo.png" alt="Crack Bounty" width={2172} height={724} priority />
        </Link>
        <button
          type="button"
          className={styles.menuToggle}
          onClick={() => {
            setMenuRotated((rotated) => !rotated)
            toggleSidebar()
          }}
          aria-label="Toggle navigation"
          aria-expanded={isMobileViewport ? mobileNavOpen : !desktopSidebarHidden}
        >
          <i
            className="fa fa-bars"
            aria-hidden="true"
            style={{ transform: `rotate(${menuRotated ? 180 : 0}deg)` }}
          />
        </button>
        <form className={styles.searchForm} onSubmit={(event) => {
          event.preventDefault()
          setCampaignSearch(search)
          setCampaignPage(1)
          if (pathname !== '/campaigns/browse') router.push('/campaigns/browse')
        }}>
          <button type="submit" className={styles.searchButton} aria-label="Search offers"><i className="fa fa-search" aria-hidden="true" /></button>
          <input
            name="qcmp"
            value={search}
            onChange={(event) => {
              const nextSearch = event.target.value
              setSearch(nextSearch)
              setCampaignSearch(nextSearch)
              setCampaignPage(1)
            }}
            aria-label="Search offers"
            placeholder="Search offers..."
          />
        </form>
        <div className={styles.updates}>
          <span className={styles.updatesLabel}>Updates:</span>{' '}
          <span className={styles.updatesText} dangerouslySetInnerHTML={{ __html: tickerHtml }} />
          <span className={`${styles.updatesCursor}${tickerTyping ? ` ${styles.updatesCursorTyping}` : ''}`} aria-hidden="true">|</span>
        </div>
        <div className={styles.topActions}>
          <NewsUpdatesPopover
            isOpen={newsOpen}
            isManager={userRole === 'MANAGER'}
            onToggle={() => {
              setNewsOpen(!newsOpen)
              setProfileOpen(false)
            }}
          />
          <div className={styles.popoverWrap}>
            <button type="button" className={styles.profileButton} aria-label={userName ? `Profile for ${userName}` : 'Profile'} aria-expanded={profileOpen} onClick={() => { setProfileOpen(!profileOpen); setNewsOpen(false) }}>
              <CircleUserRound size={17} />
              <b>{userName}</b>
              <ChevronDown size={12} />
            </button>
            {profileOpen && (
              <div className={`${styles.popover} ${styles.profilePopover}`}>
                <div className={styles.popoverTitle}>Profile</div>
                <Link href="/account/settings"><Settings size={14} />Settings</Link>
                <button type="button" onClick={signOut} disabled={isSigningOut}><LogOut size={14} />{isSigningOut ? 'Logging out…' : 'Logout'}</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <aside className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ''} ${desktopSidebarHidden ? styles.sidebarHidden : ''}`}>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link className={`${styles.navLink} ${pathname === '/dashboard' ? styles.navActive : ''}`} href="/dashboard" aria-current={pathname === '/dashboard' ? 'page' : undefined} onClick={closeNavigation}>
            <i className={`fas fa-tachometer-alt ${styles.navIcon}`} aria-hidden="true" /><span>Dashboard</span>
          </Link>
          {visibleMenuGroups.slice(0, 4).map(({ label, iconClass, items }) => {
            const groupActive = items.some((item) => isMenuItemActive(pathname, item.href, { incentiveDetail: detailedCampaignIncentiveOnly }))
            const groupExpanded = openGroups.includes(label) || groupActive
            return (
              <div className={styles.navGroup} key={label}>
                <button type="button" className={`${styles.navLink} ${groupActive ? styles.navActive : ''}`} aria-expanded={groupExpanded} onClick={() => toggleGroup(label)}>
                  <i className={`${iconClass} ${styles.navIcon}`} aria-hidden="true" /><span>{label}</span><span className={`${styles.navCaret} ${groupActive ? styles.navCaretActive : ''}`} aria-hidden="true" />
                </button>
                <div className={`${styles.submenu} ${groupExpanded ? styles.submenuExpanded : ''}`} aria-hidden={!groupExpanded}>
                  <div className={styles.submenuInner}>
                    {items.map((item) => (
                      <Link
                        className={isMenuItemActive(pathname, item.href, { incentiveDetail: detailedCampaignIncentiveOnly }) ? styles.submenuActive : ''}
                        href={item.href}
                        key={item.href}
                        aria-current={isMenuItemActive(pathname, item.href, { incentiveDetail: detailedCampaignIncentiveOnly }) ? 'page' : undefined}
                        onClick={(event) => {
                          event.preventDefault()
                          closeNavigation()
                          if (pathname !== item.href) router.push(item.href)
                        }}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
          <Link className={`${styles.navLink} ${pathname === '/payments' ? styles.navActive : ''}`} href="/payments" aria-current={pathname === '/payments' ? 'page' : undefined} onClick={closeNavigation}><i className={`fa fa-money ${styles.navIcon}`} aria-hidden="true" /><span>Payments</span></Link>
          <div className={styles.navGroup}>
            <button type="button" className={`${styles.navLink} ${accountMenuActive ? styles.navActive : ''}`} aria-expanded={accountMenuExpanded} onClick={() => toggleGroup('Account')}>
              <i className={`fa fa-user ${styles.navIcon}`} aria-hidden="true" /><span>Account</span><span className={`${styles.navCaret} ${accountMenuActive ? styles.navCaretActive : ''}`} aria-hidden="true" />
            </button>
            <div className={`${styles.submenu} ${accountMenuExpanded ? styles.submenuExpanded : ''}`} aria-hidden={!accountMenuExpanded}>
              <div className={styles.submenuInner}>
                {accountMenuItems.map((item) => (
                  <Link
                    className={isMenuItemActive(pathname, item.href) ? styles.submenuActive : ''}
                    href={item.href}
                    key={item.href}
                    aria-current={isMenuItemActive(pathname, item.href) ? 'page' : undefined}
                    onClick={(event) => {
                      event.preventDefault()
                      closeNavigation()
                      if (pathname !== item.href) router.push(item.href)
                    }}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
          <a
            href="#support"
            className={`${styles.navLink} ${supportMessengerOpen ? styles.navActive : ''}`}
            onClick={(event) => {
              // Crack Bounty: Support opens the messenger popup.
              event.preventDefault()
              event.stopPropagation()
              openSupportMessenger()
            }}
          >
            <i className={`fa fa-support ${styles.navIcon}`} aria-hidden="true" /><span>Support</span>
          </a>
        </nav>

        <div className={styles.sidebarFooter}>
          <Link href="/terms">Terms</Link><span>|</span><Link href="/privacy">Privacy</Link>
          <p>© 2026 Crack Bounty LLC</p>
        </div>
      </aside>

      {mobileNavOpen && <button className={styles.backdrop} type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}

      <main className={`${styles.main} ${desktopSidebarHidden ? styles.mainExpanded : ''}`}>
        {!campaignDetail && !isSmartlinkPage && (
          <div className={`${styles.pageHeader} ${!pageTitle ? styles.pageHeaderEmpty : ''}`}>
            {pageTitle ? <h1>{pageTitle}</h1> : null}
            <div className={styles.pageHeaderRight}>
              {isDashboard && <ServerTime />}
              {reportPage && (
                <div className={styles.reportDatePicker}>
                  <input
                    ref={reportRangeAnchorRef}
                    type="text"
                    readOnly
                    id="reportrange"
                    className={styles.reportRangeInput}
                    value={reportRangeValue}
                    aria-expanded={showReportDates}
                    aria-label="Report date range"
                    onClick={() => setShowReportDates((open) => !open)}
                  />
                  {showReportDates && (
                    <ReportDateRangePicker
                      startDate={reportStartDate}
                      endDate={reportEndDate}
                      presetLabel={reportPreset}
                      presets={reportPresets}
                      anchorRef={reportRangeAnchorRef}
                      onApply={applyReportDates}
                      onCancel={() => setShowReportDates(false)}
                    />
                  )}
                </div>
              )}
              {(pathname === '/contentlocker' || pathname === '/offerwall') && (
                <Link className={styles.pagePrimaryButton} href={pathname === '/contentlocker' ? '/contentlocker/new' : '/offerwall/new'}>
                  <i className="fa fa-plus" aria-hidden="true" />{pathname === '/contentlocker' ? 'New Content Locker' : 'New OfferWall'}
                </Link>
              )}
            </div>
          </div>
        )}

        {error && <div role="alert" className={styles.error}>{error}</div>}

        {isDashboard ? <div className={styles.notices}>
          {approvedOfferNotices.map((notice) => (
            <section key={notice.id} className={`${styles.notice} ${styles.noticeApproved}`}>
              <div className={styles.noticeApprovedHead}>
                <span className={styles.noticeApprovedIcon}>✓</span>
                <span>Offer request approved</span>
              </div>
              <p>
                Your request on offer <Link href={`/campaigns/${notice.campaignId}`}><strong>#{notice.campaignId} {notice.campaignName}</strong></Link> has been approved. You can start sending high-quality traffic.
              </p>
              <button
                type="button"
                className={styles.noticeApprovedClose}
                aria-label={`Dismiss offer approval notice for ${notice.campaignName}`}
                disabled={dismissingNoticeId === notice.id}
                onClick={() => void dismissOfferApprovalNotice(notice.id)}
              >
                ×
              </button>
            </section>
          ))}
        </div> : null}

        {isCampaignAdd && userRole === null ? (
          <section className={`${styles.panel} ${styles.dataPage}`}>
            <h2 className={styles.sectionTitle}>OFFER MANAGEMENT</h2>
            <p className={styles.addOfferLoading}>Loading offer editor…</p>
          </section>
        ) : isCampaignAdd && userRole !== 'MANAGER' ? (
          <section className={`${styles.panel} ${styles.dataPage}`}>
            <h2 className={styles.sectionTitle}>OFFER MANAGEMENT</h2>
            <p>Manager access is required to add or edit offers.</p>
            <Link href={offerPlacement === 'INCENTIVE' ? '/incentive_offers' : '/campaigns/browse'} className={styles.pageSecondaryButton}>
              {offerPlacement === 'INCENTIVE' ? 'Back to incentive offers' : 'Back to campaigns'}
            </Link>
          </section>
        ) : isCampaignAdd ? (
          <section className={`${styles.panel} ${styles.dataPage} ${styles.addOfferPage}`}>
            <div className={styles.dataPageHeading}>
              <h2>
                {editingOfferId
                  ? (offerPlacement === 'INCENTIVE' ? 'EDIT INCENTIVE OFFER' : 'EDIT OFFER')
                  : (offerPlacement === 'INCENTIVE' ? 'ADD INCENTIVE OFFER' : 'ADD OFFER')}
              </h2>
              <Link href={offerPlacement === 'INCENTIVE' ? '/incentive_offers' : '/campaigns/browse'} className={styles.pageSecondaryButton}>
                {offerPlacement === 'INCENTIVE' ? 'Back to incentive offers' : 'Back to campaigns'}
              </Link>
            </div>
            {offerPlacement === 'INCENTIVE' && (
              <div className={styles.addIncentiveNotice} role="note">
                <span className={styles.addIncentiveNoticeBadge}>Incentive</span>
                <p>
                  These campaigns run only in <Link href="/contentlocker/new">Content Locker</Link> and <Link href="/offerwall/new">OfferWall</Link>.
                  Publishers cannot direct-link them.
                </p>
              </div>
            )}
            {offerFormError && <div role="alert" className={styles.error}>{offerFormError}</div>}
            <form className={`${styles.addOfferForm} ${offerPlacement === 'INCENTIVE' ? styles.addIncentiveOfferForm : ''}`} onSubmit={submitOffer}>
              {offerPlacement === 'INCENTIVE' ? (
                <>
                  <section className={styles.addOfferSection}>
                    <header className={styles.addOfferSectionHead}>
                      <h3><span className={styles.addOfferSectionIndex}>01</span> Campaign details</h3>
                      <p>Your site ID, name, payout, and conversion type for the catalog row.</p>
                    </header>
                    <div className={styles.addOfferFields}>
                      <label className={styles.addOfferField}>Offer ID (your site)
                        <div className={styles.addOfferIdRow}>
                          <input name="offerId" type="text" inputMode="numeric" pattern="[0-9]+" value={offerDraft.id} onChange={(event) => updateOfferDraft('id', event.target.value)} readOnly={Boolean(editingOfferId)} required />
                          {!editingOfferId && (
                            <button
                              type="button"
                              className={styles.addOfferGhostButton}
                              onClick={() => {
                                const nextId = generateCampaignOfferIds(
                                  [...allSeedCampaignOffers, ...customCampaignOffers].map((offer) => offer.id),
                                  1,
                                )[0]
                                updateOfferDraft('id', nextId)
                              }}
                            >
                              Next ID
                            </button>
                          )}
                        </div>
                        <p className={styles.addOfferFieldHint}>
                          Internal ID for your catalog and tracking; Affmine&apos;s ID stays in the destination URL.
                        </p>
                      </label>
                      <label className={styles.addOfferField}>Marketplace Offer ID (cmpid)
                        <input
                          name="marketplaceOfferId"
                          type="text"
                          value={offerDraft.marketplaceOfferId ?? ''}
                          onChange={(event) => updateOfferDraft('marketplaceOfferId', event.target.value)}
                        />
                        <p className={styles.addOfferFieldHint}>
                          Match the marketplace&apos;s #cmpid# value for conversion attribution.
                        </p>
                      </label>
                      <label className={styles.addOfferField}>Offer name
                        <input
                          name="offerName"
                          type="text"
                          placeholder="My App - iPhone/iPad - CPE - US"
                          value={offerDraft.name}
                          onChange={(event) => updateOfferDraft('name', event.target.value)}
                          required
                        />
                      </label>
                      <label className={styles.addOfferField}>Payout (USD)
                        <input name="payout" type="number" min="0.01" step="0.01" value={offerDraft.payout} onChange={(event) => updateOfferDraft('payout', event.target.value)} required />
                      </label>
                      <fieldset className={`${styles.addOfferField} ${styles.addOfferTypeField}`}>
                        <legend>Offer type</legend>
                        <div className={styles.addOfferTypeOptions} role="group" aria-label="Offer types">
                          {incentiveOfferTypeOptions.map((type) => {
                            const selected = offerDraft.offerTypes.includes(type)
                            return <button key={type} type="button" aria-pressed={selected} className={`${styles.addOfferTypeButton} ${selected ? styles.addOfferTypeSelected : ''} ${type === 'SOI' ? styles.addOfferTypeSoi : ''}`} onClick={() => toggleOfferType(type)}>{type}</button>
                          })}
                        </div>
                      </fieldset>
                      <label className={styles.addOfferField}>Category
                        <select value={offerDraft.category} onChange={(event) => updateOfferDraft('category', event.target.value)}>
                          {offerCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                        </select>
                      </label>
                    </div>
                  </section>

                  <section className={styles.addOfferSection}>
                    <header className={styles.addOfferSectionHead}>
                      <h3><span className={styles.addOfferSectionIndex}>02</span> Targeting</h3>
                      <p>Geos and devices shown in the incentive catalog.</p>
                    </header>
                    <div className={styles.addOfferFields}>
                      <fieldset className={`${styles.addOfferField} ${styles.addOfferTypeField} ${styles.addOfferWideField} ${styles.addOfferGeoField}`}>
                        <legend>Geo</legend>
                        {(() => {
                          const selectedGeos = getDraftGeos()
                          const knownGeos = campaignFilterOptions.country.filter((option) => option.value !== 'All')
                          const geoOptions: CampaignFilterOption[] = [
                            ...knownGeos,
                            ...selectedGeos
                              .filter((geo) => !knownGeos.some((option) => option.value === geo))
                              .map((geo) => ({ value: geo, label: geo })),
                          ]
                          const query = geoSearch.trim().toLowerCase()
                          const filteredGeos = query
                            ? geoOptions.filter((option) => (
                              option.value.toLowerCase().includes(query)
                              || option.label.toLowerCase().includes(query)
                            ))
                            : geoOptions
                          const allSelected = geoOptions.every((option) => selectedGeos.includes(option.value))

                          return (
                            <div className={styles.addOfferGeoPicker}>
                              <div className={styles.addOfferGeoToolbar}>
                                <label className={styles.addOfferGeoSearch}>
                                  <Search size={13} aria-hidden="true" />
                                  <input
                                    type="search"
                                    value={geoSearch}
                                    onChange={(event) => setGeoSearch(event.target.value)}
                                    placeholder="Search country or code…"
                                    aria-label="Search geos"
                                  />
                                  {geoSearch ? (
                                    <button
                                      type="button"
                                      className={styles.addOfferGeoSearchClear}
                                      aria-label="Clear geo search"
                                      onClick={() => setGeoSearch('')}
                                    >
                                      <X size={12} aria-hidden="true" />
                                    </button>
                                  ) : null}
                                </label>
                                <div className={styles.addOfferGeoToolbarActions}>
                                  <button
                                    type="button"
                                    className={styles.addOfferTextButton}
                                    onClick={() => setDraftGeos(geoOptions.map((option) => option.value))}
                                    disabled={allSelected}
                                  >
                                    Select all
                                  </button>
                                  <span className={styles.addOfferGeoToolbarSep} aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    className={styles.addOfferTextButton}
                                    onClick={() => setDraftGeos([])}
                                    disabled={selectedGeos.length === 0}
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>

                              <div className={styles.addOfferGeoSelected} aria-live="polite">
                                {selectedGeos.length ? selectedGeos.map((geo) => {
                                  const option = geoOptions.find((candidate) => candidate.value === geo)
                                  const Flag = CountryFlags[geo.toUpperCase() as keyof typeof CountryFlags]
                                  return (
                                    <button
                                      key={geo}
                                      type="button"
                                      className={styles.addOfferGeoTag}
                                      onClick={() => toggleDraftGeo(geo)}
                                      title={`Remove ${option?.label ?? geo}`}
                                    >
                                      {Flag ? <Flag className={styles.addOfferGeoFlag} aria-hidden="true" /> : null}
                                      <span>{geo}</span>
                                      <X size={11} aria-hidden="true" />
                                    </button>
                                  )
                                }) : (
                                  <span className={styles.addOfferGeoEmptyHint}>No geos selected</span>
                                )}
                                <span className={styles.addOfferGeoCount}>{selectedGeos.length} selected</span>
                              </div>

                              <div className={styles.addOfferGeoList} role="group" aria-label="Geo options">
                                {filteredGeos.map((option) => {
                                  const selected = selectedGeos.includes(option.value)
                                  const Flag = option.flag
                                    ? CountryFlags[option.flag as keyof typeof CountryFlags]
                                    : null
                                  return (
                                    <button
                                      key={option.value}
                                      type="button"
                                      aria-pressed={selected}
                                      title={option.label}
                                      className={`${styles.addOfferGeoChip} ${selected ? styles.addOfferGeoChipSelected : ''}`}
                                      onClick={() => toggleDraftGeo(option.value)}
                                    >
                                      {Flag ? <Flag className={styles.addOfferGeoFlag} aria-hidden="true" /> : null}
                                      <span className={styles.addOfferGeoCode}>{option.value}</span>
                                      <span className={styles.addOfferGeoLabel}>{option.label}</span>
                                      {selected ? <Check size={12} className={styles.addOfferGeoCheck} aria-hidden="true" /> : null}
                                    </button>
                                  )
                                })}
                                {!filteredGeos.length && (
                                  <div className={styles.addOfferGeoEmpty}>No countries match “{geoSearch.trim()}”.</div>
                                )}
                              </div>
                            </div>
                          )
                        })()}
                      </fieldset>
                      <fieldset className={`${styles.addOfferField} ${styles.addOfferTypeField} ${styles.addOfferWideField}`}>
                        <legend className={styles.addOfferDeviceLegend}>
                          <span>Device</span>
                          <CampaignDeviceIcons devices={offerDraft.device} />
                        </legend>
                        <div className={styles.addOfferTypeOptions} role="group" aria-label="Device options">
                          {[{ value: 'All', label: 'All' }, ...campaignFilterOptions.device.filter((option) => option.value !== 'All')].map((option) => {
                            const { value, label } = option
                            const selected = value === 'All'
                              ? offerDraft.device.length === campaignFilterOptions.device.filter((candidate) => candidate.value !== 'All').length
                              : offerDraft.device.includes(value)
                            return <button key={value} type="button" aria-pressed={selected} className={`${styles.addOfferTypeButton} ${selected ? styles.addOfferTypeSelected : ''}`} onClick={() => {
                              if (value === 'All') {
                                setOfferDraft((draft) => ({ ...draft, device: campaignFilterOptions.device.filter((candidate) => candidate.value !== 'All').map((candidate) => candidate.value) }))
                                return
                              }
                              toggleOfferDevice(value)
                            }}>{label}</button>
                          })}
                        </div>
                        <p className={styles.addOfferFieldHint}>App Install CPI/CPE offers usually use iPhone, iPad, and Mobile (Other).</p>
                      </fieldset>
                    </div>
                  </section>

                  <section className={styles.addOfferSection}>
                    <header className={styles.addOfferSectionHead}>
                      <h3><span className={styles.addOfferSectionIndex}>03</span> Creative & destination</h3>
                      <p>Catalog thumbnail and locker conversion URL.</p>
                    </header>
                    <div className={styles.addOfferFields}>
                      <div className={`${styles.addOfferField} ${styles.addOfferWideField} ${styles.addOfferThumbField}`}>
                        <span className={styles.addOfferThumbLabel}>Preview thumbnail URL</span>
                        <div className={styles.addOfferThumbRow}>
                          <input
                            name="imageSource"
                            type="text"
                            inputMode="url"
                            placeholder="/affmine/preview_i/34928.png"
                            value={offerDraft.imageSource}
                            onChange={(event) => updateOfferDraft('imageSource', event.target.value)}
                            required
                            aria-describedby="incentive-thumb-preview-status"
                          />
                          <div
                            className={`${styles.addOfferThumbPreview} ${imagePreviewState === 'ready' ? styles.addOfferThumbPreviewReady : ''} ${imagePreviewState === 'error' ? styles.addOfferThumbPreviewError : ''}`}
                            aria-live="polite"
                          >
                            {previewImageSrc && imagePreviewState !== 'error' ? (
                              // Native img so relative + any https URL preview reliably (Next/Image remote allowlist).
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={previewImageSrc}
                                src={previewImageSrc}
                                alt="Catalog thumbnail preview"
                                width={50}
                                height={50}
                                onLoad={() => setImagePreviewState('ready')}
                                onError={() => setImagePreviewState('error')}
                              />
                            ) : (
                              <span className={styles.addOfferThumbPlaceholder}>50×50</span>
                            )}
                          </div>
                        </div>
                        <span
                          id="incentive-thumb-preview-status"
                          className={`${styles.addOfferFieldHint} ${imagePreviewState === 'ready' ? styles.addOfferHintOk : ''} ${imagePreviewState === 'error' || (!previewImageSrc && (offerDraft.imageSource ?? '').trim()) ? styles.addOfferHintError : ''}`}
                        >
                          {!previewImageSrc && (offerDraft.imageSource ?? '').trim()
                            ? 'Enter a path like /affmine/preview_i/34928.png or a full https:// image URL.'
                            : imagePreviewState === 'error'
                              ? 'Could not load that image — check the path or URL.'
                              : imagePreviewState === 'ready'
                                ? 'Live 50×50 catalog thumbnail.'
                                : previewImageSrc
                                  ? 'Loading thumbnail…'
                                  : 'Paste a local /affmine/… path or remote image URL to preview.'}
                        </span>
                      </div>

                      <div className={`${styles.addOfferCatalogLive} ${styles.addOfferWideField}`} aria-label="Live catalog row preview">
                        <div className={styles.addOfferCatalogLiveHead}>
                          <span>Live catalog row</span>
                          <span>Incentive Offers</span>
                        </div>
                        <div className={styles.addOfferCatalogLiveRow}>
                          <span className={`${styles.incentiveCheckbox} ${styles.incentiveCheckboxChecked}`} aria-hidden="true">
                            <span className={styles.incentiveCheckboxLabel} />
                          </span>
                          <span className={styles.addOfferCatalogLiveThumb}>
                            {previewImageSrc && imagePreviewState === 'ready' ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={previewImageSrc} alt="" width={36} height={36} />
                            ) : (
                              <span>50×50</span>
                            )}
                          </span>
                          <div className={styles.addOfferCatalogLiveMeta}>
                            <div className={styles.addOfferCatalogLiveTitle}>
                              <span className={styles.addOfferCatalogLiveName}>
                                {(offerDraft.name || 'Offer name').trim()}
                              </span>
                              <strong className={styles.addOfferCatalogLivePayout}>
                                ${Number(offerDraft.payout || 0).toFixed(2)}
                              </strong>
                            </div>
                            <div className={styles.addOfferCatalogLiveSub}>
                              <span>{offerDraft.category || 'App Install'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{getDraftGeos().join(', ') || 'No geo'}</span>
                              <span aria-hidden="true">·</span>
                              <span>{(offerDraft.offerTypes[0] || 'CPI')}</span>
                              <CampaignDeviceIcons devices={offerDraft.device} />
                            </div>
                          </div>
                          <span className={`${styles.offerAction} ${styles.offerActionView}`}>
                            <i className="fa fa-check" aria-hidden="true" />
                            View
                          </span>
                        </div>
                      </div>

                      <label className={`${styles.addOfferField} ${styles.addOfferWideField}`}>Description
                        <textarea
                          name="description"
                          rows={3}
                          placeholder="Complete profile registration and mobile verification."
                          value={offerDraft.description}
                          onChange={(event) => updateOfferDraft('description', event.target.value)}
                          required
                        />
                      </label>
                      <label className={`${styles.addOfferField} ${styles.addOfferWideField}`}>
                        Destination / conversion URL
                        <input
                          name="offerLink"
                          type="text"
                          inputMode="url"
                          placeholder="https://example.com/offer"
                          value={offerDraft.offerLink}
                          onChange={(event) => updateOfferDraft('offerLink', event.target.value)}
                          required={!editingOfferId}
                        />
                        <span className={styles.addOfferFieldHint}>Used inside Content Locker / OfferWall. Not published as a publisher tracking link.</span>
                      </label>
                    </div>
                  </section>

                  <div className={styles.addOfferActions}>
                    {!editingOfferId && (
                      <button type="button" className={styles.pageSecondaryButton} onClick={() => setAffminePickerOpen(true)}>
                        <Search size={14} />Import from Affmine
                      </button>
                    )}
                    <button type="submit" className={styles.pagePrimaryButton}>
                      {editingOfferId ? <Check size={14} /> : <Plus size={14} />}
                      {editingOfferId ? 'Save changes' : 'Add incentive offer'}
                    </button>
                    <Link href="/incentive_offers" className={styles.pageSecondaryButton}>Cancel</Link>
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.addOfferFields}>
                    <label className={styles.addOfferField}>Offer ID (your site)
                      <input name="offerId" type="text" inputMode="numeric" pattern="[0-9]+" value={offerDraft.id} onChange={(event) => updateOfferDraft('id', event.target.value)} readOnly={Boolean(editingOfferId)} required />
                      <p className={styles.addOfferFieldHint}>
                        Internal ID for your catalog and tracking; Affmine&apos;s ID stays in the destination URL.
                      </p>
                    </label>
                    <label className={styles.addOfferField}>Marketplace Offer ID (cmpid)
                      <input
                        name="marketplaceOfferId"
                        type="text"
                        value={offerDraft.marketplaceOfferId ?? ''}
                        onChange={(event) => updateOfferDraft('marketplaceOfferId', event.target.value)}
                      />
                      <p className={styles.addOfferFieldHint}>
                        Match the marketplace&apos;s #cmpid# value for conversion attribution.
                      </p>
                    </label>
                    <label className={styles.addOfferField}>Offer name
                      <input name="offerName" type="text" placeholder="Offer name" value={offerDraft.name} onChange={(event) => updateOfferDraft('name', event.target.value)} required />
                    </label>
                    <label className={styles.addOfferField}>Payout
                      <input name="payout" type="number" min="0.01" step="0.01" value={offerDraft.payout} onChange={(event) => updateOfferDraft('payout', event.target.value)} required />
                    </label>
                    <fieldset className={`${styles.addOfferField} ${styles.addOfferTypeField}`}>
                      <legend>Offer type</legend>
                      <div className={styles.addOfferTypeOptions} role="group" aria-label="Offer types">
                        {standardOfferTypeOptions.map((type) => {
                          const selected = offerDraft.offerTypes.includes(type)
                          return <button key={type} type="button" aria-pressed={selected} className={`${styles.addOfferTypeButton} ${selected ? styles.addOfferTypeSelected : ''} ${type === 'SOI' ? styles.addOfferTypeSoi : ''}`} onClick={() => toggleOfferType(type)}>{type}</button>
                        })}
                      </div>
                    </fieldset>
                    <fieldset className={`${styles.addOfferField} ${styles.addOfferTypeField}`}>
                      <legend>Need approval</legend>
                      <div className={styles.addOfferTypeOptions} role="group" aria-label="Need approval">
                        <button type="button" aria-pressed={offerDraft.requiresApproval} className={`${styles.addOfferTypeButton} ${offerDraft.requiresApproval ? styles.addOfferTypeSelected : ''}`} onClick={() => setOfferDraft((draft) => ({ ...draft, requiresApproval: true }))}>Yes</button>
                        <button type="button" aria-pressed={!offerDraft.requiresApproval} className={`${styles.addOfferTypeButton} ${!offerDraft.requiresApproval ? styles.addOfferTypeSelected : ''}`} onClick={() => setOfferDraft((draft) => ({ ...draft, requiresApproval: false }))}>No</button>
                      </div>
                      <p className={styles.addOfferFieldHint}>
                        {offerDraft.requiresApproval
                          ? 'Publishers must apply. Tracking stays locked until a manager approves.'
                          : 'Publishers can open and use this offer immediately (View).'}
                      </p>
                    </fieldset>
                    <label className={styles.addOfferField}>Category
                      <select value={offerDraft.category} onChange={(event) => updateOfferDraft('category', event.target.value)}>
                        {offerCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                      </select>
                    </label>
                    <label className={styles.addOfferField}>Geo
                      {offerDraft.countries && offerDraft.countries.length > 1 ? (
                        <>
                          <div className={styles.addOfferTypeOptions} role="group" aria-label="Offer geos">
                            {offerDraft.countries.map((geo) => {
                              const selected = getDraftGeos().includes(geo)
                              return (
                                <button
                                  key={geo}
                                  type="button"
                                  aria-pressed={selected}
                                  className={`${styles.addOfferTypeButton} ${selected ? styles.addOfferTypeSelected : ''}`}
                                  onClick={() => toggleDraftGeo(geo)}
                                >
                                  {geo}
                                </button>
                              )
                            })}
                          </div>
                          <span className={styles.addOfferFieldHint}>Select the countries where this offer is available.</span>
                        </>
                      ) : (
                        <select value={offerDraft.country ?? ''} onChange={(event) => updateOfferDraft('country', event.target.value)}>
                          <option value="" disabled>Select a country</option>
                          {campaignFilterOptions.country.filter((option) => option.value !== 'All').map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      )}
                    </label>
                    <fieldset className={`${styles.addOfferField} ${styles.addOfferTypeField} ${styles.addOfferWideField}`}>
                      <legend>Device</legend>
                      <div className={styles.addOfferTypeOptions} role="group" aria-label="Device options">
                        {[{ value: 'All', label: 'All' }, ...campaignFilterOptions.device.filter((option) => option.value !== 'All')].map((option) => {
                          const { value, label } = option
                          const selected = value === 'All'
                            ? offerDraft.device.length === campaignFilterOptions.device.filter((candidate) => candidate.value !== 'All').length
                            : offerDraft.device.includes(value)
                          return <button key={value} type="button" aria-pressed={selected} className={`${styles.addOfferTypeButton} ${selected ? styles.addOfferTypeSelected : ''}`} onClick={() => {
                            if (value === 'All') {
                              setOfferDraft((draft) => ({ ...draft, device: campaignFilterOptions.device.filter((candidate) => candidate.value !== 'All').map((candidate) => candidate.value) }))
                              return
                            }
                            toggleOfferDevice(value)
                          }}>{label}</button>
                        })}
                      </div>
                    </fieldset>
                    <label className={`${styles.addOfferField} ${styles.addOfferWideField}`}>View image source
                      <input name="imageSource" type="text" inputMode="url" placeholder="https://example.com/offer-image.png or /api/campaigns/123/image" value={offerDraft.imageSource} onChange={(event) => updateOfferDraft('imageSource', event.target.value)} required />
                    </label>
                    {offerDraft.imageSource && (
                      <div className={`${styles.addOfferImagePreview} ${styles.addOfferWideField}`}>
                        <span>Preview</span>
                        <Image src={offerDraft.imageSource} alt="Offer preview" width={160} height={100} unoptimized />
                      </div>
                    )}
                    <label className={`${styles.addOfferField} ${styles.addOfferWideField}`}>Description
                      <textarea name="description" rows={4} value={offerDraft.description} onChange={(event) => updateOfferDraft('description', event.target.value)} required />
                    </label>
                    <label className={`${styles.addOfferField} ${styles.addOfferWideField}`}>Offer link
                      <input name="offerLink" type="url" placeholder="https://example.com/offer" value={offerDraft.offerLink} onChange={(event) => updateOfferDraft('offerLink', event.target.value)} required={!editingOfferId} />
                    </label>
                  </div>
                  <div className={styles.addOfferActions}>
                    {!editingOfferId && (
                      <button type="button" className={styles.pageSecondaryButton} onClick={() => setAffminePickerOpen(true)}>
                        <Search size={14} />Import from Affmine
                      </button>
                    )}
                    <button type="submit" className={styles.pagePrimaryButton}>
                      {editingOfferId ? <Check size={14} /> : <Plus size={14} />}
                      {editingOfferId ? 'Save changes' : 'Add offer'}
                    </button>
                    <Link href="/campaigns/browse" className={styles.pageSecondaryButton}>Cancel</Link>
                  </div>
                </>
              )}
            </form>
            {affminePickerOpen && (
              <AffmineOfferPicker
                existingOfferIds={[...allSeedCampaignOffers, ...customCampaignOffers].flatMap((offer) => [
                  offer.id,
                  getAffmineSourceOfferId(offer.offerLink ?? '') ?? '',
                ]).filter(Boolean)}
                sidebarHidden={desktopSidebarHidden}
                onClose={() => setAffminePickerOpen(false)}
                onImport={importAffmineOffer}
                onImportMany={importAffmineOffers}
              />
            )}
          </section>
        ) : reportPage ? (
          <>
          <section className={`${styles.panel} ${styles.dataPage} ${styles.reportPanel} ${pathname === '/reports/subid' ? styles.subIdReport : ''}`}>
            <div className={styles.reportHeading}>
              <h2><i className="fa fa-bar-chart" aria-hidden="true" /> {reportPage.title}</h2>
              <div className={styles.reportTools}>
                <input
                  id="table_search"
                  type="text"
                  className="table_search"
                  aria-label="Search"
                  placeholder="Search"
                  value={pageSearch}
                  onChange={(event) => setPageSearch(event.target.value)}
                />
              </div>
            </div>
            {pathname === '/reports/conversions' && userRole === 'MANAGER' && conversionActionNotice ? (
              <p
                className={`${styles.conversionActionNotice} ${conversionActionNotice.tone === 'success' ? styles.conversionActionNoticeSuccess : styles.conversionActionNoticeError}`}
                role={conversionActionNotice.tone === 'error' ? 'alert' : 'status'}
              >
                {conversionActionNotice.message}
              </p>
            ) : null}
            <div className={styles.reportBody}>
            {pathname === '/reports/daily' ? (
              <div id="container" className={`${styles.reportChart} ${styles.bigchart}`} aria-label="Daily Reports chart">
                <ReportDailyBarChart
                  labels={reportData?.chartLabels?.length ? reportData.chartLabels : ['—']}
                  clicks={reportData?.chartClicks}
                  conversions={reportData?.chartConversions}
                  revenue={reportData?.chartRevenue}
                />
              </div>
            ) : null}
            <div className={styles.reportTableWrap}>
              {(() => {
                const query = pageSearch.trim().toLowerCase()
                const rows = (reportData?.rows || []).filter((row) => {
                  if (!query) return true
                  return Object.values(row).some((value) => String(value).toLowerCase().includes(query))
                })
                const showTotals = pathname !== '/reports/conversions' && !!reportData?.totals
                const entryCount = rows.length
                return (
              <>
              <table
                id={pathname === '/reports/daily' ? 'daily_reports' : 'table_report'}
                className={`${styles.dataTable} ${styles.displayTable}`}
              >
                <thead>
                  <tr>{reportPage.columns.map((column) => <th key={column} className={styles.sortableHeader}>{column}</th>)}</tr>
                </thead>
                {showTotals ? (
                  <tfoot>
                    <tr className={styles.dataTotal}>
                      {reportPage.columns.map((column, index) => {
                        if (index === 0) return <th key={column}>Total</th>
                        if (column === 'Name' || column === 'Tool ID') return <th key={column}></th>
                        if (column === 'Revenue' || column === 'EPC') {
                          return <th key={column}>{formatCrackBountyMoney(column === 'Revenue' ? reportData!.totals!.revenue : reportData!.totals!.epc)}</th>
                        }
                        if (column === 'CR') return <th key={column}>{formatReportCr(reportData!.totals!.cr)}</th>
                        if (column === 'Clicks') return <th key={column}>{reportData!.totals!.clicks}</th>
                        if (column === 'Leads') return <th key={column}>{reportData!.totals!.leads}</th>
                        return <th key={column}></th>
                      })}
                    </tr>
                  </tfoot>
                ) : null}
                <tbody>
                  {!rows.length ? (
                    <tr className={styles.dataEmpty}>
                      <td className={styles.dataTablesEmpty} colSpan={reportPage.columns.length} valign="top">No data available</td>
                    </tr>
                  ) : rows.map((row, rowIndex) => (
                      <tr key={`${pathname}-${rowIndex}`} className={rowIndex % 2 === 0 ? styles.rowOdd : styles.rowEven}>
                        {reportPage.columns.map((column) => {
                          if (pathname === '/reports/conversions') {
                            if (column === 'Date & time') return <td key={column}>{formatReportDateTime(String(row.date))}</td>
                            if (column === 'Campaign') {
                              const offerId = String(row.offerId || '')
                              const label = formatConversionCampaignLabel(String(row.campaign || ''), offerId)
                              return (
                                <td key={column} className={styles.reportCampaignCell}>
                                  {offerId && /^\d+$/.test(offerId) ? (
                                    <Link
                                      id={offerId}
                                      href={`/campaigns/${offerId}`}
                                      className={styles.reportCampaignLink}
                                    >
                                      <b>{label}</b>
                                    </Link>
                                  ) : <b>{label}</b>}
                                </td>
                              )
                            }
                            if (column === 'Country') {
                              const code = String(row.country || '').toUpperCase()
                              return (
                                <td key={column} className={styles.reportCampaignCell}>
                                  <ReportCampaignFlag country={code} />
                                  {' '}
                                  {code && code !== '—' ? code : '—'}
                                </td>
                              )
                            }
                            if (column === 'Device') return <td key={column}>{String(row.device || '—')}</td>
                            if (column === 'SubID 1' || column === 'SubID 2') {
                              const subId = column === 'SubID 1' ? row.subId : row.subId2
                              const value = String(subId || '')
                              if (!value || value === '—') return <td key={column}>—</td>
                              return (
                                <td key={column}>
                                  <strong>{column === 'SubID 1' ? 's1' : 's2'}:</strong> {value}
                                </td>
                              )
                            }
                            if (column === 'Revenue') return <td key={column}>{formatCrackBountyMoney(Number(row.revenue || 0))}</td>
                            if (column === 'Status') {
                              const status = String(row.status || 'Credited')
                              const conversionId = String(row.id || '')
                              const canReverse = userRole === 'MANAGER' && status === 'Credited' && Boolean(conversionId)
                              if (canReverse) {
                                return (
                                  <td key={column}>
                                    <button
                                      type="button"
                                      className={`${styles.reportStatusCredited} ${styles.reportStatusReverseButton}`}
                                      disabled={reversingConversionId !== null}
                                      title="Reverse this conversion and remove its payout from payable earnings"
                                      onClick={() => setConversionToReverse({
                                        id: conversionId,
                                        payout: Number(row.revenue || 0),
                                      })}
                                    >
                                      {reversingConversionId === conversionId ? 'Reversing…' : status}
                                    </button>
                                  </td>
                                )
                              }
                              return (
                                <td key={column}>
                                  <span className={status === 'Reversed' ? styles.reportStatusReversed : styles.reportStatusCredited}>
                                    {status}
                                  </span>
                                </td>
                              )
                            }
                          }
                          if (column === 'Tool ID') return <td key={column}>{String(row.toolId ?? row.label ?? '')}</td>
                          if (column === 'Name') return <td key={column}>{String(row.name ?? '')}</td>
                          if (column === 'Campaign' || (column === reportPage.columns[0] && pathname === '/reports/campaign')) {
                            const offerId = String(row.offerId || row.key || '')
                            const label = String(row.label ?? '')
                            const country = String(row.country || '')
                            return (
                              <td key={column} className={styles.reportCampaignCell}>
                                <ReportCampaignFlag country={country} />
                                {' '}
                                {offerId && /^\d+$/.test(offerId) ? (
                                  <Link
                                    id={offerId}
                                    href={`/campaigns/${offerId}`}
                                    target="_blank"
                                    className={styles.reportCampaignLink}
                                  >
                                    <b>{label}</b>
                                  </Link>
                                ) : <b>{label}</b>}
                              </td>
                            )
                          }
                          if (column === 'Country' || (column === reportPage.columns[0] && pathname === '/reports/geo')) {
                            const code = String(row.key || row.country || row.label || '').toUpperCase()
                            const name = String(row.label || campaignCountryLabels[code] || code)
                            return (
                              <td key={column} className={styles.reportCampaignCell}>
                                <ReportCampaignFlag country={code} />
                                {' '}
                                {name}
                              </td>
                            )
                          }
                          if (column === reportPage.columns[0] && pathname === '/reports/subid') {
                            return <td key={column}>{String(row.label ?? '')}</td>
                          }
                          if (column === reportPage.columns[0]) {
                            const label = String(row.label ?? '')
                            return <td key={column}>{pathname === '/reports/daily' ? formatReportTableDate(label) : label}</td>
                          }
                          if (column === 'Revenue' || column === 'EPC') return <td key={column}>{formatCrackBountyMoney(Number(column === 'Revenue' ? row.revenue : row.epc) || 0)}</td>
                          if (column === 'CR') return <td key={column}>{formatReportCr(Number(row.cr || 0))}</td>
                          if (column === 'Clicks') return <td key={column}>{Number(row.clicks || 0)}</td>
                          if (column === 'Leads') return <td key={column}>{Number(row.leads || 0)}</td>
                          return <td key={column}></td>
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
              <div className={styles.reportPagination}>
                <div className={styles.reportPaginationInfo}>
                  Showing {entryCount ? 1 : 0} to {entryCount} of {entryCount} entries
                </div>
                <div className={styles.reportPaginationControls}>
                  <button type="button" disabled>Previous</button>
                  <button type="button" className={styles.campaignPageActive}>1</button>
                  <button type="button" disabled>Next</button>
                </div>
              </div>
              </>
                )
              })()}
            </div>
            </div>
          </section>
          <p className={styles.reportEstNote}><small>* All reports are displayed in EST time (GMT -4:00).</small></p>
          </>
        ) : isPublisherAccounts ? (
          userRole === null ? (
            <section className={`${styles.panel} ${styles.dataPage}`}>
              <p className={styles.pageHint}>Loading publishers…</p>
            </section>
          ) : userRole !== 'MANAGER' ? (
            <section className={`${styles.panel} ${styles.dataPage}`}>
              <p className={styles.pageHint}>Only managers can approve and control publisher accounts.</p>
              <Link href="/campaigns/browse" className={styles.pageSecondaryButton}>Back to campaigns</Link>
            </section>
          ) : (
            <>
              <section className={`${styles.panel} ${styles.browseCampaigns}`}>
                <div className={styles.browseCampaignsHeading}>
                  <h2><CircleUserRound size={16} />PUBLISHERS</h2>
                  <div className={styles.browseCampaignActions}>
                    <div className={styles.statusTabs} role="tablist" aria-label="Publisher status">
                      {([
                        ['ALL', 'All'],
                        ['PENDING', 'Pending'],
                        ['ACTIVE', 'Active'],
                        ['DISABLED', 'Disabled'],
                        ['REJECTED', 'Rejected'],
                      ] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          role="tab"
                          aria-selected={publisherStatusFilter === value}
                          className={`${styles.statusTab} ${publisherStatusFilter === value ? styles.statusTabActive : ''}`}
                          onClick={() => setPublisherStatusFilter(value)}
                        >
                          {label}
                          <span className={styles.statusTabCount}>{publisherCounts[value]}</span>
                        </button>
                      ))}
                    </div>
                    <label className={styles.campaignTableSearch}>
                      <Search size={14} />
                      <input
                        type="search"
                        placeholder="Search"
                        aria-label="Search publishers"
                        value={publisherSearch}
                        onChange={(event) => setPublisherSearch(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            void loadPublisherAccounts()
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
                {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
                <div className={styles.campaignTableWrap}>
                  <table className={`${styles.campaignTable} ${styles.publisherTable}`}>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Publisher</th>
                        <th>Contact</th>
                        <th>Details</th>
                        <th>Joined</th>
                        <th>Last login</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPublisherAccounts.length ? filteredPublisherAccounts.map((publisher) => {
                        const joinedAt = new Date(publisher.createdAt)
                        const lastLoginAt = publisher.lastLogin ? new Date(publisher.lastLogin) : null
                        const statusClass = styles[`publisherStatus${publisher.status}` as 'publisherStatusPENDING' | 'publisherStatusACTIVE' | 'publisherStatusDISABLED' | 'publisherStatusREJECTED']
                        return (
                          <tr key={publisher.id}>
                            <td data-label="ID">
                              <strong className={styles.publisherIdCell}>
                                {publisher.publisherNumber != null ? `#${publisher.publisherNumber}` : '—'}
                              </strong>
                            </td>
                            <td data-label="Publisher">
                              <div className={styles.approvalPublisher}>
                                <strong>{publisher.username}</strong>
                                {publisher.fullName ? <span>{publisher.fullName}</span> : <span className={styles.publisherMetaMuted}>No full name</span>}
                              </div>
                            </td>
                            <td data-label="Contact">
                              <div className={styles.approvalPublisher}>
                                <span>{publisher.email}</span>
                                {publisher.telegramUsername ? <span>{publisher.telegramUsername}</span> : <span className={styles.publisherMetaMuted}>No Teams/Telegram</span>}
                              </div>
                            </td>
                            <td data-label="Details">
                              <div className={styles.approvalPublisher}>
                                {publisher.contractNumber ? <span>Contract {publisher.contractNumber}</span> : <span className={styles.publisherMetaMuted}>No contract #</span>}
                                {publisher.address ? <span className={styles.publisherSource}>{publisher.address}</span> : null}
                                {publisher.referredBy ? <span>Ref: {publisher.referredBy.username}</span> : null}
                                {publisher.source ? <span className={styles.publisherSource}>{publisher.source}</span> : null}
                              </div>
                            </td>
                            <td data-label="Joined">{Number.isNaN(joinedAt.getTime()) ? '—' : joinedAt.toLocaleDateString()}</td>
                            <td data-label="Last login">{lastLoginAt && !Number.isNaN(lastLoginAt.getTime()) ? lastLoginAt.toLocaleDateString() : 'Never'}</td>
                            <td data-label="Status">
                              <span className={`${styles.approvalStatus} ${statusClass}`}>
                                {publisher.status}
                              </span>
                            </td>
                            <td data-label="Action">
                              <div className={styles.approvalActions}>
                                {publisher.status !== 'ACTIVE' && (
                                  <button
                                    type="button"
                                    className={`${styles.offerAction} ${styles.approvalApprove}`}
                                    disabled={updatingPublisherId === publisher.id}
                                    onClick={() => void updatePublisherStatus(publisher.id, 'ACTIVE')}
                                  >
                                    <Check size={12} aria-hidden="true" />{publisher.status === 'PENDING' ? 'Approve' : 'Enable'}
                                  </button>
                                )}
                                {publisher.status === 'PENDING' && (
                                  <button
                                    type="button"
                                    className={`${styles.offerAction} ${styles.approvalReject}`}
                                    disabled={updatingPublisherId === publisher.id}
                                    onClick={() => void updatePublisherStatus(publisher.id, 'REJECTED')}
                                  >
                                    <X size={12} aria-hidden="true" />Reject
                                  </button>
                                )}
                                {publisher.status === 'ACTIVE' && (
                                  <button
                                    type="button"
                                    className={`${styles.offerAction} ${styles.publisherDisable}`}
                                    disabled={updatingPublisherId === publisher.id}
                                    onClick={() => void updatePublisherStatus(publisher.id, 'DISABLED')}
                                  >
                                    Disable
                                  </button>
                                )}
                                {(publisher.status === 'REJECTED' || publisher.status === 'DISABLED') && (
                                  <button
                                    type="button"
                                    className={`${styles.offerAction} ${styles.offerActionPending}`}
                                    disabled={updatingPublisherId === publisher.id}
                                    onClick={() => void updatePublisherStatus(publisher.id, 'PENDING')}
                                  >
                                    <RotateCcw size={12} aria-hidden="true" />Pending
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      }) : (
                        <tr>
                          <td className={styles.publisherEmpty} colSpan={8}>
                            {publisherStatusFilter === 'PENDING'
                              ? 'No publishers awaiting approval.'
                              : publisherStatusFilter === 'ALL'
                                ? 'No publisher accounts found.'
                                : `No ${publisherStatusFilter.toLowerCase()} publishers.`}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )
        ) : isOfferApprovals ? (
          userRole === null ? (
            <section className={`${styles.panel} ${styles.dataPage}`}>
              <p className={styles.pageHint}>Loading offer applications…</p>
            </section>
          ) : userRole !== 'MANAGER' ? (
            <section className={`${styles.panel} ${styles.dataPage}`}>
              <p className={styles.pageHint}>Only managers can review offer applications.</p>
              <Link href="/campaigns/browse" className={styles.pageSecondaryButton}>Back to campaigns</Link>
            </section>
          ) : (
            <>
              <section className={`${styles.panel} ${styles.browseCampaigns}`}>
                <div className={styles.browseCampaignsHeading}>
                  <h2><Tags size={16} fill="currentColor" />OFFER APPROVAL</h2>
                  <div className={styles.browseCampaignActions}>
                    <div className={styles.statusTabs} role="tablist" aria-label="Application status">
                      {([
                        ['PENDING', 'Pending'],
                        ['APPROVED', 'Approved'],
                        ['REJECTED', 'Rejected'],
                        ['ALL', 'All'],
                      ] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          role="tab"
                          aria-selected={approvalStatusFilter === value}
                          className={`${styles.statusTab} ${approvalStatusFilter === value ? styles.statusTabActive : ''}`}
                          onClick={() => setApprovalStatusFilter(value)}
                        >
                          {label}
                          <span className={styles.statusTabCount}>{approvalCounts[value]}</span>
                        </button>
                      ))}
                    </div>
                    <label className={styles.campaignTableSearch}>
                      <Search size={14} />
                      <input
                        type="search"
                        placeholder="Search"
                        aria-label="Search offer applications"
                        value={approvalSearch}
                        onChange={(event) => setApprovalSearch(event.target.value)}
                      />
                    </label>
                  </div>
                </div>
                {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
                <div className={styles.campaignTableWrap}>
                  <table className={`${styles.campaignTable} ${styles.approvalTable}`}>
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>View</th>
                        <th>Offer</th>
                        <th>Publisher</th>
                        <th>Payout</th>
                        <th>Geo</th>
                        <th>Submitted</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOfferApplications.length ? filteredOfferApplications.map((application) => {
                        const CountryFlag = CountryFlags[application.campaignCountry.toUpperCase() as keyof typeof CountryFlags]
                        const submittedAt = new Date(application.createdAt)
                        return (
                          <tr key={application.id}>
                            <td>{application.campaignId}</td>
                            <td>
                              <Image
                                className={styles.campaignThumb}
                                src={application.campaignImage || `/affmine/campaigns/${application.campaignId}.png`}
                                alt=""
                                width={64}
                                height={50}
                                unoptimized={Boolean(application.campaignImage && !application.campaignImage.startsWith('/'))}
                              />
                            </td>
                            <td>
                              <Link className={styles.campaignName} href={`/campaigns/${application.campaignId}`}>
                                {application.campaignName}
                              </Link>
                            </td>
                            <td>
                              <div className={styles.approvalPublisher}>
                                <strong>{application.publisherUsername}</strong>
                                {application.publisherEmail ? <span>{application.publisherEmail}</span> : null}
                              </div>
                            </td>
                            <td><strong className={styles.campaignPayout}>${application.campaignPayout.toFixed(2)}</strong></td>
                            <td>{CountryFlag ? <CountryFlag className={styles.campaignFlag} aria-label={application.campaignCountry} /> : application.campaignCountry}</td>
                            <td>{Number.isNaN(submittedAt.getTime()) ? '—' : submittedAt.toLocaleDateString()}</td>
                            <td>
                              <span className={`${styles.approvalStatus} ${styles[`approvalStatus${application.status}` as 'approvalStatusPENDING' | 'approvalStatusAPPROVED' | 'approvalStatusREJECTED']}`}>
                                {application.status}
                              </span>
                            </td>
                            <td>
                              {application.status === 'PENDING' ? (
                                <div className={styles.approvalActions}>
                                  <button
                                    type="button"
                                    className={`${styles.offerAction} ${styles.approvalApprove}`}
                                    disabled={reviewingApplicationId === application.id}
                                    onClick={() => void reviewOfferApplication(application.id, 'APPROVED')}
                                  >
                                    <Check size={12} aria-hidden="true" />Approve
                                  </button>
                                  <button
                                    type="button"
                                    className={`${styles.offerAction} ${styles.approvalReject}`}
                                    disabled={reviewingApplicationId === application.id}
                                    onClick={() => void reviewOfferApplication(application.id, 'REJECTED')}
                                  >
                                    <X size={12} aria-hidden="true" />Reject
                                  </button>
                                </div>
                              ) : (
                                <span className={styles.approvalReviewedBy}>
                                  {application.reviewedByUsername ? `by ${application.reviewedByUsername}` : '—'}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      }) : (
                        <tr>
                          <td className={styles.publisherEmpty} colSpan={9}>
                            {approvalStatusFilter === 'PENDING'
                              ? 'No offer applications awaiting review.'
                              : approvalStatusFilter === 'ALL'
                                ? 'No offer applications found.'
                                : `No ${approvalStatusFilter.toLowerCase()} applications.`}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )
        ) : isSmartlinkPage && (userRole === 'PUBLISHER' || userRole === 'MANAGER') ? (
          <section className={`${styles.panel} ${styles.dataPage} ${styles.smartlinkPage} ${styles.publisherSmartlinkPage}`}>
            <div className={styles.browseCampaignsHeading}>
              <h2>
                <Link2 size={16} aria-hidden="true" />
                {publisherSmartlinkView === 'links'
                  ? 'YOUR SMARTLINKS'
                  : publisherSmartlinkView === 'offers'
                    ? 'CHOOSE SMARTLINK OFFERS'
                    : 'CLICK LOGS'}
              </h2>
            </div>
            <div className={styles.publisherSmartlinkTabs} role="group" aria-label="Smartlink views">
              <button
                id="publisher-smartlink-links-toggle"
                type="button"
                aria-pressed={publisherSmartlinkView === 'links'}
                onClick={() => setPublisherSmartlinkView('links')}
              >
                My Smartlinks
              </button>
              <button
                id="publisher-smartlink-offers-toggle"
                type="button"
                aria-pressed={publisherSmartlinkView === 'offers'}
                onClick={() => setPublisherSmartlinkView('offers')}
              >
                Choose Offers
              </button>
              <button
                id="publisher-smartlink-click-logs-toggle"
                type="button"
                aria-pressed={publisherSmartlinkView === 'clicks'}
                onClick={() => setPublisherSmartlinkView('clicks')}
              >
                Click Logs
              </button>
            </div>
            {publisherSmartlinkView !== 'clicks'
              && publisherSmartlinkError
              && publisherSmartlinkError !== publisherSmartlinkOfferSaveError && (
              <p className={styles.publisherSmartlinkError} role="alert">{publisherSmartlinkError}</p>
            )}
            {publisherSmartlinkView !== 'clicks' && publisherSmartlinkOfferSaveError && (
              <div className={styles.publisherSmartlinkError} role="alert">
                <span>{publisherSmartlinkOfferSaveError}</span>
                <button
                  type="button"
                  disabled={publisherSmartlinkOffersSaving}
                  onClick={() => void savePublisherSmartlinkOffers(publisherSmartlinkOfferIds)}
                >
                  Retry save
                </button>
              </div>
            )}
            {publisherSmartlinkView === 'clicks' ? (
              <PublisherSmartlinkClickLogs />
            ) : publisherSmartlinkView === 'offers' ? (
            <section
              id="publisher-smartlink-offers-panel"
              className={styles.publisherSmartlinkOffers}
              aria-labelledby="publisher-smartlink-offers-title"
              role="tabpanel"
              tabIndex={0}
            >
              <section className={styles.browseFilters}>
                <div className={styles.browseFiltersHeading}>
                  <h2>FILTERS</h2>
                  <button
                    type="button"
                    aria-expanded={showPublisherSmartlinkFilters}
                    onClick={() => setShowPublisherSmartlinkFilters((show) => !show)}
                  >
                    <ChevronDown size={14} className={showPublisherSmartlinkFilters ? styles.filterChevronOpen : ''} />
                    {showPublisherSmartlinkFilters ? 'Hide filters' : 'Show filters'}
                  </button>
                </div>
                {showPublisherSmartlinkFilters && (
                  <form className={styles.browseFilterForm} onSubmit={applyPublisherSmartlinkFilters}>
                    <div className={styles.browseFilterField}>
                      <label htmlFor="publisher-smartlink-country-filter">Country</label>
                      <CampaignFilterSelect
                        id="publisher-smartlink-country-filter"
                        label="Country"
                        value={publisherSmartlinkFilters.country}
                        options={campaignFilterOptions.country}
                        onChange={(country) => setPublisherSmartlinkFilters((filters) => ({ ...filters, country }))}
                      />
                    </div>
                    <div className={styles.browseFilterField}>
                      <label htmlFor="publisher-smartlink-device-filter">Device</label>
                      <CampaignFilterSelect
                        id="publisher-smartlink-device-filter"
                        label="Device"
                        value={publisherSmartlinkFilters.device}
                        options={campaignFilterOptions.device}
                        onChange={(device) => setPublisherSmartlinkFilters((filters) => ({ ...filters, device }))}
                      />
                    </div>
                    <div className={styles.browseFilterField}>
                      <label htmlFor="publisher-smartlink-category-filter">Category</label>
                      <CampaignFilterSelect
                        id="publisher-smartlink-category-filter"
                        label="Category"
                        value={publisherSmartlinkFilters.category}
                        options={campaignFilterOptions.category}
                        onChange={(category) => setPublisherSmartlinkFilters((filters) => ({ ...filters, category }))}
                      />
                    </div>
                    <div className={styles.browseFilterField}>
                      <label htmlFor="publisher-smartlink-type-filter">Type</label>
                      <CampaignFilterSelect
                        id="publisher-smartlink-type-filter"
                        label="Type"
                        value={publisherSmartlinkFilters.type}
                        options={campaignFilterOptions.type}
                        onChange={(type) => setPublisherSmartlinkFilters((filters) => ({ ...filters, type }))}
                      />
                    </div>
                    <div className={styles.browseFilterField}>
                      <label htmlFor="publisher-smartlink-selection-filter">Selection</label>
                      <CampaignFilterSelect
                        id="publisher-smartlink-selection-filter"
                        label="Selection"
                        value={publisherSmartlinkFilters.selection}
                        options={publisherSmartlinkSelectionFilterOptions}
                        onChange={(selection) => setPublisherSmartlinkFilters((filters) => ({ ...filters, selection }))}
                      />
                    </div>
                    <button type="submit" className={styles.filterApply}>Filter</button>
                    <button type="button" className={styles.filterReset} onClick={resetPublisherSmartlinkFilters}>Reset</button>
                  </form>
                )}
              </section>
              <div className={styles.publisherSmartlinkOfferHeader}>
                <div>
                  <div className={styles.publisherSmartlinkOfferTitle}>
                    <h3 id="publisher-smartlink-offers-title">
                      {userRole === 'MANAGER' ? 'Choose active offers for your Smartlinks' : 'Choose offers for your Smartlinks'}
                    </h3>
                    <span className={styles.publisherSmartlinkActiveCount} aria-live="polite" aria-atomic="true">
                      {selectedAvailablePublisherSmartlinkOfferCount}{' '}
                      {selectedAvailablePublisherSmartlinkOfferCount === 1 ? 'offer' : 'offers'} active
                    </span>
                  </div>
                  <p>
                    {userRole === 'MANAGER'
                      ? 'These manager-enabled standard offers will be shared across your Smartlinks.'
                      : 'These approved offers will be shared across all of your Smartlinks.'}
                  </p>
                </div>
                <label className={`${styles.campaignTableSearch} ${styles.publisherSmartlinkOfferSearch}`}>
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search"
                    aria-label="Search Smartlink offers by ID or name"
                    value={publisherSmartlinkOfferSearch}
                    onChange={(event) => {
                      setPublisherSmartlinkOfferSearch(event.target.value)
                      setPublisherSmartlinkOfferPage(1)
                    }}
                  />
                </label>
              </div>
              <div className={styles.campaignTableWrap}>
                <table className={`${styles.campaignTable} ${styles.campaignTableSmartlink}`}>
                  <thead>
                    <tr>
                      <th className={styles.campaignSelectHeader}>
                        <div className={styles.smartlinkActivationHeader}>
                          <span>Smartlink</span>
                          <input
                            ref={publisherSmartlinkSelectAllRef}
                            type="checkbox"
                            checked={allVisiblePublisherSmartlinkOffersSelected}
                            aria-checked={
                              someVisiblePublisherSmartlinkOffersSelected && !allVisiblePublisherSmartlinkOffersSelected
                                ? 'mixed'
                                : allVisiblePublisherSmartlinkOffersSelected
                            }
                            aria-label={userRole === 'MANAGER'
                              ? 'Select all visible active offers for your Smartlinks'
                              : 'Select all visible approved offers for your Smartlinks'}
                            title={userRole === 'MANAGER'
                              ? 'Select all visible active offers for your Smartlinks'
                              : 'Select all visible approved offers for your Smartlinks'}
                            disabled={!visiblePublisherSmartlinkOffers.length || publisherSmartlinksLoading}
                            onChange={() => {
                              const visibleIds = new Set(visiblePublisherSmartlinkOffers.map((campaign) => campaign.id))
                              const next = new Set(publisherSmartlinkOfferIds)
                              if (allVisiblePublisherSmartlinkOffersSelected) {
                                visibleIds.forEach((id) => next.delete(id))
                              } else {
                                visibleIds.forEach((id) => next.add(id))
                              }
                              const nextOfferIds = [...next]
                              setPublisherSmartlinkOfferIds(nextOfferIds)
                              void savePublisherSmartlinkOffers(nextOfferIds)
                            }}
                          />
                        </div>
                      </th>
                      <th aria-sort={campaignSort.key === 'id' ? (campaignSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button type="button" onClick={() => sortCampaignsBy('id')}>ID</button>
                      </th>
                      <th>View</th>
                      <th aria-sort={campaignSort.key === 'name' ? (campaignSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button type="button" onClick={() => sortCampaignsBy('name')}>Name</button>
                      </th>
                      <th aria-sort={campaignSort.key === 'payout' ? (campaignSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button type="button" onClick={() => sortCampaignsBy('payout')}>Payout</button>
                      </th>
                      <th>Category</th><th>Geo</th><th>Device</th><th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {publisherSmartlinksLoading ? (
                    <tr><td className={styles.campaignNoResults} colSpan={9}>
                      {userRole === 'MANAGER' ? 'Loading active offers…' : 'Loading approved offers…'}
                    </td></tr>
                    ) : visiblePublisherSmartlinkOffers.length ? visiblePublisherSmartlinkOffers.map((campaign) => {
                      const selected = selectedPublisherSmartlinkOfferIdSet.has(campaign.id)
                      const campaignTypes = campaign.offerTypes?.length ? campaign.offerTypes : ['CPL', 'SOI']
                      return (
                        <tr key={campaign.id}>
                          <td className={styles.campaignSelectCell}>
                            <input
                              type="checkbox"
                              checked={selected}
                              aria-label={`Select offer ${campaign.id} - ${campaign.name} for your Smartlinks`}
                              onChange={() => togglePublisherSmartlinkOffer(campaign.id)}
                            />
                          </td>
                          <td>{campaign.id}</td>
                          <td>
                            <Image
                              className={styles.campaignThumb}
                              src={toCampaignImageSource(campaign.id, campaign.imageSource ?? `/affmine/campaigns/${campaign.id}.png`)}
                              alt=""
                              width={64}
                              height={50}
                              unoptimized={Boolean(campaign.imageSource)}
                            />
                          </td>
                          <td>
                            <div className={styles.campaignNameCell}>
                              <Link href={`/campaigns/${campaign.id}`} className={styles.campaignName}>{campaign.name}</Link>
                              {campaign.isHot && <span className={`${styles.campaignHot} ${styles.campaignRowHot}`}>HOT</span>}
                            </div>
                          </td>
                          <td>
                            <strong className={styles.campaignPayout}>${campaign.payout.toFixed(2)}</strong>
                            <span className={styles.campaignTags}>
                              {campaignTypes.map((type) => <span key={type}>{type}</span>)}
                            </span>
                          </td>
                          <td>{campaign.category ?? 'E-mail Submit'}</td>
                          <td>
                            <span className={styles.campaignGeoFlags}>
                              {getCampaignGeos(campaign).map((geo) => {
                                const Flag = CountryFlags[geo.toUpperCase() as keyof typeof CountryFlags]
                                const label = campaignCountryLabels[geo] ?? geo
                                return Flag
                                  ? <Flag key={geo} className={styles.campaignFlag} aria-label={label} title={label} />
                                  : <span key={geo}>{geo}</span>
                              })}
                            </span>
                          </td>
                          <td><CampaignDeviceIcons devices={getCampaignDevices(campaign)} /></td>
                          <td>
                            <div className={styles.offerRowActions}>
                              <button
                                type="button"
                                className={`${styles.smartlinkOfferSelectButton} ${selected ? styles.smartlinkOfferSelectedButton : ''}`}
                                aria-pressed={selected}
                                aria-label={`${selected ? 'Deselect' : 'Select'} ${campaign.name} for your Smartlinks`}
                                title={selected ? 'Remove from Smartlinks' : 'Add to Smartlinks'}
                                onClick={() => togglePublisherSmartlinkOffer(campaign.id)}
                              >
                                {selected
                                  ? <Check size={12} aria-hidden="true" />
                                  : <Plus size={12} aria-hidden="true" />}
                                {selected ? 'Selected' : 'Select'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    }) : (
                      <tr>
                        <td className={styles.campaignNoResults} colSpan={9}>
                          {publisherSmartlinkAvailableOfferIds.length
                            ? 'No offers match your filters or search.'
                            : userRole === 'MANAGER'
                              ? 'No active standard offers are currently available for Smartlink.'
                              : 'No active offers approved for your account are currently available.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className={styles.campaignTableFooter}>
                <span>
                  Showing {filteredPublisherSmartlinkOffers.length
                    ? (publisherSmartlinkOfferPage - 1) * publisherSmartlinkOfferPageSize + 1
                    : 0} to {Math.min(
                      publisherSmartlinkOfferPage * publisherSmartlinkOfferPageSize,
                      filteredPublisherSmartlinkOffers.length,
                    )} of {filteredPublisherSmartlinkOffers.length} offers
                </span>
                <div className={styles.campaignPagination}>
                  <button
                    type="button"
                    disabled={publisherSmartlinkOfferPage <= 1}
                    onClick={() => setPublisherSmartlinkOfferPage((page) => Math.max(1, page - 1))}
                  >
                    Previous
                  </button>
                  <span>{publisherSmartlinkOfferPage} / {publisherSmartlinkOfferPageCount}</span>
                  <button
                    type="button"
                    disabled={publisherSmartlinkOfferPage >= publisherSmartlinkOfferPageCount}
                    onClick={() => setPublisherSmartlinkOfferPage((page) => Math.min(publisherSmartlinkOfferPageCount, page + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
            ) : (
            <div
              id="publisher-smartlink-links-panel"
              aria-labelledby="publisher-smartlink-links-toggle"
              role="tabpanel"
              tabIndex={0}
            >
              {publisherSmartlinkOffersAreDirty && (
                <p className={styles.publisherSmartlinkSelectionNotice}>
                  {publisherSmartlinkOfferSaveError
                    ? 'Your offer selection could not be saved. Retry in Choose Offers before creating a Smartlink.'
                    : 'Your offer selection is saving. You can create a Smartlink when it finishes.'}
                </p>
              )}
            <form className={styles.publisherSmartlinkForm} onSubmit={(event) => void createPublisherSmartlink(event)}>
              <label htmlFor="publisher-smartlink-name">Smartlink name</label>
              <div className={styles.publisherSmartlinkFormRow}>
                <input
                  id="publisher-smartlink-name"
                  type="text"
                  value={publisherSmartlinkName}
                  onChange={(event) => setPublisherSmartlinkName(event.target.value)}
                  maxLength={80}
                  placeholder="For example, Global campaign"
                  required
                />
                <button
                  type="submit"
                  className={`${styles.pagePrimaryButton} ${styles.addOfferButton}`}
                  disabled={
                    publisherSmartlinksLoading
                    || publisherSmartlinkCreating
                    || publisherSmartlinkOffersSaving
                    || !publisherSmartlinkName.trim()
                    || !publisherSmartlinkOfferIds.length
                    || publisherSmartlinkOffersAreDirty
                  }
                >
                  <Plus size={14} aria-hidden="true" />
                  {publisherSmartlinkCreating ? 'Creating…' : 'Create Smartlink'}
                </button>
              </div>
            </form>
            {!publisherSmartlinksLoading && publisherSmartlinks.length > 0 && (
              <div className={styles.publisherSmartlinkListToolbar}>
                <label className={`${styles.campaignTableSearch} ${styles.publisherSmartlinkListSearch}`}>
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search"
                    aria-label="Search Smartlinks by name or Sub ID"
                    value={publisherSmartlinkSearch}
                    onChange={(event) => setPublisherSmartlinkSearch(event.target.value)}
                  />
                </label>
                <label className={styles.publisherSmartlinkSort}>
                  <span>Sort by</span>
                  <select
                    className={styles.publisherSmartlinkSortSelect}
                    aria-label="Sort Smartlinks"
                    value={publisherSmartlinkSort}
                    onChange={(event) => setPublisherSmartlinkSort(event.target.value as typeof publisherSmartlinkSort)}
                  >
                    <option value="default">Newest</option>
                    <option value="usClicks">USA clicks: highest</option>
                    <option value="thisWeek">This week: highest earnings</option>
                    <option value="lastWeek">Last week: highest earnings</option>
                  </select>
                </label>
                <label className={styles.publisherSmartlinkSelectAll}>
                  <input
                    type="checkbox"
                    checked={filteredPublisherSmartlinks.length > 0 && filteredPublisherSmartlinks.every((link) => selectedPublisherSmartlinkIds.includes(link.id))}
                    aria-checked={filteredPublisherSmartlinks.some((link) => selectedPublisherSmartlinkIds.includes(link.id))
                      && !filteredPublisherSmartlinks.every((link) => selectedPublisherSmartlinkIds.includes(link.id))
                      ? 'mixed'
                      : filteredPublisherSmartlinks.length > 0 && filteredPublisherSmartlinks.every((link) => selectedPublisherSmartlinkIds.includes(link.id))}
                    ref={(input) => {
                      if (input) {
                        input.indeterminate = filteredPublisherSmartlinks.some((link) => selectedPublisherSmartlinkIds.includes(link.id))
                          && !filteredPublisherSmartlinks.every((link) => selectedPublisherSmartlinkIds.includes(link.id))
                      }
                    }}
                    aria-label="Select all visible Smartlinks"
                    disabled={!filteredPublisherSmartlinks.length || Boolean(deletingPublisherSmartlinkId) || bulkResettingPublisherSmartlinks || bulkRemovingPublisherSmartlinks}
                    onChange={toggleAllPublisherSmartlinks}
                  />
                  <span>Select visible</span>
                </label>
              </div>
            )}
            {!publisherSmartlinksLoading && selectedPublisherSmartlinkIds.length > 0 && (
              <div className={styles.publisherSmartlinkBulkActions} role="toolbar" aria-label="Actions for selected Smartlinks">
                <span className={styles.publisherSmartlinkSelectedCount} aria-live="polite">
                  {selectedPublisherSmartlinkIds.length} selected
                </span>
                <span className={styles.publisherSmartlinkBulkDivider} aria-hidden="true" />
                <button
                  type="button"
                  disabled={bulkResettingPublisherSmartlinks || bulkRemovingPublisherSmartlinks || Boolean(deletingPublisherSmartlinkId)}
                  onClick={(event) => {
                    const selectedLinks = publisherSmartlinks.filter((link) => selectedPublisherSmartlinkIds.includes(link.id))
                    requestPublisherSmartlinkReset(selectedLinks, 'bulk', event.currentTarget)
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  {bulkResettingPublisherSmartlinks ? 'Resetting click reports…' : 'Reset click reports'}
                </button>
                <button
                  type="button"
                  className={styles.publisherSmartlinkRemoveAction}
                  disabled={Boolean(deletingPublisherSmartlinkId) || bulkResettingPublisherSmartlinks || bulkRemovingPublisherSmartlinks}
                  onClick={(event) => {
                    const selectedLinks = publisherSmartlinks.filter((link) => selectedPublisherSmartlinkIds.includes(link.id))
                    requestPublisherSmartlinkRemoval(selectedLinks, 'bulk', event.currentTarget)
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Remove selected
                </button>
                <button
                  type="button"
                  className={styles.publisherSmartlinkClearSelection}
                  disabled={bulkResettingPublisherSmartlinks || bulkRemovingPublisherSmartlinks || Boolean(deletingPublisherSmartlinkId)}
                  onClick={() => setSelectedPublisherSmartlinkIds([])}
                >
                  Clear selection
                </button>
              </div>
            )}
            <div className={styles.publisherSmartlinkList}>
              {publisherSmartlinksLoading ? (
                <div className={styles.paymentLoading} role="status" aria-label="Loading your Smartlinks" aria-live="polite" aria-busy="true">
                  <span className={styles.paymentLoadingSpinner} aria-hidden="true" />
                </div>
              ) : filteredPublisherSmartlinks.length ? filteredPublisherSmartlinks.map((link) => (
                <article
                  className={`${styles.publisherSmartlinkItem} ${selectedPublisherSmartlinkIds.includes(link.id) ? styles.publisherSmartlinkItemSelected : ''}`}
                  key={link.id}
                >
                  <label className={styles.publisherSmartlinkSelect}>
                    <input
                      type="checkbox"
                      checked={selectedPublisherSmartlinkIds.includes(link.id)}
                      aria-label={`Select ${link.name}`}
                      disabled={Boolean(deletingPublisherSmartlinkId) || bulkResettingPublisherSmartlinks || bulkRemovingPublisherSmartlinks}
                      onChange={() => togglePublisherSmartlinkSelection(link.id)}
                    />
                  </label>
                  <div className={styles.publisherSmartlinkDetails}>
                    {editingPublisherSmartlinkId === link.id ? (
                      <form className={styles.publisherSmartlinkEditForm} onSubmit={(event) => void savePublisherSmartlinkName(event, link)}>
                        <input
                          autoFocus
                          aria-label={`Edit ${link.name} name`}
                          maxLength={80}
                          onChange={(event) => setPublisherSmartlinkEditName(event.target.value)}
                          required
                          value={publisherSmartlinkEditName}
                        />
                        <button type="submit" disabled={savingPublisherSmartlinkId === link.id || !publisherSmartlinkEditName.trim()}>
                          {savingPublisherSmartlinkId === link.id ? 'Saving' : 'Save'}
                        </button>
                        <button
                          type="button"
                          className={styles.publisherSmartlinkEditCancel}
                          disabled={savingPublisherSmartlinkId === link.id}
                          onClick={() => setEditingPublisherSmartlinkId(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <strong>{link.name}</strong>
                    )}
                    <span className={styles.publisherSmartlinkSubIdLine}>
                      <small>SubID</small>
                      <code className={styles.publisherSmartlinkSubId} aria-label="Smartlink SubID 1">
                        {link.publisherSubId}
                      </code>
                    </span>
                  </div>
                  <div className={styles.publisherSmartlinkEarningCards}>
                    <div
                      className={`${styles.publisherSmartlinkEarnings} ${styles.publisherSmartlinkUsClicks}`}
                      role="group"
                      aria-label={`United States, all-time unique clicks: ${link.usAllTimeClicks}`}
                    >
                      <strong>
                        {(() => {
                          const UnitedStatesFlag = CountryFlags.US
                          return <UnitedStatesFlag className={styles.publisherSmartlinkCountryFlag} aria-hidden="true" />
                        })()}
                        {link.usAllTimeClicks.toLocaleString()}
                      </strong>
                      <small>US clicks · All time</small>
                    </div>
                    <div
                      className={styles.publisherSmartlinkEarnings}
                      role="group"
                      aria-label={`Earnings since last invoice, this week: ${formatCrackBountyMoney(link.earningsSinceLastInvoice)}`}
                    >
                      <strong>{formatCrackBountyMoney(link.earningsSinceLastInvoice)}</strong>
                      <small>This week</small>
                    </div>
                    <div
                      className={`${styles.publisherSmartlinkEarnings} ${styles.publisherSmartlinkPendingEarnings}`}
                      role="group"
                      aria-label={`Latest pending invoice, last week: ${formatCrackBountyMoney(link.pendingEarnings)}`}
                    >
                      <strong>{formatCrackBountyMoney(link.pendingEarnings)}</strong>
                      <small>Last week</small>
                    </div>
                  </div>
                  <div className={styles.publisherSmartlinkActions}>
                    <div className={styles.publisherSmartlinkReportAction}>
                      <Link
                        href={publisherSmartlinkReportPath(link.geoReportCode)}
                        className={styles.publisherSmartlinkReportLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <BarChart3 size={14} aria-hidden="true" />
                        Geo report
                      </Link>
                      <button
                        type="button"
                        className={styles.publisherSmartlinkReportCopy}
                        onClick={() => void copyPublisherSmartlinkReport(link)}
                        aria-label={`${copiedPublisherSmartlinkReportId === link.id ? 'Copied' : 'Copy'} ${link.name} geo report link`}
                        title={copiedPublisherSmartlinkReportId === link.id ? 'Copied' : 'Copy report link'}
                      >
                        {copiedPublisherSmartlinkReportId === link.id
                          ? <Check size={14} aria-hidden="true" />
                          : <Copy size={14} aria-hidden="true" />}
                      </button>
                    </div>
                    <div className={styles.publisherSmartlinkReportAction}>
                      <Link
                        href={publisherSmartlinkClickReportPath(link.clickReportCode)}
                        className={styles.publisherSmartlinkReportLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MousePointer2 size={14} aria-hidden="true" />
                        Click report
                      </Link>
                      <button
                        type="button"
                        className={styles.publisherSmartlinkReportCopy}
                        onClick={() => void copyPublisherSmartlinkClickReport(link)}
                        aria-label={`${copiedPublisherSmartlinkClickReportId === link.id ? 'Copied' : 'Copy'} ${link.name} click report link`}
                        title={copiedPublisherSmartlinkClickReportId === link.id ? 'Copied' : 'Copy click report link'}
                      >
                        {copiedPublisherSmartlinkClickReportId === link.id
                          ? <Check size={14} aria-hidden="true" />
                          : <Copy size={14} aria-hidden="true" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      className={styles.publisherSmartlinkCopy}
                      onClick={() => void copyPublisherSmartlink(link)}
                      aria-label={`${copiedPublisherSmartlinkId === link.id ? 'Copied' : 'Copy'} ${link.name} tracking link`}
                    >
                      {copiedPublisherSmartlinkId === link.id
                        ? <Check size={14} aria-hidden="true" />
                        : <Copy size={14} aria-hidden="true" />}
                      {copiedPublisherSmartlinkId === link.id ? 'Copied' : 'Copy link'}
                    </button>
                    <div className={styles.publisherSmartlinkActionMenu} data-publisher-smartlink-menu>
                      <button
                        type="button"
                        className={styles.publisherSmartlinkActionTrigger}
                        aria-label={`${link.name} actions`}
                        aria-haspopup="menu"
                        aria-expanded={openPublisherSmartlinkActionsId === link.id}
                        disabled={deletingPublisherSmartlinkId === link.id}
                        onClick={() => setOpenPublisherSmartlinkActionsId((current) => current === link.id ? null : link.id)}
                        title="Smartlink actions"
                      >
                        <MoreHorizontal size={17} aria-hidden="true" />
                      </button>
                      {openPublisherSmartlinkActionsId === link.id && (
                        <div className={styles.publisherSmartlinkActionItems} role="menu" aria-label={`${link.name} actions`}>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setPublisherSmartlinkError('')
                              setPublisherSmartlinkEditName(link.name)
                              setEditingPublisherSmartlinkId(link.id)
                              setOpenPublisherSmartlinkActionsId(null)
                            }}
                          >
                            <Pencil size={14} aria-hidden="true" />
                            Edit name
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={resettingPublisherSmartlinkId === link.id}
                            onClick={(event) => {
                              const trigger = event.currentTarget
                                .closest('[data-publisher-smartlink-menu]')
                                ?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]') ?? null
                              requestPublisherSmartlinkReset([link], 'single', trigger)
                              setOpenPublisherSmartlinkActionsId(null)
                            }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            {resettingPublisherSmartlinkId === link.id ? 'Resetting...' : 'Reset click report'}
                          </button>
                          <button
                            type="button"
                            className={styles.publisherSmartlinkRemoveAction}
                            role="menuitem"
                            onClick={(event) => {
                              const trigger = event.currentTarget
                                .closest('[data-publisher-smartlink-menu]')
                                ?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]') ?? null
                              requestPublisherSmartlinkRemoval([link], 'single', trigger)
                              setOpenPublisherSmartlinkActionsId(null)
                            }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              )) : publisherSmartlinks.length ? (
                <p className={styles.publisherSmartlinkEmpty} role="status">No Smartlinks match your search.</p>
              ) : (
                <p className={styles.publisherSmartlinkEmpty}>No Smartlinks yet. Create one to get started.</p>
              )}
            </div>
            </div>
            )}
          </section>
        ) : isCampaignCatalog ? (
          isSmartlinkPage && userRole === null ? (
            <div className={styles.paymentLoading} role="status" aria-label="Checking manager access" aria-live="polite" aria-busy="true">
              <span className={styles.paymentLoadingSpinner} aria-hidden="true" />
            </div>
          ) : isSmartlinkPage && userRole !== 'MANAGER' ? null : (
          <>
            <section className={`${styles.panel} ${styles.browseFilters}`}>
              <div className={styles.browseFiltersHeading}>
                <h2>FILTERS</h2>
                <button type="button" aria-expanded={showCampaignFilters} onClick={() => setShowCampaignFilters((show) => !show)}>
                  <ChevronDown size={14} className={showCampaignFilters ? styles.filterChevronOpen : ''} />
                  {showCampaignFilters ? 'Hide filters' : 'Show filters'}
                </button>
              </div>
              {showCampaignFilters && (
                <form className={styles.browseFilterForm} onSubmit={applyCampaignFilters}>
                  <div className={styles.browseFilterField}>
                    <label id="campaign-country-label" htmlFor="campaign-country-filter">Country</label>
                    <CampaignFilterSelect id="campaign-country-filter" label="Country" value={campaignFilters.country} options={campaignFilterOptions.country} onChange={(country) => setCampaignFilters((filters) => ({ ...filters, country }))} />
                  </div>
                  <div className={styles.browseFilterField}>
                    <label id="campaign-device-label" htmlFor="campaign-device-filter">Device</label>
                    <CampaignFilterSelect id="campaign-device-filter" label="Device" value={campaignFilters.device} options={campaignFilterOptions.device} onChange={(device) => setCampaignFilters((filters) => ({ ...filters, device }))} />
                  </div>
                  <div className={styles.browseFilterField}>
                    <label id="campaign-category-label" htmlFor="campaign-category-filter">Category</label>
                    <CampaignFilterSelect id="campaign-category-filter" label="Category" value={campaignFilters.category} options={campaignFilterOptions.category} onChange={(category) => setCampaignFilters((filters) => ({ ...filters, category }))} />
                  </div>
                  <div className={styles.browseFilterField}>
                    <label id="campaign-type-label" htmlFor="campaign-type-filter">Type</label>
                    <CampaignFilterSelect id="campaign-type-filter" label="Type" value={campaignFilters.type} options={campaignFilterOptions.type} onChange={(type) => setCampaignFilters((filters) => ({ ...filters, type }))} />
                  </div>
                  <button type="submit" className={styles.filterApply}>Filter</button>
                  <button type="button" className={styles.filterReset} onClick={resetCampaignFilters}>Reset</button>
                </form>
              )}
            </section>

            <section className={`${styles.panel} ${styles.browseCampaigns} ${isIncentiveOffers ? styles.incentiveCampaigns : ''} ${isSmartlinkPage ? styles.smartlinkPage : ''}`}>
              <div className={styles.browseCampaignsHeading}>
                <h2><Tags size={16} fill="currentColor" />{isSmartlinkPage ? 'SMARTLINK OFFERS' : 'CAMPAIGNS'}</h2>
                <div className={styles.browseCampaignActions}>
                  {userRole === 'MANAGER' && pathname !== '/campaigns/new' && <Link href={isIncentiveOffers ? '/campaigns/add?placement=incentive' : '/campaigns/add'} className={`${styles.pagePrimaryButton} ${styles.addOfferButton}`}><Plus size={14} />Add offer</Link>}
                  <label className={styles.campaignTableSearch}><Search size={14} /><input type="search" placeholder={isSmartlinkPage ? 'Search offers' : 'Search'} aria-label={isSmartlinkPage ? 'Search Smartlink offers' : 'Search campaigns'} value={campaignSearch} onChange={(event) => { setCampaignSearch(event.target.value); setCampaignPage(1) }} /></label>
                </div>
              </div>
              {isSmartlinkPage && (
                <div className={styles.smartlinkActivationSummary}>
                  <p>Choose the standard offers publishers can use with Smartlink. Selections save automatically.</p>
                  {userRole === 'MANAGER' && (
                    <button
                      type="button"
                      className={styles.smartlinkActiveCount}
                      aria-pressed={showActiveSmartlinkOffersOnly}
                      aria-label={showActiveSmartlinkOffersOnly
                        ? 'Show all standard offers'
                        : `Show ${smartlinkOfferIds.length} active Smartlink offers`}
                      title={showActiveSmartlinkOffersOnly ? 'Show all offers' : 'Show active offers'}
                      disabled={!smartlinkOffersLoaded || (!smartlinkOfferIds.length && !showActiveSmartlinkOffersOnly)}
                      onClick={toggleSmartlinkActiveOfferFilter}
                    >
                      <strong>{smartlinkOfferIds.length}</strong> active
                    </button>
                  )}
                </div>
              )}
              {isSmartlinkPage && smartlinkOffersLoading && <p className={styles.pageHint}>Loading Smartlink offer settings…</p>}
              {isSmartlinkPage && smartlinkOffersError && <p className={styles.smartlinkError} role="alert">{smartlinkOffersError}</p>}
              {pageNotice && (
                <div className={styles.pageNotice} role="status">
                  <span>{pageNotice}</span>
                  <button type="button" className={styles.pageNoticeDismiss} aria-label="Dismiss notice" onClick={() => setPageNotice('')}>
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              )}
              {canManageOffers && selectedCampaignOfferIds.length > 0 && (
                <div className={styles.campaignBulkActions} role="group" aria-label="Selected campaign actions">
                  <span>{selectedCampaignOfferIds.length} offer{selectedCampaignOfferIds.length === 1 ? '' : 's'} selected</span>
                  <button
                    type="button"
                    className={styles.campaignBulkClear}
                    disabled={deletingCampaignOffers}
                    onClick={() => setSelectedCampaignOfferIds([])}
                  >
                    Clear selection
                  </button>
                  <button
                    ref={campaignDeleteConfirmTriggerRef}
                    type="button"
                    className={styles.campaignBulkDelete}
                    disabled={deletingCampaignOffers}
                    onClick={() => {
                      setCampaignDeleteError('')
                      setShowCampaignDeleteConfirm(true)
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete selected
                  </button>
                </div>
              )}
              <div className={styles.campaignTableWrap}>
                <table className={`${styles.campaignTable} ${isIncentiveOffers ? styles.campaignTableIncentive : ''} ${canManageOffers ? styles.campaignTableManager : ''} ${isIncentiveOffers && canManageOffers ? styles.campaignTableManagerIncentive : ''} ${canManageSmartlinkOffers ? styles.campaignTableSmartlink : ''}`}>
                  <thead>
                    <tr>
                      {isIncentiveOffers && <th>Active</th>}
                      {canManageSmartlinkOffers && (
                        <th className={styles.campaignSelectHeader}>
                          <div className={styles.smartlinkActivationHeader}>
                            <span>Smartlink</span>
                            <input
                              ref={selectAllSmartlinkOffersRef}
                              type="checkbox"
                              checked={allVisibleSmartlinkOffersActive}
                              aria-checked={someVisibleSmartlinkOffersActive && !allVisibleSmartlinkOffersActive ? 'mixed' : allVisibleSmartlinkOffersActive}
                              aria-label="Activate all offers on this page for Smartlink"
                              title="Activate all offers on this page for Smartlink"
                              disabled={!visibleCampaigns.length || !smartlinkOffersLoaded || smartlinkOffersSaving}
                              onChange={toggleVisibleSmartlinkCampaignOffers}
                            />
                          </div>
                        </th>
                      )}
                      {canManageOffers && (
                        <th className={styles.campaignSelectHeader}>
                          <input
                            ref={selectAllCampaignsRef}
                            type="checkbox"
                            checked={allVisibleCampaignsSelected}
                            aria-checked={someVisibleCampaignsSelected && !allVisibleCampaignsSelected ? 'mixed' : allVisibleCampaignsSelected}
                            aria-label="Select all offers on this page"
                            title="Select all offers on this page"
                            disabled={!visibleCampaigns.length || deletingCampaignOffers}
                            onChange={toggleVisibleCampaignOfferSelection}
                          />
                        </th>
                      )}
                      <th aria-sort={campaignSort.key === 'id' ? (campaignSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => sortCampaignsBy('id')}>ID</button></th>
                      <th>View</th>
                      <th aria-sort={campaignSort.key === 'name' ? (campaignSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => sortCampaignsBy('name')}>Name</button></th>
                      <th aria-sort={campaignSort.key === 'payout' ? (campaignSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => sortCampaignsBy('payout')}>Payout</button></th>
                      <th>Category</th><th>Geo</th><th>Device</th><th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleCampaigns.length ? visibleCampaigns.map((campaign) => {
                      const campaignGeos = getCampaignGeos(campaign)
                      const campaignTypes = campaign.offerTypes?.length ? campaign.offerTypes : (isIncentiveOffers ? ['CPI'] : ['CPL', 'SOI'])
                      const isIncentive = isIncentiveOffers
                      const actionKind = getOfferActionKind(campaign)
                      const incentiveActive = activeIncentiveOfferIds.includes(campaign.id)
                      const actionClass = actionKind === 'Apply'
                        ? styles.offerActionApply
                        : actionKind === 'Pending'
                          ? styles.offerActionPending
                          : styles.offerActionView
                      const isPaused = campaign.status === 'PAUSED'
                      return <tr key={campaign.id} className={isIncentive && incentiveActive && !isPaused ? styles.incentiveOfferActiveRow : undefined}>
                        {isIncentive && (
                          <td className={styles.incentiveActiveCell}>
                            {isPaused ? (
                              <span className={styles.incentivePausedStatus} title="Paused" aria-label={`Offer ${campaign.id} paused`}>
                                <X size={12} strokeWidth={3} aria-hidden="true" />
                              </span>
                            ) : (
                              <div className={`${styles.incentiveCheckbox} ${incentiveActive ? styles.incentiveCheckboxChecked : ''}`}>
                                <input
                                  id={`active-${campaign.id}`}
                                  type="checkbox"
                                  className={styles.incentiveCheckboxInput}
                                  checked={incentiveActive}
                                  disabled={actionKind === 'Pending'}
                                  onChange={() => toggleIncentiveOfferActive(campaign.id)}
                                  aria-label={`Activate offer ${campaign.id} for Content Locker and OfferWall`}
                                />
                                <label htmlFor={`active-${campaign.id}`} className={styles.incentiveCheckboxLabel} />
                              </div>
                            )}
                          </td>
                        )}
                        {canManageSmartlinkOffers && (
                          <td className={styles.campaignSelectCell}>
                            <input
                              type="checkbox"
                              checked={activeSmartlinkOfferIdSet.has(campaign.id)}
                              disabled={!smartlinkOffersLoaded || smartlinkOffersSaving}
                              aria-label={`Activate offer ${campaign.id} - ${campaign.name} for Smartlink`}
                              onChange={() => toggleSmartlinkCampaignOffer(campaign.id)}
                            />
                          </td>
                        )}
                        {canManageOffers && (
                          <td className={styles.campaignSelectCell}>
                            <input
                              type="checkbox"
                              checked={selectedCampaignOfferIdSet.has(campaign.id)}
                              disabled={deletingCampaignOffers}
                              aria-label={`Select offer ${campaign.id} - ${campaign.name}`}
                              onChange={() => toggleCampaignOfferSelection(campaign.id)}
                            />
                          </td>
                        )}
                        <td>{campaign.id}</td>
                        <td>
                          <Image
                            className={`${styles.campaignThumb} ${isIncentive ? styles.campaignThumbIncentive : ''}`}
                            src={toCampaignImageSource(campaign.id, campaign.imageSource ?? (isIncentive ? `/affmine/preview_i/${campaign.id}.png` : `/affmine/campaigns/${campaign.id}.png`))}
                            alt=""
                            width={isIncentive ? 50 : 64}
                            height={50}
                            unoptimized={Boolean(campaign.imageSource) || isIncentive}
                          />
                        </td>
                        <td>
                          <div className={styles.campaignNameCell}>
                            {canNavigateOffer(campaign) ? (
                              <Link className={`${styles.campaignName} ${isIncentive ? styles.campaignNameIncentiveLink : ''}`} href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
                            ) : (
                              <span className={`${styles.campaignName} ${styles.campaignNameLocked}`} title={PENDING_OFFER_HINT}>{campaign.name}</span>
                            )}
                            {campaign.isHot && <span className={`${styles.campaignHot} ${styles.campaignRowHot}`}>HOT</span>}
                            {!isIncentive && isPaused && <span className={styles.campaignPausedLabel}>PAUSED</span>}
                          </div>
                        </td>
                        <td>
                          <strong className={`${styles.campaignPayout} ${isIncentive ? styles.campaignPayoutIncentive : ''}`}>${campaign.payout.toFixed(2)}</strong>
                          {!isIncentive && <span className={styles.campaignTags}>{campaignTypes.map((type) => <span key={type}>{type}</span>)}</span>}
                        </td>
                        <td>{campaign.category ?? 'E-mail Submit'}</td>
                        <td>
                          <span className={styles.campaignGeoFlags}>
                            {campaignGeos.map((geo) => {
                              const Flag = CountryFlags[geo.toUpperCase() as keyof typeof CountryFlags]
                              return Flag
                                ? <Flag key={geo} className={styles.campaignFlag} aria-label={campaignCountryLabels[geo] ?? geo} title={campaignCountryLabels[geo] ?? geo} />
                                : <span key={geo}>{geo}</span>
                            })}
                          </span>
                        </td>
                        <td><CampaignDeviceIcons devices={getCampaignDevices(campaign)} /></td>
                        <td>
                          <div className={styles.offerRowActions}>
                            {actionKind === 'Apply' && !isIncentive ? (
                              <button
                                type="button"
                                className={`${styles.offerAction} ${actionClass}`}
                                onClick={() => {
                                  setApplyCampaignId(campaign.id)
                                  setApplyTermsAccepted(false)
                                  setApplyTermsError(false)
                                }}
                              >
                                <i className="fa fa-check" aria-hidden="true" />Apply
                              </button>
                            ) : actionKind === 'Pending' && !isIncentive ? (
                              <button
                                type="button"
                                className={`${styles.offerAction} ${actionClass}`}
                                disabled
                                title={PENDING_OFFER_HINT}
                                aria-label={`Offer ${campaign.id} ${PENDING_OFFER_HINT.toLowerCase()}`}
                              >
                                <i className="fa fa-check" aria-hidden="true" />Pending
                              </button>
                            ) : (
                              <a className={`${styles.offerAction} ${styles.offerActionView}`} href={`/campaigns/${campaign.id}`} target="_blank" rel="noreferrer">
                                <i className="fa fa-check" aria-hidden="true" />View
                              </a>
                            )}
                            {canManageOffers && (
                              <div className={styles.offerActionMenu} data-offer-action-menu>
                                <button type="button" className={styles.offerManagementAction} aria-label={`More actions for offer ${campaign.id}`} title="Offer actions" aria-haspopup="menu" aria-expanded={openOfferActionsId === campaign.id} onClick={(event) => {
                                  if (openOfferActionsId === campaign.id) {
                                    setOpenOfferActionsId(null)
                                    setOfferActionMenuPosition(null)
                                    return
                                  }
                                  const buttonRect = event.currentTarget.getBoundingClientRect()
                                  setOfferActionMenuPosition({ top: buttonRect.bottom + 4, left: Math.max(8, Math.min(buttonRect.right - 210, window.innerWidth - 218)) })
                                  setOpenOfferActionsId(campaign.id)
                                }}><MoreHorizontal size={15} aria-hidden="true" /></button>
                                {openOfferActionsId === campaign.id && (
                                  <div className={styles.offerActionMenuItems} style={offerActionMenuPosition ?? undefined} role="menu">
                                    <button type="button" role="menuitem" onClick={() => { router.push(`/campaigns/add?edit=${encodeURIComponent(campaign.id)}${isIncentive ? '&placement=incentive' : ''}`); setOpenOfferActionsId(null); setOfferActionMenuPosition(null) }}><Pencil size={14} aria-hidden="true" />Edit offer</button>
                                    <button type="button" role="menuitem" onClick={() => { updateCampaignOfferStatus(campaign, { isHot: !campaign.isHot }); setOpenOfferActionsId(null); setOfferActionMenuPosition(null) }}><Flame size={14} aria-hidden="true" />{campaign.isHot ? 'Remove HOT' : 'Mark as HOT'}</button>
                                    {campaign.status === 'PAUSED'
                                      ? <button type="button" role="menuitem" onClick={() => { updateCampaignOfferStatus(campaign, { status: 'ACTIVE' }); setOpenOfferActionsId(null); setOfferActionMenuPosition(null) }}><Play size={14} aria-hidden="true" />Mark as Active</button>
                                      : <button type="button" role="menuitem" onClick={() => { updateCampaignOfferStatus(campaign, { status: 'PAUSED' }); setOpenOfferActionsId(null); setOfferActionMenuPosition(null) }}><Pause size={14} aria-hidden="true" />Pause offer</button>}
                                    <button type="button" role="menuitem" className={styles.offerActionMenuDelete} onClick={() => { setOpenOfferActionsId(null); setOfferActionMenuPosition(null); deleteCampaignOffer(campaign) }}><Trash2 size={14} aria-hidden="true" />Delete offer</button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    }) : <tr><td className={styles.campaignNoResults} colSpan={isIncentiveOffers ? (canManageOffers ? 10 : 9) : (canManageOffers || canManageSmartlinkOffers ? 9 : 8)}>{isSmartlinkPage ? 'No matching offers found' : isIncentiveOffers ? 'No incentive offers found' : 'No matching campaigns found'}</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className={styles.campaignTableFooter}>
                <span>Showing {filteredCampaigns.length ? (campaignPage - 1) * campaignPageSize + 1 : 0} to {Math.min(campaignPage * campaignPageSize, filteredCampaigns.length)} of {filteredCampaigns.length} {isSmartlinkPage || isIncentiveOffers
                  ? filteredCampaigns.length === 1 ? 'offer' : 'offers'
                  : filteredCampaigns.length === 1 ? 'campaign' : 'campaigns'}</span>
                <div className={styles.campaignPagination}>
                  <button type="button" disabled={campaignPage === 1} onClick={() => setCampaignPage((page) => page - 1)}>Previous</button>
                  {Array.from({ length: campaignPageCount }, (_, index) => index + 1).map((page) => <button type="button" className={page === campaignPage ? styles.campaignPageActive : ''} key={page} onClick={() => setCampaignPage(page)}>{page}</button>)}
                  <button type="button" disabled={campaignPage === campaignPageCount} onClick={() => setCampaignPage((page) => page + 1)}>Next</button>
                </div>
              </div>
            </section>
          </>
          )
        ) : campaignDetail ? (
          <section className={`${styles.panel} ${styles.dataPage} ${styles.campaignDetails}`}>
            <div className={styles.detailHeading}>
              <Link href={detailedCampaignIncentiveOnly ? '/incentive_offers' : '/campaigns/browse'}>‹ Back to campaigns</Link>
            </div>
            {detailedCampaignLocked ? (
              <div className={styles.offerPendingLock} role="status">
                <span className={styles.offerPendingLockIcon} aria-hidden="true"><Lock size={20} strokeWidth={2} /></span>
                <h2>Pending approval</h2>
                <p className={styles.offerPendingLockOffer}>
                  #{detailedCampaign?.id} {detailedCampaign?.name}
                </p>
                <p className={styles.offerPendingLockHint}>
                  This offer cannot be opened or used until your manager approves it.
                </p>
                {userRole === 'PUBLISHER' ? (
                  <p className={styles.offerPendingLockHint}>Returning to browse…</p>
                ) : (
                  <Link href="/campaigns/browse" className={styles.pagePrimaryButton}>Back to browse</Link>
                )}
              </div>
            ) : detailedCampaign ? (
              <>
                <div className={styles.detailTitleBlock}>
                  <span className={styles.detailTitleId}>#{detailedCampaign.id}</span>
                  <h2>
                    <span className={styles.detailTitleName}>{detailedCampaign.name}</span>
                    {detailedCampaign.isHot && <span className={styles.campaignHot}>HOT</span>}
                    {!detailedCampaignIncentiveOnly && (detailedCampaign.status === 'PAUSED'
                      ? <span className={styles.campaignPaused}>Paused</span>
                      : <span className={styles.campaignActive}><Check size={11} aria-hidden="true" />Active</span>)}
                  </h2>
                </div>
                <div className={styles.detailContentGrid}>
                  <div className={styles.infoPanel}>
                    <div className={styles.panelTitle}><span className={styles.panelTitleIcon}></span>Details</div>
                    <div className={styles.infoPanelBody}>
                      <div className={styles.infoRow}><div className={styles.infoLabel}>Description</div><div className={styles.infoValue}>{detailedCampaign.description ?? 'Get $1000 Towards iPhone 18 Pro!'}</div></div>
                      <div className={styles.infoRow}><div className={styles.infoLabel}>Category</div><div className={styles.infoValue}>{detailedCampaign.category ?? 'E-mail Submit'}</div></div>
                      <div className={styles.infoRow}><div className={styles.infoLabel}>Device</div><div className={styles.infoValue}>{formatCampaignDevices(getCampaignDevices(detailedCampaign))}</div></div>
                      <div className={styles.infoRow}>
                        <div className={styles.infoLabel}>Incentive</div>
                        <div className={styles.infoValue} style={{ color: detailedCampaignIncentiveOnly ? '#008000' : '#d24d4d' }}>
                          {detailedCampaignIncentiveOnly ? 'Yes' : 'No'}
                        </div>
                      </div>
                      <div className={styles.infoRow}><div className={styles.infoLabel}>Converts on</div><div className={styles.infoValue}>{detailedCampaign.category ?? 'E-mail Submit'}</div></div>
                    </div>
                  </div>
                  <div className={styles.payoutColumn}>
                    <div className={styles.payoutPanel}>
                      <div className={styles.panelTitle}><span className={styles.panelTitleIcon}></span>GEO and Payouts</div>
                      <div className={styles.payoutTableWrap}>
                        <table className={styles.dataTable}>
                          <tbody>
                            <tr>
                              <td>
                                <span className={styles.geoFlag}>
                                  <ReportCampaignFlag country={detailedCampaign.country} size={18} />
                                </span>
                                {' '}
                                {campaignCountryLabels[detailedCampaign.country] ?? detailedCampaign.country}
                              </td>
                              <td>{formatCampaignDevices(getCampaignDevices(detailedCampaign))}</td>
                              <td><strong>{detailedCampaign.payout.toFixed(2)} USD</strong></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div className={styles.payoutPreviewPanel}>
                      <div className={styles.panelTitle}><span className={styles.panelTitleIcon}></span>Preview</div>
                      <div className={styles.payoutPreviewBody}>
                        <button type="button" className={styles.previewButton} aria-label="Enlarge offer preview" onClick={() => setCampaignPreviewOpen(true)}>
                          <Image
                            className={styles.detailPreviewThumb}
                            src={toCampaignImageSource(detailedCampaign.id, detailedCampaign.imageSource ?? `/affmine/campaigns/${detailedCampaign.id}.png`)}
                            alt="Offer preview"
                            width={160}
                            height={100}
                            unoptimized={Boolean(detailedCampaign.imageSource)}
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                {detailedCampaign.status === 'PAUSED' ? (
                  <div className={styles.campaignUnavailableNotice} role="status">
                    This campaign is not available.
                  </div>
                ) : detailedCampaignIncentiveOnly ? (
                  <>
                    <h4 className={styles.incentiveDirectLinkNotice}>
                      Direct linking not allowed,{' '}
                      <Link href="/contentlocker/new">create a content locker</Link>
                      {' '}or{' '}
                      <Link href="/offerwall/new">offerwall</Link>
                      {' '}to use this offer.
                    </h4>
                  </>
                ) : (
                  <div className={styles.trackingPanel}>
                    <div className={styles.panelTitle}><span className={styles.panelTitleIcon}></span>Tracking</div>
                    <div className={styles.trackingContent}>
                      <div className={styles.trackingLeft}>
                        <div className={styles.fieldLabel}>Tracking URL</div>
                        <textarea
                          ref={trackingUrlTextareaRef}
                          aria-label="Publisher tracking URL"
                          rows={1}
                          readOnly
                          value={generatedTrackingUrl || (publisherTrackingId == null ? 'Publisher ID required…' : 'Generating tracking URL…')}
                        />
                      </div>
                      <div className={styles.trackingRight}>
                        {['Sub ID 1', 'Sub ID 2', 'Sub ID 3'].map((label, index) => (
                          <label className={styles.subIdField} key={label}>
                            <span>{label}</span>
                            <input type="text" value={trackingSubIds[index]} maxLength={100} onChange={(event) => setTrackingSubIds((current) => current.map((value, currentIndex) => currentIndex === index ? event.target.value : value))} />
                          </label>
                        ))}
                        <div className={styles.trackingActions}>
                          <button type="button" className={styles.pageSecondaryButton} onClick={resetCampaignTrackingLink}><RotateCcw size={13} aria-hidden="true" />Reset</button>
                          <button type="button" className={styles.pagePrimaryButton} onClick={copyCampaignTrackingLink}><Copy size={13} aria-hidden="true" />Copy URL</button>
                        </div>
                        {trackingMessage && <p className={styles.trackingStatus} role="status">{trackingMessage}</p>}
                      </div>
                    </div>
                  </div>
                )}
                {campaignPreviewOpen && (
                  <div className={styles.campaignDialogBackdrop} onMouseDown={(event) => {
                    if (event.target === event.currentTarget) {
                      setCampaignPreviewOpen(false)
                    }
                  }}>
                    <section className={styles.campaignDialog} role="dialog" aria-modal="true" aria-labelledby="campaign-dialog-title">
                      <header className={styles.campaignDialogHeader}>
                        <h2 id="campaign-dialog-title">Offer preview</h2>
                        <button ref={campaignDialogCloseRef} type="button" className={styles.campaignDialogClose} aria-label="Close dialog" onClick={() => {
                          setCampaignPreviewOpen(false)
                        }}><X size={18} /></button>
                      </header>
                      <div className={styles.campaignDialogBody}>
                        <Image
                          className={styles.campaignPreviewLarge}
                          src={toCampaignImageSource(detailedCampaign.id, detailedCampaign.imageSource ?? `/affmine/campaigns/${detailedCampaign.id}.png`)}
                          alt="Full offer preview"
                          width={700}
                          height={440}
                          loading="eager"
                        />
                      </div>
                    </section>
                  </div>
                )}
              </>
            ) : (
              <div className={styles.dataPageEmpty}>Campaign details are not available for this offer.</div>
            )}
          </section>
        ) : pathname === '/payments' ? (
          <PaymentDashboard />
        ) : pathname === '/contentlocker' || pathname === '/offerwall' ? (
          (() => {
            const kind = pathname === '/contentlocker' ? 'locker' as const : 'offerwall' as const
            const tools = (kind === 'locker' ? contentLockers : offerwalls)
              .filter((tool) => {
                const query = pageSearch.trim().toLowerCase()
                if (!query) return true
                return toolDisplayName(tool).toLowerCase().includes(query) || tool.id.toLowerCase().includes(query)
              })
            return (
              <section className={`${styles.panel} ${styles.dataPage} ${styles.incentiveToolsPage}`}>
                <div className={styles.dataPageHeading}>
                  <h2>{kind === 'locker' ? 'Content Lockers' : 'OfferWalls'}</h2>
                </div>

                <div className={styles.incentiveToolsHero}>
                  <div className={styles.incentiveToolsHeroCopy}>
                    <p className={styles.incentiveToolsEyebrow}>Publisher setup</p>
                    <h3>{kind === 'locker' ? 'Gate downloads, videos, or pages behind offers' : 'Let users earn rewards by completing offers'}</h3>
                    <p>
                      Built from your active <Link href="/incentive_offers">Incentive Offers</Link>.
                      Share a link or paste the embed on your site — visitors complete offers, you get paid.
                    </p>
                  </div>
                  <div className={styles.incentiveToolsHeroStats}>
                    <div><b>{tools.length}</b><span>Your tools</span></div>
                    <div><b>{activeIncentiveCatalog.length}</b><span>Live offers</span></div>
                  </div>
                </div>

                <ol className={styles.incentiveToolsSteps}>
                  <li>
                    <span>1</span>
                    <div>
                      <strong>Pick offers</strong>
                      <p>Use active Incentive Offers (or choose specific ones).</p>
                    </div>
                  </li>
                  <li>
                    <span>2</span>
                    <div>
                      <strong>{kind === 'locker' ? 'Create a locker' : 'Create a wall'}</strong>
                      <p>{kind === 'locker' ? 'Set how many offers unlock your content.' : 'Set points, currency, and look & feel.'}</p>
                    </div>
                  </li>
                  <li>
                    <span>3</span>
                    <div>
                      <strong>Share or embed</strong>
                      <p>Copy the public link or iframe code into your site/app.</p>
                    </div>
                  </li>
                </ol>

                <div className={styles.incentiveToolsToolbar}>
                  <input
                    type="search"
                    aria-label={kind === 'locker' ? 'Search content lockers' : 'Search offerwalls'}
                    placeholder={kind === 'locker' ? 'Search lockers…' : 'Search offerwalls…'}
                    value={pageSearch}
                    onChange={(event) => setPageSearch(event.target.value)}
                  />
                </div>

                {tools.length ? (
                  <div className={styles.incentiveToolGrid}>
                    {tools.map((tool) => {
                      const publicPath = toolPublicPath(tool)
                      const offerCount = tool.selectedOfferIds.length || activeIncentiveCatalog.length
                      const absoluteUrl = `${appOrigin}${publicPath}`
                      return (
                        <article key={tool.id} className={styles.incentiveToolCard}>
                          <header className={styles.incentiveToolCardHead}>
                            <div>
                              <p className={styles.incentiveToolBadge}>{kind === 'locker' ? 'Content Locker' : 'OfferWall'}</p>
                              <h3>{toolDisplayName(tool)}</h3>
                              <p className={styles.incentiveToolMeta}>
                                {offerCount} offer{offerCount === 1 ? '' : 's'} · Updated {new Date(tool.updatedAt).toLocaleDateString()}
                              </p>
                            </div>
                            <span className={styles.incentiveToolLive}>Live</span>
                          </header>

                          <div className={styles.incentiveToolUrlBox}>
                            <label htmlFor={`tool-url-${tool.id}`}>Share link</label>
                            <div>
                              <input id={`tool-url-${tool.id}`} readOnly value={absoluteUrl || publicPath} />
                              <button
                                type="button"
                                className={styles.incentiveToolCopyBtn}
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(absoluteUrl || publicPath)
                                    setCopiedToolId(`url-${tool.id}`)
                                    setPageNotice('Share link copied.')
                                  } catch {
                                    setPageNotice('Could not copy link.')
                                  }
                                }}
                              >
                                {copiedToolId === `url-${tool.id}` ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                          </div>

                          <div className={styles.incentiveToolCardActions}>
                            <Link href={publicPath} target="_blank" rel="noreferrer" className={styles.pagePrimaryButton}>
                              Open preview
                            </Link>
                            <button type="button" className={styles.pageSecondaryButton} onClick={() => void copyToolEmbed(tool)}>
                              {copiedToolId === tool.id ? 'Embed copied' : 'Copy embed'}
                            </button>
                            <Link
                              href={kind === 'locker' ? `/contentlocker/edit/${tool.id}` : `/offerwall/edit/${tool.id}`}
                              className={styles.pageSecondaryButton}
                            >
                              Edit
                            </Link>
                            <button
                              type="button"
                              className={styles.incentiveToolDelete}
                              onClick={() => {
                                if (window.confirm(`Delete “${toolDisplayName(tool)}”? This cannot be undone.`)) {
                                  deleteIncentiveTool(kind, tool.id)
                                }
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                ) : (
                  <div className={styles.incentiveToolsEmpty}>
                    <div className={styles.incentiveToolsEmptyIcon} aria-hidden="true">{kind === 'locker' ? '🔒' : '🎁'}</div>
                    <h3>{kind === 'locker' ? 'No content lockers yet' : 'No offerwalls yet'}</h3>
                    <p>
                      {kind === 'locker'
                        ? 'Create one in a minute, then paste the embed where you want visitors to unlock content.'
                        : 'Create a rewards wall, then drop the embed into your site or app.'}
                    </p>
                    <div className={styles.incentiveToolsEmptyActions}>
                      <Link className={styles.pagePrimaryButton} href={kind === 'locker' ? '/contentlocker/new' : '/offerwall/new'}>
                        <i className="fa fa-plus" aria-hidden="true" />
                        {kind === 'locker' ? 'Create Content Locker' : 'Create OfferWall'}
                      </Link>
                      <Link className={styles.pageSecondaryButton} href="/incentive_offers">
                        Review Incentive Offers
                      </Link>
                    </div>
                  </div>
                )}
                {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
              </section>
            )
          })()
        ) : tablePage ? (
          <section className={`${styles.panel} ${styles.dataPage}`}>
            <div className={styles.dataPageHeading}><h2>{tablePage.title}</h2></div>
            <div className={styles.dataTableWrap}>
              <table className={styles.dataTable}>
                <thead><tr>{tablePage.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
                <tbody><tr><td colSpan={tablePage.columns.length}>No data available</td></tr></tbody>
              </table>
            </div>
          </section>
        ) : isWizard ? (
          <section className={`${styles.panel} ${styles.dataPage} ${styles.wizardPage}`}>
            <div className={styles.wizardBack}>
              <Link href={isContentLockerWizard ? '/contentlocker' : '/offerwall'}>‹ Back to {isContentLockerWizard ? 'Content Lockers' : 'Offer Walls'}</Link>
            </div>
            <div className={styles.wizardTabs} role="tablist" aria-label="Setup steps">
              {(isContentLockerWizard
                ? ['1. Basics', '2. Look & feel', '3. Publish']
                : ['1. Basics', '2. Look & feel', '3. Publish']
              ).map((tab, index) => (
                <button type="button" role="tab" aria-selected={wizardStep === index} className={wizardStep === index ? styles.wizardTabActive : ''} key={tab} onClick={() => setWizardStep(index)}>
                  {tab}
                </button>
              ))}
            </div>
            <p className={styles.wizardPublisherTip}>
              {wizardStep === 0
                ? (isContentLockerWizard
                  ? 'Tip: Start with 1 conversion required so users unlock quickly.'
                  : 'Tip: 100 points per $1 is a clear, publisher-friendly default.')
                : wizardStep === 1
                  ? 'Tip: Keep titles short — users see this on mobile too.'
                  : 'Tip: Copy the share link for chats/SMS, or embed code for your website.'}
            </p>
            <div className={styles.wizardLayout}>
              <section className={styles.wizardStepContent}>
                {wizardStep === 0 ? (
                  <>
                    <h2>{isContentLockerWizard ? 'GENERAL' : 'GENERAL SETTINGS'}</h2>
                    {isContentLockerWizard ? (
                      <>
                        {wizardTextField('lockerName', 'Name', 'Choose a name')}
                        <div className={styles.wizardFieldGrid}>
                          {wizardSelect('conversionsRequired', 'Conversions required', ['1', '2', '3', '4', '5'])}
                          {wizardTextField('minimumPayout', 'Minimum payout', '0.25', 'number')}
                          {wizardSelect('desktopMaxOffers', 'Desktop max offers', ['1', '2', '3', '4', '5'])}
                          {wizardSelect('mobileMaxOffers', 'Mobile max offers', ['No limit', '1', '2', '3', '4', '5'])}
                        </div>
                        {wizardSelect('unlockAction', 'Unlock action', ['Redirect to URL', 'Remove locker'])}
                        {wizardTextField('redirectUrl', 'Redirect URL', 'https://example.com')}
                        {wizardSelect('javascriptAction', 'JavaScript action', ['Show on page load', 'Use onClick() button'])}
                      </>
                    ) : (
                      <>
                        <div className={styles.wizardFieldGrid}>
                          {wizardTextField('offerwallName', 'Offer Wall Name', 'Choose a name')}
                          {wizardTextField('exchangeRate', 'Exchange Rate (per 1 USD)', 'e.g: 200', 'number')}
                          {wizardTextField('currencyName', 'Currency Name', 'e.g: Points/Coins/Tokens')}
                          {wizardTextField('minimumPayout', 'Minimum Payout (optional)', 'e.g: 0.20 (not recommended)', 'number')}
                        </div>
                        {wizardToggle('roundCurrency', 'Round Currency', "You can round the user's points to whole numbers.")}
                        {wizardToggle('hideCurrency', 'Hide Currency', 'Currency name can be hidden and show only numbers.')}
                      </>
                    )}
                  </>
                ) : wizardStep === 1 ? (
                  <>
                    <h2>CUSTOMIZATION</h2>
                    {isContentLockerWizard ? (
                      <>
                        <h3>GENERAL</h3>
                        {wizardTextField('lockerTitle', 'Title', 'Complete an offer to unlock')}
                        {wizardToggle('showLock', 'Show lock icon')}
                        {wizardTextField('lockerDescription', 'Description', 'Unlocking will allow access to the premium content.')}
                        {wizardTextField('lockerButtonText', 'Button text', 'Unlock content')}
                        {wizardTextField('lockerMainColor', 'Main Color', '', 'color')}
                        {wizardTextField('lockerBackground', 'Background Color (Desktop)', '', 'color')}
                        <h3>OFFERS SECTION</h3>
                        {wizardTextField('offersBackground', 'Background Color', '', 'color')}
                        {wizardTextField('offersTextColor', 'Text Color', '', 'color')}
                        {wizardTextField('offersButtonColor', 'Button Color', '', 'color')}
                      </>
                    ) : (
                      <>
                        <h3>HEADER SECTION</h3>
                        {wizardTextField('offerwallTitle', 'Title', 'Complete offers and earn rewards')}
                        {wizardTextField('offerwallBackground', 'Background Color', '', 'color')}
                        <h3>OFFERS SECTION</h3>
                        {wizardTextField('offerBoxBackground', 'Offers box background', '', 'color')}
                        {wizardTextField('offerBoxText', 'Offers box text', '', 'color')}
                        {wizardTextField('offerButtonColor', 'Offers button color', '', 'color')}
                        {wizardTextField('offerButtonBorder', 'Offers button border', '', 'color')}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <h2>FINISH</h2>
                    <p className={styles.pageHint}>
                      Publish to get a live public URL and embed code powered by your active Incentive Offers.
                      Offer clicks open each campaign’s conversion URL.
                    </p>
                    <div className={styles.wizardOfferPicker}>
                      <div className={styles.wizardOfferPickerHead}>
                        <strong>Connected incentive offers</strong>
                        <button
                          type="button"
                          className={styles.addOfferTextButton}
                          onClick={() => setWizardSelectedOfferIds([])}
                          disabled={wizardSelectedOfferIds.length === 0}
                        >
                          Use all active
                        </button>
                      </div>
                      <div className={styles.wizardOfferPickerList}>
                        {activeIncentiveCatalog.length ? activeIncentiveCatalog.map((offer) => {
                          const selected = wizardSelectedOfferIds.length === 0 || wizardSelectedOfferIds.includes(offer.id)
                          return (
                            <label key={offer.id} className={`${styles.wizardOfferPick} ${selected ? styles.wizardOfferPickSelected : ''}`}>
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => {
                                  setWizardSelectedOfferIds((current) => {
                                    if (current.length === 0) {
                                      return activeIncentiveCatalog
                                        .map((item) => item.id)
                                        .filter((id) => id !== offer.id)
                                    }
                                    if (current.includes(offer.id)) {
                                      const next = current.filter((id) => id !== offer.id)
                                      return next
                                    }
                                    return [...current, offer.id]
                                  })
                                }}
                              />
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={offer.imageSource || `/affmine/preview_i/${offer.id}.png`} alt="" width={28} height={28} />
                              <span>
                                <b>#{offer.id}</b> {offer.name}
                                <small>${offer.payout.toFixed(2)} · {offer.offerLink}</small>
                              </span>
                            </label>
                          )
                        }) : (
                          <p className={styles.pageHint}>No active incentive offers. Activate some on <Link href="/incentive_offers">Incentive Offers</Link>.</p>
                        )}
                      </div>
                    </div>
                    {editingToolId ? (
                      <>
                        <label className={styles.wizardField}>
                          Public URL
                          <input
                            readOnly
                            value={`${appOrigin}${toolPublicPath({ id: editingToolId, kind: isContentLockerWizard ? 'locker' : 'offerwall' })}`}
                          />
                        </label>
                        <label className={styles.wizardField}>
                          Integration code
                          <textarea
                            readOnly
                            rows={4}
                            value={toolEmbedCode(
                              {
                                id: editingToolId,
                                kind: isContentLockerWizard ? 'locker' : 'offerwall',
                                name: '',
                                createdAt: '',
                                updatedAt: '',
                                fields: wizardFields,
                                toggles: wizardToggles,
                                selectedOfferIds: wizardSelectedOfferIds,
                              },
                              appOrigin,
                            )}
                          />
                        </label>
                      </>
                    ) : (
                      <label className={styles.wizardField}>
                        Integration code
                        <textarea readOnly value="Publish this tool to generate a live iframe embed connected to incentive offer URLs." rows={3} />
                      </label>
                    )}
                    <div className={styles.wizardFinishActions}>
                      <button type="button" className={styles.pagePrimaryButton} onClick={saveIncentiveTool}>
                        {editingToolId ? 'Save changes' : `Create ${isContentLockerWizard ? 'Content Locker' : 'OfferWall'}`}
                      </button>
                      {editingToolId ? (
                        <Link
                          className={styles.pageSecondaryButton}
                          href={toolPublicPath({ id: editingToolId, kind: isContentLockerWizard ? 'locker' : 'offerwall' })}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open live preview
                        </Link>
                      ) : null}
                    </div>
                    {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
                  </>
                )}
                {wizardStep < 2 && (
                  <div className={styles.wizardNavigation}>
                    <button type="button" className={styles.pageSecondaryButton} disabled={wizardStep === 0} onClick={() => setWizardStep((step) => Math.max(0, step - 1))}>Previous</button>
                    <button type="button" className={styles.pagePrimaryButton} onClick={() => setWizardStep((step) => Math.min(2, step + 1))}>Next →</button>
                  </div>
                )}
              </section>
              <aside className={styles.wizardPreview}>
                <div className={styles.wizardPreviewHeader}>
                  <strong><span className={styles.previewLiveDot} aria-hidden="true" />Live preview</strong>
                  <select aria-label="Preview as" value={wizardFields.previewDevice ?? 'Desktop'} onChange={(event) => setWizardFields((fields) => ({ ...fields, previewDevice: event.target.value }))}>
                    <option>Desktop</option>
                    <option>Mobile</option>
                  </select>
                </div>
                {isContentLockerWizard ? (
                  <div
                    className={`${styles.lockerPreview} ${wizardFields.previewDevice === 'Mobile' ? styles.wizardPreviewMobile : ''}`}
                    style={{
                      background: wizardFields.lockerBackground || '#fff',
                      ['--locker-main' as string]: wizardFields.lockerMainColor || '#43b6d6',
                      ['--locker-btn' as string]: wizardFields.offersButtonColor || '#5cb85c',
                      ['--locker-offers-bg' as string]: wizardFields.offersBackground || '#f7f8f9',
                      ['--locker-offers-text' as string]: wizardFields.offersTextColor || '#58666e',
                    }}
                  >
                    <div className={styles.lockerPreviewBrand}>
                      {wizardToggles.showLock ? (
                        <span className={styles.lockerPreviewIcon} aria-hidden="true"><Lock size={17} /></span>
                      ) : null}
                      <div className={styles.lockerPreviewHead}>
                        <span className={styles.lockerPreviewEyebrow}>CONTENT LOCKED</span>
                        <strong>{wizardFields.lockerTitle || 'Complete an offer below to unlock your content.'}</strong>
                      </div>
                    </div>
                    <p>{wizardFields.lockerDescription || 'Unlocking will allow access to the premium content.'}</p>
                    <div className={styles.lockerPreviewProgress}>
                      <div className={styles.lockerPreviewProgressMeta}>
                        <span>Unlock progress</span>
                        <strong>0 / {wizardFields.conversionsRequired || '1'} offers</strong>
                      </div>
                      <div className={styles.lockerPreviewProgressTrack} aria-hidden="true"><span /></div>
                      <small>Minimum offer value ${wizardFields.minimumPayout || '0.25'}</small>
                    </div>
                    {wizardPreviewCandidates.length ? wizardPreviewCandidates.map((offer) => {
                      const belowMinimum = wizardMinimumPayout > 0 && offer.payout < wizardMinimumPayout
                      const offerGeos = offer.countries?.length ? offer.countries : [offer.country].filter(Boolean)
                      return (
                        <div
                          key={offer.id}
                          className={`${styles.lockerPreviewOffer} ${belowMinimum ? styles.lockerPreviewOfferUnavailable : ''}`}
                        >
                          {belowMinimum ? <span className={styles.lockerPreviewOfferStatus}>Below minimum</span> : null}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={offer.imageSource || `/affmine/preview_i/${offer.id}.png`} alt="" width={36} height={36} />
                          <span>
                            <b>{offer.name}</b>
                            <small>
                              ${offer.payout.toFixed(2)} · {offerGeos.join(', ') || 'Global'}
                              {belowMinimum ? ` · Below $${wizardMinimumPayout.toFixed(2)} minimum` : ''}
                            </small>
                          </span>
                          <button
                            type="button"
                            disabled={belowMinimum}
                            onClick={() => window.open(offer.offerLink, '_blank', 'noopener,noreferrer')}
                          >
                            {belowMinimum ? 'Unavailable' : 'Start'}
                          </button>
                        </div>
                      )
                    }) : (
                      <div className={styles.lockerPreviewEmpty}>
                        {activeIncentiveCatalog.length
                          ? 'No offers match the current selection and minimum payout. Adjust your filters or activate more offers.'
                          : 'Activate incentive offers to preview available options here.'}
                      </div>
                    )}
                    <button type="button" className={styles.lockerPreviewUnlock} disabled>
                      <Lock size={14} aria-hidden="true" />
                      {wizardFields.lockerButtonText || 'Unlock content'}
                    </button>
                    <div className={styles.lockerPreviewNote}>
                      {wizardBelowMinimumOffers.length
                        ? 'Lower the minimum payout to make this geo-targeted offer available.'
                        : 'Complete the required offers to unlock access.'}
                    </div>
                  </div>
                ) : (
                  <div
                    className={`${styles.offerwallPreview} ${wizardFields.previewDevice === 'Mobile' ? styles.wizardPreviewMobile : ''}`}
                    style={{
                      background: wizardFields.offerwallBackground || '#fff',
                      ['--wall-btn' as string]: wizardFields.offerButtonColor || '#43b6d6',
                      ['--wall-box' as string]: wizardFields.offerBoxBackground || '#f7f8f9',
                      ['--wall-text' as string]: wizardFields.offerBoxText || '#58666e',
                    }}
                  >
                    <h3>{wizardFields.offerwallTitle || 'Complete offers and earn rewards'}</h3>
                    <p>
                      {wizardToggles.hideCurrency
                        ? 'Balance: 0'
                        : `${wizardFields.currencyName || 'Points'} balance: 0`}
                      {' · '}
                      {wizardFields.exchangeRate || '100'} / $1
                    </p>
                    {wizardPreviewOffers.length ? wizardPreviewOffers.map((offer) => {
                      const rate = Number(wizardFields.exchangeRate || 100) || 100
                      const reward = wizardToggles.roundCurrency
                        ? Math.round(offer.payout * rate)
                        : Number((offer.payout * rate).toFixed(2))
                      return (
                        <div key={offer.id} className={styles.offerwallPreviewOffer}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={offer.imageSource || `/affmine/preview_i/${offer.id}.png`} alt="" width={36} height={36} />
                          <span>
                            <strong>{offer.name}</strong>
                            <small>
                              +{reward}{wizardToggles.hideCurrency ? '' : ` ${wizardFields.currencyName || 'Points'}`}
                            </small>
                          </span>
                          <button
                            type="button"
                            onClick={() => window.open(offer.offerLink, '_blank', 'noopener,noreferrer')}
                          >
                            View
                          </button>
                        </div>
                      )
                    }) : (
                      <div className={styles.lockerPreviewEmpty}>Activate incentive offers to fill this wall.</div>
                    )}
                  </div>
                )}
              </aside>
            </div>
          </section>
        ) : pathname === '/tools/postback' ? (
          <>
            <section className={`${styles.panel} ${styles.postbackEditPanel}`}>
              <div className={styles.postbackPanelTitle}>
                {userRole === 'MANAGER' ? (
                  <button
                    type="button"
                    className={styles.postbackCollapseButton}
                    aria-expanded={marketplacePostbackCreateExpanded}
                    aria-controls="marketplace-postback-create"
                    onClick={() => setMarketplacePostbackCreateExpanded((current) => !current)}
                  >
                    <i className={`fa fa-info ${styles.postbackTitleIcon}`} aria-hidden="true" />
                    <span>Marketplace Inbound Postback</span>
                    <ChevronDown
                      size={14}
                      className={marketplacePostbackCreateExpanded ? styles.postbackCollapseChevronOpen : styles.postbackCollapseChevron}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <>
                    <i className={`fa fa-info ${styles.postbackTitleIcon}`} aria-hidden="true" />
                    Edit Postback
                  </>
                )}
              </div>
              <div
                id="marketplace-postback-create"
                className={`${styles.postbackPanelBody}${userRole === 'MANAGER' && !marketplacePostbackCreateExpanded ? ` ${styles.postbackPanelBodyCollapsed}` : ''}`}
              >
                {userRole === 'MANAGER' ? (
                  <>
                    <div className={styles.postbackFormGroup}>
                      <label className={styles.postbackFormLabel} htmlFor="marketplace-postback-name">
                        Marketplace name
                      </label>
                      <div className={styles.postbackFormControl}>
                        <input
                          id="marketplace-postback-name"
                          type="text"
                          className={styles.postbackUrlInput}
                          value={newMarketplaceName}
                          maxLength={60}
                          onChange={(event) => setNewMarketplaceName(event.target.value)}
                        />
                      </div>
                    </div>
                    <div className={styles.marketplaceTokenGrid}>
                      {MARKETPLACE_POSTBACK_TOKEN_FIELDS.map((field) => {
                        const inputId = `marketplace-postback-token-${field.key}`
                        return (
                          <label className={styles.marketplaceTokenField} htmlFor={inputId} key={field.key}>
                            <span>{field.label}{field.required && field.showRequiredAsterisk !== false ? ' *' : ''}</span>
                            <input
                              id={inputId}
                              type="text"
                              className={`${styles.postbackUrlInput} ${styles.marketplaceTokenInput}`}
                              value={newMarketplaceTokens[field.key]}
                              maxLength={128}
                              required={field.required}
                              onChange={(event) => setNewMarketplaceTokens((current) => ({
                                ...current,
                                [field.key]: event.target.value,
                              }))}
                            />
                          </label>
                        )
                      })}
                    </div>
                  </>
                ) : null}
                {userRole !== 'MANAGER' ? (
                  <>
                    <div className={styles.postbackFormGroup}>
                      <label className={styles.postbackFormLabel}>Automatic postback status</label>
                      <div className={styles.postbackFormControl}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={postbackEnabled}
                          disabled={
                            postbackStatusUpdating
                            || postbackSaving
                            || marketplacePostbackLoading
                            || !savedPostbackUrl.trim()
                            || postbackUrl.trim() !== savedPostbackUrl.trim()
                          }
                          className={`${styles.postbackSwitch} ${postbackEnabled ? styles.postbackSwitchOn : styles.postbackSwitchOff}`}
                          onClick={async () => {
                            const next = !postbackEnabled
                            setPostbackEnabled(next)
                            setPostbackStatusUpdating(true)
                            try {
                              const response = await fetch('/api/postback/config', {
                                method: 'PATCH',
                                credentials: 'include',
                                headers: { 'content-type': 'application/json' },
                                body: JSON.stringify({ isActive: next }),
                              })
                              const payload = await response.json().catch(() => null) as {
                                isActive?: boolean
                                url?: string
                              } | null
                              if (!response.ok || !payload) {
                                setPostbackEnabled(!next)
                                setPageNotice('Unable to update postback status.')
                                return
                              }
                              const configuredUrl = typeof payload.url === 'string'
                                ? payload.url
                                : savedPostbackUrl
                              const isActive = Boolean(configuredUrl.trim()) && payload.isActive !== false
                              setPostbackEnabled(isActive)
                              setPageNotice(isActive ? 'Postback enabled.' : 'Postback disabled.')
                            } catch {
                              setPostbackEnabled(!next)
                              setPageNotice('Unable to update postback status.')
                            } finally {
                              setPostbackStatusUpdating(false)
                            }
                          }}
                        >
                          <span className={styles.postbackSwitchGroup} aria-hidden="true">
                            <span className={styles.postbackSwitchOnLabel}>On</span>
                            <span className={styles.postbackSwitchOffLabel}>Off</span>
                            <span className={styles.postbackSwitchHandle} />
                          </span>
                        </button>
                      </div>
                    </div>
                    <div className={styles.postbackFormGroup}>
                      <label className={styles.postbackFormLabel} htmlFor="global-s2s-postback">
                        Global S2S Postback URL
                      </label>
                      <div className={styles.postbackFormControl}>
                        <input
                          id="global-s2s-postback"
                          type="text"
                          className={styles.postbackUrlInput}
                          value={postbackUrl}
                          onChange={(event) => {
                            setPostbackUrl(event.target.value)
                            setPostbackTestResult(null)
                          }}
                        />
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
              {(userRole !== 'MANAGER' || marketplacePostbackCreateExpanded) ? (
              <div className={styles.postbackPanelFooter}>
                {userRole === 'MANAGER' ? (
                  <button
                    type="button"
                    className={styles.postbackSaveButton}
                    disabled={
                      marketplacePostbackCreating
                      || !newMarketplaceName.trim()
                      || !hasRequiredMarketplacePostbackTokens(newMarketplaceTokens)
                    }
                    onClick={async () => {
                      const label = newMarketplaceName.trim()
                      if (
                        !label
                        || !hasRequiredMarketplacePostbackTokens(newMarketplaceTokens)
                        || marketplacePostbackCreating
                      ) return
                      setMarketplacePostbackCreating(true)
                      try {
                        const response = await fetch('/api/postback/config', {
                          method: 'POST',
                          credentials: 'include',
                          headers: { 'content-type': 'application/json' },
                          body: JSON.stringify({ label, tokens: newMarketplaceTokens }),
                        })
                        const payload = await response.json().catch(() => null) as {
                          error?: string
                          marketplace?: MarketplacePostbackRecord
                        } | null
                        if (!response.ok || !payload?.marketplace) {
                          setPageNotice(payload?.error || 'Unable to create marketplace postback URL.')
                          return
                        }
                        const createdMarketplace = payload.marketplace
                        setMarketplacePostbacks((current) => [...current, createdMarketplace])
                        setNewMarketplaceName('')
                        setNewMarketplaceTokens(INITIAL_MARKETPLACE_POSTBACK_TOKENS)
                        setMarketplacePostbackLoadError('')
                        setPageNotice(`${createdMarketplace.label} postback URL created.`)
                      } catch (error) {
                        console.error('Unable to create marketplace postback URL:', error)
                        setPageNotice('Unable to create marketplace postback URL.')
                      } finally {
                        setMarketplacePostbackCreating(false)
                      }
                    }}
                  >
                    <i className="fa fa-plus" aria-hidden="true" />
                    {marketplacePostbackCreating ? 'Creating…' : 'Create postback URL'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={`${styles.postbackSaveButton} ${styles.postbackTestButton}`}
                      disabled={
                        postbackTesting
                        || marketplacePostbackLoading
                        || !savedPostbackUrl.trim()
                        || postbackUrl.trim() !== savedPostbackUrl.trim()
                      }
                      onClick={async () => {
                        if (postbackTesting) return
                        setPostbackTesting(true)
                        setPostbackTestResult(null)
                        try {
                          const response = await fetch('/api/postback/config/test', {
                            method: 'POST',
                            credentials: 'include',
                          })
                          const payload = await response.json().catch(() => null) as {
                            connected?: boolean
                            successful?: boolean
                            status?: number
                            error?: string
                          } | null
                          if (!response.ok || !payload) {
                            setPostbackTestResult({
                              tone: 'error',
                              message: payload?.error || 'Unable to test the postback URL.',
                            })
                          } else if (payload.connected && payload.successful) {
                            setPostbackTestResult({
                              tone: 'success',
                              message: `Connected successfully (HTTP ${payload.status}).`,
                            })
                          } else if (payload.connected) {
                            setPostbackTestResult({
                              tone: 'warning',
                              message: `Endpoint responded with HTTP ${payload.status}; check its response handling.`,
                            })
                          } else {
                            setPostbackTestResult({
                              tone: 'error',
                              message: payload.error || 'Could not reach the saved postback URL.',
                            })
                          }
                        } catch (error) {
                          console.error('Unable to test publisher postback:', error)
                          setPostbackTestResult({
                            tone: 'error',
                            message: 'Unable to test the postback URL. Try again.',
                          })
                        } finally {
                          setPostbackTesting(false)
                        }
                      }}
                    >
                      {postbackTesting ? 'Testing…' : 'Test'}
                    </button>
                    <button
                      type="button"
                      className={styles.postbackSaveButton}
                      disabled={postbackSaving}
                      onClick={async () => {
                        setPostbackSaving(true)
                        try {
                          const response = await fetch('/api/postback/config', {
                            method: 'PATCH',
                            credentials: 'include',
                            headers: { 'content-type': 'application/json' },
                            body: JSON.stringify({ url: postbackUrl, isActive: postbackEnabled }),
                          })
                          if (!response.ok) {
                            const payload = await response.json().catch(() => null) as { error?: string } | null
                            setPageNotice(payload?.error || 'Unable to save postback settings.')
                            return
                          }
                          const data = await response.json() as { url?: string; isActive?: boolean }
                          if (typeof data.url === 'string') {
                            setPostbackUrl(data.url)
                            setSavedPostbackUrl(data.url)
                          }
                          const savedUrl = typeof data.url === 'string' ? data.url : postbackUrl
                          setPostbackEnabled(Boolean(savedUrl.trim()) && data.isActive !== false)
                          setPostbackTestResult(null)
                          setPageNotice('Postback settings saved.')
                        } catch {
                          setPageNotice('Unable to save postback settings.')
                        } finally {
                          setPostbackSaving(false)
                        }
                      }}
                    >
                      <i className="fa fa-save" aria-hidden="true" />
                      {postbackSaving ? 'Saving…' : 'Save'}
                    </button>
                  </>
                )}
              </div>
              ) : null}
              {userRole !== 'MANAGER' && postbackTestResult ? (
                <p
                  className={`${styles.postbackTestResult} ${styles[`postbackTestResult${postbackTestResult.tone[0].toUpperCase()}${postbackTestResult.tone.slice(1)}`]}`}
                  role="status"
                >
                  {postbackTestResult.message}
                </p>
              ) : null}
              {userRole === 'MANAGER' ? (
                <div className={styles.marketplacePostbackList} role="list" aria-label="Marketplace postback URLs">
                  {marketplacePostbackLoading ? (
                    <p className={styles.postbackManagerNote}>Loading marketplace URLs…</p>
                  ) : marketplacePostbackLoadError ? (
                    <p className={styles.postbackNotice} role="alert">{marketplacePostbackLoadError}</p>
                  ) : marketplacePostbacks.length ? marketplacePostbacks.map((marketplace) => (
                    <article className={styles.marketplacePostbackItem} key={marketplace.id} role="listitem">
                      <div className={styles.marketplacePostbackItemHeader}>
                        <strong className={styles.marketplacePostbackName}>{marketplace.label}</strong>
                        <div className={styles.marketplacePostbackHeaderActions}>
                          <button
                            type="button"
                            role="switch"
                            aria-label={`${marketplace.isActive ? 'Disable' : 'Enable'} ${marketplace.label} postback`}
                            aria-checked={marketplace.isActive}
                            disabled={marketplacePostbackUpdatingId !== null}
                            className={`${styles.postbackSwitch} ${marketplace.isActive ? styles.postbackSwitchOn : styles.postbackSwitchOff}`}
                            onClick={async () => {
                              const next = !marketplace.isActive
                              setMarketplacePostbackUpdatingId(marketplace.id)
                              setMarketplacePostbacks((current) => current.map((item) => (
                                item.id === marketplace.id ? { ...item, isActive: next } : item
                              )))
                              try {
                                const response = await fetch('/api/postback/config', {
                                  method: 'PATCH',
                                  credentials: 'include',
                                  headers: { 'content-type': 'application/json' },
                                  body: JSON.stringify({ configId: marketplace.id, isActive: next }),
                                })
                                const payload = await response.json().catch(() => null) as {
                                  error?: string
                                  marketplace?: MarketplacePostbackRecord
                                } | null
                                if (!response.ok || !payload?.marketplace) {
                                  setMarketplacePostbacks((current) => current.map((item) => (
                                    item.id === marketplace.id ? { ...item, isActive: marketplace.isActive } : item
                                  )))
                                  setPageNotice(payload?.error || 'Unable to update marketplace postback status.')
                                  return
                                }
                                const updatedMarketplace = payload.marketplace
                                setMarketplacePostbacks((current) => current.map((item) => (
                                  item.id === marketplace.id ? updatedMarketplace : item
                                )))
                                setPageNotice(next
                                  ? `${marketplace.label} postback enabled.`
                                  : `${marketplace.label} postback disabled.`)
                              } catch (error) {
                                console.error('Unable to update marketplace postback status:', error)
                                setMarketplacePostbacks((current) => current.map((item) => (
                                  item.id === marketplace.id ? { ...item, isActive: marketplace.isActive } : item
                                )))
                                setPageNotice('Unable to update marketplace postback status.')
                              } finally {
                                setMarketplacePostbackUpdatingId(null)
                              }
                            }}
                          >
                            <span className={styles.postbackSwitchGroup} aria-hidden="true">
                              <span className={styles.postbackSwitchOnLabel}>On</span>
                              <span className={styles.postbackSwitchOffLabel}>Off</span>
                              <span className={styles.postbackSwitchHandle} />
                            </span>
                          </button>
                          <div className={styles.marketplacePostbackActionMenu}>
                            <button
                              type="button"
                              className={styles.marketplacePostbackMenuButton}
                              aria-label={`Actions for ${marketplace.label}`}
                              aria-expanded={marketplacePostbackMenuId === marketplace.id}
                              onClick={() => setMarketplacePostbackMenuId((current) => (
                                current === marketplace.id ? null : marketplace.id
                              ))}
                            >
                              <i className="fa fa-ellipsis-v" aria-hidden="true" />
                            </button>
                            {marketplacePostbackMenuId === marketplace.id ? (
                              <div className={styles.marketplacePostbackMenu} role="menu">
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setEditingMarketplacePostbackId(marketplace.id)
                                    setEditingMarketplaceName(marketplace.label)
                                    setEditingMarketplaceTokens({ ...marketplace.tokens })
                                    setMarketplacePostbackMenuId(null)
                                  }}
                                >
                                  <i className="fa fa-edit" aria-hidden="true" />Edit
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className={styles.marketplacePostbackRemoveMenuItem}
                                  onClick={async () => {
                                    setMarketplacePostbackMenuId(null)
                                    if (!window.confirm(`Remove ${marketplace.label} postback URL?`)) return
                                    setMarketplacePostbackUpdatingId(marketplace.id)
                                    try {
                                      const response = await fetch(
                                        `/api/postback/config?configId=${encodeURIComponent(marketplace.id)}`,
                                        { method: 'DELETE', credentials: 'include' },
                                      )
                                      const payload = await response.json().catch(() => null) as { error?: string } | null
                                      if (!response.ok) {
                                        setPageNotice(payload?.error || 'Unable to remove marketplace postback URL.')
                                        return
                                      }
                                      setMarketplacePostbacks((current) => current.filter((item) => item.id !== marketplace.id))
                                      setPageNotice(`${marketplace.label} postback URL removed.`)
                                    } catch (error) {
                                      console.error('Unable to remove marketplace postback URL:', error)
                                      setPageNotice('Unable to remove marketplace postback URL.')
                                    } finally {
                                      setMarketplacePostbackUpdatingId(null)
                                    }
                                  }}
                                >
                                  <i className="fa fa-trash" aria-hidden="true" />Remove
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <input
                        type="text"
                        className={`${styles.postbackUrlInput} ${styles.marketplacePostbackUrl}`}
                        value={marketplace.inboundUrl}
                        readOnly
                        onFocus={(event) => event.currentTarget.select()}
                        aria-label={`${marketplace.label} postback URL`}
                      />
                      {editingMarketplacePostbackId === marketplace.id ? (
                        <div className={styles.marketplacePostbackEditForm}>
                          <label className={styles.postbackFormLabel} htmlFor={`edit-marketplace-name-${marketplace.id}`}>
                            Marketplace name
                          </label>
                          <input
                            id={`edit-marketplace-name-${marketplace.id}`}
                            type="text"
                            className={styles.postbackUrlInput}
                            value={editingMarketplaceName}
                            maxLength={60}
                            onChange={(event) => setEditingMarketplaceName(event.target.value)}
                          />
                          <div className={styles.marketplaceTokenGrid}>
                            {MARKETPLACE_POSTBACK_TOKEN_FIELDS.map((field) => (
                              <label
                                className={styles.marketplaceTokenField}
                                htmlFor={`edit-${marketplace.id}-${field.key}`}
                                key={field.key}
                              >
                                <span>{field.label}{field.required && field.showRequiredAsterisk !== false ? ' *' : ''}</span>
                                <input
                                  id={`edit-${marketplace.id}-${field.key}`}
                                  type="text"
                                  className={`${styles.postbackUrlInput} ${styles.marketplaceTokenInput}`}
                                  value={editingMarketplaceTokens[field.key]}
                                  maxLength={128}
                                  required={field.required}
                                  onChange={(event) => setEditingMarketplaceTokens((current) => ({
                                    ...current,
                                    [field.key]: event.target.value,
                                  }))}
                                />
                              </label>
                            ))}
                          </div>
                          <div className={styles.marketplacePostbackEditActions}>
                            <button
                              type="button"
                              className={styles.postbackSaveButton}
                              disabled={
                                marketplacePostbackUpdatingId !== null
                                || !editingMarketplaceName.trim()
                                || !hasRequiredMarketplacePostbackTokens(editingMarketplaceTokens)
                              }
                              onClick={async () => {
                                setMarketplacePostbackUpdatingId(marketplace.id)
                                try {
                                  const response = await fetch('/api/postback/config', {
                                    method: 'PATCH',
                                    credentials: 'include',
                                    headers: { 'content-type': 'application/json' },
                                    body: JSON.stringify({
                                      configId: marketplace.id,
                                      label: editingMarketplaceName.trim(),
                                      tokens: editingMarketplaceTokens,
                                    }),
                                  })
                                  const payload = await response.json().catch(() => null) as {
                                    error?: string
                                    marketplace?: MarketplacePostbackRecord
                                  } | null
                                  if (!response.ok || !payload?.marketplace) {
                                    setPageNotice(payload?.error || 'Unable to edit marketplace postback URL.')
                                    return
                                  }
                                  setMarketplacePostbacks((current) => current.map((item) => (
                                    item.id === marketplace.id ? payload.marketplace! : item
                                  )))
                                  setEditingMarketplacePostbackId(null)
                                  setPageNotice(`${payload.marketplace.label} postback URL updated.`)
                                } catch (error) {
                                  console.error('Unable to edit marketplace postback URL:', error)
                                  setPageNotice('Unable to edit marketplace postback URL.')
                                } finally {
                                  setMarketplacePostbackUpdatingId(null)
                                }
                              }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className={styles.postbackCancelButton}
                              onClick={() => setEditingMarketplacePostbackId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}
                      <div className={styles.marketplacePostbackActions}>
                        <button
                          type="button"
                          className={styles.postbackSaveButton}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(marketplace.inboundUrl)
                              setPageNotice(`${marketplace.label} postback URL copied.`)
                            } catch {
                              setPageNotice('Copy failed — select the URL and copy manually.')
                            }
                          }}
                        >
                          <i className="fa fa-copy" aria-hidden="true" />Copy URL
                        </button>
                      </div>
                    </article>
                  )) : (
                    <p className={styles.postbackManagerNote}>No marketplace postback URLs yet.</p>
                  )}
                </div>
              ) : null}
              {pageNotice ? <p className={styles.postbackNotice} role="status">{pageNotice}</p> : null}
            </section>
            <section className={`${styles.panel} ${styles.postbackTokensPanel}`}>
              <div className={styles.postbackPanelTitle}>
                <i className={`fa fa-cogs ${styles.postbackTitleIcon}`} aria-hidden="true" />
                {' '}Postback Tokens
              </div>
              <div className={styles.postbackTokensGrid}>
                <div className={styles.postbackTokenCol}>
                  <table className={styles.postbackTokenTable}>
                    <colgroup>
                      <col className={styles.postbackTokenColNarrow} />
                      <col />
                    </colgroup>
                    <thead>
                      <tr><th>Token</th><th>Description</th></tr>
                    </thead>
                    <tbody>
                      {(userRole === 'MANAGER' ? [
                        ['#s1#', 'Publisher ID'],
                        ['#s2#', 'Publisher sub ID 1'],
                        ['#s3#', 'Publisher sub ID 2'],
                        ['#s4#', 'Publisher sub ID 3'],
                        ['#cmpid#', 'Marketplace offer ID (used to identify the offer)'],
                        ['#ip#', 'Conversion IP'],
                      ] : [
                        ['#datetime#', 'Conversion date and time (Unix timestamp)'],
                        ['#cmpname#', 'Campaign name'],
                        ['#cmpid#', 'Campaign/offer ID'],
                        ['#country#', 'Conversion country code'],
                        ['#s1#', 'Conversion report SubID 1'],
                        ['#s2#', 'Conversion report SubID 2'],
                        ['#ip#', 'Conversion IP address'],
                        ['#payout#', 'Conversion revenue'],
                        ['#amount#', 'Offerwall amount (falls back to revenue)'],
                        ['#status#', 'Conversion event: created or reversed'],
                      ]).map(([token, description]) => (
                        <tr key={token}>
                          <th scope="row"><code className={styles.postbackTokenCode}>{token}</code></th>
                          <td>{description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </>
        ) : pathname === '/account/settings' ? (
          <>
            <section className={`${styles.panel} ${styles.dataPage} ${styles.accountMetaPanel}`}>
              <div className={styles.accountMeta}>
                <div>
                  <strong>Publisher ID</strong>
                  <span>{accountProfile.publisherNumber != null ? `#${accountProfile.publisherNumber}` : '—'}</span>
                </div>
                <div>
                  <strong>Publisher since</strong>
                  <span>
                    {accountProfile.createdAt
                      ? new Date(accountProfile.createdAt).toLocaleDateString('en-GB')
                      : '—'}
                  </span>
                </div>
                <div>
                  <strong>Last login</strong>
                  <span>
                    {accountProfile.lastLogin
                      ? new Date(accountProfile.lastLogin).toLocaleString('en-GB')
                      : 'Never'}
                  </span>
                </div>
              </div>
            </section>
            <section className={`${styles.panel} ${styles.dataPage} ${styles.accountDetailsPanel}`}>
              <h2 className={styles.accountSectionTitle}><CircleUserRound size={15} />ACCOUNT DETAILS</h2>
              <div className={styles.accountColumns}>
                <div className={styles.accountColumn}>
                  <label className={styles.dataField}>First name
                    <input
                      className={canEditAccountIdentity ? undefined : styles.accountPermanentField}
                      value={accountDetails.firstName}
                      autoComplete="given-name"
                      onChange={(event) => setAccountDetails((current) => ({ ...current, firstName: event.target.value }))}
                      readOnly={!canEditAccountIdentity}
                      aria-readonly={!canEditAccountIdentity}
                      title={canEditAccountIdentity ? undefined : 'Only managers can change this field'}
                    />
                  </label>
                  <label className={styles.dataField}>Last name
                    <input
                      className={canEditAccountIdentity ? undefined : styles.accountPermanentField}
                      value={accountDetails.lastName}
                      autoComplete="family-name"
                      onChange={(event) => setAccountDetails((current) => ({ ...current, lastName: event.target.value }))}
                      readOnly={!canEditAccountIdentity}
                      aria-readonly={!canEditAccountIdentity}
                      title={canEditAccountIdentity ? undefined : 'Only managers can change this field'}
                    />
                  </label>
                  <label className={styles.dataField}>E-mail
                    <input
                      className={canEditAccountIdentity ? undefined : styles.accountPermanentField}
                      type="email"
                      required={canEditAccountIdentity}
                      value={accountDetails.email}
                      autoComplete="email"
                      onChange={(event) => setAccountDetails((current) => ({ ...current, email: event.target.value }))}
                      readOnly={!canEditAccountIdentity}
                      aria-readonly={!canEditAccountIdentity}
                      title={canEditAccountIdentity ? undefined : 'Only managers can change this field'}
                    />
                  </label>
                  <div className={styles.settingsFields}>
                    <label className={styles.dataField}>Address
                      <input value={accountDetails.address} onChange={(event) => setAccountDetails((current) => ({ ...current, address: event.target.value }))} autoComplete="street-address" />
                    </label>
                    <label className={styles.dataField}>City
                      <input value={accountDetails.city} onChange={(event) => setAccountDetails((current) => ({ ...current, city: event.target.value }))} autoComplete="address-level2" />
                    </label>
                    <label className={styles.dataField}>State
                      <input value={accountDetails.state} onChange={(event) => setAccountDetails((current) => ({ ...current, state: event.target.value }))} autoComplete="address-level1" />
                    </label>
                    <label className={styles.dataField}>ZIP Code
                      <input value={accountDetails.zipCode} onChange={(event) => setAccountDetails((current) => ({ ...current, zipCode: event.target.value }))} autoComplete="postal-code" />
                    </label>
                    <label className={styles.dataField}>Country
                      <input value={accountDetails.country} onChange={(event) => setAccountDetails((current) => ({ ...current, country: event.target.value }))} autoComplete="country-name" />
                    </label>
                  </div>
                </div>
                <div className={styles.accountColumn}>
                  <label className={styles.dataField}>Company Name
                    <input value={accountDetails.companyName} onChange={(event) => setAccountDetails((current) => ({ ...current, companyName: event.target.value }))} autoComplete="organization" />
                  </label>
                  <div className={styles.settingsFields}>
                    <label className={styles.dataField}>Company Address
                      <input value={accountDetails.companyAddress} onChange={(event) => setAccountDetails((current) => ({ ...current, companyAddress: event.target.value }))} />
                    </label>
                    <label className={styles.dataField}>Company City
                      <input value={accountDetails.companyCity} onChange={(event) => setAccountDetails((current) => ({ ...current, companyCity: event.target.value }))} />
                    </label>
                    <label className={styles.dataField}>Company State
                      <input value={accountDetails.companyState} onChange={(event) => setAccountDetails((current) => ({ ...current, companyState: event.target.value }))} />
                    </label>
                    <label className={styles.dataField}>Company ZIP Code
                      <input value={accountDetails.companyZipCode} onChange={(event) => setAccountDetails((current) => ({ ...current, companyZipCode: event.target.value }))} />
                    </label>
                    <label className={styles.dataField}>Company Country
                      <input value={accountDetails.companyCountry} onChange={(event) => setAccountDetails((current) => ({ ...current, companyCountry: event.target.value }))} />
                    </label>
                  </div>
                </div>
              </div>
              <section className={styles.accountSettingsSection}>
                <h2 className={styles.accountSectionTitle}><Settings size={15} />SETTINGS</h2>
                <div className={styles.settingsOptions}>
                  <label>
                    <input
                      type="checkbox"
                      checked={accountDetails.leadNotifications}
                      onChange={(event) => setAccountDetails((current) => ({ ...current, leadNotifications: event.target.checked }))}
                    />
                    Enable lead notifications
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={accountDetails.campaignEmailUpdates}
                      onChange={(event) => setAccountDetails((current) => ({ ...current, campaignEmailUpdates: event.target.checked }))}
                    />
                    Receive campaign e-mail updates (new added, removed, payout changes etc.)
                  </label>
                </div>
                {userRole === 'MANAGER' && (
                  <div className={styles.marketplaceGeoLimitList}>
                    <label className={styles.marketplaceGeoLimitToggle}>
                      <input
                        type="checkbox"
                        checked={accountDetails.marketplaceEpcGeoLimitsEnabled}
                        disabled={!accountDetails.marketplaceEpcLimitsAvailable}
                        onChange={(event) => setAccountDetails((current) => ({
                          ...current,
                          marketplaceEpcGeoLimitsEnabled: event.target.checked,
                        }))}
                      />
                      <span>Enforce GEO-specific marketplace EPC limits</span>
                    </label>
                    <p className={styles.marketplaceGeoLimitNotice}>
                      {accountDetails.marketplaceEpcGeoLimitsEnabled
                        ? 'Only configured target GEOs have an EPC cap. Unconfigured and unknown GEOs have no cap.'
                        : 'Enforcement is off. Your saved GEO limits are retained and will not restrict conversions.'}
                      {!accountDetails.marketplaceEpcLimitsAvailable
                        && ' Apply the GEO EPC limits database migration to configure caps.'}
                    </p>
                    {!availableMarketplaceEpcGeos.length && (
                      <p className={styles.marketplaceGeoLimitNotice}>No GEOs with available offers were found.</p>
                    )}
                    {accountDetails.marketplaceEpcLimitsByGeo.map((row, index) => {
                      const usedByOtherRows = new Set(accountDetails.marketplaceEpcLimitsByGeo
                        .filter((_, itemIndex) => itemIndex !== index)
                        .map((item) => item.countryCode))
                      const rowGeoOptions = availableMarketplaceEpcGeos.filter((geo) => (
                        !usedByOtherRows.has(geo)
                      ))
                      if (
                        row.countryCode
                        && availableMarketplaceEpcGeos.includes(row.countryCode)
                        && !usedByOtherRows.has(row.countryCode)
                        && !rowGeoOptions.includes(row.countryCode)
                      ) {
                        rowGeoOptions.unshift(row.countryCode)
                      }
                      const savedGeoIsUnavailable = row.countryCode
                        && !availableMarketplaceEpcGeos.includes(row.countryCode)
                      const geoOptions = marketplaceEpcGeoOptions(rowGeoOptions)
                      if (savedGeoIsUnavailable) {
                        geoOptions.unshift({
                          value: row.countryCode,
                          label: `${row.countryCode} - ${marketplaceEpcGeoNames.of(row.countryCode) || row.countryCode} (no active offers)`,
                        })
                      }

                      return (
                        <div className={styles.marketplaceGeoLimitRow} key={`${row.countryCode}-${index}`}>
                          <div className={styles.dataField}>
                            <label htmlFor={`marketplace-geo-${index}`}>Offer GEO</label>
                            <SearchableGeoSelect
                              id={`marketplace-geo-${index}`}
                              value={row.countryCode}
                              options={geoOptions}
                              disabled={!accountDetails.marketplaceEpcLimitsAvailable || !accountDetails.marketplaceEpcGeoLimitsEnabled}
                              onChange={(countryCode) => setAccountDetails((current) => ({
                                ...current,
                                marketplaceEpcLimitsByGeo: current.marketplaceEpcLimitsByGeo.map((item, itemIndex) => (
                                  itemIndex === index
                                    ? { ...item, countryCode }
                                    : item
                                )),
                              }))}
                            />
                          </div>
                          <label className={styles.dataField}>
                            EPC limit ($)
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              disabled={!accountDetails.marketplaceEpcLimitsAvailable || !accountDetails.marketplaceEpcGeoLimitsEnabled}
                              value={row.limit}
                              onChange={(event) => setAccountDetails((current) => ({
                                ...current,
                                marketplaceEpcLimitsByGeo: current.marketplaceEpcLimitsByGeo.map((item, itemIndex) => (
                                  itemIndex === index ? { ...item, limit: event.target.value } : item
                                )),
                              }))}
                            />
                          </label>
                          <button
                            type="button"
                            className={styles.pageSecondaryButton}
                            aria-label={`Remove ${row.countryCode || 'GEO'} limit`}
                            disabled={!accountDetails.marketplaceEpcLimitsAvailable || !accountDetails.marketplaceEpcGeoLimitsEnabled}
                            onClick={() => setAccountDetails((current) => ({
                              ...current,
                              marketplaceEpcLimitsByGeo: current.marketplaceEpcLimitsByGeo.filter((_, itemIndex) => itemIndex !== index),
                            }))}
                          >
                            <Trash2 size={14} />
                            Remove
                          </button>
                        </div>
                      )
                    })}
                    <button
                      type="button"
                      className={styles.pageSecondaryButton}
                      disabled={
                        !accountDetails.marketplaceEpcLimitsAvailable
                        || !accountDetails.marketplaceEpcGeoLimitsEnabled
                        || !hasUnconfiguredMarketplaceEpcGeo
                      }
                      onClick={() => setAccountDetails((current) => ({
                        ...current,
                        marketplaceEpcLimitsByGeo: [
                          ...current.marketplaceEpcLimitsByGeo,
                          { countryCode: '', limit: '' },
                        ],
                      }))}
                    >
                      <Plus size={14} />
                      Add GEO limit
                    </button>
                  </div>
                )}
                <button type="button" className={styles.pagePrimaryButton} disabled={accountSaving} onClick={() => void saveAccountDetails()}>
                  {accountSaving ? 'Saving…' : 'Save'}
                </button>
              </section>
              {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
            </section>
            <section className={`${styles.panel} ${styles.dataPage} ${styles.passwordPanel}`}>
              <h2 className={styles.accountSectionTitle}><Lock size={15} />CHANGE PASSWORD</h2>
              <div className={styles.settingsFields}>
                <label className={styles.dataField}>Current Password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={passwordForm.currentPassword}
                    onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                  />
                </label>
                <label className={styles.dataField}>New Password
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={passwordForm.newPassword}
                    onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                  />
                </label>
                <label className={styles.dataField}>Repeat Password
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={passwordForm.repeatPassword}
                    onChange={(event) => setPasswordForm((current) => ({ ...current, repeatPassword: event.target.value }))}
                  />
                </label>
              </div>
              <button type="button" className={styles.pagePrimaryButton} disabled={passwordSaving} onClick={() => void changeAccountPassword()}>
                {passwordSaving ? 'Changing…' : 'Change'}
              </button>
              {passwordNotice && <p className={styles.pageNotice} role="status">{passwordNotice}</p>}
            </section>
          </>
        ) : isSupportPage ? (
          <section className={`${styles.panel} ${styles.dataPage} ${styles.supportBridge}`}>
            <div className={styles.dataPageHeading}>
              <h2><MessageCircle size={15} />SUPPORT</h2>
            </div>
            <p className={styles.pageHint}>
              {userRole === 'MANAGER'
                ? 'Reply to publisher support threads from this inbox.'
                : 'Message your affiliate manager directly. Replies appear in this conversation.'}
            </p>
            {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
            <div className={`${styles.supportLayout} ${userRole === 'MANAGER' ? styles.supportLayoutManager : ''}`}>
              {userRole === 'MANAGER' && (
                <aside className={styles.supportInbox} aria-label="Publisher conversations">
                  {supportLoading && !supportConversations.length ? <p className={styles.pageHint}>Loading conversations…</p> : null}
                  {!supportLoading && !supportConversations.length ? <p className={styles.pageHint}>No publisher messages yet.</p> : null}
                  {supportConversations.map((conversation) => {
                    const latest = conversation.messages[conversation.messages.length - 1]
                    return (
                      <button
                        key={conversation.id}
                        type="button"
                        className={`${styles.supportInboxItem} ${selectedSupportId === conversation.id ? styles.supportInboxItemActive : ''}`}
                        onClick={() => setSelectedSupportId(conversation.id)}
                      >
                        <strong>{conversation.publisher?.fullName || conversation.publisher?.username || 'Publisher'}</strong>
                        <span>{conversation.publisher?.email || conversation.publisher?.username}</span>
                        <span className={styles.supportInboxPreview}>{latest?.body || 'No messages yet'}</span>
                      </button>
                    )
                  })}
                </aside>
              )}
              <div className={styles.supportThreadPanel}>
                <div className={styles.supportThreadMeta}>
                  {userRole === 'MANAGER' ? (
                    <strong>
                      {supportConversation?.publisher?.fullName || supportConversation?.publisher?.username || 'Select a publisher'}
                    </strong>
                  ) : (
                    <strong>
                      {supportConversation?.manager?.fullName || supportConversation?.manager?.username || 'Affiliate Manager'}
                    </strong>
                  )}
                  <span>{supportConversation?.status === 'OPEN' ? 'Open' : supportConversation ? supportConversation.status : 'New conversation'}</span>
                </div>
                <div className={styles.supportThread} ref={supportThreadRef}>
                  {supportLoading ? <p className={styles.pageHint}>Loading messages…</p> : null}
                  {!supportLoading && !(supportConversation?.messages.length) ? (
                    <p className={styles.pageHint}>
                      {userRole === 'MANAGER' ? 'Select a conversation or wait for a publisher message.' : 'Send a message to start a conversation with your manager.'}
                    </p>
                  ) : null}
                  {supportConversation?.messages.map((message) => {
                    const isMine = userId ? message.senderId === userId : (userRole === 'MANAGER' ? message.sender.role === 'MANAGER' : message.sender.role === 'PUBLISHER')
                    return (
                      <div key={message.id} className={`${styles.supportBubble} ${isMine ? styles.supportBubbleMine : styles.supportBubbleTheirs}`}>
                        <div className={styles.supportBubbleHead}>
                          <strong>{message.sender.fullName || message.sender.username}</strong>
                          <span>{new Date(message.createdAt).toLocaleString()}</span>
                        </div>
                        <p>{message.body}</p>
                      </div>
                    )
                  })}
                </div>
                <form
                  className={styles.supportComposer}
                  onSubmit={(event) => {
                    event.preventDefault()
                    void sendSupportMessage()
                  }}
                >
                  <label className={styles.dataField} htmlFor="support-message">
                    Message
                    <textarea
                      id="support-message"
                      value={supportDraft}
                      onChange={(event) => setSupportDraft(event.target.value)}
                      placeholder={userRole === 'MANAGER' ? 'Reply to publisher…' : 'Ask your affiliate manager…'}
                      rows={3}
                      disabled={userRole === 'MANAGER' && !selectedSupportId && !supportConversation}
                    />
                  </label>
                  <button
                    type="submit"
                    className={styles.pagePrimaryButton}
                    disabled={supportSending || !supportDraft.trim() || (userRole === 'MANAGER' && !selectedSupportId && !supportConversation)}
                  >
                    {supportSending ? 'Sending…' : 'Send'}
                  </button>
                </form>
              </div>
            </div>
          </section>
        ) : pathname === '/account/referral' ? (
          <>
            <section className={`${styles.panel} ${styles.dataPage}`}>
              <h2 className={styles.sectionTitle}>REFERRAL TERMS</h2>
              <div className={styles.referralSummary}>
                <div><span>Active referrals</span><strong>0</strong></div>
                <div><span>Referral commission</span><strong>5%</strong></div>
              </div>
              <div className={styles.referralLink}>
                <label className={styles.dataField}>Referral link<input value="https://crackbounty.afficix.com/r/63460" readOnly /></label>
                <button
                  type="button"
                  className={styles.pagePrimaryButton}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText('https://crackbounty.afficix.com/r/63460')
                      setPageNotice('Referral link copied.')
                    } catch {
                      setPageNotice('Unable to copy referral link.')
                    }
                  }}
                >
                  Copy
                </button>
              </div>
              {pageNotice && <p className={styles.pageNotice} role="status">{pageNotice}</p>}
            </section>
            <section className={`${styles.panel} ${styles.dataPage}`}>
              <h2 className={styles.sectionTitle}>REFERRAL COMMISSIONS</h2>
              <div className={styles.dataTableWrap}>
                <table className={styles.dataTable}>
                  <thead><tr><th>Referral</th><th>Commissions</th></tr></thead>
                  <tbody><tr><td colSpan={2}>No data available</td></tr></tbody>
                </table>
              </div>
            </section>
          </>
        ) : pathname === '/terms' || pathname === '/privacy' ? (
          <section className={`${styles.panel} ${styles.dataPage}`}>
            <h2 className={styles.sectionTitle}>{pathname === '/terms' ? 'TERMS & CONDITIONS' : 'PRIVACY POLICY'}</h2>
            <p className={styles.pageHint}>For assistance with account terms or privacy questions, please contact support.</p>
            <button type="button" className={styles.pageInlineLink} onClick={openSupportMessenger}>Contact support</button>
          </section>
        ) : !isDashboard ? (
          <section className={`${styles.panel} ${styles.dataPage}`}>
            <div className={styles.dataPageHeading}><h2>{pageTitle}</h2></div>
            <div className={styles.dataPageEmpty}>No data available</div>
          </section>
        ) : null}

        {isDashboard && <div className={styles.dashboardGrid}>
          <section className={`${styles.panel} ${styles.performancePanel}`}>
            <h2><span className={styles.titleIcon}>ϟ</span> TODAY PERFORMANCE</h2>
            <div className={styles.chartWrap}>
              <div className={styles.yLabels}>{['1.0', '0.9', '0.8', '0.7', '0.6', '0.5', '0.4', '0.3', '0.2', '0.1', '0'].map((label) => <span key={label}>{label}</span>)}</div>
              <div className={styles.chart}>
                <div className={styles.chartGrid} />
                <svg viewBox="0 0 480 224" preserveAspectRatio="none" role="img" aria-label={`Today's hourly clicks, conversions, and revenue trends on one shared scale. Hours are ${SERVER_TIME_ZONE}.`}>
                  <polyline points={chartRevenuePoints} fill="none" stroke="var(--dashboard-chart-revenue)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                  <polyline points={chartClickPoints} fill="none" stroke="var(--dashboard-chart-clicks)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  <polyline points={chartConversionPoints} fill="none" stroke="var(--dashboard-chart-conversions)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  {dashboardHourly.revenue.map((value, index) => (
                    <circle key={`rev-${index}`} cx={36 + index * 19.2} cy={scaleHourly(value)} r="3" fill="var(--dashboard-chart-revenue)">
                      <title>{`${index}:00 ${SERVER_TIME_ZONE} — Revenue: ${formatCrackBountyMoney(value)}`}</title>
                    </circle>
                  ))}
                  {dashboardHourly.clicks.map((value, index) => (
                    <circle key={`click-${index}`} cx={36 + index * 19.2} cy={scaleHourly(value)} r="2.5" fill="var(--dashboard-chart-clicks)">
                      <title>{`${index}:00 ${SERVER_TIME_ZONE} — Clicks: ${value}`}</title>
                    </circle>
                  ))}
                  {dashboardHourly.conversions.map((value, index) => (
                    <circle key={`conv-${index}`} cx={36 + index * 19.2} cy={scaleHourly(value)} r="2.5" fill="var(--dashboard-chart-conversions)">
                      <title>{`${index}:00 ${SERVER_TIME_ZONE} — Conversions: ${value}`}</title>
                    </circle>
                  ))}
                </svg>
                <div className={styles.xLabels}>{Array.from({ length: 24 }, (_, index) => <span key={index}>{index}</span>)}</div>
              </div>
            </div>
            <div className={styles.legend}><span><i className={styles.legendClicks} />Clicks</span><span><i className={styles.legendConversions} />Conversions</span><span><i className={styles.legendRevenue} />Revenue</span></div>
          </section>

          <div className={styles.rightColumn}>
            <section className={`${styles.panel} ${styles.statsPanel}`} aria-label="Today's statistics">
              <div><p><CircleDollarSign size={15} />Revenue</p><strong>{money(dashboardStats.revenue)}</strong></div>
              <div><p><ShoppingCart size={15} />Conversions</p><strong>{dashboardStats.conversions}</strong></div>
              <div><p><MousePointer2 size={15} />Clicks</p><strong>{dashboardStats.clicks}</strong></div>
              <div><p><BriefcaseBusiness size={15} />Avg. EPC</p><strong>{money(dashboardStats.avgEpc)}</strong></div>
              <div><p><BarChart3 size={15} />Conv. Rate</p><strong className={styles.successValue}>{dashboardStats.convRate.toFixed(dashboardStats.convRate % 1 ? 2 : 0)}<small>%</small></strong></div>
              <div><p><CalendarDays size={15} />This Month</p><strong>${dashboardStats.monthRevenue.toFixed(2)}</strong></div>
            </section>

            <section className={`${styles.panel} ${styles.featuredPanel}`}>
              <h2><span className={styles.titleIcon}>★</span> FEATURED CAMPAIGNS</h2>
              {featured ? (
                <div className={styles.featuredItem}>
                  <button type="button" className={styles.featuredControlPrevious} aria-label="Previous featured campaign" disabled={featuredCampaigns.length < 2} onClick={() => moveCampaign(-1)}>‹</button>
                  <div className={styles.featuredViewport}>
                    {previousFeatured && renderFeaturedSlide(previousFeatured, `previous-${previousFeatured.id}`, exitingFeaturedClass, true)}
                    {renderFeaturedSlide(featured, `current-${featured.id}`, previousFeatured ? enteringFeaturedClass : '')}
                  </div>
                  <button type="button" className={styles.featuredControlNext} aria-label="Next featured campaign" disabled={featuredCampaigns.length < 2} onClick={() => moveCampaign(1)}>›</button>
                </div>
              ) : (
                <div className={styles.featuredEmpty}><Flame size={18} aria-hidden="true" /><span>No active HOT offers</span><Link href="/campaigns/browse">Browse campaigns</Link></div>
              )}
            </section>
          </div>

          <section className={`${styles.panel} ${styles.tablePanel} ${styles.campaignUpdatesPanel}`}>
            <h2><span className={styles.titleIcon}>▤</span> CAMPAIGN UPDATES</h2>
            <div className={styles.tableScroll}>
              <table>
                <tbody>
                  {campaignUpdates.map((campaign) => (
                    <tr key={campaign.id}>
                      <td>
                        <span className={styles.added}>✚</span> Added:{' '}
                        <strong>
                          #{campaign.id}{' '}
                          <Link href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
                        </strong>{' '}
                        <CampaignUpdateFlag geo={campaign.geo} id={campaign.id} />
                        {campaign.placement === 'INCENTIVE' ? <span className={styles.campaignUpdateTag}>Incent</span> : null}
                        {campaign.isHot ? <span className={styles.campaignUpdateHot}>HOT</span> : null}
                      </td>
                      <td>{new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(new Date(campaign.createdAt))}</td>
                    </tr>
                  ))}
                  {!campaignUpdates.length && <tr><td className={styles.campaignUpdateEmpty} colSpan={2}>No campaign updates yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className={`${styles.panel} ${styles.conversionsPanel}`}>
            <h2><i className="fa fa-shopping-cart" aria-hidden="true" /> Conversions</h2>
            <div className={styles.conversionsScroll}>
              {!recentConversions.length ? (
                <div className={styles.emptyConversions}>No data to display</div>
              ) : (
                <table className={styles.conversionsTable}>
                  <tbody>
                    {recentConversions.map((lead) => {
                      const countryCode = String(lead.country || '').toUpperCase()
                      const countryName = campaignCountryLabels[countryCode] || countryCode || '—'
                      const offerId = lead.offerId && /^\d+$/.test(lead.offerId) ? lead.offerId : ''
                      return (
                        <tr key={lead.id}>
                          <td>
                            New <b className={styles.colorAdd}>{formatCrackBountyMoney(lead.payout)}</b>
                            {' '}conversion on{' '}
                            {offerId ? (
                              <Link id={offerId} href={`/campaigns/${offerId}`} target="_blank" className={styles.conversionCampaignLink}>
                                <b>{lead.campaign}</b>
                              </Link>
                            ) : <b>{lead.campaign}</b>}
                            {' '}from{' '}
                            <ReportCampaignFlag country={countryCode} size={18} />
                            {' '}
                            <b>{countryName}</b>
                            {' '}on {formatReportDateTime(lead.createdAt)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </div>}
      </main>
      {supportMessengerOpen && (() => {
        const isManagerSupport = userRole === 'MANAGER'
        const orderedConversations = sortSupportConversations(supportConversations)
        const waitingConversations = orderedConversations.filter((conversation) => isSupportWaiting(conversation))
        const openConversationCount = orderedConversations.filter((conversation) => conversation.status !== 'RESOLVED').length
        const recentConversations = orderedConversations.slice(0, 5)
        const selectedConversationMeta = orderedConversations.find((conversation) => conversation.id === selectedSupportId)
          || supportConversation
        const selectedPublisherName = selectedConversationMeta
          ? supportPublisherLabel(selectedConversationMeta)
          : 'Publisher inbox'
        const selectedPublisherEmail = selectedConversationMeta?.publisher?.email || selectedConversationMeta?.publisher?.username || ''
        const showManagerThread = isManagerSupport && supportManagerPane === 'thread' && Boolean(selectedSupportId || supportConversation)
        const showPublisherList = !isManagerSupport && supportManagerPane === 'list'
        const showPublisherThread = !isManagerSupport && supportManagerPane === 'thread'
        const clock = supportClockMs

        const renderConversationRow = (
          conversation: SupportConversationRecord,
          options?: { active?: boolean; onSelect?: () => void },
        ) => {
          const latest = conversation.messages[conversation.messages.length - 1]
          const waiting = isSupportWaiting(conversation)
          return (
            <button
              key={conversation.id}
              type="button"
              className={`${styles.supportMessengerRecentItem} ${options?.active ? styles.supportMessengerInboxItemActive : ''}`}
              onClick={options?.onSelect}
            >
              <span className={`${styles.supportMessengerAvatar} ${waiting ? styles.supportMessengerAvatarWaiting : ''}`} aria-hidden="true">
                <CircleUserRound size={18} strokeWidth={2} />
              </span>
              <span className={styles.supportMessengerRecentCopy}>
                <strong>
                  {supportPublisherLabel(conversation)}
                  {waiting ? <em>Needs reply</em> : null}
                </strong>
                <span>{latest?.body || 'No messages yet'}</span>
              </span>
              <time dateTime={latest?.createdAt || conversation.updatedAt}>
                {formatSupportTime(latest?.createdAt || conversation.updatedAt, clock)}
              </time>
            </button>
          )
        }

        const renderPublisherThreadRow = (conversation: SupportConversationRecord) => {
          const latest = conversation.messages[conversation.messages.length - 1]
          return (
            <button
              key={conversation.id}
              type="button"
              className={styles.supportMessengerThreadRow}
              onClick={() => openPublisherConversation(conversation.id)}
            >
              <span className={styles.supportMessengerThreadLogo} aria-hidden="true">a</span>
              <span className={styles.supportMessengerThreadCopy}>
                <span className={styles.supportMessengerThreadTitleRow}>
                  <strong>{supportConversationTitle(conversation)}</strong>
                  <time dateTime={latest?.createdAt || conversation.updatedAt}>
                    {formatSupportTime(latest?.createdAt || conversation.updatedAt, clock)}
                  </time>
                </span>
                <span className={styles.supportMessengerThreadPreview}>
                  {supportConversationPreview(conversation)}
                </span>
              </span>
            </button>
          )
        }

        return (
          <div
            className={`${styles.supportMessenger} ${isManagerSupport ? styles.supportMessengerManager : ''}`}
            role="dialog"
            aria-label={isManagerSupport ? 'Manager support desk' : 'Support messenger'}
            aria-modal="false"
          >
            {supportMessengerTab === 'home' ? (
              <div className={styles.supportMessengerHome}>
                <div className={`${styles.supportMessengerHomeTop} ${isManagerSupport ? styles.supportMessengerHomeTopManager : ''}`}>
                  <div className={styles.supportMessengerHomeBar}>
                  <span className={styles.supportMessengerLogo} aria-hidden="true">
                    <Image src="/favicon.png" alt="" width={40} height={40} className={styles.supportMessengerLogoImage} />
                  </span>
                    <button type="button" className={styles.supportMessengerClose} aria-label="Close support" onClick={closeSupportMessenger}>
                      <X size={18} strokeWidth={2.25} />
                    </button>
                  </div>
                  <div className={styles.supportMessengerGreeting}>
                    <p>
                      {isManagerSupport
                        ? (supportFirstName ? `Hi ${supportFirstName},` : 'Welcome back,')
                        : (
                          <>
                            Hi {supportFirstName || 'there'}{' '}
                            <span className={styles.supportMessengerWave} aria-hidden="true">
                              👋
                            </span>
                          </>
                        )}
                    </p>
                    <h2>{isManagerSupport ? 'Your publisher inbox' : 'How can we help?'}</h2>
                  </div>
                  <button type="button" className={styles.supportMessengerActionCard} onClick={openSupportCompose}>
                    <span>
                      <strong>
                        {isManagerSupport
                          ? (waitingConversations.length ? 'Reply now' : 'Open publisher inbox')
                          : 'Send us a message'}
                      </strong>
                      <span>
                        {isManagerSupport
                          ? (waitingConversations.length
                            ? `${waitingConversations.length} conversation${waitingConversations.length === 1 ? '' : 's'} waiting`
                            : 'All caught up — browse the inbox')
                          : 'We typically reply in a few minutes'}
                      </span>
                    </span>
                    <span className={styles.supportMessengerActionIcon} aria-hidden="true">
                      {isManagerSupport ? (
                        <MessageCircle size={22} strokeWidth={2.2} />
                      ) : (
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                          <path d="M3.4 11.2 20.2 3.7c.7-.3 1.4.4 1.1 1.1L13.8 21.6c-.3.8-1.4.7-1.6-.1l-1.8-7.1-7.1-1.8c-.8-.2-.9-1.3-.1-1.6Z" fill="currentColor" />
                          <path d="m10.9 13.1 9.4-9.4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                      )}
                    </span>
                  </button>
                </div>
                <div className={styles.supportMessengerHomeBody}>
                  {isManagerSupport ? (
                    <div className={styles.supportMessengerDesk}>
                      <div className={styles.supportMessengerStats} aria-label="Support summary">
                        <div>
                          <strong>{openConversationCount}</strong>
                          <span>Open</span>
                        </div>
                        <div className={waitingConversations.length ? styles.supportMessengerStatHot : undefined}>
                          <strong>{waitingConversations.length}</strong>
                          <span>Waiting</span>
                        </div>
                        <div>
                          <strong>{orderedConversations.length}</strong>
                          <span>Total</span>
                        </div>
                      </div>

                      <div className={styles.supportMessengerRecent}>
                        <div className={styles.supportMessengerRecentHead}>
                          <strong>Priority inbox</strong>
                          <button
                            type="button"
                            onClick={() => {
                              setSupportManagerPane('list')
                              setSupportMessengerTab('messages')
                            }}
                          >
                            View all
                          </button>
                        </div>
                        {supportLoading && !recentConversations.length ? (
                          <p className={styles.supportMessengerDeskHint}>Loading inbox…</p>
                        ) : null}
                        {!supportLoading && !recentConversations.length ? (
                          <div className={styles.supportMessengerDeskEmpty}>
                            <CircleUserRound size={22} aria-hidden="true" />
                            <p>No publisher messages yet</p>
                            <span>New publisher chats will show up here instantly.</span>
                          </div>
                        ) : null}
                        <div className={styles.supportMessengerRecentList}>
                          {recentConversations.map((conversation) => renderConversationRow(conversation, {
                            onSelect: () => openManagerConversation(conversation.id),
                          }))}
                        </div>
                      </div>

                      <Link href="/support" className={styles.supportMessengerDeskLink} onClick={closeSupportMessenger}>
                        Open full support desk
                      </Link>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className={styles.supportMessengerMessages}>
                {isManagerSupport && !showManagerThread ? (
                  <>
                    <header className={styles.supportMessengerMessagesHeader}>
                      <div>
                        <strong>Inbox</strong>
                        <span>
                          {waitingConversations.length
                            ? `${waitingConversations.length} waiting for reply`
                            : `${orderedConversations.length} conversation${orderedConversations.length === 1 ? '' : 's'}`}
                        </span>
                      </div>
                      <button type="button" className={styles.supportMessengerCloseDark} aria-label="Close support" onClick={closeSupportMessenger}>
                        <X size={18} strokeWidth={2.25} />
                      </button>
                    </header>
                    <div className={styles.supportMessengerInboxFull} aria-label="Publisher conversations">
                      {supportLoading && !orderedConversations.length ? (
                        <p className={styles.supportMessengerEmpty}>Loading inbox…</p>
                      ) : null}
                      {!supportLoading && !orderedConversations.length ? (
                        <div className={styles.supportMessengerWelcome}>
                          <p>Inbox is clear</p>
                          <p>Publisher messages will appear here.</p>
                        </div>
                      ) : null}
                      {orderedConversations.map((conversation) => renderConversationRow(conversation, {
                        active: selectedSupportId === conversation.id,
                        onSelect: () => openManagerConversation(conversation.id),
                      }))}
                    </div>
                  </>
                ) : showPublisherList ? (
                  <>
                    <header className={styles.supportMessengerMessagesListHeader}>
                      <strong>Messages</strong>
                      <button type="button" className={styles.supportMessengerCloseDark} aria-label="Close support" onClick={closeSupportMessenger}>
                        <X size={18} strokeWidth={2.25} />
                      </button>
                    </header>
                    <div className={styles.supportMessengerMessagesList} aria-label="Your conversations">
                      {supportLoading && !orderedConversations.length ? (
                        <p className={styles.supportMessengerEmpty}>Loading messages…</p>
                      ) : null}
                      {!supportLoading && !orderedConversations.length ? (
                        <div className={styles.supportMessengerWelcome}>
                          <p>No messages yet</p>
                          <p>Send us a message and we typically reply in a few minutes.</p>
                        </div>
                      ) : null}
                      {orderedConversations.map((conversation) => renderPublisherThreadRow(conversation))}
                    </div>
                    <div className={styles.supportMessengerMessagesCtaWrap}>
                      <button type="button" className={styles.supportMessengerMessagesCta} onClick={openSupportCompose}>
                        <span>Send us a message</span>
                        <span className={styles.supportMessengerMessagesCtaIcon} aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                            <path d="M5 12h12.5M13.5 7l5.5 5-5.5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <header className={`${styles.supportMessengerMessagesHeader} ${isManagerSupport || showPublisherThread ? styles.supportMessengerThreadHeader : ''}`}>
                      <div className={styles.supportMessengerThreadHeading}>
                        {(isManagerSupport || showPublisherThread) ? (
                          <button type="button" className={styles.supportMessengerBack} onClick={backToManagerInbox} aria-label="Back to messages">
                            ‹
                          </button>
                        ) : null}
                        {isManagerSupport && selectedConversationMeta ? (
                          <span className={styles.supportMessengerThreadAvatar} aria-hidden="true">
                            <CircleUserRound size={16} strokeWidth={2} />
                          </span>
                        ) : null}
                        <div>
                          <strong>
                            {isManagerSupport
                              ? selectedPublisherName
                              : (supportComposerNew
                                ? 'New message'
                                : (selectedConversationMeta ? supportConversationTitle(selectedConversationMeta) : 'Messages'))}
                          </strong>
                          <span>
                            {isManagerSupport
                              ? (selectedPublisherEmail || 'Publisher conversation')
                              : (supportConversation?.manager?.fullName || 'Crack Bounty Support')}
                          </span>
                        </div>
                      </div>
                      <button type="button" className={styles.supportMessengerCloseDark} aria-label="Close support" onClick={closeSupportMessenger}>
                        <X size={18} strokeWidth={2.25} />
                      </button>
                    </header>

                    <div className={styles.supportMessengerThread} ref={supportPopupThreadRef}>
                      {supportLoading && !(supportConversation?.messages.length) && !supportComposerNew ? (
                        <p className={styles.supportMessengerEmpty}>Loading messages…</p>
                      ) : null}
                      {!supportLoading && !(supportConversation?.messages.length) ? (
                        <div className={styles.supportMessengerWelcome}>
                          <p>{isManagerSupport ? 'No messages in this thread yet' : 'Send us a message'}</p>
                          <p>
                            {isManagerSupport
                              ? 'Send the first reply to start helping this publisher.'
                              : 'We typically reply in a few minutes.'}
                          </p>
                        </div>
                      ) : null}
                      {supportConversation?.messages.map((message) => {
                        const isMine = userId
                          ? message.senderId === userId
                          : (userRole === 'MANAGER' ? message.sender.role === 'MANAGER' : message.sender.role === 'PUBLISHER')
                        return (
                          <div
                            key={message.id}
                            className={`${styles.supportMessengerBubble} ${isMine ? styles.supportMessengerBubbleMine : styles.supportMessengerBubbleTheirs}`}
                          >
                            <p>{message.body}</p>
                            <span>{formatSupportTime(message.createdAt, clock)}</span>
                          </div>
                        )
                      })}
                    </div>

                    <form
                      className={styles.supportMessengerComposer}
                      onSubmit={(event) => {
                        event.preventDefault()
                        void sendSupportMessage()
                      }}
                    >
                      <textarea
                        ref={supportComposerRef}
                        value={supportDraft}
                        onChange={(event) => setSupportDraft(event.target.value)}
                        placeholder={isManagerSupport ? 'Reply to publisher…' : 'Message…'}
                        rows={1}
                        disabled={isManagerSupport && !selectedSupportId && !supportConversation}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            void sendSupportMessage()
                          }
                        }}
                      />
                      <button
                        type="submit"
                        className={styles.supportMessengerSend}
                        aria-label="Send message"
                        disabled={supportSending || !supportDraft.trim() || (isManagerSupport && !selectedSupportId && !supportConversation)}
                      >
                        <SendHorizontal size={18} strokeWidth={2.4} />
                      </button>
                    </form>
                  </>
                )}
              </div>
            )}

            <nav className={styles.supportMessengerTabs} aria-label="Messenger spaces">
              <button
                type="button"
                className={`${styles.supportMessengerTab} ${supportMessengerTab === 'home' ? styles.supportMessengerTabActive : ''}`}
                onClick={() => setSupportMessengerTab('home')}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="5" stroke="currentColor" strokeWidth="1.85" />
                  <path d="M8.2 13.1c1.05 1.35 2.35 2.05 3.8 2.05s2.75-.7 3.8-2.05" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" />
                </svg>
                <span>Home</span>
              </button>
              <button
                type="button"
                className={`${styles.supportMessengerTab} ${supportMessengerTab === 'messages' ? styles.supportMessengerTabActive : ''}`}
                onClick={() => {
                  setSupportManagerPane('list')
                  setSupportComposerNew(false)
                  setSupportMessengerTab('messages')
                }}
              >
                {supportMessengerTab === 'messages' ? (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M5.1 5.2A2.1 2.1 0 0 1 7.2 3.1h9.6a2.1 2.1 0 0 1 2.1 2.1v7.2a2.1 2.1 0 0 1-2.1 2.1H10.3l-3.7 2.7c-.55.4-1.3-.05-1.3-.72V5.2Z" />
                  </svg>
                ) : (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M5 6.6A1.85 1.85 0 0 1 6.85 4.75h10.3A1.85 1.85 0 0 1 19 6.6v7.05a1.85 1.85 0 0 1-1.85 1.85H10.2L6.2 18.7c-.5.35-1.2-.02-1.2-.62V6.6Z" stroke="currentColor" strokeWidth="1.85" strokeLinejoin="round" />
                  </svg>
                )}
                <span>
                  Messages
                  {isManagerSupport && waitingConversations.length ? (
                    <b className={styles.supportMessengerTabBadge}>{waitingConversations.length}</b>
                  ) : null}
                </span>
              </button>
            </nav>
          </div>
        )
      })()}

      <button
        id="dashboard-support-chat"
        type="button"
        className={`${styles.chatButton} launch_help`}
        aria-label={supportMessengerOpen ? 'Close support' : 'Contact support'}
        aria-expanded={supportMessengerOpen}
        onClick={() => {
          if (supportMessengerOpen) closeSupportMessenger()
          else openSupportMessenger()
        }}
      >
        {supportMessengerOpen ? <X size={22} /> : <MessageCircle size={23} />}
      </button>

      {applyCampaignId && (() => {
        const applyCampaign = allCampaignOffers.find((campaign) => campaign.id === applyCampaignId)
        if (!applyCampaign) return null
        const applyIsIncentive = isIncentiveCampaign(applyCampaign)
        const applyTypes = applyCampaign.offerTypes?.length ? applyCampaign.offerTypes : (applyIsIncentive ? ['CPI'] : ['CPL', 'SOI'])
        return (
          <div
            className={styles.campaignDialogBackdrop}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setApplyCampaignId(null)
                setApplyTermsAccepted(false)
                setApplyTermsError(false)
              }
            }}
          >
            <section className={`${styles.campaignDialog} ${styles.applyDialog}`} role="dialog" aria-modal="true" aria-labelledby="apply-dialog-title">
              <header className={styles.campaignDialogHeader}>
                <h2 id="apply-dialog-title">
                  <i className="fa fa-tags" aria-hidden="true" /> <span>#{applyCampaign.id}</span> {applyCampaign.name}
                </h2>
                <button
                  type="button"
                  className={styles.campaignDialogClose}
                  aria-label="Close dialog"
                  onClick={() => {
                    setApplyCampaignId(null)
                    setApplyTermsAccepted(false)
                    setApplyTermsError(false)
                  }}
                >
                  <X size={18} />
                </button>
              </header>
              <div className={styles.campaignDialogBody}>
                <div className={styles.applyDialogLayout}>
                  <Image
                    className={styles.applyDialogPreview}
                    src={toCampaignImageSource(applyCampaign.id, applyCampaign.imageSource ?? `/affmine/campaigns/${applyCampaign.id}.png`)}
                    alt=""
                    width={280}
                    height={175}
                    unoptimized={Boolean(applyCampaign.imageSource)}
                  />
                  <dl className={styles.applyDialogMeta}>
                    <div><dt>Description</dt><dd>{applyCampaign.description || `Promote ${applyCampaign.name}`}</dd></div>
                    <div><dt>Vertical</dt><dd>{applyCampaign.category ?? (applyIsIncentive ? 'App Install' : 'E-mail Submit')}</dd></div>
                    <div><dt>Platform</dt><dd>{formatCampaignDevices(getCampaignDevices(applyCampaign))}</dd></div>
                    <div><dt>Allow Incentive</dt><dd>{applyIsIncentive ? <span className={styles.applyYes}>Yes — tools only</span> : <span className={styles.applyNo}>No</span>}</dd></div>
                    <div><dt>Direct link</dt><dd>{applyIsIncentive ? <span className={styles.applyNo}>Not available</span> : <span className={styles.applyYes}>After approval</span>}</dd></div>
                    <div><dt>Country</dt><dd>{applyCampaign.country}</dd></div>
                    <div><dt>Payout</dt><dd>${applyCampaign.payout.toFixed(2)} {applyTypes.join(' ')}</dd></div>
                    <div><dt>Converts on</dt><dd>{applyCampaign.category ?? (applyIsIncentive ? 'App Install' : 'E-mail Submit')}</dd></div>
                  </dl>
                </div>
                <label className={`${styles.applyTerms} ${applyTermsError ? styles.applyTermsError : ''}`}>
                  <input
                    type="checkbox"
                    checked={applyTermsAccepted}
                    onChange={(event) => {
                      setApplyTermsAccepted(event.target.checked)
                      if (event.target.checked) setApplyTermsError(false)
                    }}
                  />
                  <span>I accept the Terms and Conditions and agree to the campaign restrictions.</span>
                </label>
                <button
                  type="button"
                  className={styles.pagePrimaryButton}
                  disabled={applySubmitting}
                  onClick={async () => {
                    if (!applyTermsAccepted) {
                      setApplyTermsError(true)
                      return
                    }
                    setApplySubmitting(true)
                    try {
                      const response = await fetch('/api/offer-applications', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          campaignId: applyCampaign.id,
                          campaignName: applyCampaign.name,
                          campaignPayout: applyCampaign.payout,
                          campaignCountry: applyCampaign.country,
                          campaignCategory: applyCampaign.category ?? 'E-mail Submit',
                          campaignImage: applyCampaign.imageSource ?? `/affmine/campaigns/${applyCampaign.id}.png`,
                        }),
                      })
                      const data = await response.json() as { application?: OfferApplicationRecord; error?: string }
                      if (!response.ok || !data.application) {
                        throw new Error(data.error || 'Unable to submit application')
                      }
                      setOfferApplications((current) => {
                        const without = current.filter((item) => item.id !== data.application!.id && !(item.campaignId === data.application!.campaignId && item.publisherId === data.application!.publisherId))
                        return [data.application!, ...without]
                      })
                      setApplyCampaignId(null)
                      setApplyTermsAccepted(false)
                      setApplyTermsError(false)
                      setPageNotice(
                        applyIsIncentive
                          ? `Application submitted for #${applyCampaign.id}. After approval, activate it for Content Locker / OfferWall — no direct offer link.`
                          : `Application submitted for #${applyCampaign.id}. ${PENDING_OFFER_HINT}.`,
                      )
                    } catch (submitError) {
                      setPageNotice(submitError instanceof Error ? submitError.message : 'Unable to submit application')
                    } finally {
                      setApplySubmitting(false)
                    }
                  }}
                >
                  {applySubmitting ? 'Submitting…' : 'Apply for campaign'}
                </button>
              </div>
            </section>
          </div>
        )
      })()}
      {conversionToReverse && (
        <div
          className={styles.conversionConfirmBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConversionToReverse(null)
          }}
        >
          <section
            ref={conversionReversalDialogRef}
            className={styles.conversionConfirmDialog}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="conversion-reversal-title"
            aria-describedby="conversion-reversal-description"
          >
            <h2 id="conversion-reversal-title">Reverse conversion?</h2>
            <p id="conversion-reversal-description">
              Remove <strong>{formatCrackBountyMoney(conversionToReverse.payout)}</strong> from payable earnings?
              {' '}Paid invoices cannot be reversed.
            </p>
            <div className={styles.conversionConfirmActions}>
              <button
                ref={conversionReversalCancelRef}
                type="button"
                className={styles.pageSecondaryButton}
                onClick={() => setConversionToReverse(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.conversionConfirmSubmit}
                onClick={() => {
                  void reverseConversion(conversionToReverse.id, conversionToReverse.payout)
                  setConversionToReverse(null)
                }}
              >
                Reverse
              </button>
            </div>
          </section>
        </div>
      )}
      {publisherSmartlinkResetRequest && (
        <div
          className={styles.campaignDeleteConfirmBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPublisherSmartlinkResetRequest(null)
          }}
        >
          <section
            ref={publisherSmartlinkResetDialogRef}
            className={`${styles.campaignDeleteConfirmDialog} ${styles.publisherSmartlinkConfirmDialog}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="publisher-smartlink-reset-title"
            aria-describedby="publisher-smartlink-reset-description"
          >
            <div className={styles.publisherSmartlinkConfirmIcon} aria-hidden="true">
              <RotateCcw size={18} />
            </div>
            <h2 id="publisher-smartlink-reset-title">Reset click data?</h2>
            <p id="publisher-smartlink-reset-description">
              {publisherSmartlinkResetRequest.scope === 'bulk' ? (
                `Reset all-time click data for ${publisherSmartlinkResetRequest.links.length} selected Smartlink${publisherSmartlinkResetRequest.links.length === 1 ? '' : 's'}? Geo reports and conversions will not be changed.`
              ) : (
                <>Reset all-time click data for <strong>“{publisherSmartlinkResetRequest.links[0]?.name ?? 'Smartlink'}”</strong>? Geo report and conversions will not be changed.</>
              )}
            </p>
            <div className={styles.campaignDeleteConfirmActions}>
              <button
                ref={publisherSmartlinkResetCancelRef}
                type="button"
                className={styles.pageSecondaryButton}
                onClick={() => setPublisherSmartlinkResetRequest(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.publisherSmartlinkConfirmSubmit}
                onClick={confirmPublisherSmartlinkReset}
              >
                Reset click data
              </button>
            </div>
          </section>
        </div>
      )}
      {publisherSmartlinkRemoveRequest && (
        <div
          className={styles.campaignDeleteConfirmBackdrop}
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget
              && !deletingPublisherSmartlinkRef.current
              && !bulkRemovingPublisherSmartlinksRef.current
            ) {
              setPublisherSmartlinkRemoveRequest(null)
            }
          }}
        >
          <section
            ref={publisherSmartlinkRemoveDialogRef}
            className={`${styles.campaignDeleteConfirmDialog} ${styles.publisherSmartlinkConfirmDialog}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="publisher-smartlink-remove-title"
            aria-describedby="publisher-smartlink-remove-description"
          >
            <div className={styles.publisherSmartlinkConfirmIcon} aria-hidden="true">
              <Trash2 size={20} />
            </div>
            <h2 id="publisher-smartlink-remove-title">
              {publisherSmartlinkRemoveRequest.scope === 'bulk'
                ? `Remove ${publisherSmartlinkRemoveRequest.links.length} selected Smartlink${publisherSmartlinkRemoveRequest.links.length === 1 ? '' : 's'}?`
                : <>Remove “{publisherSmartlinkRemoveRequest.links[0]?.name ?? 'Smartlink'}”?</>}
            </h2>
            <p id="publisher-smartlink-remove-description">This cannot be undone.</p>
            {publisherSmartlinkError && (
              <p className={styles.campaignDeleteConfirmError} role="alert">{publisherSmartlinkError}</p>
            )}
            <div className={styles.campaignDeleteConfirmActions}>
              <button
                ref={publisherSmartlinkRemoveCancelRef}
                type="button"
                className={styles.pageSecondaryButton}
                disabled={bulkRemovingPublisherSmartlinks || Boolean(deletingPublisherSmartlinkId)}
                onClick={() => setPublisherSmartlinkRemoveRequest(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.publisherSmartlinkConfirmSubmit}
                aria-disabled={bulkRemovingPublisherSmartlinks || Boolean(deletingPublisherSmartlinkId)}
                aria-busy={bulkRemovingPublisherSmartlinks || Boolean(deletingPublisherSmartlinkId)}
                onClick={() => { void confirmRemovePublisherSmartlink() }}
              >
                {bulkRemovingPublisherSmartlinks || Boolean(deletingPublisherSmartlinkId)
                  ? 'Removing…'
                  : 'Remove'}
              </button>
            </div>
          </section>
        </div>
      )}
      {showCampaignDeleteConfirm && (
        <div
          className={styles.campaignDeleteConfirmBackdrop}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingCampaignOffersRef.current) {
              setShowCampaignDeleteConfirm(false)
            }
          }}
        >
          <section
            ref={campaignDeleteConfirmDialogRef}
            className={styles.campaignDeleteConfirmDialog}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="campaign-delete-confirm-title"
            aria-describedby="campaign-delete-confirm-description"
          >
            <div className={styles.campaignDeleteConfirmIcon} aria-hidden="true">
              <Trash2 size={20} />
            </div>
            <h2 id="campaign-delete-confirm-title">
              Delete {selectedCampaignOfferIds.length} selected offer{selectedCampaignOfferIds.length === 1 ? '' : 's'}?
            </h2>
            <p id="campaign-delete-confirm-description">
              This will permanently remove the selected offers from your catalog. This action cannot be undone.
            </p>
            {campaignDeleteError && (
              <p className={styles.campaignDeleteConfirmError} role="alert">{campaignDeleteError}</p>
            )}
            <div className={styles.campaignDeleteConfirmActions}>
              <button
                ref={campaignDeleteConfirmCancelRef}
                type="button"
                className={styles.pageSecondaryButton}
                disabled={deletingCampaignOffers}
                onClick={() => setShowCampaignDeleteConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.campaignDeleteConfirmSubmit}
                aria-disabled={deletingCampaignOffers}
                aria-busy={deletingCampaignOffers}
                onClick={() => { void deleteSelectedCampaignOffers() }}
              >
                {deletingCampaignOffers
                  ? 'Deleting offers…'
                  : `Delete ${selectedCampaignOfferIds.length} offer${selectedCampaignOfferIds.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
