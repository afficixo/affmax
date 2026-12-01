import type { Metadata } from "next";
import { Suspense } from "react";
import LoginClient from "./LoginClient";

export const metadata: Metadata = {
  title: 'Publisher Login | Crack Bounty',
  description:
    'Sign in to your Crack Bounty publisher account to access affiliate campaigns, performance reports, and account tools.',
  robots: {
    index: false,
    follow: true,
    googleBot: {
      index: false,
      follow: true,
    },
  },
  alternates: {
    canonical: '/login',
  },
  openGraph: {
    title: 'Publisher Login | Crack Bounty',
    description:
      'Sign in to your Crack Bounty publisher account to access affiliate campaigns, performance reports, and account tools.',
    type: 'website',
    url: 'https://crackbounty.afficix.com/login',
    siteName: 'Crack Bounty',
    images: [
      {
        url: 'https://crackbounty.afficix.com/favicon.png',
        secureUrl: 'https://crackbounty.afficix.com/favicon.png',
        width: 768,
        height: 768,
        alt: 'Crack Bounty brand icon',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Publisher Login | Crack Bounty',
    description:
      'Sign in to your Crack Bounty publisher account to access affiliate campaigns, performance reports, and account tools.',
    images: ['https://crackbounty.afficix.com/favicon.png'],
    creator: 'Crack Bounty',
  },
};

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070c15]" aria-hidden="true" />}>
      <LoginClient />
    </Suspense>
  );
}
