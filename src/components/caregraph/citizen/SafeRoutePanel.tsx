import React, { useEffect, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Navigation,
  RefreshCw,
  Route as RouteIcon,
  ShieldAlert,
} from 'lucide-react';
import type { IncidentContext, RoadDisruption } from '../../../types/suraksha';
import { useLanguage } from '../../../i18n/LanguageContext';
import { translateRoadObstruction, translateRoadVerification } from '../../../i18n/translations';
import {
  analyzeRouteDisruptions,
  type ComputedSafeRoute,
  decodePolyline,
  haversineKm,
} from './citizenUtils';

export interface SafeRouteTarget {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
  districtName?: string;
}

interface SafeRoutePanelProps {
  incident: IncidentContext;
  target: SafeRouteTarget | null;
  roadDisruptions: RoadDisruption[];
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onRoutesComputed: (
    recommended: ComputedSafeRoute | null,
    alternative: ComputedSafeRoute | null
  ) => void;
  onViewRouteInApp: () => void;
  onExitNavigation: () => void;
}

interface RawSdkStep {
  navigationInstruction?: {
    instructions?: string;
  };
}

interface RawSdkRoute {
  path?: Array<{ lat: (() => number) | number; lng: (() => number) | number }>;
  polyline?: { encodedPolyline?: string };
  distanceMeters?: number;
  durationMillis?: number;
  routeLabels?: string[];
  legs?: Array<{
    steps?: RawSdkStep[];
  }>;
}

function extractPathFromSdkRoute(route: RawSdkRoute): Array<{ lat: number; lng: number }> {
  if (Array.isArray(route.path) && route.path.length >= 2) {
    const out: Array<{ lat: number; lng: number }> = [];
    for (const pt of route.path) {
      const lat = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
      const lng = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        out.push({ lat, lng });
      }
    }
    if (out.length >= 2) return out;
  }
  if (route.polyline?.encodedPolyline) {
    return decodePolyline(route.polyline.encodedPolyline);
  }
  return [];
}

function extractRoadNames(route: RawSdkRoute): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const steps = route.legs?.[0]?.steps || [];
  for (const step of steps) {
    const raw = step.navigationInstruction?.instructions;
    if (!raw) continue;
    const clean = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const match = clean.match(/\b(?:on|onto|via|toward|towards)\s+([^,/()]{3,42})/i);
    if (match?.[1]) {
      const road = match[1].trim();
      const key = road.toLowerCase();
      if (!seen.has(key) && road.length >= 3) {
        seen.add(key);
        names.push(road);
      }
    }
    if (names.length >= 4) break;
  }
  return names;
}

