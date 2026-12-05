import React, { useState } from 'react';
import type {
  AuthSessionState,
  CareClockAlert,
  IncidentContext,
  IndiaSourcesPayload,
  InternalSidebarSection,
  SupportedLanguage,
  Top10PriorityItem,
  TrainingScenario,
} from '../../types/suraksha';
import { GuidedDemoStepper } from '../demo/GuidedDemoStepper';
import { AnimatedBackground } from './AnimatedBackground';
import { InternalHeader } from './InternalHeader';
import { InternalSidebar } from './InternalSidebar';
import { PageTransition } from './PageTransition';

interface InternalLayoutProps {
  activeSection: InternalSidebarSection;
  onSelectSection: (section: InternalSidebarSection) => void;
  onBackToLanding: () => void;
  language: SupportedLanguage;
  onToggleLanguage: (lang: SupportedLanguage) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  authSession: AuthSessionState;
  onOpenAuthModal: () => void;
  onLogout: () => Promise<void>;
  onOpenHelplines: () => void;
  activeIncident: IncidentContext | null;
  trainingMode: boolean;
  trainingScenarios: TrainingScenario[];
  onStartTrainingScenario: (scenarioId: string) => Promise<void>;
  onStartGuidedDemo: () => Promise<void> | void;
  onExitTrainingMode: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
  top10: Top10PriorityItem[];
  careClockAlerts: CareClockAlert[];
  indiaSources: IndiaSourcesPayload | null;
  children: React.ReactNode;
}

export const InternalLayout: React.FC<InternalLayoutProps> = ({
  activeSection,
  onSelectSection,
  onBackToLanding,
  language,
  onToggleLanguage,
  darkMode,
  onToggleDarkMode,
  authSession,
  onOpenAuthModal,
  onLogout,
  onOpenHelplines,
  activeIncident,
  trainingMode,
  trainingScenarios,
  onStartTrainingScenario,
  onStartGuidedDemo,
  onExitTrainingMode,
  onRefreshAll,
  top10,
  careClockAlerts,
  indiaSources,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="suraksha-internal relative min-h-screen text-[#102A43] dark:text-slate-100">
      <AnimatedBackground />

      <InternalSidebar
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        onBackToLanding={onBackToLanding}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        language={language}
        authSession={authSession}
        trainingMode={trainingMode}
        onExitTrainingMode={onExitTrainingMode}
        onOpenAuthModal={onOpenAuthModal}
        onRefreshAll={onRefreshAll}
      />

      <div
        className={`relative z-10 min-h-screen flex flex-col transition-[padding-left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[240px]'
        }`}
      >
        <InternalHeader
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          language={language}
          onToggleLanguage={onToggleLanguage}
          darkMode={darkMode}
          onToggleDarkMode={onToggleDarkMode}
          authSession={authSession}
          onOpenAuthModal={onOpenAuthModal}
          onLogout={onLogout}
          onOpenHelplines={onOpenHelplines}
          activeIncident={activeIncident}
          trainingMode={trainingMode}
          trainingScenarios={trainingScenarios}
          onStartTrainingScenario={onStartTrainingScenario}
          onStartGuidedDemo={onStartGuidedDemo}
          onExitTrainingMode={onExitTrainingMode}
          onRefreshAll={onRefreshAll}
          top10={top10}
          careClockAlerts={careClockAlerts}
          indiaSources={indiaSources}
        />

        {trainingMode && (
          <GuidedDemoStepper onExitDemo={onExitTrainingMode} />
        )}

        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1680px] w-full mx-auto">
          <PageTransition routeKey={activeSection}>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
};
