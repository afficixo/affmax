'use client'

import { useCallback, useEffect, useState } from 'react'
import styles from './Dashboard.module.css'

type SmartlinkClickLog = {
  id: string
  smartlinkName: string
  sub1: string | null
  sub2: string | null
  sub3: string | null
  countryCode: string | null
  device: string
  browser: string
  operatingSystem: string
  referrer: string | null
  createdAt: string
}

type SmartlinkClickLogsResponse = {
  clicks: SmartlinkClickLog[]
  nextCursor: string | null
  error?: string
}

function formatLocation(countryCode: string | null) {
  const code = countryCode?.toUpperCase()
  if (!code || code === 'XX') return 'Unknown'
  if (!/^[A-Z]{2}$/.test(code)) return code
  return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code
}

function formatTimestamp(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString()
}

export default function PublisherSmartlinkClickLogs() {
  const [clicks, setClicks] = useState<SmartlinkClickLog[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')

  const loadClicks = useCallback(async (cursor?: string) => {
    if (cursor) setLoadingMore(true)
    else setLoading(true)
    setError('')

    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
      const response = await fetch(`/api/smartlinks/click-logs${query}`, {
        cache: 'no-store',
      })
      const result = await response.json() as SmartlinkClickLogsResponse
      if (!response.ok) {
        throw new Error(result.error || 'Unable to load Smartlink click logs')
      }

      setClicks((current) => cursor ? [...current, ...result.clicks] : result.clicks)
      setNextCursor(result.nextCursor)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load Smartlink click logs')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    void loadClicks()
  }, [loadClicks])

  return (
    <section
      id="publisher-smartlink-click-logs-panel"
      className={styles.publisherSmartlinkClickLogs}
      aria-labelledby="publisher-smartlink-click-logs-toggle"
      role="tabpanel"
      tabIndex={0}
    >
      <div className={styles.publisherSmartlinkClickLogsMeta}>
        <p>Recent clicks across your Smartlinks. Referrers omit query strings and fragments.</p>
        <span>Newest first</span>
      </div>
      {error && <p className={styles.publisherSmartlinkError} role="alert">{error}</p>}
      <div className={styles.campaignTableWrap}>
        <table className={styles.publisherSmartlinkClickLogsTable}>
          <thead>
            <tr>
              <th>Time</th>
              <th>Smartlink</th>
              <th>SubID</th>
              <th>Geo</th>
              <th>Device</th>
              <th>Browser / OS</th>
              <th>Referrer</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className={styles.publisherEmpty} colSpan={7}>Loading click logs…</td></tr>
            ) : clicks.length ? clicks.map((click) => {
              const additionalSubIds = [
                click.sub2 ? `S2: ${click.sub2}` : null,
                click.sub3 ? `S3: ${click.sub3}` : null,
              ].filter((value): value is string => value !== null)

              return (
                <tr key={click.id}>
                  <td>{formatTimestamp(click.createdAt)}</td>
                  <td>{click.smartlinkName}</td>
                  <td>
                    {click.sub1 ? (
                      <span className={styles.publisherSmartlinkSubIdLine}>
                        <small>SubID</small>
                        <code
                          className={styles.publisherSmartlinkSubId}
                          aria-label={`Smartlink SubID ${click.sub1}`}
                        >
                          {click.sub1}
                        </code>
                      </span>
                    ) : '—'}
                    {additionalSubIds.length > 0 && (
                      <span className={styles.publisherSmartlinkClickLogSubIds}>
                        {additionalSubIds.map((value) => <code key={value}>{value}</code>)}
                      </span>
                    )}
                  </td>
                  <td>{formatLocation(click.countryCode)}</td>
                  <td>{click.device}</td>
                  <td>
                    <span>{click.browser}</span>
                    <small className={styles.publisherSmartlinkClickLogOs}>{click.operatingSystem}</small>
                  </td>
                  <td>
                    {click.referrer
                      ? <span className={styles.publisherSmartlinkClickLogReferrer} title={click.referrer}>{click.referrer}</span>
                      : 'Direct / unavailable'}
                  </td>
                </tr>
              )
            }) : (
              <tr>
                <td className={styles.publisherEmpty} colSpan={7}>
                  No Smartlink clicks recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {nextCursor && (
        <div className={styles.publisherSmartlinkClickLogsFooter}>
          <button
            type="button"
            className={styles.pageSecondaryButton}
            disabled={loadingMore}
            onClick={() => void loadClicks(nextCursor)}
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </section>
  )
}
