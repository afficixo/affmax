import { notFound } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import {
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  CircleDollarSign,
  MousePointer2,
  ShoppingCart,
} from 'lucide-react'
import * as CountryFlags from 'country-flag-icons/react/1x1'
import { prisma } from '@/lib/db/prisma'
import { offerGeoCountryCode } from '@/lib/offer-geo'
import { PUBLISHER_SMARTLINK_KIND } from '@/lib/smartlink'
import { ensurePublisherSmartlinkSubId } from '@/lib/smartlink-subid'
import {
  addServerDays,
  getServerDateKey,
  getServerHour,
  serverDateStartFromKey,
  SERVER_TIME_ZONE,
  startOfServerDay,
  startOfServerMonth,
} from '@/lib/server-time'
import dashboardStyles from '@/components/dashboard/Dashboard.module.css'
import ServerTime from '@/components/dashboard/ServerTime'
import { allTimeReportPreset, reportRangePresets } from '@/lib/report-date-presets'
import SmartlinkReportDateFilter from './SmartlinkReportDateFilter'
import SmartlinkCopyButton from './SmartlinkCopyButton'
import styles from './SmartlinkReport.module.css'

type SmartlinkReportViewProps = {
  id: string
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
  reportType?: 'geo' | 'click'
}

function firstSearchParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function parseReportDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date
}

