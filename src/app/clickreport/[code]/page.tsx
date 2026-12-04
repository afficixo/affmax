import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db/prisma'
import { PUBLISHER_SMARTLINK_KIND } from '@/lib/smartlink'
import SmartlinkReportView from '@/app/smartlink/[id]/report/SmartlinkReportView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Smartlink Click Report | Crack Bounty',
  robots: { index: false, follow: false },
}

type ClickReportPageProps = {
  params: Promise<{ code: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default async function ClickReportPage({ params, searchParams }: ClickReportPageProps) {
  const { code } = await params
  if (!/^[0-9a-f]{32}$/i.test(code)) notFound()

  const smartlink = await prisma.incentiveTool.findFirst({
    where: {
      clickReportCode: code.toLowerCase(),
      kind: PUBLISHER_SMARTLINK_KIND,
      isPublished: true,
    },
    select: { id: true },
  })
  if (!smartlink) notFound()

  return <SmartlinkReportView id={smartlink.id} searchParams={searchParams} reportType="click" />
}
