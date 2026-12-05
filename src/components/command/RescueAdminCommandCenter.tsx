import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Ambulance,
  Bell,
  CheckCircle2,
  Compass,
  Hospital,
  Languages,
  LogOut,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Route,
  ShieldAlert,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { isValidIndiaCoordinate } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  translateRescueCategory,
  translateRescueStatus,
  translateRescueUnitStatus,
  translateRoadObstruction,
  translateRoadVerification,
  translateUrgency,
} from '../../i18n/translations';
import {
  createRoadDisruption,
  fetchCommandCenterOverview,
  fetchRoadAwareAssistance,
  transitionRescueRequest,
  updateRoadDisruptionStatus,
} from '../../services/surakshaApi';
import type {
  CommandCenterOverviewPayload,
  RequestStatus,
  RescueRequest,
  RescueUnit,
  RoadAwareAssistancePayload,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadDisruptionVerificationStatus,
  StaffUser,
} from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { SurakshaLogo } from '../ui/SurakshaLogo';

interface RescueAdminCommandCenterProps {
  user: StaffUser;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => Promise<void>;
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  trainingIncidentId?: string | null;
  topBanner?: React.ReactNode;
}

type RoadObstructionOption = RoadDisruption['obstructionType'];

const INDIA_CENTER = { lat: 22.5937, lng: 78.9629 };

function roadLineStyle(
  road: RoadDisruption,
  tr: (enText: string, hiText: string) => string
): {
  color: string;
  label: string;
  dashed: boolean;
  badgeTextClass: string;
} {
  if (road.verificationStatus === 'Reopened') {
    return {
      color: '#64748B',
      label: tr('Cleared', 'साफ़ / खुला'),
      dashed: false,
      badgeTextClass: 'text-white',
    };
  }
  if (road.verificationStatus === 'Confirmed blocked') {
    return {
      color: '#D94B4B',
      label: tr('Confirmed Blocked', 'पुष्ट अवरुद्ध'),
      dashed: false,
      badgeTextClass: 'text-white',
    };
  }
  if (
    road.verificationStatus === 'Reported — awaiting verification' ||
    road.verificationStatus === 'Reported blocked' ||
    road.verificationStatus === 'Under verification' ||
    road.verificationStatus === 'Unknown' ||
    road.severity === 'caution'
  ) {
    return {
      color: '#EAB308',
      label: tr('Caution / Unverified', 'सावधानी / असत्यापित'),
      dashed: true,
      badgeTextClass: 'text-[#102A43]',
    };
  }
  return {
    color: '#F28C38',
    label: tr('Partially Open', 'आंशिक खुला'),
    dashed: true,
    badgeTextClass: 'text-white',
  };
}

function requestStatusBadge(status: RequestStatus): string {
  if (status === 'completed') return 'bg-[#26966F]/12 text-[#1E7A5A] dark:text-[#6EE7B7] border-[#26966F]/30';
  if (status === 'rejected') return 'bg-slate-200 dark:bg-[#173B57] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-[#234B6E]';
  if (status === 'submitted') return 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30';
  if (status === 'verified' || status === 'unit_assigned') return 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30';
  return 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#5EEAD4] border-[#087E8B]/30';
}

function CommandPolyline({
  path,
  color,
  dashed = false,
  weight = 5,
  zIndex = 30,
  onClick,
}: {
  path: Array<{ lat: number; lng: number }>;
  color: string;
  dashed?: boolean;
  weight?: number;
  zIndex?: number;
  onClick?: () => void;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || path.length < 2 || typeof google === 'undefined') return;
    const line = new google.maps.Polyline({
      map,
      path,
      strokeColor: color,
      strokeOpacity: dashed ? 0 : 0.92,
      strokeWeight: weight,
      icons: dashed
        ? [
            {
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.92, scale: 3.2 },
              offset: '0',
              repeat: '14px',
            },
          ]
        : undefined,
      zIndex,
    });
    const listener = onClick ? line.addListener('click', onClick) : null;
    return () => {
      listener?.remove();
      line.setMap(null);
    };
  }, [map, path, color, dashed, weight, zIndex, onClick]);
  return null;
}

function CommandMapFocusController({
  points,
}: {
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || points.length === 0 || typeof google === 'undefined') return;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(12);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const pt of points) bounds.extend(pt);
    map.fitBounds(bounds, { top: 56, right: 56, bottom: 56, left: 56 });
  }, [map, points]);
  return null;
}

function playIncomingRequestChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [
      { freq: 587.33, start: 0, dur: 0.14 },
      { freq: 880, start: 0.14, dur: 0.22 },
    ];
    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(t.freq, now + t.start);
      gain.gain.setValueAtTime(0.001, now + t.start);
      gain.gain.exponentialRampToValueAtTime(0.04, now + t.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t.start + t.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore autoplay/WebAudio restrictions cleanly
  }
}