export const SafeRoutePanel: React.FC<SafeRoutePanelProps> = ({
  incident,
  target,
  roadDisruptions,
  mapsAvailable,
  quotaExhausted,
  onRoutesComputed,
  onViewRouteInApp,
  onExitNavigation,
}) => {
  const { language, isHi, tr } = useLanguage();
  const routesLib = useMapsLibrary('routes');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recommended, setRecommended] = useState<ComputedSafeRoute | null>(null);
  const [alternative, setAlternative] = useState<ComputedSafeRoute | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!target) {
      setRecommended(null);
      setAlternative(null);
      setErrorMsg(null);
      setLoading(false);
      onRoutesComputed(null, null);
      return;
    }

    if (!mapsAvailable || quotaExhausted) {
      setRecommended(null);
      setAlternative(null);
      setLoading(false);
      setErrorMsg(
        quotaExhausted
          ? tr(
              'In-app route calculation is unavailable because the Google Maps quota limit was reached.',
              'Google Maps कोटा सीमा पूरी होने के कारण ऐप के भीतर मार्ग गणना अभी उपलब्ध नहीं है।'
            )
          : tr(
              'In-app route calculation requires an active Google Maps connection.',
              'ऐप के भीतर मार्ग गणना के लिए सक्रिय Google Maps कनेक्शन आवश्यक है।'
            )
      );
      onRoutesComputed(null, null);
      return;
    }

    if (!routesLib) {
      setLoading(true);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);

    (async () => {
      try {
        const RouteClass = routesLib.Route as unknown as {
          computeRoutes?: (req: unknown) => Promise<{ routes?: RawSdkRoute[] }>;
        };

        if (typeof RouteClass?.computeRoutes !== 'function') {
          throw new Error('Google Maps Routes API is not initialized in this browser session.');
        }

        let resp: { routes?: RawSdkRoute[] };
        try {
          resp = await RouteClass.computeRoutes({
            origin: { lat: incident.lat, lng: incident.lng },
            destination: { lat: target.lat, lng: target.lng },
            travelMode: 'DRIVING',
            computeAlternativeRoutes: true,
            routingPreference: 'TRAFFIC_AWARE',
            fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs', 'routeLabels'],
          });
        } catch {
          resp = await RouteClass.computeRoutes({
            origin: { lat: incident.lat, lng: incident.lng },
            destination: { lat: target.lat, lng: target.lng },
            travelMode: 'DRIVING',
            computeAlternativeRoutes: true,
            fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs', 'routeLabels'],
          });
        }

        if (cancelled) return;

        const rawRoutes = resp.routes || [];
        if (rawRoutes.length === 0) {
          throw new Error('No drivable road routes were returned between your location and this hospital.');
        }

        const evaluated: ComputedSafeRoute[] = rawRoutes
          .map((r, idx) => {
            const path = extractPathFromSdkRoute(r);
            if (path.length < 2) return null;
            const distanceKm = Math.round(((r.distanceMeters ?? 0) / 1000) * 10) / 10;
            const durationMins = r.durationMillis
              ? Math.max(1, Math.round(r.durationMillis / 60000))
              : Math.max(2, Math.round(distanceKm * 2.5));
            const overlap = analyzeRouteDisruptions(path, roadDisruptions);
            const roadNames = extractRoadNames(r);

            return {
              id: `route-${idx}`,
              isRecommended: false,
              label: idx === 0 ? 'Primary Corridor' : `Route Option ${idx + 1}`,
              distanceKm,
              durationMins,
              path,
              roadNames,
              overlap,
              recommendationReason: '',
            };
          })
          .filter((item): item is ComputedSafeRoute => item !== null);

        if (evaluated.length === 0) {
          throw new Error('Route geometry unavailable from Google Routes API.');
        }

        const sorted = [...evaluated].sort((a, b) => {
          const aBlock = a.overlap.hasConfirmedOverlap ? 2 : a.overlap.hasWarningOverlap ? 1 : 0;
          const bBlock = b.overlap.hasConfirmedOverlap ? 2 : b.overlap.hasWarningOverlap ? 1 : 0;
          if (aBlock !== bBlock) return aBlock - bBlock;
          if (a.durationMins !== b.durationMins) return a.durationMins - b.durationMins;
          return a.distanceKm - b.distanceKm;
        });

        const best = {
          ...sorted[0],
          isRecommended: true,
          label: tr('Recommended Route', 'अनुशंसित मार्ग'),
          recommendationReason: sorted[0].overlap.hasConfirmedOverlap
            ? tr(
                'Shortest available corridor — intersects a reported blockage; verify locally before departure.',
                'सबसे छोटा उपलब्ध मार्ग — इसमें एक सूचित अवरोध आता है; निकलने से पहले स्थानीय पुष्टि अवश्य करें।'
              )
            : sorted[0].overlap.hasWarningOverlap
              ? tr(
                  'Avoids confirmed closures; passes near a partial or unverified disruption.',
                  'पुष्ट बंद सड़कों से बचता है; आंशिक या असत्यापित बाधा के पास से गुजरता है।'
                )
              : evaluated.length > 1 && sorted.slice(1).some((r) => r.overlap.hasConfirmedOverlap)
                ? tr(
                    'Recommended because alternative corridor intersects an active road blockage.',
                    'अनुशंसित क्योंकि वैकल्पिक मार्ग में सक्रिय सड़क अवरोध है।'
                  )
                : tr(
                    'Clear of known active road blockages with shortest estimated travel time.',
                    'ज्ञात सक्रिय सड़क अवरोधों से मुक्त और सबसे कम अनुमानित यात्रा समय वाला मार्ग।'
                  ),
        };

        const alt = sorted[1]
          ? {
              ...sorted[1],
              isRecommended: false,
              label: tr('Alternative Route', 'वैकल्पिक मार्ग'),
              recommendationReason: sorted[1].overlap.hasConfirmedOverlap
                ? isHi
                  ? `सूचित अवरोध से होकर गुजरता है (${sorted[1].overlap.overlappingDisruptions
                      .map((d) => d.roadName)
                      .slice(0, 2)
                      .join(', ')})।`
                  : `Intersects reported blockage (${sorted[1].overlap.overlappingDisruptions
                      .map((d) => d.roadName)
                      .slice(0, 2)
                      .join(', ')}).`
                : sorted[1].overlap.hasWarningOverlap
                  ? tr(
                      'Passes near a partial/reported disruption; longer drive time.',
                      'आंशिक या सूचित बाधा के पास से गुजरता है; यात्रा समय अधिक है।'
                    )
                  : tr(
                      'Backup drivable route if road conditions change.',
                      'सड़क स्थिति बदलने पर बैकअप वाहन-योग्य मार्ग।'
                    ),
            }
          : null;

        setRecommended(best);
        setAlternative(alt);
        onRoutesComputed(best, alt);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          if (typeof window !== 'undefined') {
            window.__surakshaMapsQuotaExhausted = true;
            window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
          }
        }
        setRecommended(null);
        setAlternative(null);
        setErrorMsg(msg || tr('Unable to compute safe driving routes right now.', 'अभी सुरक्षित ड्राइविंग मार्ग की गणना नहीं हो सकी।'));
        onRoutesComputed(null, null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    target,
    incident.lat,
    incident.lng,
    routesLib,
    mapsAvailable,
    quotaExhausted,
    roadDisruptions,
    retryTick,
    onRoutesComputed,
    language,
  ]);

  if (!target) {
    return (
      <section className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-3">
          <RouteIcon className="w-4 h-4 text-[#087E8B] shrink-0" />
          <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300">
            {isHi ? (
              <>
                <strong className="font-semibold text-[#102A43] dark:text-white">सुरक्षित मार्ग नेविगेशन:</strong>{' '}
                ड्राइविंग मार्गों की तुलना करने, सड़क अवरोध देखने या Google Maps नेविगेशन शुरू करने के लिए किसी भी अस्पताल पर <strong>सुरक्षित मार्ग</strong> चुनें।
              </>
            ) : (
              <>
                <strong className="font-semibold text-[#102A43] dark:text-white">Safe Route Navigation:</strong>{' '}
                Click <strong>Safe Route</strong> on any hospital to compare driving routes, check road disruptions, or launch Google Maps navigation.
              </>
            )}
          </p>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
          {tr('Follow official emergency instructions.', 'आधिकारिक आपातकालीन निर्देशों का पालन करें।')}
        </span>
      </section>
    );
  }

  const straightLineKm = Math.round(haversineKm(incident.lat, incident.lng, target.lat, target.lng) * 10) / 10;
  const googleMapsRouteUrl = `https://www.google.com/maps/dir/?api=1&origin=${incident.lat},${incident.lng}&destination=${target.lat},${target.lng}&travelmode=driving`;
  const googleMapsNavUrl = `${googleMapsRouteUrl}&dir_action=navigate`;

  return (
    <section className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-5 space-y-4">
      {/* Header & Required 4 Navigation Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[#087E8B] shrink-0" />
            <h2 className="text-base font-bold text-[#102A43] dark:text-white truncate">
              {isHi ? `${target.name} तक सुरक्षित मार्ग` : `Safe Route to ${target.name}`}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isHi
              ? `प्रारंभ: ${incident.locationName} (${incident.districtName})`
              : `From ${incident.locationName} (${incident.districtName})`}
            {target.address ? ` · ${target.address}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onViewRouteInApp}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{tr('View Route', 'मार्ग देखें')}</span>
          </button>

          <a
            href={googleMapsRouteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] hover:bg-[#F4F7FA] text-xs font-semibold text-[#102A43] dark:text-white whitespace-nowrap"
          >
            <span>{tr('Open in Google Maps', 'Google Maps में खोलें')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#087E8B]" />
          </a>

          <a
            href={googleMapsNavUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#26966F] hover:bg-[#1F7D5C] text-white text-xs font-semibold whitespace-nowrap"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{tr('Start Navigation', 'नेविगेशन शुरू करें')}</span>
            <ExternalLink className="w-3 h-3 opacity-85" />
          </a>

          <button
            type="button"
            onClick={onExitNavigation}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:bg-[#E7F0F4] text-xs font-semibold text-[#102A43] dark:text-white whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{tr('Back to CareGraph', 'CareGraph पर लौटें')}</span>
          </button>
        </div>
      </div>

      {/* Route Body */}
      {loading ? (
        <div className="p-4 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
          <RefreshCw className="w-4 h-4 animate-spin text-[#087E8B]" />
          <span>{tr('Evaluating driving routes and checking road blockage intersections...', 'ड्राइविंग मार्गों और सड़क अवरोधों की जाँच हो रही है...')}</span>
        </div>
      ) : errorMsg || !recommended ? (
        <div className="p-4 rounded-xl border border-[#F28C38]/40 bg-[#F28C38]/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#102A43] dark:text-white">
            <AlertTriangle className="w-4 h-4 text-[#F28C38] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                {errorMsg || tr('Road route calculation is unavailable right now.', 'अभी सड़क मार्ग गणना उपलब्ध नहीं है।')}
              </p>
              <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                {isHi ? (
                  <>
                    सीधी दूरी संदर्भ: <strong>{straightLineKm} किमी</strong> (यह सड़क मार्ग नहीं है)। ऊपर <strong>Google Maps में खोलें</strong> या <strong>नेविगेशन शुरू करें</strong> उपयोग करें।
                  </>
                ) : (
                  <>
                    Straight-line distance reference: <strong>{straightLineKm} km</strong> (not a drivable road path). Use <strong>Open in Google Maps</strong> or <strong>Start Navigation</strong> above.
                  </>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="px-3.5 py-2 rounded-xl border border-[#DCE6EE] bg-white text-xs font-semibold text-[#102A43] whitespace-nowrap self-start sm:self-center"
          >
            {tr('Retry In-App Route', 'मार्ग पुनः जाँचें')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[recommended, alternative]
            .filter((r): r is ComputedSafeRoute => r !== null)
            .map((route) => {
              const hasBlocked = route.overlap.hasConfirmedOverlap;
              const hasWarn = route.overlap.hasWarningOverlap;
              return (
                <div
                  key={route.id}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    route.isRecommended
                      ? hasBlocked
                        ? 'border-[#D94B4B]/50 bg-[#D94B4B]/5'
                        : 'border-[#087E8B]/50 bg-[#E7F0F4]/40 dark:bg-[#0D2134]'
                      : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-3 h-1 rounded-full ${
                          route.isRecommended
                            ? hasBlocked
                              ? 'bg-[#D94B4B]'
                              : 'bg-[#087E8B]'
                            : 'bg-[#475569]'
                        }`}
                      />
                      <span className="text-xs font-bold text-[#102A43] dark:text-white">
                        {route.label}
                      </span>
                    </div>

                    {hasBlocked ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {tr('Blockage Overlap', 'मार्ग में अवरोध')}
                      </span>
                    ) : hasWarn ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#C26518] dark:text-[#FDBA74]">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {tr('Caution Near Route', 'मार्ग के पास सावधानी')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {tr('Clear of Reported Closures', 'सूचित अवरोधों से मुक्त')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-4 tabular-nums">
                    <span className="text-xl font-bold text-[#102A43] dark:text-white">
                      {route.durationMins} {tr('min', 'मिनट')}
                    </span>
                    <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      {route.distanceKm} {tr('km', 'किमी')}
                    </span>
                    <span className="text-xs text-slate-500 inline-flex items-center gap-1 ml-auto">
                      <Clock className="w-3 h-3" />
                      {tr('Driving estimate', 'अनुमानित यात्रा समय')}
                    </span>
                  </div>

                  {route.roadNames.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-[#102A43] dark:text-slate-200">{tr('Via: ', 'वाया: ')}</span>
                      {route.roadNames.join(' · ')}
                    </div>
                  )}

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {route.recommendationReason}
                  </p>

                  {route.overlap.overlappingDisruptions.length > 0 && (
                    <div className="pt-1.5 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-1">
                      {route.overlap.overlappingDisruptions.map((d) => (
                        <div key={d.id} className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                          {d.roadName} ({translateRoadVerification(language, d.verificationStatus)}) — {translateRoadObstruction(language, d.obstructionType)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Honest Navigation & Safety Note */}
      <div className="border-t border-[#DCE6EE] dark:border-[#234B6E] pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          {tr(
            'Route recommendations are based on available road and alert information. Follow official emergency instructions.',
            'मार्ग सुझाव उपलब्ध सड़क और चेतावनी डेटा पर आधारित हैं। आधिकारिक आपातकालीन निर्देशों का पालन करें।'
          )}
        </span>
        <span>
          {tr(
            'Turn-by-turn voice guidance opens externally via Google Maps.',
            'टर्न-बाय-टर्न वॉइस नेविगेशन Google Maps ऐप में खुलता है।'
          )}
        </span>
      </div>
    </section>
  );
};
