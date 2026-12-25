"use client";

import { useSyncExternalStore } from "react";
import { GA_ID } from "@/lib/site";

const STORAGE_KEY = "analytics-consent";
const CONSENT_EVENT = "analytics-consent-change";

function readConsent() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function setGoogleAnalyticsDisabled(disabled: boolean) {
  if (typeof window !== "undefined" && GA_ID) {
    Reflect.set(window, `ga-disable-${GA_ID}`, disabled);
  }
}

function applyConsent(consented: boolean) {
  setGoogleAnalyticsDisabled(!consented || isDoNotTrackEnabled());
}

function subscribe(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      const consented = readConsent();
      applyConsent(consented);
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CONSENT_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CONSENT_EVENT, callback);
  };
}

export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribe, readConsent, () => false);
}

export function saveAnalyticsConsent(consented: boolean) {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(consented));
  } catch {
    return false;
  }
  applyConsent(consented);
  window.dispatchEvent(new Event(CONSENT_EVENT));
  return true;
}

export function isDoNotTrackEnabled() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const setting = navigator.doNotTrack || Reflect.get(window, "doNotTrack");
  return setting === "1" || setting?.toLowerCase() === "yes";
}

export function isPublicAnalyticsPath(pathname: string) {
  return ![
    pathname === "/admin" || pathname.startsWith("/admin/"),
    pathname === "/api" || pathname.startsWith("/api/"),
    pathname === "/analytics" || pathname.startsWith("/analytics/"),
    pathname === "/chat" || pathname.startsWith("/chat/"),
  ].some(Boolean);
}

export function canTrackAnalytics(pathname?: string) {
  return readConsent() && !isDoNotTrackEnabled() &&
    isPublicAnalyticsPath(pathname ?? (typeof window === "undefined" ? "/" : window.location.pathname));
}

export function filterAnalyticsEvent<T extends { url: string }>(event: T): T | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(event.url, window.location.origin);
    if (!canTrackAnalytics() || !isPublicAnalyticsPath(url.pathname)) return null;
    return { ...event, url: `${url.origin}${url.pathname}` };
  } catch {
    return null;
  }
}
