import React, { useEffect } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import type { NavModuleId } from '../layouts/AppLayout';
import { LandingNavbar } from './components/LandingNavbar';
import { HeroSection } from './components/HeroSection';
import { ApplicationShowcase } from './components/ApplicationShowcase';
import { CoreFeaturesSection } from './components/CoreFeaturesSection';
import { EditionComparisonSection } from './components/EditionComparisonSection';
import { PerformanceSection } from './components/PerformanceSection';
import { PrivacySection } from './components/PrivacySection';
import { TechStackSection } from './components/TechStackSection';
import { DownloadSection } from './components/DownloadSection';
import { OpenSourceSection } from './components/OpenSourceSection';
import { LandingFooter } from './components/LandingFooter';

export interface LandingPageProps {
  isDark: boolean;
  onThemeChange: (next: 'light' | 'dark') => void;
  onLaunchApp: (module?: NavModuleId) => void;
  initialScrollTarget?: 'download' | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  isDark,
  onThemeChange,
  onLaunchApp,
  initialScrollTarget = null,
}) => {
  useEffect(() => {
    if (initialScrollTarget === 'download') {
      const target = document.getElementById('download');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'auto' });
      }
    }
  }, [initialScrollTarget]);

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 scroll-smooth-safe">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-brand-600 focus:text-white focus:text-xs focus:font-semibold"
          >
            Skip to main content
          </a>

          <LandingNavbar
            isDark={isDark}
            onThemeChange={onThemeChange}
            onLaunchApp={() => onLaunchApp()}
          />

          <main id="main-content" className="flex-1">
            <HeroSection isDark={isDark} onLaunchApp={() => onLaunchApp()} />
            <ApplicationShowcase onLaunchModule={(mod) => onLaunchApp(mod)} />
            <CoreFeaturesSection />
            <EditionComparisonSection />
            <PerformanceSection />
            <PrivacySection />
            <TechStackSection />
            <DownloadSection />
            <OpenSourceSection />
          </main>

          <LandingFooter onLaunchApp={() => onLaunchApp()} />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
};

export default LandingPage;
