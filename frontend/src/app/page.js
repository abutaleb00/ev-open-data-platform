import Header from '@/components/landing/Header';
import Hero from '@/components/landing/Hero';
import Stats from '@/components/landing/Stats';
import Features from '@/components/landing/Features';
import HowItWorks from '@/components/landing/HowItWorks';
import Compliance from '@/components/landing/Compliance';
import CTA from '@/components/landing/CTA';
import Footer from '@/components/landing/Footer';

export const metadata = {
  title: 'EV Data Hub | Open EV Charging Data Platform',
  description:
    'Manage your EV charging network and publish an OCPI 2.2.1 compliant open data feed for maps, apps and roaming partners — all from one multi-tenant platform.',
  keywords: ['EV Open Data', 'OCPI 2.2.1 Data Feed', 'Charge Point Operator Platform', 'EV Charging Infrastructure'],
  openGraph: {
    title: 'EV Data Hub - Open EV Charging Data Platform',
    description: 'Manage your charging network and publish a live, OCPI 2.2.1 compliant open data feed.',
    type: 'website',
  },
};

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col scroll-smooth bg-white font-sans text-ink-900">
      {/* Keyboard users land on this before the nav; it is only visible on focus. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-ink-950 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <Header />

      <main id="main" className="flex-1">
        <Hero />
        <Stats />
        <Features />
        <HowItWorks />
        <Compliance />
        <CTA />
      </main>

      <Footer />
    </div>
  );
}
