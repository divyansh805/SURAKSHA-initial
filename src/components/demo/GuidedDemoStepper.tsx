import React from 'react';
import { FlaskConical, LogOut } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { IncidentContext, UserRole } from '../../types/suraksha';

export type GuidedDemoCareGraphTab = 'directory' | 'dependencies' | 'careclock' | 'reference';

export interface GuidedDemoStep {
  stepNumber: number;
  titleEn: string;
  titleHi: string;
  section: 'caregraph' | 'rescuetrack' | 'familylink' | 'reports';
  careGraphTab?: GuidedDemoCareGraphTab;
  demoRole: 'citizen' | 'rescue_admin' | 'hospital_staff';
}

interface GuidedDemoStepperProps {
  activeStep?: number;
  currentRole?: UserRole;
  activeIncident?: IncidentContext | null;
  switchingRole?: boolean;
  onSelectStep?: (step: GuidedDemoStep) => void;
  onSwitchDemoRole?: (role: 'citizen' | 'rescue_admin' | 'hospital_staff') => Promise<void> | void;
  onRestartDemo?: () => Promise<void> | void;
  onExitDemo: () => Promise<void> | void;
}

export const GuidedDemoStepper: React.FC<GuidedDemoStepperProps> = ({
  switchingRole = false,
  onExitDemo,
}) => {
  const { tr } = useLanguage();

  return (
    <div
      role="region"
      aria-label={tr('Training Demo Mode Banner', 'प्रशिक्षण डेमो मोड बैनर')}
      className="bg-[#FFF7ED] dark:bg-[#1E140B] border-b border-[#F28C38]/40 px-4 sm:px-6 py-2 suraksha-no-print"
    >
      <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#F28C38]/15 text-[#C26518] dark:text-[#FDBA74] shrink-0">
            <FlaskConical className="w-3.5 h-3.5" />
          </span>
          <span className="w-2 h-2 rounded-full bg-[#F28C38] shrink-0" aria-hidden="true" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#9A3412] dark:text-[#FDBA74] truncate">
            {tr(
              'TRAINING DEMO — CHAMOLI FLOOD SCENARIO',
              'प्रशिक्षण डेमो — चमोली बाढ़ परिदृश्य'
            )}
          </span>
        </div>

        <button
          type="button"
          disabled={switchingRole}
          onClick={() => void onExitDemo()}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#102A43] hover:bg-[#173B57] dark:bg-[#F28C38] dark:hover:bg-[#e27c27] text-white dark:text-[#102A43] text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{tr('Exit Demo', 'डेमो समाप्त करें')}</span>
        </button>
      </div>
    </div>
  );
};