export default async function SmartlinkReportView({ id, searchParams, reportType = 'geo' }: SmartlinkReportViewProps) {
  const isClickReport = reportType === 'click'
  const query = await searchParams
  const now = new Date()
  const today = getServerDateKey(now)
  const requestedFrom = firstSearchParam(query.from)
  const requestedTo = firstSearchParam(query.to)
  const parsedFrom = parseReportDate(requestedFrom)
  const parsedTo = parseReportDate(requestedTo)
  const hasValidRange = Boolean(parsedFrom && parsedTo && parsedFrom <= parsedTo)
  const requestedPreset = firstSearchParam(query.preset)
  const isAllTime = reportType === 'click'
    || firstSearchParam(query.allTime) === '1'
    || requestedPreset === allTimeReportPreset.label
  const startDate = hasValidRange ? requestedFrom! : today
  const endDate = hasValidRange ? requestedTo! : today
  const presetLabels = new Set([
    allTimeReportPreset.label,
    ...reportRangePresets.map((preset) => preset.label),
    'Custom Range',
  ])
  const presetLabel = isAllTime
    ? allTimeReportPreset.label
    : hasValidRange
      ? requestedPreset && presetLabels.has(requestedPreset) ? requestedPreset : 'Custom Range'
      : 'Today'
  const reportDateFilter = (() => {
    if (isAllTime) return null
    return {
      gte: serverDateStartFromKey(startDate),
      lt: serverDateStartFromKey(addServerDays(endDate, 1)),
    }
  })()
  const searchTerm = (firstSearchParam(query.q) || '').trim().toLowerCase()

  const smartlink = await prisma.incentiveTool.findFirst({
    where: { id, kind: PUBLISHER_SMARTLINK_KIND, isPublished: true },
    select: { name: true, ownerId: true, publisherSubId: true, fields: true },
  })
  if (!smartlink) notFound()

  const smartlinkFields = smartlink.fields && typeof smartlink.fields === 'object' && !Array.isArray(smartlink.fields)
    ? smartlink.fields as Record<string, unknown>
    : {}
  const resetValue = typeof smartlinkFields.clickReportResetAt === 'string'
    ? smartlinkFields.clickReportResetAt
    : ''
  const resetDate = resetValue ? new Date(resetValue) : null
  const clickResetDate = isClickReport && resetDate && !Number.isNaN(resetDate.getTime())
    ? resetDate
    : null
  const clickResetFilter = clickResetDate ? { createdAt: { gte: clickResetDate } } : {}

  const publisherSubId = await ensurePublisherSmartlinkSubId(id, smartlink.publisherSubId)
  const todayStart = startOfServerDay(now)
  const todayClickStart = clickResetDate && clickResetDate > todayStart
    ? clickResetDate
    : todayStart
  const monthStart = startOfServerMonth(now)
  const todayLeadsPromise = publisherSubId
    ? prisma.conversionLead.findMany({
        where: {
          userId: smartlink.ownerId,
          sub3: publisherSubId,
          OR: [{ status: { not: 'Reversed' } }, { status: null }],
          createdAt: { gte: todayStart },
        },
        select: { createdAt: true, payout: true },
      })
    : Promise.resolve([])
  const monthRevenuePromise = publisherSubId
    ? prisma.conversionLead.aggregate({
        where: {
          userId: smartlink.ownerId,
          sub3: publisherSubId,
          OR: [{ status: { not: 'Reversed' } }, { status: null }],
          createdAt: { gte: monthStart },
        },
        _sum: { payout: true },
      })
    : Promise.resolve(null)
  const availableEarningsPromise = publisherSubId
    ? prisma.conversionLead.aggregate({
        where: {
          userId: smartlink.ownerId,
          sub3: publisherSubId,
          publisherInvoiceId: null,
          payout: { not: null },
          OR: [{ status: { not: 'Reversed' } }, { status: null }],
        },
        _sum: { payout: true },
      })
    : Promise.resolve(null)
  const latestPendingInvoicePromise = publisherSubId
    ? prisma.publisherPaymentInvoice.findFirst({
        where: { publisherId: smartlink.ownerId, status: 'PENDING' },
        select: { id: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      })
    : Promise.resolve(null)
  const [
    clickGroups,
    leads,
    todayClicks,
    todayLeads,
    monthRevenueResult,
    availableEarningsResult,
    latestPendingInvoice,
  ] = await Promise.all([
    prisma.offerClick.groupBy({
      by: ['countryCode'],
      where: {
        smartlinkId: id,
        isUnique: true,
        ...(reportDateFilter ? { createdAt: reportDateFilter } : {}),
        ...clickResetFilter,
      },
      _count: { _all: true },
    }),
    publisherSubId
      ? prisma.conversionLead.findMany({
          where: {
            userId: smartlink.ownerId,
            sub3: publisherSubId,
            OR: [{ status: { not: 'Reversed' } }, { status: null }],
            ...(reportDateFilter ? { createdAt: reportDateFilter } : {}),
          },
          select: { offerId: true, payout: true },
        })
      : Promise.resolve([]),
    prisma.offerClick.findMany({
      where: {
        smartlinkId: id,
        isUnique: true,
        createdAt: { gte: todayClickStart },
      },
      select: { createdAt: true, countryCode: true },
    }),
    todayLeadsPromise,
    monthRevenuePromise,
    availableEarningsPromise,
    latestPendingInvoicePromise,
  ])
  const pendingEarningsResult = latestPendingInvoice && publisherSubId
    ? await prisma.conversionLead.aggregate({
        where: {
          userId: smartlink.ownerId,
          sub3: publisherSubId,
          publisherInvoiceId: latestPendingInvoice.id,
          payout: { not: null },
          OR: [{ status: { not: 'Reversed' } }, { status: null }],
        },
        _sum: { payout: true },
      })
    : null
  const hourlyPerformance = Array.from({ length: 24 }, () => ({
    clicks: 0,
    conversions: 0,
    revenue: 0,
  }))
  for (const click of todayClicks) {
    hourlyPerformance[getServerHour(click.createdAt)].clicks += 1
  }
  for (const lead of todayLeads) {
    const hour = getServerHour(lead.createdAt)
    hourlyPerformance[hour].conversions += 1
    hourlyPerformance[hour].revenue += Number(lead.payout ?? 0)
  }
  const todayRevenue = todayLeads.reduce((total, lead) => total + Number(lead.payout ?? 0), 0)
  const todayConversions = todayLeads.length
  const todayClickCount = todayClicks.length
  const todayEpc = todayClickCount > 0 ? todayRevenue / todayClickCount : 0
  const todayConversionRate = todayClickCount > 0
    ? (todayConversions / todayClickCount) * 100
    : (todayConversions > 0 ? 100 : 0)
  const monthRevenue = Number(monthRevenueResult?._sum.payout ?? 0)
  const availableEarnings = Number(availableEarningsResult?._sum.payout ?? 0)
  const pendingEarnings = Number(pendingEarningsResult?._sum.payout ?? 0)
  const maxHourly = Math.max(
    1,
    ...hourlyPerformance.map((hour) => hour.clicks),
    ...hourlyPerformance.map((hour) => hour.conversions),
    ...hourlyPerformance.map((hour) => hour.revenue),
  )
  const totalClickSparklinePoints = hourlyPerformance
    .map((hour, index) => `${4 + index * 8},${44 - (hour.clicks / maxHourly) * 36}`)
    .join(' ')
  const scaleHourly = (value: number) => 210 - (value / maxHourly) * 200
  const chartPoints = (key: 'clicks' | 'conversions' | 'revenue') => hourlyPerformance
    .map((hour, index) => `${36 + index * 19.2},${scaleHourly(hour[key])}`)
    .join(' ')
  const offerIds = [...new Set(leads.map((lead) => lead.offerId).filter((offerId): offerId is string => Boolean(offerId)))]
  const offers = offerIds.length
    ? await prisma.campaignOffer.findMany({
        where: { id: { in: offerIds } },
        select: { id: true, country: true, countries: true },
      })
    : []
  const offersById = new Map(offers.map((offer) => [offer.id, offer]))
  const countryNames = new Intl.DisplayNames(['en'], { type: 'region' })

  type CountryBucket = {
    code: string
    label: string
    revenue: number
    clicks: number
    leads: number
  }
  const buckets = new Map<string, CountryBucket>()
  const ensureBucket = (value: string | null | undefined) => {
    const candidate = String(value || '').trim().toUpperCase()
    const code = /^[A-Z]{2}$/.test(candidate) && candidate !== 'XX' ? candidate : 'XX'
    const existing = buckets.get(code)
    if (existing) return existing
    const bucket = {
      code,
      label: code === 'XX' ? 'Unknown' : countryNames.of(code) || code,
      revenue: 0,
      clicks: 0,
      leads: 0,
    }
    buckets.set(code, bucket)
    return bucket
  }

  const todayGeoClickBuckets = new Map<string, { code: string; label: string; clicks: number; hourlyClicks: number[] }>()
  if (isClickReport) {
    for (const click of todayClicks) {
      const hour = getServerHour(click.createdAt)
      const country = ensureBucket(click.countryCode)
      const existing = todayGeoClickBuckets.get(country.code)
      if (existing) {
        existing.clicks += 1
        existing.hourlyClicks[hour] += 1
      } else {
        const hourlyClicks = Array.from({ length: 24 }, () => 0)
        hourlyClicks[hour] = 1
        todayGeoClickBuckets.set(country.code, {
          code: country.code,
          label: country.label,
          clicks: 1,
          hourlyClicks,
        })
      }
    }
  }
  const todayGeoClickRows = [...todayGeoClickBuckets.values()]
    .sort((left, right) => right.clicks - left.clicks || left.label.localeCompare(right.label))
  const geoActivityColors = ['#3d464d', '#2aa9db', '#8b5cf6']
  const geoActivityColor = (code: string, index: number) => (
    code === 'US' ? '#5ad96d' : geoActivityColors[index % geoActivityColors.length]
  )

  for (const group of clickGroups) {
    ensureBucket(group.countryCode).clicks += group._count._all
  }

  for (const lead of leads) {
    const offer = offersById.get(lead.offerId || '')
    const country = offer ? offerGeoCountryCode(offer) || 'XX' : 'XX'
    const bucket = ensureBucket(country)
    bucket.leads += 1
    bucket.revenue += Number(lead.payout ?? 0)
  }

  const rows = [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      epc: bucket.clicks > 0 ? bucket.revenue / bucket.clicks : 0,
      cr: bucket.clicks > 0 ? (bucket.leads / bucket.clicks) * 100 : (bucket.leads > 0 ? 100 : 0),
    }))
    .sort((left, right) => isClickReport
      ? right.clicks - left.clicks || left.label.localeCompare(right.label)
      : right.revenue - left.revenue || right.leads - left.leads || left.label.localeCompare(right.label))
  const totals = rows.reduce(
    (total, row) => ({
      revenue: total.revenue + row.revenue,
      clicks: total.clicks + row.clicks,
      leads: total.leads + row.leads,
    }),
    { revenue: 0, clicks: 0, leads: 0 },
  )
  const totalEpc = totals.clicks > 0 ? totals.revenue / totals.clicks : 0
  const totalCr = totals.clicks > 0 ? (totals.leads / totals.clicks) * 100 : (totals.leads > 0 ? 100 : 0)
  const visibleRows = searchTerm
    ? rows.filter((row) => `${row.label} ${row.code}`.toLowerCase().includes(searchTerm))
    : rows
  const formatMoney = (value: number) => `$${value.toFixed(2)}`
  const formatStatMoney = (value: number) => `$${value.toFixed(value >= 100 || Number.isInteger(value) ? 0 : 2)}`
  const formatCr = (value: number) => {
    const rounded = Math.round(value * 100) / 100
    return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(2)}%`
  }

  return (
    <main className={styles.publicReportMain}>
      <header className={`${dashboardStyles.topbar} ${styles.reportTopbar}`}>
        <Link href="/dashboard" className={dashboardStyles.brand} aria-label="Crack Bounty dashboard">
          <Image
            src="/logo.png"
            alt="Crack Bounty"
            width={2172}
            height={724}
            preload
          />
        </Link>
        <div className={styles.reportHeaderControls}>
          <ServerTime />
        </div>
      </header>
      <div className={styles.reportPostHeaderActions}>
        {isClickReport ? (
          <h2><BarChart3 aria-hidden="true" /> Click Reports</h2>
        ) : (
          <div className={styles.reportEarningsPanel} aria-label="Smartlink earnings">
            <div
              className={styles.reportEarningsCard}
              role="group"
              aria-label={`Earnings since last invoice, this week: $${availableEarnings.toFixed(2)}`}
            >
              <strong>${availableEarnings.toFixed(2)}</strong>
              <small>This week</small>
            </div>
            <div
              className={`${styles.reportEarningsCard} ${styles.reportPendingEarningsCard}`}
              role="group"
              aria-label={`Latest pending invoice, last week: $${pendingEarnings.toFixed(2)}`}
            >
              <strong>${pendingEarnings.toFixed(2)}</strong>
              <small>Last week</small>
            </div>
          </div>
        )}
        <SmartlinkCopyButton smartlinkId={id} smartlinkName={smartlink.name} />
      </div>
      <div className={`${dashboardStyles.dashboardGrid} ${styles.reportAnalytics} ${isClickReport ? styles.clickReportAnalytics : ''}`}>
        <section className={`${dashboardStyles.panel} ${dashboardStyles.performancePanel}`}>
          <h2><span className={dashboardStyles.titleIcon}>ϟ</span> {isClickReport ? 'TODAY CLICK ACTIVITY' : 'TODAY PERFORMANCE'}</h2>
          <div className={dashboardStyles.chartWrap}>
            <div className={dashboardStyles.yLabels}>
              {['1.0', '0.9', '0.8', '0.7', '0.6', '0.5', '0.4', '0.3', '0.2', '0.1', '0'].map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className={dashboardStyles.chart}>
              <div className={dashboardStyles.chartGrid} />
              <svg
                viewBox="0 0 480 224"
                preserveAspectRatio="none"
                role="img"
                aria-label={isClickReport
                  ? `Today's hourly unique clicks by GEO for this Smartlink. Hours are ${SERVER_TIME_ZONE}.`
                  : `Today's hourly clicks, conversions, and revenue trends for this Smartlink on one shared scale. Hours are ${SERVER_TIME_ZONE}.`}
              >
                {!isClickReport ? <polyline points={chartPoints('revenue')} fill="none" stroke="var(--dashboard-chart-revenue)" strokeWidth="3" vectorEffect="non-scaling-stroke" /> : null}
                {!isClickReport ? <polyline points={chartPoints('clicks')} fill="none" stroke="var(--dashboard-chart-clicks)" strokeWidth="2" vectorEffect="non-scaling-stroke" /> : null}
                {isClickReport ? todayGeoClickRows.map((row, geoIndex) => (
                  <polyline
                    key={`geo-${row.code}`}
                    points={row.hourlyClicks.map((clicks, hour) => `${36 + hour * 19.2},${scaleHourly(clicks)}`).join(' ')}
                    fill="none"
                    stroke={geoActivityColor(row.code, geoIndex)}
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  >
                    <title>{`${row.label} hourly unique clicks`}</title>
                  </polyline>
                )) : null}
                {!isClickReport ? <polyline points={chartPoints('conversions')} fill="none" stroke="var(--dashboard-chart-conversions)" strokeWidth="2" vectorEffect="non-scaling-stroke" /> : null}
                {!isClickReport ? hourlyPerformance.map((hour, index) => (
                  <circle key={`revenue-${index}`} cx={36 + index * 19.2} cy={scaleHourly(hour.revenue)} r="3" fill="var(--dashboard-chart-revenue)">
                    <title>{`${index}:00 ${SERVER_TIME_ZONE} — Revenue: ${formatStatMoney(hour.revenue)}`}</title>
                  </circle>
                )) : null}
                {!isClickReport ? hourlyPerformance.map((hour, index) => (
                  <circle key={`clicks-${index}`} cx={36 + index * 19.2} cy={scaleHourly(hour.clicks)} r="2.5" fill="var(--dashboard-chart-clicks)">
                    <title>{`${index}:00 ${SERVER_TIME_ZONE} — Clicks: ${hour.clicks}`}</title>
                  </circle>
                )) : null}
                {isClickReport ? todayGeoClickRows.flatMap((row, geoIndex) => row.hourlyClicks.map((clicks, hour) => (
                  <circle
                    key={`geo-${row.code}-${hour}`}
                    cx={36 + hour * 19.2}
                    cy={scaleHourly(clicks)}
                    r="2.5"
                    fill={geoActivityColor(row.code, geoIndex)}
                  >
                    <title>{`${hour}:00 ${SERVER_TIME_ZONE} — ${row.label}: ${clicks} clicks`}</title>
                  </circle>
                ))) : null}
                {!isClickReport ? hourlyPerformance.map((hour, index) => (
                  <circle key={`conversions-${index}`} cx={36 + index * 19.2} cy={scaleHourly(hour.conversions)} r="2.5" fill="var(--dashboard-chart-conversions)">
                    <title>{`${index}:00 ${SERVER_TIME_ZONE} — Conversions: ${hour.conversions}`}</title>
                  </circle>
                )) : null}
              </svg>
              <div className={dashboardStyles.xLabels}>
                {Array.from({ length: 24 }, (_, hour) => <span key={hour}>{hour}</span>)}
              </div>
            </div>
          </div>
          <div className={dashboardStyles.legend}>
            {!isClickReport ? <span><i className={dashboardStyles.legendClicks} />Clicks</span> : null}
            {!isClickReport ? <span><i className={dashboardStyles.legendConversions} />Conversions</span> : null}
            {!isClickReport ? <span><i className={dashboardStyles.legendRevenue} />Revenue</span> : null}
          </div>
        </section>
        <section
          className={`${dashboardStyles.panel} ${dashboardStyles.statsPanel}`}
          aria-label={isClickReport ? "Today's total and GEO click activity" : "Today's Smartlink statistics"}
        >
          {isClickReport ? (
            <>
              <div className={styles.todayTotalClicks}>
                <div>
                  <span>Total clicks today</span>
                  <strong>{todayClickCount}</strong>
                </div>
                {todayClickCount > 0 && (
                  <svg
                    viewBox="0 0 192 48"
                    role="img"
                    aria-label={`Today's total hourly clicks in ${SERVER_TIME_ZONE}`}
                  >
                    <title>Today's total hourly clicks</title>
                    <polyline
                      points={totalClickSparklinePoints}
                      fill="none"
                      stroke="#3d464d"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                    />
                    {hourlyPerformance.map((hour, index) => hour.clicks > 0 ? (
                      <circle
                        key={`total-click-hour-${index}`}
                        cx={4 + index * 8}
                        cy={44 - (hour.clicks / maxHourly) * 36}
                        r="2"
                        fill="#3d464d"
                      >
                        <title>{`${index}:00 ${SERVER_TIME_ZONE} — ${hour.clicks} total clicks`}</title>
                      </circle>
                    ) : null)}
                  </svg>
                )}
              </div>
              <div className={styles.todayGeoList} aria-label="Unique clicks by country" role="list">
                {todayGeoClickRows.length ? todayGeoClickRows.map((row, index) => {
                  const Flag = row.code === 'XX'
                    ? null
                    : CountryFlags[row.code as keyof typeof CountryFlags]
                  return (
                    <div className={styles.todayGeoRow} key={row.code} role="listitem">
                      <span>
                        <i className={styles.todayGeoColor} style={{ backgroundColor: geoActivityColor(row.code, index) }} aria-hidden="true" />
                        {Flag ? <Flag className={styles.countryFlag} aria-label={row.label} title={row.label} /> : null}
                        {row.label}
                      </span>
                      <strong>{row.clicks}</strong>
                    </div>
                  )
                }) : <p className={styles.todayGeoEmpty}>No clicks yet today</p>}
              </div>
            </>
          ) : (
            <>
              <div><p><CircleDollarSign size={15} aria-hidden="true" />Revenue</p><strong>{formatStatMoney(todayRevenue)}</strong></div>
              <div><p><ShoppingCart size={15} aria-hidden="true" />Conversions</p><strong>{todayConversions}</strong></div>
              <div><p><MousePointer2 size={15} aria-hidden="true" />Clicks</p><strong>{todayClickCount}</strong></div>
              <div><p><BriefcaseBusiness size={15} aria-hidden="true" />Avg. EPC</p><strong>{formatStatMoney(todayEpc)}</strong></div>
              <div>
                <p><BarChart3 size={15} aria-hidden="true" />Conv. Rate</p>
                <strong className={dashboardStyles.successValue}>
                  {todayConversionRate.toFixed(todayConversionRate % 1 ? 2 : 0)}<small>%</small>
                </strong>
              </div>
              <div><p><CalendarDays size={15} aria-hidden="true" />This Month</p><strong>${monthRevenue.toFixed(2)}</strong></div>
            </>
          )}
        </section>
      </div>
      <section className={`${dashboardStyles.panel} ${dashboardStyles.dataPage} ${dashboardStyles.reportPanel}`}>
        <div className={`${dashboardStyles.reportHeading} ${styles.geoReportHeading}`}>
          {!isClickReport ? <h2><BarChart3 aria-hidden="true" /> Geo Reports</h2> : null}
          <div className={styles.geoReportFilters}>
            {!isClickReport ? (
              <SmartlinkReportDateFilter
                startDate={startDate}
                endDate={endDate}
                presetLabel={presetLabel}
              />
            ) : null}
            <form method="get" className={dashboardStyles.reportTools}>
              {isAllTime ? (
                <input type="hidden" name="allTime" value="1" />
              ) : (
                <>
                  <input type="hidden" name="from" value={startDate} />
                  <input type="hidden" name="to" value={endDate} />
                  <input type="hidden" name="preset" value={presetLabel} />
                </>
              )}
              <input
                id="table_search"
                type="text"
                className="table_search"
                aria-label="Search"
                placeholder="Search"
                name="q"
                defaultValue={firstSearchParam(query.q) || ''}
              />
            </form>
          </div>
        </div>
        <div className={dashboardStyles.reportBody}>
          {isClickReport ? <p className={styles.allTimeClickNote}>All-time click activity</p> : null}
          <div className={dashboardStyles.reportTableWrap}>
            <table className={`${dashboardStyles.dataTable} ${dashboardStyles.displayTable}`}>
              <thead>
                <tr>
                  <th scope="col">Country</th>
                  {isClickReport ? null : <><th scope="col">Revenue</th><th scope="col">Clicks</th><th scope="col">Leads</th><th scope="col">EPC</th><th scope="col">CR</th></>}
                  {isClickReport ? <th scope="col">Clicks</th> : null}
                </tr>
              </thead>
              <tbody>
                {visibleRows.length ? visibleRows.map((row, index) => {
                  const Flag = row.code === 'XX'
                    ? null
                    : CountryFlags[row.code as keyof typeof CountryFlags]
                  return (
                    <tr className={index % 2 === 0 ? dashboardStyles.rowOdd : dashboardStyles.rowEven} key={row.code}>
                      <td className={dashboardStyles.reportCampaignCell}>
                        {Flag ? <Flag className={styles.countryFlag} aria-label={row.label} title={row.label} /> : null}
                        {row.label}
                      </td>
                      {isClickReport ? <td>{row.clicks}</td> : (
                        <>
                          <td>{formatMoney(row.revenue)}</td>
                          <td>{row.clicks}</td>
                          <td>{row.leads}</td>
                          <td>{formatMoney(row.epc)}</td>
                          <td>{formatCr(row.cr)}</td>
                        </>
                      )}
                    </tr>
                  )
                }) : (
                  <tr className={dashboardStyles.dataEmpty}>
                    <td className={dashboardStyles.dataTablesEmpty} colSpan={isClickReport ? 2 : 6}>No data available</td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className={dashboardStyles.dataTotal}>
                  <th scope="row">Total</th>
                  {isClickReport ? <th>{totals.clicks}</th> : (
                    <>
                      <th>{formatMoney(totals.revenue)}</th>
                      <th>{totals.clicks}</th>
                      <th>{totals.leads}</th>
                      <th>{formatMoney(totalEpc)}</th>
                      <th>{formatCr(totalCr)}</th>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
            <div className={dashboardStyles.reportPagination}>
              <div className={dashboardStyles.reportPaginationInfo}>
                Showing {visibleRows.length ? 1 : 0} to {visibleRows.length} of {visibleRows.length} entries
              </div>
              <div className={dashboardStyles.reportPaginationControls}>
                <button type="button" disabled>Previous</button>
                <button type="button" className={dashboardStyles.campaignPageActive}>1</button>
                <button type="button" disabled>Next</button>
              </div>
            </div>
          </div>
        </div>
      </section>
      <p className={styles.publicReportNote}>Report for {smartlink.name} · Clicks are unique</p>
    </main>
  )
}
