import React from 'react';
import { AlertCircle, Info, Inbox, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-lg bg-[#E7F0F4] dark:bg-[#173B57] ${className}`}
  />
);

export const DashboardSkeleton: React.FC = () => {
  const { tr } = useLanguage();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={tr('Loading operational workspace', 'कार्यक्षेत्र लोड हो रहा है')}>
      <div className="p-6 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-3">
        <SkeletonBlock className="h-4 w-48" />
        <SkeletonBlock className="h-8 w-80" />
        <SkeletonBlock className="h-4 w-full max-w-xl" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-2.5"
          >
            <SkeletonBlock className="h-3.5 w-28" />
            <SkeletonBlock className="h-7 w-16" />
            <SkeletonBlock className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <SkeletonBlock className="h-72 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-3">
          <SkeletonBlock className="h-5 w-44" />
          <SkeletonBlock className="h-16 w-full" />
          <SkeletonBlock className="h-16 w-full" />
          <SkeletonBlock className="h-16 w-full" />
        </div>
      </div>
    </div>
  );
};

export const ModuleJobBanner: React.FC<{ job: string; accentClassName?: string }> = ({
  job,
  accentClassName = 'border-[#087E8B]/30 bg-[#E7F0F4]/60 dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200',
}) => {
  const { tr } = useLanguage();
  return (
    <div className={`px-3.5 py-2.5 rounded-xl border text-sm leading-relaxed flex items-center gap-2 ${accentClassName}`}>
      <Info className="w-4 h-4 text-[#087E8B] shrink-0" />
      <span>
        <strong className="font-semibold text-[#087E8B] dark:text-[#12A6A0]">
          {tr('Your job here:', 'यहाँ आपका कार्य:')}
        </strong>{' '}
        {job}
      </span>
    </div>
  );
};

interface EmptyStateProps {
  title: string;
  description: string;
  reason?: string;
  nextAction?: string;
  actionLabel?: string;
  onAction?: () => void;
  demoActionLabel?: string;
  onLoadDemo?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  reason,
  nextAction,
  actionLabel,
  onAction,
}) => {
  const { tr } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center text-center py-9 px-6 rounded-2xl border border-dashed border-slate-300 dark:border-[#234B6E] bg-white/70 dark:bg-[#102A43]/60">
      <div className="w-10 h-10 rounded-xl bg-[#E7F0F4] dark:bg-[#173B57] flex items-center justify-center text-[#087E8B] dark:text-[#12A6A0] mb-3">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="suraksha-card-title text-[#102A43] dark:text-white">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mt-1 leading-relaxed">{description}</p>
      {(reason || nextAction) && (
        <div className="mt-3 text-left max-w-md w-full p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-[13px] leading-relaxed space-y-1 text-slate-600 dark:text-slate-300">
          {reason && (
            <div>
              <strong className="text-[#102A43] dark:text-white">
                {tr('Why this is empty:', 'यह अनुभाग अभी खाली क्यों है:')}
              </strong>{' '}
              {reason}
            </div>
          )}
          {nextAction && (
            <div>
              <strong className="text-[#087E8B] dark:text-[#12A6A0]">
                {tr('Next action:', 'अगला कदम:')}
              </strong>{' '}
              {nextAction}
            </div>
          )}
        </div>
      )}
      {actionLabel && onAction && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onAction}
            className="px-4 py-2 rounded-lg text-sm font-bold bg-[#087E8B] text-white hover:bg-[#066974] transition-colors whitespace-nowrap shrink-0"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
};

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  onRetry,
}) => {
  const { tr } = useLanguage();
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-[#102A43] dark:text-[#E7F0F4]"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#D94B4B] shrink-0 mt-0.5" />
        <div>
          <h3 className="text-base font-semibold">
            {title || tr('Unable to load coordination feed', 'समन्वय डेटा लोड नहीं हो सका')}
          </h3>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#D94B4B] text-white hover:bg-[#c03b3b] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{tr('Retry Sync', 'पुनः प्रयास करें')}</span>
        </button>
      )}
    </div>
  );
};