export const RescueAdminCommandCenter: React.FC<RescueAdminCommandCenterProps> = ({
  user,
  darkMode,
  onToggleDarkMode,
  onLogout,
  mapsAvailable,
  quotaExhausted,
  trainingIncidentId = null,
  topBanner,
}) => {
  const { language, toggleLanguage, tr } = useLanguage();
  const apiStatus = useApiLoadingStatus();
  const canRenderGoogleMap =
    mapsAvailable &&
    !quotaExhausted &&
    apiStatus !== APILoadingStatus.AUTH_FAILURE &&
    apiStatus !== APILoadingStatus.FAILED;

  const [overview, setOverview] = useState<CommandCenterOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Section A state: Road Blockages
  const [roadFilter, setRoadFilter] = useState<'all' | 'blocked' | 'partial' | 'cleared'>('all');
  const [selectedRoad, setSelectedRoad] = useState<RoadDisruption | null>(null);
  const [mapPopup, setMapPopup] = useState<
    | { kind: 'road'; road: RoadDisruption }
    | { kind: 'request'; req: RescueRequest }
    | { kind: 'unit'; unit: RescueUnit }
    | null
  >(null);
  const [roadUpdatingId, setRoadUpdatingId] = useState<string | null>(null);
  const [altRouteEditLabel, setAltRouteEditLabel] = useState('');
  const [showLogRoadForm, setShowLogRoadForm] = useState(false);
  const [newRoadName, setNewRoadName] = useState('');
  const [newSegmentLabel, setNewSegmentLabel] = useState('');
  const [newObstructionType, setNewObstructionType] = useState<RoadObstructionOption>('Landslide / debris');
  const [newRoadSeverity, setNewRoadSeverity] = useState<RoadDisruptionSeverity>('blocked');
  const [newStartLat, setNewStartLat] = useState('');
  const [newStartLng, setNewStartLng] = useState('');
  const [newEndLat, setNewEndLat] = useState('');
  const [newEndLng, setNewEndLng] = useState('');
  const [newRoadNotes, setNewRoadNotes] = useState('');
  const [creatingRoad, setCreatingRoad] = useState(false);

  // Section B state: Incoming Rescue Requests + Road-Aware Assistance
  const [requestFilter, setRequestFilter] = useState<'all' | 'open' | 'active_dispatch' | 'completed'>('all');
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [roadAssist, setRoadAssist] = useState<RoadAwareAssistancePayload | null>(null);
  const [loadingAssist, setLoadingAssist] = useState(false);

  // Dispatch form
  const [assignUnitId, setAssignUnitId] = useState('');
  const [assignHospitalId, setAssignHospitalId] = useState('');
  const [nextReqStatus, setNextReqStatus] = useState<RequestStatus>('verified');
  const [rejectionReason, setRejectionReason] = useState('');
  const [transitioningReq, setTransitioningReq] = useState(false);

  const inFlightOverviewRef = useRef(false);
  const selectedRequestIdRef = useRef<string | null>(null);
  const knownRequestIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedRequestsBaselineRef = useRef(false);
  const highlightTimersRef = useRef<number[]>([]);
  const [highlightedRequestIds, setHighlightedRequestIds] = useState<Record<string, boolean>>({});
  const [newRequestBanner, setNewRequestBanner] = useState<{ count: number; latest: RescueRequest } | null>(null);

  useEffect(() => {
    selectedRequestIdRef.current = selectedRequestId;
  }, [selectedRequestId]);

  useEffect(() => {
    knownRequestIdsRef.current = new Set();
    hasLoadedRequestsBaselineRef.current = false;
    setHighlightedRequestIds({});
    setNewRequestBanner(null);
  }, [trainingIncidentId]);

  useEffect(() => {
    return () => {
      for (const t of highlightTimersRef.current) window.clearTimeout(t);
      highlightTimersRef.current = [];
    };
  }, []);

  const loadAssistance = useCallback(
    async (requestId: string, preserveFormInputs = false) => {
      if (!preserveFormInputs) setLoadingAssist(true);
      try {
        const res = await fetchRoadAwareAssistance(requestId, trainingIncidentId);
        setRoadAssist(res);
        if (!preserveFormInputs) {
          setAssignUnitId(res.request.assignedUnitId || res.candidateUnits[0]?.unit.id || '');
          setAssignHospitalId(res.request.targetFacilityId || res.candidateHospitals[0]?.facility.id || '');
          setNextReqStatus(
            res.request.status === 'submitted'
              ? 'verified'
              : res.request.status === 'verified'
                ? 'unit_assigned'
                : res.request.status
          );
        }
      } catch (err) {
        if (!preserveFormInputs) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : tr('Unable to load Road-Aware Rescue Assistance.', 'मार्ग-सचेत बचाव सहायता लोड करने में असमर्थ।')
          );
        }
      } finally {
        if (!preserveFormInputs) setLoadingAssist(false);
      }
    },
    [trainingIncidentId, tr]
  );

  const loadOverview = useCallback(
    async (mode: 'initial' | 'manual' | 'background' = 'initial') => {
      if (inFlightOverviewRef.current) return;
      inFlightOverviewRef.current = true;
      if (mode === 'manual') setRefreshing(true);
      else if (mode === 'initial') setLoading(true);
      if (mode !== 'background') setErrorMsg(null);
      try {
        const data = await fetchCommandCenterOverview(trainingIncidentId);
        const reqs = data.rescueRequests || [];
        if (!hasLoadedRequestsBaselineRef.current) {
          knownRequestIdsRef.current = new Set(reqs.map((r) => r.id));
          hasLoadedRequestsBaselineRef.current = true;
        } else {
          const newlyArrived = reqs.filter((r) => !knownRequestIdsRef.current.has(r.id));
          for (const r of reqs) knownRequestIdsRef.current.add(r.id);
          if (newlyArrived.length > 0) {
            const sortedNew = [...newlyArrived].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
            setNewRequestBanner({ count: sortedNew.length, latest: sortedNew[0] });
            setHighlightedRequestIds((prev) => {
              const next = { ...prev };
              for (const nr of sortedNew) next[nr.id] = true;
              return next;
            });
            const timerId = window.setTimeout(() => {
              setHighlightedRequestIds((prev) => {
                const next = { ...prev };
                for (const nr of sortedNew) delete next[nr.id];
                return next;
              });
            }, 8_000);
            highlightTimersRef.current.push(timerId);
            playIncomingRequestChime();
          }
        }
        setOverview(data);
        if (mode === 'background' && selectedRequestIdRef.current) {
          void loadAssistance(selectedRequestIdRef.current, true);
        }
      } catch (err) {
        if (mode !== 'background') {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : tr('Unable to load Unified Command Center data.', 'एकीकृत कमांड सेंटर डेटा लोड करने में असमर्थ।')
          );
        }
      } finally {
        inFlightOverviewRef.current = false;
        if (mode === 'initial') setLoading(false);
        if (mode === 'manual') setRefreshing(false);
      }
    },
    [trainingIncidentId, tr, loadAssistance]
  );

  useEffect(() => {
    void loadOverview('initial');
  }, [loadOverview]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadOverview('background');
    }, 3_500);
    return () => window.clearInterval(timer);
  }, [loadOverview]);

  useEffect(() => {
    if (selectedRequestId) {
      void loadAssistance(selectedRequestId, false);
    } else {
      setRoadAssist(null);
    }
  }, [selectedRequestId, loadAssistance]);

  const filteredRoads = useMemo(() => {
    const list = overview?.roadDisruptions || [];
    return list.filter((rd) => {
      if (roadFilter === 'all') return true;
      if (roadFilter === 'cleared') return rd.verificationStatus === 'Reopened';
      if (roadFilter === 'blocked') return rd.verificationStatus === 'Confirmed blocked';
      return (
        rd.verificationStatus === 'Partially disrupted' ||
        rd.verificationStatus === 'Reported — awaiting verification' ||
        rd.severity === 'partial' ||
        rd.severity === 'caution'
      );
    });
  }, [overview?.roadDisruptions, roadFilter]);

  const filteredRequests = useMemo(() => {
    const list = overview?.rescueRequests || [];
    return list.filter((r) => {
      if (requestFilter === 'all') return true;
      if (requestFilter === 'completed') return r.status === 'completed' || r.status === 'rejected';
      if (requestFilter === 'open') return r.status === 'submitted' || r.status === 'verified';
      return ['unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(r.status);
    });
  }, [overview?.rescueRequests, requestFilter]);

  const unitById = useMemo(() => {
    const map = new Map<string, CommandCenterOverviewPayload['rescueUnits'][number]>();
    for (const u of overview?.rescueUnits || []) map.set(u.id, u);
    return map;
  }, [overview?.rescueUnits]);

  const mapFocusPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (roadAssist?.request && isValidIndiaCoordinate(roadAssist.request.lat, roadAssist.request.lng)) {
      pts.push({ lat: roadAssist.request.lat!, lng: roadAssist.request.lng! });
    }
    if (selectedRoad && Array.isArray(selectedRoad.pathCoords)) {
      for (const p of selectedRoad.pathCoords) {
        if (isValidIndiaCoordinate(p.lat, p.lng)) pts.push(p);
      }
    }
    if (pts.length === 0) {
      for (const rd of filteredRoads) {
        if (rd.pathCoords?.[0] && isValidIndiaCoordinate(rd.pathCoords[0].lat, rd.pathCoords[0].lng)) {
          pts.push(rd.pathCoords[0]);
        }
      }
      for (const req of filteredRequests) {
        if (isValidIndiaCoordinate(req.lat, req.lng)) {
          pts.push({ lat: req.lat!, lng: req.lng! });
        }
      }
    }
    return pts;
  }, [roadAssist, selectedRoad, filteredRoads, filteredRequests]);

  const handleUpdateRoadStatus = async (
    road: RoadDisruption,
    nextStatus: RoadDisruptionVerificationStatus
  ) => {
    if (road.id.startsWith('SB-RD-')) return;
    setRoadUpdatingId(road.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateRoadDisruptionStatus(road.id, nextStatus, {
        alternateRouteLabel: altRouteEditLabel.trim() || road.alternateRouteLabel || undefined,
      });
      setSuccessMsg(
        tr(
          `Road "${road.roadName}" updated to ${nextStatus}.`,
          `सड़क "${road.roadName}" की स्थिति "${translateRoadVerification('hi', nextStatus)}" पर अपडेट की गई।`
        )
      );
      setAltRouteEditLabel('');
      await loadOverview('manual');
      if (selectedRequestId) await loadAssistance(selectedRequestId, false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : tr('Unable to update road blockage status.', 'सड़क अवरोध स्थिति अपडेट करने में असमर्थ।')
      );
    } finally {
      setRoadUpdatingId(null);
    }
  };

  const handleCreateRegionalRoad = async (e: React.FormEvent) => {
    e.preventDefault();
    const sLat = Number(newStartLat);
    const sLng = Number(newStartLng);
    const eLat = Number(newEndLat);
    const eLng = Number(newEndLng);
    if (!isValidIndiaCoordinate(sLat, sLng) || !isValidIndiaCoordinate(eLat, eLng)) {
      setErrorMsg(
        tr(
          'Provide valid India coordinates (lat 6-38.5, lng 68-98.5) for both start and end points.',
          'प्रारंभ और अंत दोनों बिंदुओं के लिए मान्य भारत निर्देशांक (अक्षांश 6–38.5, देशांतर 68–98.5) दर्ज करें।'
        )
      );
      return;
    }
    setCreatingRoad(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createRoadDisruption({
        incidentId: trainingIncidentId ?? null,
        roadName: newRoadName.trim(),
        segmentLabel: newSegmentLabel.trim() || newRoadName.trim(),
        districtName:
          user.districtName && !user.districtName.toLowerCase().includes('all')
            ? user.districtName
            : 'Regional Sector',
        stateName: user.stateName && user.stateName !== 'National' ? user.stateName : 'India',
        obstructionType: newObstructionType,
        severity: newRoadSeverity,
        verificationStatus:
          newRoadSeverity === 'blocked'
            ? 'Confirmed blocked'
            : newRoadSeverity === 'caution'
              ? 'Reported — awaiting verification'
              : 'Partially disrupted',
        pathCoords: [
          { lat: sLat, lng: sLng },
          { lat: eLat, lng: eLng },
        ],
        notes: newRoadNotes.trim(),
      });
      setShowLogRoadForm(false);
      setNewRoadName('');
      setNewSegmentLabel('');
      setNewRoadNotes('');
      setSuccessMsg(tr('Regional road blockage recorded and verified.', 'क्षेत्रीय सड़क अवरोध दर्ज और सत्यापित किया गया।'));
      await loadOverview('manual');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : tr('Unable to log regional road blockage.', 'क्षेत्रीय सड़क अवरोध दर्ज करने में असमर्थ।')
      );
    } finally {
      setCreatingRoad(false);
    }
  };

  const handleTransitionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roadAssist?.request) return;
    setTransitioningReq(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const targetFac = roadAssist.candidateHospitals.find((h) => h.facility.id === assignHospitalId)?.facility;
      await transitionRescueRequest(roadAssist.request.id, {
        status: nextReqStatus,
        assignedUnitId: assignUnitId || undefined,
        targetFacilityId: targetFac?.id,
        targetFacilityName: targetFac?.name,
        rejectionReason: nextReqStatus === 'rejected' ? rejectionReason.trim() || 'Closed by Rescue Admin' : undefined,
      });
      setSuccessMsg(
        tr(
          `Request ${roadAssist.request.referenceCode} updated to ${translateRescueStatus('en', nextReqStatus)}.`,
          `अनुरोध ${roadAssist.request.referenceCode} की स्थिति "${translateRescueStatus('hi', nextReqStatus)}" पर अपडेट की गई।`
        )
      );
      await loadOverview('manual');
      await loadAssistance(roadAssist.request.id, false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : tr('Unable to update rescue request status.', 'बचाव अनुरोध स्थिति अपडेट करने में असमर्थ।')
      );
    } finally {
      setTransitioningReq(false);
    }
  };

  const regionLabel = overview?.regionScope
    ? overview.regionScope.isNationalScope
      ? tr('All India (National Command)', 'संपूर्ण भारत (राष्ट्रीय कमांड)')
      : `${overview.regionScope.districtName}, ${overview.regionScope.stateName}`
    : `${user.districtName}, ${user.stateName}`;

  const renderRouteSafetyNotice = (assist: RoadAwareAssistancePayload) => {
    if (language !== 'hi') return assist.routeSafetyNotice;
    if (assist.verifiedAlternateRoutes.length > 0) {
      return `${assist.verifiedAlternateRoutes.length} सत्यापित वैकल्पिक मार्ग उपलब्ध हैं। अवरुद्ध सड़कों से बचकर सुरक्षित कॉरिडोर का उपयोग करें।`;
    }
    if (assist.nearbyBlockages.length > 0) {
      return `चेतावनी: इस अनुरोध के पास ${assist.nearbyBlockages.length} सड़क अवरोध दर्ज हैं और कोई सत्यापित वैकल्पिक मार्ग अभी उपलब्ध नहीं है। अवरुद्ध मार्ग से बचें और फील्ड टीम से पुष्टि करें।`;
    }
    return 'इस अनुरोध के 40 किमी दायरे में कोई सड़क अवरोध दर्ज नहीं है। मानक मार्ग सावधानी के साथ डिस्पैच करें।';
  };

  const translateSeverityLabel = (sev: string | undefined) => {
    if (!sev) return tr('Not reported', 'दर्ज नहीं');
    if (language !== 'hi') return sev;
    if (sev === 'blocked') return 'पूर्ण अवरुद्ध';
    if (sev === 'partial') return 'आंशिक बाधित';
    if (sev === 'caution') return 'सावधानी';
    if (sev === 'cleared') return 'साफ़ / खुला';
    return sev;
  };

  const allRescueRequests = overview?.rescueRequests || [];
  const attentionRequests = useMemo(
    () => allRescueRequests.filter((r) => r.status === 'submitted' || r.status === 'verified'),
    [allRescueRequests]
  );
  const activeDispatchCount = useMemo(
    () =>
      allRescueRequests.filter((r) => ['unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(r.status))
        .length,
    [allRescueRequests]
  );

  return (
    <div className="min-h-screen bg-[#F4F7FA] dark:bg-[#0B1929] text-[#102A43] dark:text-white flex flex-col">
      {/* Dedicated Unified Command Center Header */}
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0D2134]/95 backdrop-blur-md border-b border-[#DCE6EE] dark:border-[#1E3F5E]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <SurakshaLogo size="sm" showText={false} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{tr('SURAKSHA · Unified Command Center', 'SURAKSHA · एकीकृत कमांड सेंटर')}</span>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-bold normal-case ${
                    trainingIncidentId
                      ? 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/35'
                      : 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] border-[#087E8B]/25'
                  }`}
                >
                  {trainingIncidentId
                    ? tr('Simulated Demo · Chamoli Exercise', 'सिम्युलेटेड डेमो · चमोली अभ्यास')
                    : tr('Live Regional Operations', 'लाइव क्षेत्रीय संचालन')}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#102A43] dark:text-white truncate">
                {tr('Regional Rescue & Road Operations', 'क्षेत्रीय बचाव एवं सड़क संचालन')} · {regionLabel}
              </h1>
              <div className="text-sm text-slate-600 dark:text-slate-300 truncate">
                {tr('Rescue Admin:', 'रेस्क्यू एडमिन:')}{' '}
                <span className="font-semibold text-[#102A43] dark:text-white">{user.fullName}</span> · {user.organization}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={tr('Switch language to Hindi', 'भाषा अंग्रेजी में बदलें')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-bold text-[#102A43] dark:text-white hover:border-[#087E8B]"
            >
              <Languages className="w-4 h-4 text-[#087E8B]" />
              <span>{language === 'en' ? 'EN | हिन्दी' : 'हिन्दी | EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadOverview('manual')}
              aria-label={tr('Refresh Unified Command Center', 'एकीकृत कमांड सेंटर रीफ़्रेश करें')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm font-semibold hover:border-[#087E8B]"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#087E8B]' : ''}`} />
              <span>{tr('Refresh', 'रीफ़्रेश')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={tr('Toggle theme', 'थीम बदलें')}
              className="p-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-slate-600 dark:text-slate-200 hover:border-[#087E8B]"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#F28C38]" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D94B4B]/35 bg-[#D94B4B]/8 hover:bg-[#D94B4B]/15 text-[#B91C1C] dark:text-[#FCA5A5] text-sm font-semibold whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>{tr('Sign Out', 'लॉग आउट')}</span>
            </button>
          </div>
        </div>
      </header>

      {topBanner}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Persistent Top Attention Alert Banner */}
        {!loading && (
          <div
            role="status"
            aria-live="polite"
            className={`px-4 py-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              attentionRequests.length > 0
                ? 'bg-[#FDF2F2] dark:bg-[#3A161A]/75 border-[#D94B4B]/45'
                : 'bg-[#E8F6F0]/80 dark:bg-[#12382B]/65 border-[#26966F]/40'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  attentionRequests.length > 0
                    ? 'bg-[#D94B4B] text-white'
                    : 'bg-[#26966F] text-white'
                }`}
              >
                {attentionRequests.length > 0 ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#102A43] dark:text-white">
                  {attentionRequests.length > 0
                    ? tr(
                        `${attentionRequests.length} rescue ${attentionRequests.length === 1 ? 'request needs' : 'requests need'} attention`,
                        `${attentionRequests.length} बचाव अनुरोध पर ध्यान आवश्यक है`
                      )
                    : tr(
                        'No immediate emergency requests pending verification',
                        'सत्यापन के लिए कोई तत्काल आपात अनुरोध लंबित नहीं है'
                      )}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  {tr(
                    `${activeDispatchCount} active unit dispatch(es) · ${(overview?.roadDisruptions || []).filter((r) => r.verificationStatus === 'Confirmed blocked').length} confirmed road blockage(s)`,
                    `${activeDispatchCount} सक्रिय इकाई डिस्पैच · ${(overview?.roadDisruptions || []).filter((r) => r.verificationStatus === 'Confirmed blocked').length} पुष्ट सड़क अवरोध`
                  )}
                </div>
              </div>
            </div>

            {attentionRequests.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRequestFilter('open');
                  setSelectedRequestId(attentionRequests[0].id);
                  document.getElementById('command-requests-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="px-4 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-xs font-bold transition-colors shrink-0"
              >
                {tr('Review Requests', 'अनुरोध देखें')}
              </button>
            )}
          </div>
        )}

        {newRequestBanner && (
          <div
            role="status"
            aria-live="polite"
            className="p-4 rounded-2xl bg-[#FDF2F2] dark:bg-[#3A161A]/85 border-2 border-[#D94B4B] shadow-md flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#D94B4B] text-white flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-[#B91C1C] dark:text-[#FCA5A5]">
                  {newRequestBanner.count > 1
                    ? tr(`${newRequestBanner.count} New Incoming Rescue Requests`, `${newRequestBanner.count} नए बचाव अनुरोध प्राप्त`)
                    : tr('New Incoming Rescue Request', 'नया बचाव अनुरोध प्राप्त')}
                </div>
                <div className="text-sm font-bold text-[#102A43] dark:text-white mt-0.5 truncate">
                  <span className="font-mono">{newRequestBanner.latest.referenceCode}</span> ·{' '}
                  {translateRescueCategory(language, newRequestBanner.latest.category)} ·{' '}
                  {newRequestBanner.latest.zoneName}, {newRequestBanner.latest.district}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRequestFilter('all');
                  setSelectedRequestId(newRequestBanner.latest.id);
                  setNewRequestBanner(null);
                  document.getElementById('command-requests-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="px-4 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-xs font-bold transition-colors"
              >
                {tr('Inspect Request →', 'अनुरोध देखें →')}
              </button>
              <button
                type="button"
                onClick={() => setNewRequestBanner(null)}
                aria-label={tr('Dismiss incoming request alert', 'नया अनुरोध अलर्ट बंद करें')}
                className="p-2 rounded-xl border border-[#F2C6C6] dark:border-[#6B272E] bg-white dark:bg-[#102A43] text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-4 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-sm font-semibold text-[#D94B4B] flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-4 rounded-xl bg-[#26966F]/10 border border-[#26966F]/30 text-sm font-semibold text-[#26966F] dark:text-[#6EE7B7] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SECTION A: REGIONAL ROAD BLOCKAGES                                     */}
        {/* ===================================================================== */}
        <section className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#234B6E] pb-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#D94B4B]">
                {tr('Section A · Regional Road Blockages', 'अनुभाग A · क्षेत्रीय सड़क अवरोध')}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-[#102A43] dark:text-white mt-0.5">
                {tr('Road Closures, Verification & Safe Corridors', 'सड़क अवरोध, सत्यापन एवं सुरक्षित वैकल्पिक मार्ग')} (
                {filteredRoads.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] p-1 border border-slate-200 dark:border-[#234B6E]">
                {(
                  [
                    { id: 'all', label: tr('All', 'सभी') },
                    { id: 'blocked', label: tr('Blocked', 'पूर्ण अवरुद्ध') },
                    { id: 'partial', label: tr('Partial / Pending', 'आंशिक / लंबित') },
                    { id: 'cleared', label: tr('Cleared', 'साफ़ / खुला') },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRoadFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      roadFilter === f.id
                        ? 'bg-[#087E8B] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#173B57]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowLogRoadForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#102A43] hover:bg-[#173B57] text-white text-sm font-semibold"
              >
                {showLogRoadForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>{showLogRoadForm ? tr('Close', 'बंद करें') : tr('Log Road Blockage', 'सड़क अवरोध दर्ज करें')}</span>
              </button>
            </div>
          </div>

          {showLogRoadForm && (
            <form
              onSubmit={handleCreateRegionalRoad}
              className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-3"
            >
              <div className="text-sm font-bold text-[#102A43] dark:text-white">
                {tr('Log Regional Road Blockage', 'क्षेत्रीय सड़क अवरोध दर्ज करें')} ({regionLabel})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={newRoadName}
                  onChange={(e) => setNewRoadName(e.target.value)}
                  placeholder={tr('Road / Highway Name *', 'सड़क / राजमार्ग का नाम *')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm"
                />
                <input
                  type="text"
                  value={newSegmentLabel}
                  onChange={(e) => setNewSegmentLabel(e.target.value)}
                  placeholder={tr('Segment / Landmark', 'सड़क खंड / प्रमुख स्थान')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm"
                />
                <select
                  value={newObstructionType}
                  onChange={(e) => setNewObstructionType(e.target.value as RoadObstructionOption)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm"
                >
                  <option value="Landslide / debris">{translateRoadObstruction(language, 'Landslide / debris')}</option>
                  <option value="Flooding / waterlogging">{translateRoadObstruction(language, 'Flooding / waterlogging')}</option>
                  <option value="Bridge / culvert washout">{translateRoadObstruction(language, 'Bridge / culvert washout')}</option>
                  <option value="Structural collapse">{translateRoadObstruction(language, 'Structural collapse')}</option>
                  <option value="Traffic / fallen powerline">{translateRoadObstruction(language, 'Traffic / fallen powerline')}</option>
                  <option value="Other">{translateRoadObstruction(language, 'Other')}</option>
                </select>
                <select
                  value={newRoadSeverity}
                  onChange={(e) => setNewRoadSeverity(e.target.value as RoadDisruptionSeverity)}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm"
                >
                  <option value="blocked">{tr('Confirmed Blocked', 'पुष्ट अवरुद्ध')}</option>
                  <option value="partial">{tr('Partially Open', 'आंशिक खुला')}</option>
                  <option value="caution">{tr('Caution / Unverified', 'सावधानी / असत्यापित')}</option>
                </select>
                <input
                  type="number"
                  step="any"
                  required
                  value={newStartLat}
                  onChange={(e) => setNewStartLat(e.target.value)}
                  placeholder={tr('Start Lat (e.g. 30.402)', 'प्रारंभ अक्षांश (उदा. 30.402)')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm tabular-nums"
                />
                <input
                  type="number"
                  step="any"
                  required
                  value={newStartLng}
                  onChange={(e) => setNewStartLng(e.target.value)}
                  placeholder={tr('Start Lng (e.g. 79.321)', 'प्रारंभ देशांतर (उदा. 79.321)')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm tabular-nums"
                />
                <input
                  type="number"
                  step="any"
                  required
                  value={newEndLat}
                  onChange={(e) => setNewEndLat(e.target.value)}
                  placeholder={tr('End Lat', 'अंत अक्षांश')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm tabular-nums"
                />
                <input
                  type="number"
                  step="any"
                  required
                  value={newEndLng}
                  onChange={(e) => setNewEndLng(e.target.value)}
                  placeholder={tr('End Lng', 'अंत देशांतर')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <input
                  type="text"
                  value={newRoadNotes}
                  onChange={(e) => setNewRoadNotes(e.target.value)}
                  placeholder={tr('Field verification notes', 'फील्ड सत्यापन टिप्पणी')}
                  className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm"
                />
                <button
                  type="submit"
                  disabled={creatingRoad}
                  className="px-5 py-2.5 rounded-xl bg-[#D94B4B] hover:bg-[#b91c1c] text-white text-sm font-bold"
                >
                  {creatingRoad ? tr('Saving...', 'सहेजा जा रहा है...') : tr('Save Road Blockage', 'सड़क अवरोध सहेजें')}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Interactive Regional Road + Incident Google Map */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="relative w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden border border-[#DCE6EE] dark:border-[#234B6E] bg-[#E7F0F4] dark:bg-[#0D2134]">
                {canRenderGoogleMap ? (
                  <GoogleMap
                    defaultCenter={INDIA_CENTER}
                    defaultZoom={5}
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    disableDefaultUI={false}
                    gestureHandling="greedy"
                    className="w-full h-full"
                  >
                    <CommandMapFocusController points={mapFocusPoints} />

                    {/* Regional Road Blockage Lines & Markers */}
                    {filteredRoads
                      .filter(
                        (rd) =>
                          Array.isArray(rd.pathCoords) &&
                          rd.pathCoords.length > 0 &&
                          isValidIndiaCoordinate(rd.pathCoords[0].lat, rd.pathCoords[0].lng)
                      )
                      .map((rd) => {
                        const style = roadLineStyle(rd, tr);
                        return (
                          <React.Fragment key={rd.id}>
                            {rd.pathCoords.length >= 2 && (
                              <CommandPolyline
                                path={rd.pathCoords}
                                color={style.color}
                                dashed={style.dashed}
                                weight={selectedRoad?.id === rd.id ? 7 : 5}
                                onClick={() => {
                                  setSelectedRoad(rd);
                                  setMapPopup({ kind: 'road', road: rd });
                                }}
                              />
                            )}
                            {rd.verifiedByName &&
                              rd.alternateRouteLabel &&
                              Array.isArray(rd.alternatePathCoords) &&
                              rd.alternatePathCoords.length >= 2 && (
                                <CommandPolyline
                                  path={rd.alternatePathCoords}
                                  color="#26966F"
                                  dashed={false}
                                  weight={5}
                                  zIndex={35}
                                />
                              )}
                            <AdvancedMarker
                              position={rd.pathCoords[0]}
                              title={`${rd.roadName} (${style.label})`}
                              zIndex={selectedRoad?.id === rd.id ? 80 : 45}
                              onClick={() => {
                                setSelectedRoad(rd);
                                setMapPopup({ kind: 'road', road: rd });
                              }}
                            >
                              <div
                                className={`px-2 py-0.5 rounded-md border border-white text-xs font-bold shadow cursor-pointer ${style.badgeTextClass}`}
                                style={{ backgroundColor: style.color }}
                              >
                                {rd.verificationStatus === 'Reopened'
                                  ? tr('CLEARED', 'साफ़')
                                  : tr('ROAD', 'मार्ग')}
                              </div>
                            </AdvancedMarker>
                          </React.Fragment>
                        );
                      })}

                    {/* Regional Incoming Rescue Request Pins */}
                    {filteredRequests
                      .filter((r) => isValidIndiaCoordinate(r.lat, r.lng))
                      .map((req) => {
                        const isSelected = selectedRequestId === req.id;
                        return (
                          <AdvancedMarker
                            key={`cmd-req-${req.id}`}
                            position={{ lat: req.lat!, lng: req.lng! }}
                            title={`${req.referenceCode} · ${translateRescueCategory(language, req.category)}`}
                            zIndex={isSelected ? 95 : 65}
                            onClick={() => {
                              setSelectedRequestId(req.id);
                              setMapPopup({ kind: 'request', req });
                            }}
                          >
                            <div
                              className={`px-2 h-7 rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white text-xs font-extrabold cursor-pointer ${
                                isSelected ? 'bg-[#102A43] ring-4 ring-[#087E8B]/40 scale-110' : 'bg-[#087E8B]'
                              }`}
                            >
                              SOS
                            </div>
                          </AdvancedMarker>
                        );
                      })}

                    {/* Regional Rescue Units (subtle Simulated GPS tag only for TRN- fixtures) */}
                    {(overview?.rescueUnits || [])
                      .filter((u) => isValidIndiaCoordinate(u.lastLat, u.lastLng))
                      .map((u) => {
                        const isSim = Boolean(u.incidentId?.startsWith('TRN-'));
                        return (
                          <AdvancedMarker
                            key={`cmd-unit-${u.id}`}
                            position={{ lat: u.lastLat!, lng: u.lastLng! }}
                            title={`${u.callSign} · ${u.unitType}`}
                            zIndex={58}
                            onClick={() => setMapPopup({ kind: 'unit', unit: u })}
                          >
                            <div className="flex flex-col items-center cursor-pointer">
                              <div className="px-2 py-0.5 rounded-lg bg-[#102A43] text-white border border-white shadow text-[11px] font-bold">
                                {u.callSign}
                              </div>
                              {isSim && (
                                <span className="mt-0.5 px-1 py-0.2 rounded bg-white/95 text-[#087E8B] border border-[#087E8B]/30 text-[10px] font-semibold shadow-xs">
                                  {tr('Simulated GPS', 'सिम्युलेटेड GPS')}
                                </span>
                              )}
                            </div>
                          </AdvancedMarker>
                        );
                      })}

                    {/* Verified Safe Alternate Routes for Selected Request */}
                    {roadAssist?.verifiedAlternateRoutes.map((alt) => (
                      <CommandPolyline
                        key={`alt-${alt.disruptionId}`}
                        path={alt.alternatePathCoords}
                        color="#26966F"
                        dashed={false}
                        weight={6}
                        zIndex={45}
                      />
                    ))}

                    {mapPopup && (
                      <InfoWindow
                        position={
                          mapPopup.kind === 'road'
                            ? mapPopup.road.pathCoords[0]
                            : mapPopup.kind === 'unit'
                              ? { lat: mapPopup.unit.lastLat!, lng: mapPopup.unit.lastLng! }
                              : { lat: mapPopup.req.lat!, lng: mapPopup.req.lng! }
                        }
                        onCloseClick={() => setMapPopup(null)}
                      >
                        <div className="p-1.5 max-w-[260px] text-xs text-[#102A43] space-y-1">
                          {mapPopup.kind === 'road' ? (
                            <>
                              <div className="text-sm font-bold text-[#D94B4B]">{mapPopup.road.roadName}</div>
                              <div>
                                {mapPopup.road.segmentLabel} · {mapPopup.road.districtName}
                              </div>
                              <div className="text-xs text-slate-600">
                                {tr('Status:', 'स्थिति:')}{' '}
                                <strong>{translateRoadVerification(language, mapPopup.road.verificationStatus)}</strong> ·{' '}
                                {tr('Severity:', 'गंभीरता:')} <strong>{translateSeverityLabel(mapPopup.road.severity)}</strong>
                              </div>
                              <div className="text-xs text-slate-500">
                                {tr('Updated:', 'अपडेट:')} {formatTimestamp(mapPopup.road.updatedAt, language)}
                              </div>
                            </>
                          ) : mapPopup.kind === 'unit' ? (
                            <>
                              <div className="text-sm font-bold text-[#087E8B]">{mapPopup.unit.callSign}</div>
                              <div>
                                {mapPopup.unit.unitType} · {translateRescueUnitStatus(language, mapPopup.unit.status)}
                              </div>
                              {mapPopup.unit.incidentId?.startsWith('TRN-') && (
                                <div className="text-[11px] font-semibold text-[#087E8B]">
                                  {tr('Simulated GPS', 'सिम्युलेटेड GPS')}
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              <div className="text-sm font-bold text-[#087E8B]">
                                {mapPopup.req.referenceCode} · {translateRescueCategory(language, mapPopup.req.category)}
                              </div>
                              <div>
                                {mapPopup.req.zoneName}, {mapPopup.req.district}
                              </div>
                              <div className="text-xs text-slate-600">
                                {tr('Severity:', 'गंभीरता:')} <strong>{translateUrgency(language, mapPopup.req.urgency)}</strong> ·{' '}
                                {tr('Status:', 'स्थिति:')} <strong>{translateRescueStatus(language, mapPopup.req.status)}</strong>
                              </div>
                            </>
                          )}
                        </div>
                      </InfoWindow>
                    )}
                  </GoogleMap>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                    <WifiOff className="w-6 h-6 text-[#F28C38]" />
                    <div className="text-base font-bold text-[#102A43] dark:text-white">
                      {tr('Interactive Map Fallback Active', 'इंटरैक्टिव मानचित्र फ़ॉलबैक सक्रिय')}
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">
                      {tr(
                        'Regional road blockage statuses, coordinates, and rescue dispatch controls remain fully operational.',
                        'क्षेत्रीय सड़क अवरोध स्थिति, निर्देशांक और बचाव डिस्पैच नियंत्रण पूरी तरह सक्रिय हैं।'
                      )}
                    </p>
                  </div>
                )}
              </div>

              {/* Strict 5-Color Road + Incident Map Legend */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 px-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-[#D94B4B]" />
                  <span>{tr('Red: Confirmed Blocked', 'लाल: पुष्ट अवरुद्ध')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-[#F28C38]" />
                  <span>{tr('Orange: Partially Open', 'नारंगी: आंशिक खुला')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-[#EAB308]" />
                  <span>{tr('Yellow: Caution / Unverified', 'पीला: सावधानी / असत्यापित')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-[#26966F]" />
                  <span>{tr('Green: Verified Safe Alternate Route', 'हरा: सत्यापित सुरक्षित वैकल्पिक मार्ग')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-[#64748B]" />
                  <span>{tr('Grey: Cleared / Reopened', 'स्लेटी: साफ़ / खुला')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#087E8B]" />
                  <span>{tr('Rescue Incident', 'बचाव घटना')}</span>
                </span>
              </div>
            </div>

            {/* Regional Road Blockage List */}
            <div className="lg:col-span-5 space-y-2.5 max-h-[455px] overflow-y-auto pr-1">
              {loading ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  {tr('Loading regional road status...', 'क्षेत्रीय सड़क स्थिति लोड हो रही है...')}
                </div>
              ) : filteredRoads.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-center space-y-1.5">
                  <div className="text-base font-bold text-[#102A43] dark:text-white">
                    {tr(`No Road Blockages Reported in ${regionLabel}`, `${regionLabel} में कोई सड़क अवरोध दर्ज नहीं है`)}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {tr(
                      'When citizens or field responders report disruptions in this region, they will appear here immediately.',
                      'जब नागरिक या फील्ड रिस्पॉन्डर इस क्षेत्र में सड़क बाधा की सूचना देंगे, तो वह यहाँ तुरंत दिखाई देगी।'
                    )}
                  </p>
                </div>
              ) : (
                filteredRoads.map((rd) => {
                  const style = roadLineStyle(rd, tr);
                  const isReadOnlyExternal = rd.id.startsWith('SB-RD-');
                  const isSelected = selectedRoad?.id === rd.id;
                  return (
                    <div
                      key={rd.id}
                      onClick={() => {
                        setSelectedRoad(rd);
                        if (rd.pathCoords?.[0]) setMapPopup({ kind: 'road', road: rd });
                      }}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer space-y-2 ${
                        isSelected
                          ? 'border-[#087E8B] bg-[#F4F7FA] dark:bg-[#0D2134]'
                          : 'border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134]/70 hover:border-[#087E8B]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                            {rd.roadName}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                            {rd.segmentLabel || `${rd.fromLocation || ''} ${rd.toLocation || ''}`} · {rd.districtName},{' '}
                            {rd.stateName}
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-xs font-bold shrink-0 ${style.badgeTextClass}`}
                          style={{ backgroundColor: style.color }}
                        >
                          {style.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <div>
                          {tr('Severity:', 'गंभीरता:')} <strong>{translateSeverityLabel(rd.severity)}</strong>
                        </div>
                        <div>
                          {tr('Verification:', 'सत्यापन:')}{' '}
                          <strong>
                            {rd.verifiedByName
                              ? `${tr('Verified', 'सत्यापित')} (${rd.verifiedByName})`
                              : translateRoadVerification(language, rd.verificationStatus)}
                          </strong>
                        </div>
                        <div className="col-span-2 tabular-nums text-slate-500">
                          {tr('Last Updated:', 'अंतिम अपडेट:')} {formatTimestamp(rd.updatedAt, language)}
                        </div>
                      </div>

                      {rd.alternateRouteLabel && (
                        <div className="text-xs text-[#26966F] dark:text-[#6EE7B7] font-semibold">
                          {tr('Alternate Corridor:', 'वैकल्पिक मार्ग:')} {rd.alternateRouteLabel}
                        </div>
                      )}

                      {!isReadOnlyExternal && isSelected && (
                        <div
                          className="pt-2.5 border-t border-slate-200 dark:border-[#234B6E] space-y-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={altRouteEditLabel}
                            onChange={(e) => setAltRouteEditLabel(e.target.value)}
                            placeholder={tr('Optional alternate route label', 'वैकल्पिक सुरक्षित मार्ग का विवरण (वैकल्पिक)')}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={roadUpdatingId === rd.id}
                              onClick={() => void handleUpdateRoadStatus(rd, 'Confirmed blocked')}
                              className="px-3 py-1.5 rounded-lg bg-[#D94B4B] text-white text-xs font-semibold"
                            >
                              {tr('Confirm Blocked', 'अवरुद्ध पुष्टि करें')}
                            </button>
                            <button
                              type="button"
                              disabled={roadUpdatingId === rd.id}
                              onClick={() => void handleUpdateRoadStatus(rd, 'Partially disrupted')}
                              className="px-3 py-1.5 rounded-lg bg-[#F28C38] text-white text-xs font-semibold"
                            >
                              {tr('Mark Partially Open', 'आंशिक खुला चिह्नित करें')}
                            </button>
                            <button
                              type="button"
                              disabled={roadUpdatingId === rd.id}
                              onClick={() => void handleUpdateRoadStatus(rd, 'Reopened')}
                              className="px-3 py-1.5 rounded-lg bg-[#64748B] text-white text-xs font-semibold"
                            >
                              {tr('Mark Cleared', 'साफ़ / खुला चिह्नित करें')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* ===================================================================== */}
        {/* SECTION B: INCOMING RESCUE REQUESTS + ROAD-AWARE RESCUE ASSISTANCE    */}
        {/* ===================================================================== */}
        <section
          id="command-requests-section"
          className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#234B6E] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                <span>
                  {tr(
                    'Section B · Incoming Rescue Requests (RescueTrack Direct Sync)',
                    'अनुभाग B · प्राप्त बचाव अनुरोध (RescueTrack लाइव सिंक)'
                  )}
                </span>
                {(() => {
                  const openCount = (overview?.rescueRequests || []).filter(
                    (r) => r.status === 'submitted' || r.status === 'verified'
                  ).length;
                  return openCount > 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#D94B4B] text-white text-[11px] font-bold tabular-nums">
                      {openCount} {tr('Open', 'खुले')}
                    </span>
                  ) : null;
                })()}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-[#102A43] dark:text-white mt-0.5 tabular-nums">
                {tr('Regional Rescue Dispatch & Road-Aware Assistance', 'क्षेत्रीय बचाव डिस्पैच एवं मार्ग-सचेत सहायता')} (
                {filteredRequests.length})
              </h2>
            </div>

            <div className="inline-flex flex-wrap rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] p-1 border border-slate-200 dark:border-[#234B6E]">
              {(
                [
                  { id: 'all', label: tr('All Requests', 'सभी अनुरोध') },
                  { id: 'open', label: tr('Awaiting Dispatch', 'डिस्पैच प्रतीक्षित') },
                  { id: 'active_dispatch', label: tr('Active Dispatch', 'सक्रिय डिस्पैच') },
                  { id: 'completed', label: tr('Completed', 'पूर्ण') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRequestFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    requestFilter === f.id
                      ? 'bg-[#087E8B] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#173B57]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Incoming Rescue Requests List */}
            <div className="lg:col-span-6 space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
              {loading ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  {tr('Loading regional rescue requests...', 'क्षेत्रीय बचाव अनुरोध लोड हो रहे हैं...')}
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className="p-8 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-center space-y-2">
                  <Ambulance className="w-7 h-7 text-[#087E8B] mx-auto" />
                  <div className="text-base font-bold text-[#102A43] dark:text-white">
                    {tr(`No Rescue Requests in ${regionLabel}`, `${regionLabel} में कोई बचाव अनुरोध नहीं है`)}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {tr(
                      'Citizen RescueTrack submissions inside your assigned region appear here automatically.',
                      'आपके निर्धारित क्षेत्र में नागरिकों के RescueTrack अनुरोध यहाँ स्वतः दिखाई देंगे।'
                    )}
                  </p>
                </div>
              ) : (
                filteredRequests.map((req) => {
                  const unit = req.assignedUnitId ? unitById.get(req.assignedUnitId) : null;
                  const isSelected = selectedRequestId === req.id;
                  const isNewlyArrived = Boolean(highlightedRequestIds[req.id]);
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => {
                        setSelectedRequestId(req.id);
                        setHighlightedRequestIds((prev) => {
                          if (!prev[req.id]) return prev;
                          const next = { ...prev };
                          delete next[req.id];
                          return next;
                        });
                      }}
                      className={`w-full text-left rounded-xl border p-4 transition-all space-y-2 ${
                        isNewlyArrived
                          ? 'border-[#D94B4B] bg-[#FDF2F2] dark:bg-[#3A161A]/60 ring-2 ring-[#D94B4B]/30'
                          : isSelected
                            ? 'border-[#087E8B] bg-[#E7F0F4]/60 dark:bg-[#0D2134] ring-2 ring-[#087E8B]/20'
                            : 'border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA]/50 dark:bg-[#0D2134]/60 hover:border-[#087E8B]/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {isNewlyArrived && (
                            <span className="px-2 py-0.5 rounded-md bg-[#D94B4B] text-white text-[11px] font-bold uppercase tracking-wider">
                              {tr('NEW', 'नया')}
                            </span>
                          )}
                          <span className="text-sm font-bold text-[#102A43] dark:text-white tabular-nums">
                            {req.referenceCode}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${
                              req.urgency === 'critical'
                                ? 'bg-[#D94B4B]/12 text-[#D94B4B] border-[#D94B4B]/30'
                                : req.urgency === 'high'
                                  ? 'bg-[#F28C38]/14 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30'
                                  : 'bg-[#087E8B]/10 text-[#087E8B] border-[#087E8B]/25'
                            }`}
                          >
                            {translateUrgency(language, req.urgency)}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold ${requestStatusBadge(req.status)}`}
                          >
                            {translateRescueStatus(language, req.status)}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                          {tr('Open Road-Aware Assist →', 'मार्ग सहायता खोलें →')}
                        </span>
                      </div>

                      <div className="text-sm font-semibold text-[#102A43] dark:text-slate-200">
                        {translateRescueCategory(language, req.category)} · {req.peopleCount}{' '}
                        {tr(req.peopleCount > 1 ? 'persons' : 'person', 'व्यक्ति')}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
                          <span className="truncate">
                            {req.zoneName}, {req.district}, {req.stateName}
                          </span>
                        </div>
                        <div>
                          {tr('Assigned Unit:', 'नियुक्त इकाई:')}{' '}
                          <strong>
                            {unit
                              ? `${unit.callSign} (${unit.unitType})${unit.incidentId?.startsWith('TRN-') ? ` · ${tr('Simulated GPS', 'सिम्युलेटेड GPS')}` : ''}`
                              : tr('Unassigned', 'नियुक्त नहीं')}
                          </strong>
                        </div>
                        <div className="tabular-nums text-slate-500">
                          {tr('Submitted:', 'दर्ज समय:')} {formatTimestamp(req.createdAt, language)}
                        </div>
                        <div className="tabular-nums text-slate-500">
                          {tr('Last Update:', 'अंतिम अपडेट:')} {formatTimestamp(req.updatedAt, language)}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Road-Aware Rescue Assistance Panel */}
            <div className="lg:col-span-6 rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-4 sm:p-5 space-y-4">
              {!selectedRequestId ? (
                <div className="py-12 text-center space-y-2.5">
                  <Compass className="w-8 h-8 text-[#087E8B] mx-auto" />
                  <div className="text-base font-bold text-[#102A43] dark:text-white">
                    {tr('Road-Aware Rescue Assistance', 'मार्ग-सचेत बचाव सहायता')}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
                    {tr(
                      'Select any incoming rescue request to inspect nearby regional road blockages, check verified alternate routes, and dispatch an appropriate rescue unit.',
                      'निकटतम क्षेत्रीय सड़क अवरोध देखने, सत्यापित वैकल्पिक मार्ग जांचने और उपयुक्त बचाव इकाई भेजने के लिए किसी भी बचाव अनुरोध को चुनें।'
                    )}
                  </p>
                </div>
              ) : loadingAssist || !roadAssist ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  {tr(
                    'Evaluating nearby road blockages & verified corridors...',
                    'निकटतम सड़क अवरोध और सत्यापित मार्गों का मूल्यांकन हो रहा है...'
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 dark:border-[#234B6E] pb-3">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                        {tr('Road-Aware Rescue Assistance', 'मार्ग-सचेत बचाव सहायता')}
                      </div>
                      <h3 className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
                        {roadAssist.request.referenceCode} · {translateRescueCategory(language, roadAssist.request.category)}
                      </h3>
                      <div className="text-sm text-slate-600 dark:text-slate-300">
                        {roadAssist.request.zoneName}, {roadAssist.request.district}, {roadAssist.request.stateName}
                        {isValidIndiaCoordinate(roadAssist.request.lat, roadAssist.request.lng) && (
                          <span className="ml-1.5 font-mono text-xs text-[#087E8B]">
                            ({roadAssist.request.lat!.toFixed(4)}, {roadAssist.request.lng!.toFixed(4)})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Route Verification Notice */}
                  <div
                    className={`p-3.5 rounded-xl border text-sm font-medium flex items-start gap-2.5 leading-relaxed ${
                      roadAssist.routeVerificationAvailable
                        ? 'bg-[#26966F]/10 border-[#26966F]/30 text-[#1E7A5A] dark:text-[#6EE7B7]'
                        : 'bg-[#F28C38]/12 border-[#F28C38]/35 text-[#9A3412] dark:text-[#FDBA74]'
                    }`}
                  >
                    <Route className="w-4 h-4 shrink-0 mt-1" />
                    <span>{renderRouteSafetyNotice(roadAssist)}</span>
                  </div>

                  {/* Nearby Road Blockages & Verified Safe Alternates */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#D94B4B]">
                        {tr('Nearby Road Blockages', 'निकटतम सड़क अवरोध')} ({roadAssist.nearbyBlockages.length})
                      </div>
                      {roadAssist.nearbyBlockages.length === 0 ? (
                        <div className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
                          {tr(
                            'No recorded road blockages within 40 km / matching district.',
                            '40 किमी दायरे या संबंधित जिले में कोई सड़क अवरोध दर्ज नहीं है।'
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {roadAssist.nearbyBlockages.map((b) => (
                            <div key={b.disruption.id} className="text-xs border-b last:border-b-0 border-slate-100 dark:border-[#1E3A56] pb-1.5">
                              <div className="font-semibold text-[#102A43] dark:text-white">
                                {b.disruption.roadName}
                                {b.distanceKm !== null && (
                                  <span className="ml-1 text-xs font-mono text-slate-500">
                                    ({b.distanceKm} {tr('km', 'किमी')})
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300">
                                {b.severityStatus === 'confirmed_blocked'
                                  ? tr('Confirmed Blocked — DO NOT ROUTE', 'पुष्ट अवरुद्ध — इस मार्ग से न भेजें')
                                  : b.severityStatus === 'cleared'
                                    ? tr('Cleared / Reopened', 'साफ़ / पुनः खुला')
                                    : translateRoadVerification(language, b.disruption.verificationStatus)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#26966F]">
                        {tr('Verified Alternate Routes', 'सत्यापित वैकल्पिक मार्ग')} (
                        {roadAssist.verifiedAlternateRoutes.length})
                      </div>
                      {roadAssist.verifiedAlternateRoutes.length === 0 ? (
                        <div className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
                          {tr(
                            'Route verification unavailable — no verified alternate corridor coordinates recorded.',
                            'मार्ग सत्यापन उपलब्ध नहीं — कोई सत्यापित वैकल्पिक मार्ग निर्देशांक दर्ज नहीं है।'
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-40 overflow-y-auto">
                          {roadAssist.verifiedAlternateRoutes.map((alt) => (
                            <div key={alt.disruptionId} className="text-xs border-b last:border-b-0 border-slate-100 dark:border-[#1E3A56] pb-1.5">
                              <div className="font-semibold text-[#26966F] dark:text-[#6EE7B7]">
                                {alt.alternateRouteLabel}
                              </div>
                              <div className="text-xs text-slate-500">
                                {tr(`Bypasses ${alt.roadName}`, `${alt.roadName} से बचकर वैकल्पिक मार्ग`)} ·{' '}
                                {tr(`Verified by ${alt.verifiedByName}`, `${alt.verifiedByName} द्वारा सत्यापित`)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dispatch & Status Update Form */}
                  <form
                    onSubmit={handleTransitionRequest}
                    className="p-4 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-3"
                  >
                    <div className="text-sm font-bold text-[#102A43] dark:text-white">
                      {tr('Assign Unit, Hospital & Update Dispatch Status', 'बचाव इकाई, अस्पताल और डिस्पैच स्थिति अपडेट करें')}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {tr('Regional Rescue Unit', 'क्षेत्रीय बचाव इकाई')} ({roadAssist.candidateUnits.length})
                        </label>
                        <select
                          value={assignUnitId}
                          onChange={(e) => setAssignUnitId(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                        >
                          <option value="">{tr('No unit selected', 'कोई इकाई चयनित नहीं')}</option>
                          {roadAssist.candidateUnits.map((cu) => (
                            <option key={cu.unit.id} value={cu.unit.id}>
                              {cu.unit.callSign} · {cu.unit.unitType} ({translateRescueUnitStatus(language, cu.unit.status)}
                              {cu.distanceKm !== null ? `, ${cu.distanceKm} ${tr('km', 'किमी')}` : ''}
                              {cu.unit.incidentId?.startsWith('TRN-') ? `, ${tr('Simulated GPS', 'सिम्युलेटेड GPS')}` : ''})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          <span className="inline-flex items-center gap-1">
                            <Hospital className="w-3.5 h-3.5 text-[#087E8B]" />
                            <span>
                              {tr('Receiving Hospital', 'प्राप्तकर्ता अस्पताल')} ({roadAssist.candidateHospitals.length})
                            </span>
                          </span>
                        </label>
                        <select
                          value={assignHospitalId}
                          onChange={(e) => setAssignHospitalId(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                        >
                          <option value="">{tr('No hospital selected', 'कोई अस्पताल चयनित नहीं')}</option>
                          {roadAssist.candidateHospitals.map((ch) => (
                            <option key={ch.facility.id} value={ch.facility.id}>
                              {ch.facility.name}
                              {ch.distanceKm !== null ? ` (${ch.distanceKm} ${tr('km', 'किमी')})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          {tr('Next Status', 'अगली स्थिति')}
                        </label>
                        <select
                          value={nextReqStatus}
                          onChange={(e) => setNextReqStatus(e.target.value as RequestStatus)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-semibold"
                        >
                          <option value="verified">{translateRescueStatus(language, 'verified')}</option>
                          <option value="unit_assigned">{translateRescueStatus(language, 'unit_assigned')}</option>
                          <option value="dispatched">{translateRescueStatus(language, 'dispatched')}</option>
                          <option value="en_route">{translateRescueStatus(language, 'en_route')}</option>
                          <option value="on_scene">{translateRescueStatus(language, 'on_scene')}</option>
                          <option value="completed">{translateRescueStatus(language, 'completed')}</option>
                          <option value="rejected">{tr('Rejected / Closed', 'अस्वीकृत / बंद')}</option>
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={transitioningReq}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold transition-colors"
                      >
                        {transitioningReq
                          ? tr('Updating Dispatch...', 'डिस्पैच अपडेट हो रहा है...')
                          : tr('Update Rescue Status', 'बचाव स्थिति अपडेट करें')}
                      </button>
                    </div>

                    {nextReqStatus === 'rejected' && (
                      <input
                        type="text"
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder={tr('Reason for rejection / closure', 'अस्वीकृति / बंद करने का कारण')}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                      />
                    )}
                  </form>
                </>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
