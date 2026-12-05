import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  FlaskConical,
  RotateCcw,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export type TryDemoSelectedRole = 'citizen' | 'rescue_admin' | 'hospital_staff';

interface TryDemoRoleModalProps {
  open: boolean;
  busy?: boolean;
  busyRole?: TryDemoSelectedRole | null;
  onClose: () => void;
  onSelectRole: (role: TryDemoSelectedRole) => Promise<void> | void;
  onResetDemo?: () => Promise<void> | void;
}

export const TryDemoRoleModal: React.FC<TryDemoRoleModalProps> = ({
  open,
  busy = false,
  busyRole = null,
  onClose,
  onSelectRole,
  onResetDemo,
}) => {
  const { tr } = useLanguage();
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    if (!open) {
      setResetDone(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !resetting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, resetting, onClose]);

  if (!open) return null;

  const handleResetClick = async () => {
    if (!onResetDemo || busy || resetting) return;
    setResetting(true);
    setResetDone(false);
    try {
      await onResetDemo();
      setResetDone(true);
    } finally {
      setResetting(false);
    }
  };

  const cards: Array<{
    role: TryDemoSelectedRole;
    titleEn: string;
    titleHi: string;
    badgeEn: string;
    badgeHi: string;
    bullets: Array<{ en: string; hi: string }>;
    ctaEn: string;
    ctaHi: string;
    accentColor: string;
    iconBg: string;
    icon: React.ReactNode;
  }> = [
    {
      role: 'citizen',
      titleEn: 'Citizen',
      titleHi: 'नागरिक',
      badgeEn: 'Public Safety View',
      badgeHi: 'सार्वजनिक सुरक्षा दृश्य',
      bullets: [
        { en: 'View local disaster and road conditions.', hi: 'स्थानीय आपदा व सड़क स्थिति देखें।' },
        { en: 'Report an emergency.', hi: 'आपातकाल या सड़क अवरोध की रिपोर्ट करें।' },
        { en: 'Request rescue assistance.', hi: 'बचाव सहायता का अनुरोध करें।' },
        { en: 'Track rescue progress.', hi: 'बचाव प्रगति को लाइव ट्रैक करें।' },
      ],
      ctaEn: 'Enter as Citizen',
      ctaHi: 'नागरिक के रूप में प्रवेश करें',
      accentColor: 'bg-[#26966F] hover:bg-[#1f7d5c]',
      iconBg: 'bg-[#26966F]/12 text-[#26966F]',
      icon: <Users className="w-5 h-5" />,
    },
    {
      role: 'rescue_admin',
      titleEn: 'Rescue Admin',
      titleHi: 'रेस्क्यू एडमिन',
      badgeEn: 'Regional Command Center',
      badgeHi: 'क्षेत्रीय कमांड सेंटर',
      bullets: [
        { en: 'Monitor regional road blockages.', hi: 'क्षेत्रीय सड़क अवरोधों की निगरानी करें।' },
        { en: 'Receive citizen rescue requests.', hi: 'नागरिक बचाव अनुरोध प्राप्त करें।' },
        { en: 'Coordinate rescue dispatch.', hi: 'बचाव डिस्पैच और मार्ग समन्वय करें।' },
      ],
      ctaEn: 'Enter as Rescue Admin',
      ctaHi: 'रेस्क्यू एडमिन के रूप में प्रवेश करें',
      accentColor: 'bg-[#102A43] hover:bg-[#173B57]',
      iconBg: 'bg-[#102A43]/10 dark:bg-[#1E3A56] text-[#102A43] dark:text-white',
      icon: <ShieldAlert className="w-5 h-5" />,
    },
    {
      role: 'hospital_staff',
      titleEn: 'Hospital Staff',
      titleHi: 'अस्पताल स्टाफ',
      badgeEn: 'CareClock Operations',
      badgeHi: 'CareClock संचालन',
      bullets: [
        {
          en: 'Receive relevant hospital care/referral requests.',
          hi: 'संबंधित अस्पताल देखभाल/रेफ़रल अनुरोध प्राप्त करें।',
        },
        {
          en: 'Manage CareClock patient queues and deadlines.',
          hi: 'CareClock रोगी कतार और उपचार समय-सीमा प्रबंधित करें।',
        },
      ],
      ctaEn: 'Enter as Hospital Staff',
      ctaHi: 'अस्पताल स्टाफ के रूप में प्रवेश करें',
      accentColor: 'bg-[#087E8B] hover:bg-[#066974]',
      iconBg: 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0]',
      icon: <Building2 className="w-5 h-5" />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="try-demo-modal-title"
    >
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                {tr('TRY DEMO · CHAMOLI FLOOD SCENARIO', 'TRY DEMO · चमोली बाढ़ परिदृश्य')}
              </div>
              <h2
                id="try-demo-modal-title"
                className="font-display text-lg font-bold text-[#102A43] dark:text-white leading-snug"
              >
                {tr(
                  'How would you like to experience SURAKSHA?',
                  'आप SURAKSHA का अनुभव किस रूप में करना चाहेंगे?'
                )}
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || resetting}
            onClick={onClose}
            aria-label={tr('Close demo selector', 'डेमो चयनकर्ता बंद करें')}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-[#173B57] disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {tr(
              'Explore the connected Chamoli flood emergency workflow across Citizen, Rescue Admin, and Hospital Staff. Requests submitted as Citizen sync to Rescue Admin and Hospital Staff within the shared Chamoli sandbox, isolated from live records.',
              'नागरिक, रेस्क्यू एडमिन और अस्पताल स्टाफ के रूप में जुड़े चमोली बाढ़ आपातकालीन कार्यप्रवाह का अनुभव करें। नागरिक द्वारा भेजे गए अनुरोध साझा चमोली डेमो में रेस्क्यू एडमिन व अस्पताल स्टाफ तक पहुँचते हैं और वास्तविक रिकॉर्ड से अलग रहते हैं।'
            )}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {cards.map((card) => {
              const isCardBusy = busy && busyRole === card.role;
              return (
                <div
                  key={card.role}
                  className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F8FAFC] dark:bg-[#0D2134] p-5 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                        {card.icon}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr(card.badgeEn, card.badgeHi)}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-[#102A43] dark:text-white">
                      {tr(card.titleEn, card.titleHi)}
                    </h3>

                    <ul className="space-y-2 text-[13px] text-slate-600 dark:text-slate-300">
                      {card.bullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-2 leading-snug">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#087E8B] dark:text-[#12A6A0] shrink-0 mt-0.5" />
                          <span>{tr(b.en, b.hi)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={busy || resetting}
                    onClick={() => void onSelectRole(card.role)}
                    className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-bold transition-colors disabled:opacity-60 ${card.accentColor}`}
                  >
                    <span>
                      {isCardBusy
                        ? tr('Starting Demo...', 'डेमो शुरू हो रहा है...')
                        : tr(card.ctaEn, card.ctaHi)}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              );
            })}
          </div>

          {onResetDemo && (
            <div className="pt-2 border-t border-slate-200/80 dark:border-[#234B6E] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {resetDone
                  ? tr(
                      'Chamoli sandbox reset. Next role entry starts with a fresh scenario.',
                      'चमोली सैंडबॉक्स रीसेट हो गया। अगली बार प्रवेश करने पर नया परिदृश्य शुरू होगा।'
                    )
                  : tr(
                      'Demo progress is shared between roles so you can test Citizen -> Rescue Admin -> Citizen handoffs.',
                      'डेमो प्रगति भूमिकाओं के बीच साझा रहती है ताकि आप नागरिक -> रेस्क्यू एडमिन -> नागरिक समन्वय जांच सकें।'
                    )}
              </span>
              <button
                type="button"
                disabled={busy || resetting}
                onClick={() => void handleResetClick()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] text-slate-700 dark:text-slate-200 hover:border-[#087E8B] font-semibold transition-colors disabled:opacity-50"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin text-[#087E8B]' : ''}`} />
                <span>
                  {resetting
                    ? tr('Resetting...', 'रीसेट हो रहा है...')
                    : tr('Reset Chamoli Scenario', 'चमोली परिदृश्य रीसेट करें')}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
