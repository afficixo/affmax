import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getCookieValue } from '@/lib/utils/helpers'
import { getTrackingDomainHost, isHexTrackingId, isSharedTrackingAppHost, isTrackingPath } from '@/lib/tracking'

/**
 * Auth gate + publisher tracking rewrites.
 * Tracking public links: /{publisherId}/{offerId}/ → /api/track/...
 * (main offer stays hidden; postback map s1=publisher, s2=offer, s3=sub1, s4=sub2)
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname

  const smartlinkCode = path.match(/^\/([0-9a-f]{8})$/i)?.[1]
  if (smartlinkCode) {
    const rewriteUrl = request.nextUrl.clone()
    rewriteUrl.pathname = `/smartlink/${smartlinkCode.toLowerCase()}`
    return NextResponse.rewrite(rewriteUrl)
  }

  const trackingParts = isTrackingPath(path)
  if (trackingParts) {
    const trackingHost = getTrackingDomainHost()
    const requestHost = request.headers.get('host')?.toLowerCase() || ''
    const onTrackingHost = Boolean(trackingHost) && (
      requestHost === trackingHost
      || requestHost.startsWith(`${trackingHost}:`)
      || requestHost.split(':')[0] === trackingHost.split(':')[0]
    )
    const publisherLooksLikeId = /^[0-9]+$/.test(trackingParts.publisherId)
    const sharedHost = isSharedTrackingAppHost(requestHost)
    const usesHexIds = isHexTrackingId(trackingParts.publisherId, 'P')
      && isHexTrackingId(trackingParts.offerId, 'O')

    // Rewrite numeric legacy IDs and prefixed hexadecimal IDs on shared app/tracking hosts.
    // Dedicated tracking host: any non-reserved /{publisher}/{offer}/.
    const shouldRewrite = publisherLooksLikeId || usesHexIds || (onTrackingHost && !sharedHost)
    if (shouldRewrite) {
      const rewriteUrl = request.nextUrl.clone()
      rewriteUrl.pathname = `/api/track/${encodeURIComponent(trackingParts.publisherId)}/${encodeURIComponent(trackingParts.offerId)}`
      return NextResponse.rewrite(rewriteUrl)
    }
  }

  const isPublicSmartlinkRoute = /^\/smartlink\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:\/report)?$/i.test(path)
  const isPublicGeoReportRoute = /^\/georeport\/[0-9a-f]{32}$/i.test(path)
  const isPublicClickReportRoute = /^\/clickreport\/[0-9a-f]{32}$/i.test(path)
  const isPublicPage = path === '/'
    || path === '/login'
    || path === '/signup'
    || path === '/terms'
    || path === '/privacy'
    || path.startsWith('/locker/')
    || path.startsWith('/wall/')
    || isPublicSmartlinkRoute
    || isPublicGeoReportRoute
    || isPublicClickReportRoute
  const isApiRoute = path.startsWith('/api/')
  if (!isPublicPage && !isApiRoute && !getCookieValue(request.headers.get('cookie') || '', 'auth-token')) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    // Match all paths except:
    // - _next internals (static, image optimization)
    // - Static files and assets (all common file extensions)
    '/((?!_next|favicon|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpg|jpeg|gif|ico|svg|webp|css|js|json|woff|woff2|ttf|eot|txt|xml|map)).*)',
  ],
}
