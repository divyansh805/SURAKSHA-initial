import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BedDouble,
  BellRing,
  Building2,
  CheckCircle2,
  Clock,
  Languages,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatLocalizedNumber,
  translateAvailability,
  translateCareCategory,
  translateCarePriority,
  translateCareStatus,
  translateOperationalStatus,
  translateRescueCategory,
  translateUrgency,
} from '../../i18n/translations';
import {
  acknowledgeHospitalReferral,
  createCareClockRecord,
  fetchCareClockData,
  fetchHospitalOverview,
  updateCareClockStatus,
} from '../../services/surakshaApi';
import type {
  CareClockAlert,
  CareClockCategory,
  CareClockPriority,
  CareClockRecord,
  CareClockStatus,
  HospitalIncomingReferral,
  HospitalOverviewPayload,
  StaffUser,
  SupportedLanguage,
} from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { SurakshaLogo } from '../ui/SurakshaLogo';

interface HospitalCareClockViewProps {
  user: StaffUser;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => Promise<void>;
  trainingIncidentId?: string | null;
  topBanner?: React.ReactNode;
}

const CARE_CATEGORIES: CareClockCategory[] = [
  'Dialysis',
  'Oxygen dependency',
  'Insulin / Cold-chain',
  'Maternal & prenatal care',
  'Post-op / Critical follow-up',
];

const PERMITTED_STATUS_VALUES: CareClockStatus[] = [
  'due_now',
  'due_soon',
  'scheduled',
  'under_clinical_review',
  'completed',
  'interrupted',
];

