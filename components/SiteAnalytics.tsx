"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { GoogleAnalytics } from "@next/third-parties/google";
import {
  filterAnalyticsEvent,
  isDoNotTrackEnabled,
  isPublicAnalyticsPath,
  useAnalyticsConsent,
} from "@/lib/analytics-consent";

export default function SiteAnalytics({
  nonce,
  gaId,
  vercelHosted,
}: {
  nonce?: string;
  gaId?: string;
  vercelHosted: boolean;
}) {
  const pathname = usePathname();
  const consented = useAnalyticsConsent();
  const enabled = consented && !isDoNotTrackEnabled() && isPublicAnalyticsPath(pathname);

  useEffect(() => {
    if (gaId) {
      Reflect.set(window, `ga-disable-${gaId}`, !enabled);
    }
  }, [enabled, gaId]);

  if (!enabled || (!vercelHosted && !gaId)) return null;

  return (
    <>
      {vercelHosted && <SpeedInsights beforeSend={filterAnalyticsEvent} />}
      {vercelHosted && <Analytics beforeSend={filterAnalyticsEvent} />}
      {gaId && <GoogleAnalytics gaId={gaId} nonce={nonce} />}
    </>
  );
}
