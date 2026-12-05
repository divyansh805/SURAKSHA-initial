import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Clock,
  Download,
  ExternalLink,
  HeartHandshake,
  PhoneCall,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import { t, translateRole } from '../../i18n/translations';
import { exportShiftHandoverPdf } from '../../services/handoverPdf';
import { fetchShiftHandoverReport } from '../../services/surakshaApi';
import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  NavSectionId,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  SupportedLanguage,
  Top10PriorityItem,
  UserRole,
} from '../../types/suraksha';
import { LocationSelectorBar } from '../incident/LocationSelectorBar';
import { GoogleSurakshaMap } from '../map/GoogleSurakshaMap';
import { EvidenceBadge, formatTimestamp } from '../ui/EvidenceBadge';
import { Top10PriorityPanel } from './Top10PriorityPanel';
import { getEnglishAlertSummary } from '../../utils/alertText';

interface OverviewDashboardProps {
  language: SupportedLanguage;
  role: UserRole;
  activeIncident: IncidentContext | null;
  savedIncidents: IncidentContext[];
  indiaSources: IndiaSourcesPayload | null;
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange: (places: DiscoveredPlaceFacility[]) => void;
  dependencies: AuthorisedFacilityDependency[];
  careClockRecords: CareClockRecord[];
  careClockAlerts: CareClockAlert[];
  rescueRequests: RescueRequest[];
  rescueUnits: RescueUnit[];
  familyCases: FamilyLinkCase[];
  top10: Top10PriorityItem[];
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onSelectExistingIncident: (inc: IncidentContext) => void;
  onAnalyseLocation: (input: CreateIncidentInput) => Promise<void>;
  onNavigate: (sec: NavSectionId) => void;
  onRefresh: () => Promise<void>;
  onOpenHelplines: () => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  language,
  role,
  activeIncident,
  savedIncidents,
  indiaSources,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  dependencies,
  careClockRecords,
  careClockAlerts,
  rescueRequests,
  rescueUnits,
  familyCases,
  top10,
  mapsAvailable,
  quotaExhausted,
  onSelectExistingIncident,
  onAnalyseLocation,
  onNavigate,
  onRefresh,
  onOpenHelplines,
}) => {
  const isStaff = role !== 'citizen';
  const isHospitalView = role === 'hospital_staff' || role === 'hospital_incharge';
  const matchedAlerts =
    indiaSources && indiaSources.matchedIncidentAlerts.length > 0
      ? indiaSources.matchedIncidentAlerts
      : indiaSources?.sachetAlerts || [];

  const handleQuickPdf = async () => {
    const res = await fetchShiftHandoverReport(activeIncident?.id ?? null);
    exportShiftHandoverPdf(res.report);
  };

  return (
    <div className="space-y-6">
      {/* Location-First Pan-India Selector */}
      <LocationSelectorBar
        language={language}
        activeIncident={activeIncident}
        savedIncidents={savedIncidents}
        mapsAvailable={mapsAvailable}
        onSelectExistingIncident={onSelectExistingIncident}
        onAnalyseLocation={onAnalyseLocation}
      />

      {/* Explicit 112 / 108 Warning Strip */}
      <div className="p-3.5 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#D94B4B]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{t(language, 'helplineWarning')}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenHelplines}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D94B4B] text-white text-xs font-bold"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>112 / 108 / 1078</span>
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => void handleQuickPdf()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A43] dark:bg-[#087E8B] text-white text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(language, 'shiftHandoverPdf')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Role-Specific Overview KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'hi' ? 'सक्रिय भूमिका दृश्य' : 'Active Role View'}
          </div>
          <div className="text-sm font-bold text-[#087E8B] dark:text-[#12A6A0] mt-1">
            {translateRole(language, role)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {activeIncident
              ? `${activeIncident.districtName}, ${activeIncident.stateName}`
              : language === 'hi'
                ? 'पूरा भारत'
                : 'All India'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'hi' ? 'NDMA SACHET CAP अलर्ट' : 'NDMA SACHET CAP Alerts'}
          </div>
          <div className="text-2xl font-bold text-[#F28C38] tabular-nums mt-1">{matchedAlerts.length}</div>
          <div className="text-xs text-slate-500 mt-1">
            {indiaSources?.matchedIncidentAlerts.length
              ? language === 'hi'
                ? 'प्रभाव दायरे से मिलान'
                : 'Matched to incident radius'
              : language === 'hi'
                ? 'सक्रिय राष्ट्रीय फ़ीड'
                : 'Active India-wide feed'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'hi' ? 'अस्पताल (ट्रैक्ड / स्थान)' : 'Hospitals (Tracked / Places)'}
          </div>
          <div className="text-2xl font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
            {operationalFacilities.length.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}{' '}
            <span className="text-sm font-normal text-slate-400">/ {discoveredPlaces.length}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {language === 'hi'
              ? 'बेड क्षमता सत्यापन के बाद ही मान्य होती है'
              : 'Places capacity = Not reported until verified'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isStaff
              ? language === 'hi'
                ? 'CareClock जोखिम समयसीमा'
                : 'CareClock At-Risk Windows'
              : language === 'hi'
                ? 'सक्रिय सहायता अनुरोध'
                : 'Open Help Requests'}
          </div>
          <div className="text-2xl font-bold text-[#D94B4B] tabular-nums mt-1">
            {isStaff
              ? careClockAlerts.length
              : language === 'hi'
                ? 'सार्वजनिक पोर्टल'
                : 'Public Portal'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {isStaff
              ? language === 'hi'
                ? `${careClockRecords.length} सक्रिय रिकॉर्ड · ${dependencies.filter((d) => d.status !== 'verified_nominal').length} आपूर्ति जोखिम`
                : `${careClockRecords.length} active records · ${dependencies.filter((d) => d.status !== 'verified_nominal').length} supply risks`
              : language === 'hi'
                ? '30 सेकंड का अनुरोध ऑफ़लाइन भी काम करता है'
                : '30s intake works offline on device'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isStaff
              ? 'RescueTrack / FamilyLink'
              : language === 'hi'
                ? 'नागरिक स्व-सेवा'
                : 'Citizen Self-Service'}
          </div>
          <div className="text-2xl font-bold text-[#26966F] tabular-nums mt-1">
            {isStaff ? `${rescueRequests.length} / ${familyCases.length}` : language === 'hi' ? 'सक्रिय' : 'Active'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {isStaff
              ? language === 'hi'
                ? `${rescueUnits.filter((u) => u.status === 'available').length} इकाइयाँ उपलब्ध`
                : `${rescueUnits.filter((u) => u.status === 'available').length} units available`
              : language === 'hi'
                ? 'रेफरेंस + क्लेम कोड से ट्रैक करें'
                : 'Track via Reference + Claim Code'}
          </div>
        </div>
      </div>

      {/* Hospital Emergency In-charge Escalation Highlight */}
      {isHospitalView && careClockAlerts.length > 0 && (
        <div className="p-4 rounded-2xl bg-[#F28C38]/12 border border-[#F28C38]/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-bold text-[#102A43] dark:text-white">
            <Clock className="w-4 h-4 text-[#F28C38]" />
            <span>
              {language === 'hi'
                ? `अस्पताल कमांड सूचना: वर्तमान ऑक्सीजन/बिजली भंडार के विरुद्ध ${careClockAlerts.length} रोगी समयसीमाएँ चिह्नित की गई हैं।`
                : `Hospital Command Notice: ${careClockAlerts.length} patient continuity deadline(s) flagged against current oxygen/power reserves.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('careclock')}
            className="px-3.5 py-1.5 rounded-lg bg-[#102A43] text-white text-xs font-bold"
          >
            {language === 'hi' ? 'CareClock अलर्ट देखें' : 'Inspect CareClock Alerts'}
          </button>
        </div>
      )}

      {/* Main Two-Column EOC & Map Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          <GoogleSurakshaMap
            activeIncident={activeIncident}
            sachetAlerts={indiaSources?.sachetAlerts || []}
            operationalFacilities={operationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            rescueRequests={isStaff ? rescueRequests : []}
            rescueUnits={isStaff ? rescueUnits : []}
            role={role}
            heightClass="h-[420px]"
            quotaExhausted={quotaExhausted}
            mapsKeyConfigured={mapsAvailable}
          />

          {/* Top 10 Needs Attention Rule-Based Panel */}
          <Top10PriorityPanel items={top10} role={role} onNavigate={onNavigate} onRefresh={onRefresh} />
        </div>

        <div className="lg:col-span-5 space-y-5">
          {/* Quick Flagship Module Launchers */}
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
              {language === 'hi' ? 'SURAKSHA के चार प्रमुख मॉड्यूल' : 'Four Flagship SURAKSHA Modules'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('caregraph')}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-left space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#087E8B]">
                  <span>CareGraph</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'hi'
                    ? 'निर्भरता जोखिम, अस्पताल CSV आयात और सत्यापित बेड क्षमता'
                    : 'Dependency risks, hospital CSV import & Google Places vs verified capacity'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('careclock')}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-left space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#F28C38]">
                  <span>CareClock</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'hi'
                    ? 'स्पष्ट अलर्ट के साथ डायलिसिस, ऑक्सीजन व कोल्ड-चेन समयसीमा'
                    : 'Dialysis, oxygen & cold-chain deadlines with explainable alerts'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('rescuetrack')}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-left space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#D94B4B]">
                  <span className="inline-flex items-center gap-1">
                    <Radio className="w-3.5 h-3.5" /> RescueTrack
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'hi'
                    ? '30 सेकंड में नागरिक अनुरोध, ऑफ़लाइन कतार और अस्पताल-समन्वित डिस्पैच'
                    : '30s citizen request, offline queue & hospital-aware dispatch'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('familylink')}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-left space-y-1 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-bold text-[#26966F]">
                  <span className="inline-flex items-center gap-1">
                    <HeartHandshake className="w-3.5 h-3.5" /> FamilyLink
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {language === 'hi'
                    ? 'मानवीय पहचान सत्यापन के साथ गोपनीय लापता व्यक्ति मिलान'
                    : 'Masked missing-person matching with human identity sign-off'}
                </div>
              </button>
            </div>
          </div>

          {/* Official NDMA SACHET Alerts Feed */}
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F28C38]" />
                <span>{language === 'hi' ? 'आधिकारिक NDMA SACHET अलर्ट' : 'Official NDMA SACHET Alerts'}</span>
              </h3>
              <EvidenceBadge status={indiaSources?.staleSnapshotNotice ? 'Stale' : 'Official source'} />
            </div>

            {indiaSources?.staleSnapshotNotice && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                {indiaSources.staleSnapshotNotice}
              </p>
            )}

            {matchedAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'hi'
                  ? `इस क्षेत्र के लिए ${formatTimestamp(indiaSources?.retrievedAt, language)} पर कोई सक्रिय NDMA SACHET CAP अलर्ट नहीं मिला।`
                  : `No active NDMA SACHET CAP alerts returned for this zone at ${formatTimestamp(indiaSources?.retrievedAt, language)}.`}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {matchedAlerts.slice(0, 6).map((al) => {
                  const normalized = getEnglishAlertSummary(al, language);
                  const displayWarning = normalized.summary;
                  return (
                    <div
                      key={al.identifier}
                      className="p-3 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#102A43] dark:text-white">
                          {normalized.disasterType} ({al.severity})
                        </span>
                        <span className="text-xs font-semibold text-[#087E8B]">
                          {normalized.alertSource}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {normalized.areaDescription}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {displayWarning}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {al.effectiveEndTime
                            ? `${language === 'hi' ? 'मान्य समय:' : 'Valid till'} ${al.effectiveEndTime}`
                            : al.feedChannel || 'NDMA SACHET CAP'}
                        </span>
                        {al.sourceUrl && (
                          <a
                            href={al.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                          >
                            <span>{language === 'hi' ? 'आधिकारिक CAP' : 'Official CAP'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      {language === 'en' && normalized.hasRegionalOriginal && normalized.originalText && (
                        <details className="text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                          <summary className="cursor-pointer font-medium text-[#087E8B] dark:text-[#12A6A0] hover:underline">
                            Original regional bulletin
                          </summary>
                          <p className="mt-1 p-2 rounded bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
                            {normalized.originalText}
                          </p>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Hospitals Clarity Reminder */}
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 flex items-start gap-3">
            <Building2 className="w-5 h-5 text-[#087E8B] shrink-0 mt-0.5" />
            <p className="text-xs text-slate-600 dark:text-slate-300">{t(language, 'unverifiedWarning')}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