function formatCountdown(
  dueAtIso: string,
  nowMs: number,
  lang: SupportedLanguage
): {
  label: string;
  tone: 'red' | 'orange' | 'teal';
  isOverdue: boolean;
} {
  const hi = lang === 'hi';
  const diffMs = Date.parse(dueAtIso) - nowMs;
  if (Number.isNaN(diffMs)) {
    return { label: hi ? 'समय उपलब्ध नहीं' : 'Time unavailable', tone: 'orange', isOverdue: false };
  }
  if (diffMs < 0) {
    const overdueMin = Math.floor(Math.abs(diffMs) / 60000);
    const hrs = Math.floor(overdueMin / 60);
    const mins = overdueMin % 60;
    return {
      label: hi
        ? `समय सीमा ${hrs}घं ${String(mins).padStart(2, '0')}मि पार`
        : `Overdue ${hrs}h ${String(mins).padStart(2, '0')}m`,
      tone: 'red',
      isOverdue: true,
    };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const label = hi
    ? `${pad(hrs)}घं ${pad(mins)}मि ${pad(secs)}से`
    : `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
  const tone = hrs < 2 ? 'red' : hrs < 6 ? 'orange' : 'teal';
  return { label, tone, isOverdue: false };
}

function priorityStyle(priority: CareClockPriority): string {
  if (priority === 'critical') return 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30';
  if (priority === 'urgent') return 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30';
  return 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] border-[#087E8B]/25';
}

function statusBadgeStyle(status: CareClockStatus): string {
  if (status === 'completed') return 'bg-[#26966F]/12 text-[#1E7A5A] dark:text-[#6EE7B7] border-[#26966F]/30';
  if (status === 'interrupted' || status === 'due_now') {
    return 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30';
  }
  if (status === 'due_soon' || status === 'under_clinical_review') {
    return 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30';
  }
  return 'bg-slate-100 dark:bg-[#173B57] text-[#102A43] dark:text-slate-200 border-slate-200 dark:border-[#234B6E]';
}

export const HospitalCareClockView: React.FC<HospitalCareClockViewProps> = ({
  user,
  darkMode,
  onToggleDarkMode,
  onLogout,
  trainingIncidentId = null,
  topBanner,
}) => {
  const { language, setLanguage, tr } = useLanguage();
  const hi = language === 'hi';
  const prefersReduced = useReducedMotion();

  const [overview, setOverview] = useState<HospitalOverviewPayload | null>(null);
  const [records, setRecords] = useState<CareClockRecord[]>([]);
  const [alerts, setAlerts] = useState<CareClockAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | CareClockPriority>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CareClockStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hospitalDirSearch, setHospitalDirSearch] = useState('');

  // Status update state
  const [nextStatus, setNextStatus] = useState<CareClockStatus>('under_clinical_review');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Compact CareClock entry form (strictly scoped to logged-in hospital)
  const [showAddForm, setShowAddForm] = useState(false);
  const [maskedPatientRef, setMaskedPatientRef] = useState('');
  const [careCategory, setCareCategory] = useState<CareClockCategory>('Dialysis');
  const [priority, setPriority] = useState<CareClockPriority>('critical');
  const [hoursUntilDue, setHoursUntilDue] = useState('2');
  const [supplyDependency, setSupplyDependency] = useState('');
  const [assignedClinician, setAssignedClinician] = useState('');
  const [clinicianNotes, setClinicianNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  const patientInputRef = useRef<HTMLInputElement | null>(null);

  const loadRecords = useCallback(
    async (mode: boolean | 'background' = false) => {
      if (mode === true) setRefreshing(true);
      else if (mode === false) setLoading(true);
      if (mode !== 'background') setErrorMsg(null);
      try {
        const [ccRes, ovRes] = await Promise.all([
          fetchCareClockData(trainingIncidentId),
          fetchHospitalOverview(trainingIncidentId).catch(() => null),
        ]);
        setRecords(ccRes.records);
        setAlerts(ccRes.alerts);
        if (ovRes) setOverview(ovRes);
      } catch (err) {
        if (mode !== 'background') {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : tr('Unable to load CareClock queue.', 'CareClock कतार लोड नहीं हो सकी।')
          );
        }
      } finally {
        if (mode !== 'background') {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [trainingIncidentId, tr]
  );

  useEffect(() => {
    void loadRecords(false);
  }, [loadRecords]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadRecords('background');
    }, 6_000);
    return () => window.clearInterval(timer);
  }, [loadRecords]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const openCompactRegistrationForm = () => {
    setShowAddForm(true);
    window.setTimeout(() => patientInputRef.current?.focus(), 60);
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (priorityFilter !== 'all' && rec.priority !== priorityFilter) return false;
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (!q) return true;
      return (
        rec.maskedPatientRef.toLowerCase().includes(q) ||
        rec.careCategory.toLowerCase().includes(q) ||
        rec.assignedClinician.toLowerCase().includes(q) ||
        rec.clinicianNotes.toLowerCase().includes(q)
      );
    });
  }, [records, priorityFilter, statusFilter, searchQuery]);

  const filteredRegionalHospitals = useMemo(() => {
    const items = overview?.regionalHospitals || [];
    const q = hospitalDirSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      return (
        item.name.toLowerCase().includes(q) ||
        (item.hospitalType || '').toLowerCase().includes(q) ||
        item.districtName.toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q) ||
        (item.facilities || '').toLowerCase().includes(q) ||
        (item.specialties || '').toLowerCase().includes(q)
      );
    });
  }, [overview?.regionalHospitals, hospitalDirSearch]);

  const selectedRecord = useMemo(
    () =>
      filteredRecords.find((r) => r.id === selectedId) ||
      records.find((r) => r.id === selectedId) ||
      filteredRecords[0] ||
      null,
    [filteredRecords, records, selectedId]
  );

  useEffect(() => {
    if (selectedRecord) {
      setNextStatus(selectedRecord.status);
    }
  }, [selectedRecord?.id, selectedRecord?.status]);

  const metrics = useMemo(() => {
    let activeTotal = 0;
    let criticalCount = 0;
    let urgentCount = 0;
    let stableCount = 0;
    let overdueOrApproaching = 0;
    let completedCount = 0;

    for (const r of records) {
      if (r.status === 'completed') {
        completedCount += 1;
        continue;
      }
      activeTotal += 1;
      if (r.priority === 'critical') criticalCount += 1;
      else if (r.priority === 'urgent') urgentCount += 1;
      else stableCount += 1;

      const diff = Date.parse(r.dueAt) - nowMs;
      if (r.status === 'due_now' || r.status === 'interrupted' || (!Number.isNaN(diff) && diff <= 2 * 3_600_000)) {
        overdueOrApproaching += 1;
      }
    }

    return {
      total: records.length,
      activeTotal,
      criticalCount,
      urgentCount,
      stableCount,
      overdueOrApproaching,
      completedCount,
    };
  }, [records, nowMs]);

  const applyCareClockTransition = async (targetStatus: CareClockStatus, note?: string) => {
    if (!selectedRecord) return;
    setUpdatingStatus(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateCareClockStatus(selectedRecord.id, targetStatus, note?.trim() || undefined);
      setStatusNote('');
      setNextStatus(targetStatus);
      setSuccessMsg(
        hi
          ? `${selectedRecord.maskedPatientRef} की स्थिति "${translateCareStatus('hi', targetStatus)}" अपडेट की गई।`
          : `Updated ${selectedRecord.maskedPatientRef} status to ${translateCareStatus('en', targetStatus)}.`
      );
      await loadRecords(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to update patient status.', 'रोगी की स्थिति अपडेट नहीं हो सकी।')
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    await applyCareClockTransition(nextStatus, statusNote);
  };

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maskedPatientRef.trim()) {
      setErrorMsg(
        tr(
          'Enter a masked patient reference ID (never full Aadhaar or unmasked identifiers).',
          'मास्क की गई रोगी संदर्भ आईडी दर्ज करें (कभी पूरा नाम या आधार न दर्ज करें)।'
        )
      );
      return;
    }
    setCreating(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const hrs = Math.max(0.25, Number(hoursUntilDue) || 2);
      const dueAt = new Date(Date.now() + hrs * 3_600_000).toISOString();
      const res = await createCareClockRecord({
        incidentId: trainingIncidentId ?? null,
        maskedPatientRef: maskedPatientRef.trim(),
        facilityId: user.hospitalFacilityId || 'CUSTOM',
        facilityName: user.organization,
        stateName: user.stateName,
        district: user.districtName,
        careCategory,
        priority,
        dueAt,
        supplyDependency: supplyDependency.trim() || tr('Hospital clinical supply', 'अस्पताल नैदानिक आपूर्ति'),
        clinicianNotes: clinicianNotes.trim(),
        assignedClinician: assignedClinician.trim() || user.fullName,
      });
      setMaskedPatientRef('');
      setClinicianNotes('');
      setSupplyDependency('');
      setShowAddForm(false);
      setSelectedId(res.record.id);
      setSuccessMsg(
        hi
          ? `${user.organization} के लिए CareClock रिकॉर्ड (${res.record.maskedPatientRef}) सफलतापूर्वक दर्ज किया गया।`
          : `Registered CareClock continuity entry (${res.record.maskedPatientRef}) for ${user.organization}.`
      );
      await loadRecords(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to register CareClock entry.', 'CareClock रिकॉर्ड सहेजा नहीं जा सका।')
      );
    } finally {
      setCreating(false);
    }
  };

  const handleAcknowledgeReferral = async (referral: HospitalIncomingReferral) => {
    setAcknowledgingId(referral.requestId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await acknowledgeHospitalReferral(referral.requestId, trainingIncidentId);
      setSelectedId(res.careClockRecord.id);
      setSuccessMsg(
        res.alreadyAcknowledged
          ? tr(
              `Request ${referral.referenceCode} is already linked in your CareClock queue (${res.careClockRecord.maskedPatientRef}).`,
              `अनुरोध ${referral.referenceCode} पहले से आपके CareClock कतार (${res.careClockRecord.maskedPatientRef}) में जुड़ा है।`
            )
          : tr(
              `Acknowledged ${referral.referenceCode} and added ${res.careClockRecord.maskedPatientRef} to your CareClock queue.`,
              `${referral.referenceCode} की प्रारंभिक पुष्टि हो गई और ${res.careClockRecord.maskedPatientRef} को CareClock कतार में जोड़ा गया।`
            )
      );
      await loadRecords(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to acknowledge incoming referral request.', 'प्राप्त रेफरल अनुरोध की पुष्टि नहीं हो सकी।')
      );
    } finally {
      setAcknowledgingId(null);
    }
  };

  const hosp = overview?.hospital;
  const distCtx = overview?.districtContext;
  const notRecordedText = tr('Not recorded', 'दर्ज नहीं');

  return (
    <div className="min-h-screen bg-[#F4F7FA] dark:bg-[#0B1929] text-[#102A43] dark:text-white flex flex-col">
      {/* Restricted Top Header — Hospital CareClock Only */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0D2134]/95 backdrop-blur-md border-b border-[#DCE6EE] dark:border-[#1E3F5E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <SurakshaLogo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  {tr('SURAKSHA · Hospital Staff CareClock Desk', 'SURAKSHA · अस्पताल स्टाफ CareClock डेस्क')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-bold normal-case ${
                    trainingIncidentId
                      ? 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/35'
                      : 'bg-[#26966F]/10 text-[#1E7A5A] dark:text-[#6EE7B7] border-[#26966F]/25'
                  }`}
                >
                  {trainingIncidentId
                    ? tr('Simulated Demo · Chamoli Exercise', 'सिम्युलेटेड डेमो · चमोली अभ्यास')
                    : tr('Recorded / Staff Updated', 'अस्पताल स्टाफ द्वारा अद्यतन')}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#102A43] dark:text-white truncate mt-0.5">
                {hosp?.name || user.organization}
              </h1>
              <div className="text-sm text-slate-600 dark:text-slate-300 truncate">
                {tr('Authorised Hospital Scope:', 'अधिकृत अस्पताल क्षेत्र:')}{' '}
                <strong className="text-[#102A43] dark:text-white">
                  {hosp?.districtName || user.districtName}, {hosp?.stateName || user.stateName}
                </strong>{' '}
                · {tr('Signed in as', 'लॉगिन उपयोगकर्ता')}{' '}
                <strong className="text-[#102A43] dark:text-white">{user.fullName}</strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => (showAddForm ? setShowAddForm(false) : openCompactRegistrationForm())}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>
                {showAddForm
                  ? tr('Close Form', 'फ़ॉर्म बंद करें')
                  : tr('Register Patient Continuity', 'नया रोगी रिकॉर्ड जोड़ें')}
              </span>
            </button>

            {/* Bilingual Language Switcher */}
            <div
              role="group"
              aria-label={tr('Select language', 'भाषा चुनें')}
              className="inline-flex items-center rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#102A43] p-1"
            >
              <Languages className="w-4 h-4 text-[#087E8B] dark:text-[#12A6A0] ml-2 mr-1.5" />
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  language === 'en'
                    ? 'bg-[#087E8B] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                  language === 'hi'
                    ? 'bg-[#087E8B] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
                }`}
              >
                हिन्दी
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadRecords(true)}
              aria-label={tr('Refresh CareClock queue', 'CareClock कतार रीफ़्रेश करें')}
              className="p-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-slate-700 dark:text-slate-200 hover:border-[#087E8B]"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#087E8B]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={tr('Toggle theme', 'थीम बदलें')}
              className="p-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-slate-700 dark:text-slate-200 hover:border-[#087E8B]"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#F28C38]" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#D94B4B]/35 bg-[#D94B4B]/8 hover:bg-[#D94B4B]/15 text-[#B91C1C] dark:text-[#FCA5A5] text-sm font-semibold whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>{tr('Sign Out', 'लॉग आउट')}</span>
            </button>
          </div>
        </div>
      </header>

      {topBanner}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Privacy & Strict Single-Hospital Scope Notice */}
        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex items-center gap-2.5 font-medium text-[#102A43] dark:text-slate-200">
            <ShieldCheck className="w-4 h-4 text-[#087E8B] shrink-0" />
            <span>
              {hi ? (
                <>
                  अस्पताल-सीमित कार्यक्षेत्र: यहाँ केवल <strong>{hosp?.name || user.organization}</strong> से जुड़े रोगी CareClock रिकॉर्ड दिखते हैं; नीचे क्षेत्रीय अस्पताल निर्देशिका केवल सार्वजनिक विवरण दिखाती है।
                </>
              ) : (
                <>
                  Hospital-Isolated CareClock Desk: patient continuity records belong strictly to{' '}
                  <strong>{hosp?.name || user.organization}</strong>; the regional directory below shows verified hospital facts only.
                </>
              )}
            </span>
          </div>
          {alerts.length > 0 && (
            <span className="text-[#D94B4B] font-bold tabular-nums text-sm">
              {hi
                ? `${alerts.length} सक्रिय जोखिम चेतावनी`
                : `${alerts.length} active at-risk treatment alert(s)`}
            </span>
          )}
        </div>

        {/* Real Scoped Hospital Identity & Operational Profile Card */}
        <motion.section
          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReduced ? 0 : 0.2 }}
          aria-label={tr('Hospital Operational Profile', 'अस्पताल संचालन विवरण')}
          className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-[#1E3A56] pb-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-bold text-[#102A43] dark:text-white tracking-tight">
                    {hosp?.name || user.organization}
                  </h2>
                  {hosp?.sourceLabel && (
                    <span className="px-2.5 py-0.5 rounded-md border border-[#087E8B]/25 bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] text-xs font-semibold">
                      {hi ? 'सत्यापित निर्देशिका विवरण' : hosp.sourceLabel}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-600 dark:text-slate-300 mt-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#087E8B] shrink-0" />
                    <span>
                      {hosp?.address ? `${hosp.address}, ` : ''}
                      {hosp?.districtName || user.districtName}, {hosp?.stateName || user.stateName}
                      {hosp?.pincode ? ` — ${hosp.pincode}` : ''}
                    </span>
                  </span>
                  {hosp?.phone ? (
                    <a
                      href={`tel:${hosp.phone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1.5 tabular-nums font-semibold text-[#087E8B] dark:text-[#5EEAD4] hover:underline"
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>{hosp.phone}</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>{tr('Contact number unavailable', 'संपर्क नंबर उपलब्ध नहीं')}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {tr('Last Updated', 'अंतिम अपडेट')}
              </div>
              <div className="text-sm font-semibold text-[#102A43] dark:text-slate-200 tabular-nums mt-0.5">
                {hosp?.lastUpdatedAt ? formatTimestamp(hosp.lastUpdatedAt, language) : notRecordedText}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E]">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {tr('Hospital Type', 'अस्पताल प्रकार')}
              </div>
              <div
                className={`text-sm mt-1 ${
                  hosp?.hospitalType
                    ? 'font-bold text-[#102A43] dark:text-white'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }`}
              >
                {hosp?.hospitalType || notRecordedText}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <BedDouble className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{tr('Total Beds', 'कुल बेड')}</span>
              </div>
              <div
                className={`text-sm tabular-nums mt-1 ${
                  hosp?.totalBeds !== null && hosp?.totalBeds !== undefined
                    ? 'font-bold text-[#102A43] dark:text-white'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }`}
              >
                {hosp?.totalBeds !== null && hosp?.totalBeds !== undefined
                  ? formatLocalizedNumber(hosp.totalBeds, language)
                  : notRecordedText}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E]">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {tr('ICU / Vacant Beds', 'ICU / रिक्त बेड')}
              </div>
              <div
                className={`text-sm tabular-nums mt-1 ${
                  (hosp?.icuBedsAvailable !== null && hosp?.icuBedsAvailable !== undefined) ||
                  (hosp?.vacantBeds !== null && hosp?.vacantBeds !== undefined)
                    ? 'font-bold text-[#102A43] dark:text-white'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }`}
              >
                {hosp?.icuBedsAvailable !== null && hosp?.icuBedsAvailable !== undefined
                  ? hosp.icuBedsTotal !== null && hosp.icuBedsTotal !== undefined
                    ? `${formatLocalizedNumber(hosp.icuBedsAvailable, language)} / ${formatLocalizedNumber(hosp.icuBedsTotal, language)}`
                    : formatLocalizedNumber(hosp.icuBedsAvailable, language)
                  : hosp?.vacantBeds !== null && hosp?.vacantBeds !== undefined
                    ? `${formatLocalizedNumber(hosp.vacantBeds, language)} ${tr('vacant', 'रिक्त')}`
                    : notRecordedText}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Wind className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{tr('Oxygen Supply', 'ऑक्सीजन स्थिति')}</span>
              </div>
              <div
                className={`text-sm tabular-nums mt-1 ${
                  hosp?.oxygenAvailableHours != null || (hosp?.oxygenStatus && hosp.oxygenStatus !== 'unknown')
                    ? 'font-bold text-[#102A43] dark:text-white'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }`}
              >
                {hosp?.oxygenAvailableHours !== null && hosp?.oxygenAvailableHours !== undefined
                  ? `${hosp.oxygenAvailableHours} ${tr('hrs reserve', 'घंटे शेष')}`
                  : translateAvailability(language, hosp?.oxygenStatus ?? null)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E]">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {tr('Dialysis Capacity', 'डायलिसिस क्षमता')}
              </div>
              <div
                className={`text-sm tabular-nums mt-1 ${
                  hosp?.dialysisStations != null || (hosp?.dialysisStatus && hosp.dialysisStatus !== 'unknown')
                    ? 'font-bold text-[#102A43] dark:text-white'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }`}
              >
                {hosp?.dialysisStations !== null && hosp?.dialysisStations !== undefined
                  ? `${formatLocalizedNumber(hosp.dialysisStations, language)} ${tr('stations', 'इकाइयाँ')}`
                  : translateAvailability(language, hosp?.dialysisStatus ?? null)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Activity className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{tr('Operational Status', 'संचालन स्थिति')}</span>
              </div>
              <div className="text-sm font-bold text-[#102A43] dark:text-white mt-1">
                {translateOperationalStatus(language, hosp?.operationalStatus)}
              </div>
            </div>
          </div>

          {(hosp?.facilities || hosp?.specialties) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 bg-[#F4F7FA] dark:bg-[#0D2134] rounded-xl px-3.5 py-2.5 border border-slate-200/70 dark:border-[#234B6E]">
              {hosp?.facilities && (
                <span>
                  <strong className="text-[#102A43] dark:text-white">{tr('Facilities:', 'सुविधाएँ:')}</strong>{' '}
                  {hosp.facilities}
                </span>
              )}
              {hosp?.specialties && (
                <span>
                  <strong className="text-[#102A43] dark:text-white">{tr('Specialties:', 'विशेषज्ञताएँ:')}</strong>{' '}
                  {hosp.specialties}
                </span>
              )}
            </div>
          )}

          {/* Real District Public Health Context + Scoped Hospital Dependencies */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300">
            <div>
              {overview && overview.dependencies.length > 0 ? (
                <span>
                  <strong className="text-[#102A43] dark:text-white">
                    {tr('Recorded Hospital Dependencies:', 'अस्पताल आपूर्ति निर्भरता:')}
                  </strong>{' '}
                  {overview.dependencies
                    .slice(0, 3)
                    .map(
                      (d) =>
                        `${d.supplierOrAssetName} (${d.reserveHours !== null ? `${d.reserveHours}h` : d.status})`
                    )
                    .join(' · ')}
                </span>
              ) : (
                <span>
                  {tr(
                    'No active oxygen, power, or corridor disruptions logged for this hospital.',
                    'इस अस्पताल के लिए कोई सक्रिय ऑक्सीजन, बिजली या मार्ग बाधा दर्ज नहीं है।'
                  )}
                </span>
              )}
            </div>
            {distCtx?.connected && (
              <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                <strong className="text-[#087E8B] dark:text-[#12A6A0]">
                  {distCtx.districtName} {tr('Public Health Baseline:', 'जिला स्वास्थ्य आधारभूत संरचना:')}
                </strong>{' '}
                {distCtx.districtHospitals !== null
                  ? `${distCtx.districtHospitals} ${tr('District Hospitals', 'जिला अस्पताल')} · `
                  : ''}
                {distCtx.chcsTotal !== null ? `${distCtx.chcsTotal} ${tr('CHCs', 'CHC')} · ` : ''}
                {distCtx.phcsTotal !== null ? `${distCtx.phcsTotal} ${tr('PHCs', 'PHC')}` : ''}
                {distCtx.nhmStateAmbulancesTotal !== null
                  ? ` · ${formatLocalizedNumber(distCtx.nhmStateAmbulancesTotal, language)} ${tr('State NHM Ambulances', 'राज्य NHM एम्बुलेंस')}`
                  : ''}
              </div>
            )}
          </div>
        </motion.section>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-sm font-semibold text-[#B91C1C] dark:text-[#FCA5A5] flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-4 rounded-xl bg-[#26966F]/10 border border-[#26966F]/30 text-sm font-semibold text-[#1F7D5C] dark:text-[#6EE7B7] flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Incoming Care / Referral Requests (Strictly Scoped Medical Requests Only) */}
        <section
          aria-label={tr('Incoming Care / Referral Requests', 'प्राप्त चिकित्सा / रेफरल अनुरोध')}
          className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 space-y-3.5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-[#1E3A56] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#D94B4B]/10 text-[#D94B4B] flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                  <span>{tr('Incoming Care / Referral Requests', 'प्राप्त चिकित्सा / रेफरल अनुरोध')}</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] text-xs font-bold tabular-nums">
                    {(overview?.incomingReferrals || []).length}
                  </span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {tr(
                    'Relevant regional medical, oxygen, dialysis, and maternal requests routed to your hospital. Add confirmed intakes straight into CareClock.',
                    'आपके अस्पताल से जुड़े क्षेत्रीय चिकित्सा, ऑक्सीजन, डायलिसिस और मातृ देखभाल अनुरोध। पुष्टि करके इन्हें सीधे CareClock कतार में जोड़ें।'
                  )}
                </p>
              </div>
            </div>
          </div>

          {(overview?.incomingReferrals || []).length === 0 ? (
            <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E] px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
              {tr(
                'No incoming regional medical care or referral requests at this time.',
                'इस समय कोई क्षेत्रीय चिकित्सा या रेफरल अनुरोध प्राप्त नहीं हुआ है।'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(overview?.incomingReferrals || []).map((ref) => (
                <div
                  key={ref.requestId}
                  className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#102A43] dark:text-white tabular-nums">
                          {ref.referenceCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-xs font-bold uppercase ${
                            ref.urgency === 'critical'
                              ? 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30'
                              : ref.urgency === 'high'
                                ? 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30'
                                : 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] border-[#087E8B]/25'
                          }`}
                        >
                          {translateUrgency(language, ref.urgency)}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${
                          ref.acknowledged
                            ? 'bg-[#26966F]/12 text-[#1E7A5A] dark:text-[#6EE7B7] border-[#26966F]/30'
                            : 'bg-[#F28C38]/12 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30'
                        }`}
                      >
                        {ref.acknowledged
                          ? tr('Added to CareClock', 'CareClock में जोड़ा गया')
                          : tr('Needs Hospital Review', 'अस्पताल समीक्षा आवश्यक')}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-[#087E8B] dark:text-[#12A6A0]">
                      {translateRescueCategory(language, ref.category)}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {ref.zoneName}, {ref.district}
                      </span>
                      <span className="tabular-nums text-slate-500 dark:text-slate-400">
                        {formatTimestamp(ref.createdAt, language)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/80 dark:border-[#1E3A56]">
                    {ref.acknowledged && ref.linkedCareClockId ? (
                      <button
                        type="button"
                        onClick={() => setSelectedId(ref.linkedCareClockId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#26966F]/40 bg-white dark:bg-[#102A43] text-[#1E7A5A] dark:text-[#6EE7B7] text-xs font-bold hover:border-[#26966F]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{tr('View Linked CareClock Case', 'CareClock में केस देखें')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={acknowledgingId === ref.requestId}
                        onClick={() => void handleAcknowledgeReferral(ref)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#087E8B] hover:bg-[#066974] disabled:opacity-60 text-white text-xs font-bold transition-colors"
                      >
                        <span>
                          {acknowledgingId === ref.requestId
                            ? tr('Adding to CareClock...', 'CareClock में जोड़ा जा रहा है...')
                            : tr('Acknowledge & Add to CareClock', 'प्रारंभिक पुष्टि करें और CareClock में जोड़ें')}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Compact Registration Form (Collapsible Drawer/Card) */}
        {showAddForm && (
          <form
            onSubmit={handleCreateRecord}
            className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#087E8B]/45 p-5 space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#234B6E] pb-3">
              <div>
                <h2 className="text-base font-bold text-[#102A43] dark:text-white">
                  {tr('Register Patient Continuity Window', 'रोगी निरंतरता समय-सीमा दर्ज करें')} ·{' '}
                  {hosp?.name || user.organization}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                  {tr(
                    'Use masked pseudonymous patient/request IDs only (e.g., PT-408). Never store unmasked Aadhaar or full names.',
                    'केवल मास्क की गई रोगी संदर्भ आईडी का उपयोग करें (जैसे PT-408)। कभी पूरा नाम या आधार न लिखें।'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                aria-label={tr('Close registration form', 'पंजीकरण फ़ॉर्म बंद करें')}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#173B57] hover:text-[#102A43] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Masked Patient Ref ID *', 'मास्क रोगी संदर्भ आईडी *')}
                </label>
                <input
                  ref={patientInputRef}
                  type="text"
                  required
                  value={maskedPatientRef}
                  onChange={(e) => setMaskedPatientRef(e.target.value)}
                  placeholder={tr('e.g. PT-408 / Ward-2', 'जैसे PT-408 / वार्ड-2')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Care Category', 'उपचार श्रेणी')}
                </label>
                <select
                  value={careCategory}
                  onChange={(e) => setCareCategory(e.target.value as CareClockCategory)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                >
                  {CARE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {translateCareCategory(language, c)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Clinical Priority', 'प्राथमिकता स्तर')}
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as CareClockPriority)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                >
                  <option value="critical">{translateCarePriority(language, 'critical')}</option>
                  <option value="urgent">{translateCarePriority(language, 'urgent')}</option>
                  <option value="standard">{translateCarePriority(language, 'standard')}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Hours Until Due *', 'उपचार शेष घंटे *')}
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  required
                  value={hoursUntilDue}
                  onChange={(e) => setHoursUntilDue(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Supply / Power Dependency', 'आपूर्ति / बिजली निर्भरता')}
                </label>
                <input
                  type="text"
                  value={supplyDependency}
                  onChange={(e) => setSupplyDependency(e.target.value)}
                  placeholder={tr('e.g. Medical Oxygen / RO Water', 'जैसे मेडिकल ऑक्सीजन / RO पानी')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Assigned Clinician', 'नियुक्त चिकित्सक')}
                </label>
                <input
                  type="text"
                  value={assignedClinician}
                  onChange={(e) => setAssignedClinician(e.target.value)}
                  placeholder={user.fullName}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Clinical / Ward Handover Notes', 'नैदानिक / वार्ड नोट्स')}
                </label>
                <input
                  type="text"
                  value={clinicianNotes}
                  onChange={(e) => setClinicianNotes(e.target.value)}
                  placeholder={tr(
                    'Short ward, oxygen, or dialysis continuity instructions',
                    'वार्ड, ऑक्सीजन या डायलिसिस निरंतरता संबंधी संक्षिप्त निर्देश'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#234B6E] text-sm font-semibold"
              >
                {tr('Cancel', 'रद्द करें')}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold"
              >
                {creating
                  ? tr('Saving...', 'सहेजा जा रहा है...')
                  : tr('Save CareClock Record', 'CareClock रिकॉर्ड सहेजें')}
              </button>
            </div>
          </form>
        )}

        {/* CareClock Real KPI Summary Strip (5 indicators computed from real records) */}
        <section
          aria-label={tr('CareClock Queue Indicators', 'CareClock संकेतक')}
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5"
        >
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4">
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {tr('Active Care Records', 'सक्रिय रोगी रिकॉर्ड')}
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
              {formatLocalizedNumber(metrics.activeTotal, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {hi
                ? `कुल ${metrics.total} · ${metrics.completedCount} पूर्ण`
                : `${metrics.total} total · ${metrics.completedCount} completed`}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4">
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {tr('Critical Cases', 'अति गंभीर मामले')}
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#D94B4B] tabular-nums mt-1">
              {formatLocalizedNumber(metrics.criticalCount, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr('Immediate life-support risk', 'तत्काल जीवन-रक्षक देखभाल')}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4">
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {tr('Urgent Cases', 'तत्काल मामले')}
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#F28C38] tabular-nums mt-1">
              {formatLocalizedNumber(metrics.urgentCount, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr('Time-sensitive continuity', 'समयबद्ध उपचार आवश्यक')}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4">
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {tr('Stable / Standard', 'स्थिर / सामान्य')}
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#26966F] dark:text-[#3FC093] tabular-nums mt-1">
              {formatLocalizedNumber(metrics.stableCount, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr('Scheduled ward follow-up', 'निर्धारित वार्ड फ़ॉलो-अप')}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4 col-span-2 sm:col-span-1">
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {tr('Overdue / < 2h Due', 'समय-सीमा निकट (<2घं)')}
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums mt-1">
              {formatLocalizedNumber(metrics.overdueOrApproaching, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr('Needs active shift check', 'सक्रिय शिफ्ट जाँच आवश्यक')}
            </div>
          </div>
        </section>

        {/* Queue Filters */}
        <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(
                'Search patient ref ID, category, clinician...',
                'रोगी आईडी, श्रेणी या चिकित्सक खोजें...'
              )}
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | CareClockPriority)}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
          >
            <option value="all">{tr('All Priorities', 'सभी प्राथमिकताएँ')}</option>
            <option value="critical">{translateCarePriority(language, 'critical')}</option>
            <option value="urgent">{translateCarePriority(language, 'urgent')}</option>
            <option value="standard">{translateCarePriority(language, 'standard')}</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CareClockStatus)}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
          >
            <option value="all">{tr('All Treatment Statuses', 'सभी उपचार स्थितियाँ')}</option>
            {PERMITTED_STATUS_VALUES.map((val) => (
              <option key={val} value={val}>
                {translateCareStatus(language, val)}
              </option>
            ))}
          </select>
        </div>

        {/* Main CareClock Queue & Empty State */}
        {loading ? (
          <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-10 text-center text-base text-slate-600 dark:text-slate-300">
            {tr(
              `Loading real CareClock records and hospital profile for ${user.organization}...`,
              `${user.organization} के लिए वास्तविक CareClock कतार और अस्पताल विवरण लोड हो रहे हैं...`
            )}
          </div>
        ) : records.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] text-xs font-bold">
                <Clock className="w-4 h-4" />
                <span>{tr('Hospital Queue Status: 0 Active Entries', 'कतार स्थिति: 0 सक्रिय रिकॉर्ड')}</span>
              </div>
              <h2 className="text-xl font-bold text-[#102A43] dark:text-white">
                {hi
                  ? `${hosp?.name || user.organization} के लिए अभी कोई रोगी निरंतरता रिकॉर्ड दर्ज नहीं है`
                  : `No Active CareClock Records Registered for ${hosp?.name || user.organization}`}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {hi
                  ? 'अस्पताल का वास्तविक विवरण ऊपर दिखाया गया है। सुरक्षा कोई भी काल्पनिक या नकली मरीज़ नहीं दिखाता — जब स्टाफ किसी रोगी का उपचार समय-सीमा रिकॉर्ड जोड़ता है, तभी वह इस कतार में दिखता है।'
                  : 'Your hospital directory profile and verified local status appear above. SURAKSHA never displays fabricated patients — the continuity queue populates as soon as duty clinicians log a masked time-critical treatment window.'}
              </p>
              <div className="pt-1 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={openCompactRegistrationForm}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>{tr('Register First Continuity Record', 'पहला निरंतरता रिकॉर्ड दर्ज करें')}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
                {tr('How Hospital Staff Log Continuity Records', 'अस्पताल स्टाफ रिकॉर्ड कैसे दर्ज करें')}
              </h3>
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 list-decimal pl-5">
                <li>
                  {tr(
                    'Assign a masked ward/case code (e.g., PT-408 or Dialysis-Bay-3) — never full names or Aadhaar.',
                    'मास्क की गई आईडी लिखें (जैसे PT-408 या डायलिसिस-बे-3) — पूरा नाम या आधार न लिखें।'
                  )}
                </li>
                <li>
                  {tr(
                    'Choose category (Dialysis, Oxygen, Cold-chain, Maternal, Post-op) and hours until treatment deadline.',
                    'उपचार श्रेणी (डायलिसिस, ऑक्सीजन, कोल्ड-चेन, मातृ देखभाल) और शेष घंटे चुनें।'
                  )}
                </li>
                <li>
                  {tr(
                    'Track live countdowns here and update status transitions during shift handovers.',
                    'यहाँ लाइव काउंटडाउन देखें और शिफ्ट बदलने पर उपचार स्थिति अपडेट करें।'
                  )}
                </li>
              </ol>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Emergency Care Queue */}
            <div className="lg:col-span-7 space-y-3">
              {filteredRecords.length === 0 ? (
                <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-8 text-center text-sm text-slate-600 dark:text-slate-300">
                  {tr(
                    'No CareClock entries match your active filters.',
                    'आपके चुने गए फ़िल्टर से कोई रिकॉर्ड मेल नहीं खाता।'
                  )}
                </div>
              ) : (
                filteredRecords.map((rec) => {
                  const cd = formatCountdown(rec.dueAt, nowMs, language);
                  const isSelected = selectedRecord?.id === rec.id;
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setSelectedId(rec.id)}
                      className={`w-full text-left rounded-2xl border p-4 sm:p-5 transition-all space-y-2.5 ${
                        isSelected
                          ? 'border-[#087E8B] bg-white dark:bg-[#102A43] ring-2 ring-[#087E8B]/20 shadow-sm'
                          : 'border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] hover:border-[#087E8B]/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-bold text-[#102A43] dark:text-white tabular-nums">
                              {rec.maskedPatientRef}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-xs font-bold ${priorityStyle(
                                rec.priority
                              )}`}
                            >
                              {translateCarePriority(language, rec.priority)}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold ${statusBadgeStyle(
                                rec.status
                              )}`}
                            >
                              {translateCareStatus(language, rec.status)}
                            </span>
                          </div>
                          <div className="text-sm font-medium text-[#087E8B] dark:text-[#12A6A0] mt-1.5">
                            {translateCareCategory(language, rec.careCategory)} · {tr('Clinician:', 'चिकित्सक:')}{' '}
                            {rec.assignedClinician || tr('Not assigned', 'नियुक्त नहीं')}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            {tr('Time Remaining', 'शेष समय')}
                          </div>
                          <div
                            className={`text-base font-bold tabular-nums mt-0.5 ${
                              rec.status === 'completed'
                                ? 'text-[#26966F]'
                                : cd.tone === 'red'
                                  ? 'text-[#D94B4B]'
                                  : cd.tone === 'orange'
                                    ? 'text-[#F28C38]'
                                    : 'text-[#087E8B] dark:text-[#12A6A0]'
                            }`}
                          >
                            {rec.status === 'completed' ? tr('Completed', 'पूर्ण') : cd.label}
                          </div>
                        </div>
                      </div>

                      <div className="text-sm text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-[#1E3A56]">
                        <span>
                          {tr('Dependency:', 'निर्भरता:')} {rec.supplyDependency || tr('Not reported', 'दर्ज नहीं')}
                        </span>
                        <span className="tabular-nums text-xs sm:text-[13px] text-slate-500 dark:text-slate-400">
                          {tr('Deadline:', 'समय-सीमा:')} {formatTimestamp(rec.dueAt, language)}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Selected Patient Clinical & Status Update Panel */}
            <div className="lg:col-span-5 rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 space-y-4 lg:sticky lg:top-24">
              {selectedRecord ? (
                <>
                  <div className="border-b border-slate-200 dark:border-[#234B6E] pb-3.5 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                        {tr('Selected CareClock Case', 'चयनित CareClock मामला')}
                      </div>
                      <h2 className="text-xl font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                        {selectedRecord.maskedPatientRef}
                      </h2>
                      <div className="text-sm text-slate-600 dark:text-slate-300">
                        {translateCareCategory(language, selectedRecord.careCategory)} · {selectedRecord.facilityName}
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-bold ${priorityStyle(
                        selectedRecord.priority
                      )}`}
                    >
                      {translateCarePriority(language, selectedRecord.priority)}
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-2.5 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">{tr('Live Countdown', 'लाइव काउंटडाउन')}</span>
                      <span className="font-bold tabular-nums">
                        {selectedRecord.status === 'completed'
                          ? tr('Completed', 'पूर्ण')
                          : formatCountdown(selectedRecord.dueAt, nowMs, language).label}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        {tr('Deadline Timestamp', 'निर्धारित समय-सीमा')}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatTimestamp(selectedRecord.dueAt, language)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        {tr('Assigned Clinician', 'नियुक्त चिकित्सक')}
                      </span>
                      <span className="font-semibold">
                        {selectedRecord.assignedClinician || tr('Not assigned', 'नियुक्त नहीं')}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        {tr('Supply Dependency', 'आपूर्ति निर्भरता')}
                      </span>
                      <span className="font-semibold">
                        {selectedRecord.supplyDependency || tr('Not reported', 'दर्ज नहीं')}
                      </span>
                    </div>
                    <div className="pt-2.5 border-t border-slate-200 dark:border-[#234B6E]">
                      <div className="text-slate-600 dark:text-slate-400 mb-0.5 font-medium">
                        {tr('Clinical Notes', 'नैदानिक नोट्स')}
                      </div>
                      <div className="text-[#102A43] dark:text-slate-200 leading-relaxed">
                        {selectedRecord.clinicianNotes ||
                          tr('No additional clinical notes recorded.', 'कोई अतिरिक्त नैदानिक नोट दर्ज नहीं है।')}
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleStatusUpdate} className="space-y-3 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-bold text-[#102A43] dark:text-white">
                        {tr('Update Treatment / Response Status', 'उपचार / प्रतिक्रिया स्थिति अपडेट करें')}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {trainingIncidentId
                          ? tr('Simulated Demo', 'सिम्युलेटेड डेमो')
                          : tr('Recorded / Staff Updated', 'स्टाफ अद्यतन')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={updatingStatus || selectedRecord.status === 'under_clinical_review'}
                        onClick={() => void applyCareClockTransition('under_clinical_review')}
                        className="px-3 py-2 rounded-xl border border-[#F28C38]/40 bg-[#F28C38]/12 hover:bg-[#F28C38]/20 disabled:opacity-50 text-[#B45309] dark:text-[#FDBA74] text-xs font-bold transition-colors"
                      >
                        {tr('Under Clinical Review', 'नैदानिक समीक्षा में')}
                      </button>
                      <button
                        type="button"
                        disabled={updatingStatus || selectedRecord.status === 'completed'}
                        onClick={() => void applyCareClockTransition('completed')}
                        className="px-3 py-2 rounded-xl border border-[#26966F]/40 bg-[#26966F]/12 hover:bg-[#26966F]/20 disabled:opacity-50 text-[#1E7A5A] dark:text-[#6EE7B7] text-xs font-bold transition-colors"
                      >
                        {tr('Mark Completed', 'पूर्ण चिह्नित करें')}
                      </button>
                    </div>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as CareClockStatus)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-semibold"
                    >
                      {PERMITTED_STATUS_VALUES.map((val) => (
                        <option key={val} value={val}>
                          {translateCareStatus(language, val)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder={tr(
                        'Optional clinician handover note (audit logged)',
                        'वैकल्पिक चिकित्सक हैंडओवर नोट (ऑडिट लॉग में सहेजा जाएगा)'
                      )}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                    <button
                      type="submit"
                      disabled={updatingStatus}
                      className="w-full py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold transition-colors"
                    >
                      {updatingStatus
                        ? tr('Updating Status...', 'स्थिति अपडेट हो रही है...')
                        : tr('Save Patient Status Update', 'रोगी की स्थिति सहेजें')}
                    </button>
                  </form>

                  {selectedRecord.auditHistory.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-200 dark:border-[#234B6E] space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {tr('Recent Audit Trail', 'हालिया ऑडिट विवरण')}
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-2">
                        {selectedRecord.auditHistory.slice(0, 5).map((aud) => (
                          <div
                            key={aud.id}
                            className="p-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] text-xs space-y-0.5"
                          >
                            <div className="font-semibold text-[#102A43] dark:text-slate-200">{aud.action}</div>
                            <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                              {aud.actorName} · {formatTimestamp(aud.timestamp, language)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-sm text-slate-500 py-8 text-center">
                  {tr(
                    'Select a CareClock record to view details and update treatment status.',
                    'विवरण देखने और उपचार स्थिति अपडेट करने के लिए एक CareClock रिकॉर्ड चुनें।'
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Regional Hospitals Directory — Factual Recorded Fields Only */}
        <section
          aria-label={tr('Regional Hospitals Directory', 'क्षेत्रीय अस्पताल निर्देशिका')}
          className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#1E3A56] pb-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center shrink-0">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-[#102A43] dark:text-white">
                    {tr('Regional Hospitals Directory', 'क्षेत्रीय अस्पताल निर्देशिका')}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-md bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] text-xs font-bold tabular-nums">
                    {formatLocalizedNumber(
                      overview?.regionalHospitalsTotal ?? filteredRegionalHospitals.length,
                      language
                    )}
                  </span>
                  <span className="px-2 py-0.5 rounded-md border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {tr('National Directory Reference', 'राष्ट्रीय निर्देशिका संदर्भ')}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                  {hi
                    ? `${hosp?.districtName || user.districtName}, ${hosp?.stateName || user.stateName} क्षेत्र के दर्ज अस्पताल — केवल सत्यापित एवं उपलब्ध तथ्य (कोई अनुमानित क्षमता नहीं)।`
                    : `Recorded hospitals across ${hosp?.districtName || user.districtName}, ${hosp?.stateName || user.stateName} — factual directory fields only, no fabricated capacity counts.`}
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={hospitalDirSearch}
                onChange={(e) => setHospitalDirSearch(e.target.value)}
                placeholder={tr(
                  'Filter regional hospitals...',
                  'क्षेत्रीय अस्पताल खोजें...'
                )}
                className="w-full pl-10 pr-8 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
              />
              {hospitalDirSearch && (
                <button
                  type="button"
                  onClick={() => setHospitalDirSearch('')}
                  aria-label={tr('Clear hospital filter', 'अस्पताल फ़िल्टर साफ़ करें')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {filteredRegionalHospitals.length === 0 ? (
            <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200/80 dark:border-[#234B6E] px-4 py-5 text-sm text-slate-600 dark:text-slate-300 text-center">
              {hospitalDirSearch.trim()
                ? tr('No regional hospitals match your search query.', 'आपकी खोज से कोई क्षेत्रीय अस्पताल मेल नहीं खाता।')
                : tr('No additional regional hospital listings recorded for this district yet.', 'इस जिले के लिए अभी कोई अतिरिक्त क्षेत्रीय अस्पताल सूची दर्ज नहीं है।')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredRegionalHospitals.map((item, idx) => {
                const isVerified =
                  item.verificationStatus &&
                  /verif/i.test(item.verificationStatus);
                const facilitiesSummary = [item.facilities, item.specialties]
                  .filter((v): v is string => Boolean(v && v.trim()))
                  .join(' · ');
                return (
                  <motion.article
                    key={item.id}
                    initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: prefersReduced ? 0 : 0.18, delay: prefersReduced ? 0 : Math.min(idx * 0.025, 0.2) }}
                    className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-3.5 transition-all ${
                      item.isAssignedHospital
                        ? 'border-[#087E8B] bg-[#F4F9FA] dark:bg-[#11314E] ring-1 ring-[#087E8B]/20 shadow-xs'
                        : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F9FBFD] dark:bg-[#0D2134] hover:border-[#087E8B]/55 hover:shadow-xs'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-[15px] font-bold text-[#102A43] dark:text-white leading-snug">
                          {item.name}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {item.isAssignedHospital && (
                            <span className="px-2 py-0.5 rounded-md bg-[#087E8B] text-white text-xs font-bold">
                              {tr('Assigned', 'नियुक्त')}
                            </span>
                          )}
                          {item.verificationStatus && (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${
                                isVerified
                                  ? 'bg-[#26966F]/12 text-[#1E7A5A] dark:text-[#6EE7B7] border-[#26966F]/30'
                                  : 'bg-[#F28C38]/12 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30'
                              }`}
                            >
                              {isVerified
                                ? tr('Verified', 'सत्यापित')
                                : item.verificationStatus}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                        <span className="text-[#087E8B] dark:text-[#5EEAD4]">
                          {item.hospitalType || tr('Hospital type not recorded', 'प्रकार दर्ज नहीं')}
                        </span>
                        {item.distanceKm !== null && item.distanceKm !== undefined && (
                          <span className="inline-flex items-center gap-1 tabular-nums text-slate-600 dark:text-slate-300">
                            <Navigation className="w-3.5 h-3.5 text-[#087E8B]" />
                            <span>
                              {item.distanceKm === 0
                                ? tr('Current hospital', 'वर्तमान अस्पताल')
                                : `${formatLocalizedNumber(item.distanceKm, language)} ${tr('km away', 'किमी दूर')}`}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        <MapPin className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
                        <span>
                          {item.address ? `${item.address}, ` : ''}
                          {item.districtName}, {item.stateName}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2.5 border-t border-slate-200/80 dark:border-[#1E3A56] text-xs sm:text-[13px]">
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
                        {item.phone ? (
                          <a
                            href={`tel:${item.phone.replace(/\s+/g, '')}`}
                            className="font-semibold tabular-nums text-[#087E8B] dark:text-[#5EEAD4] hover:underline"
                          >
                            {item.phone}
                          </a>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            {tr('Contact number unavailable', 'संपर्क नंबर उपलब्ध नहीं')}
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <strong className="text-[#102A43] dark:text-slate-200">
                          {tr('Facilities:', 'सुविधाएँ:')}{' '}
                        </strong>
                        {facilitiesSummary ? (
                          <span>{facilitiesSummary}</span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            {tr('Facilities details not recorded', 'सुविधा विवरण दर्ज नहीं')}
                          </span>
                        )}
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
