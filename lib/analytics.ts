/**
 * Analytics Tracking Utility
 * Client-side helper for tracking user interactions
 */

import { ANALYTICS_EVENTS } from "./constants";
import { canTrackAnalytics } from "./analytics-consent";

interface AnalyticsEvent {
  eventType: string;
  eventData?: Record<string, unknown>;
}

/**
 * Track an analytics event
 */
export async function trackEvent(event: AnalyticsEvent): Promise<void> {
  if (!canTrackAnalytics()) return;
  try {
    // Get or create session ID
    const sessionId = getSessionId();

    // Get device information
    const deviceInfo = getDeviceInfo();

    await fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        eventType: event.eventType,
        eventData: event.eventData || {},
        referrer: deviceInfo.referrer,
        pageUrl: deviceInfo.pageUrl,
      }),
    });
  } catch {
    // Silent fail - don't break user experience
    console.error("analytics_request_failed");
  }
}

/**
 * Get or create session ID
 */
function getSessionId(): string {
  if (typeof window === "undefined") return "";

  let sessionId = sessionStorage.getItem("sessionId");

  if (!sessionId) {
    sessionId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? `session_${crypto.randomUUID()}`
        : `session_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
    sessionStorage.setItem("sessionId", sessionId);
  }

  return sessionId;
}

interface DeviceInfo {
  referrer?: string;
  pageUrl?: string;
}

/**
 * Get device and browser information
 */
function getDeviceInfo(): DeviceInfo {
  if (typeof window === "undefined") {
    return {};
  }

  return {
    referrer: safeUrlPath(document.referrer),
    pageUrl: window.location.pathname,
  };
}

function safeUrlPath(value: string) {
  if (!value) return "";
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

/**
 * Track page view
 */
export function trackPageView(pagePath: string): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.PAGE_VIEW,
    eventData: { page: pagePath },
  });
}

/**
 * Track chat started
 */
export function trackChatStarted(): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.CHAT_STARTED,
  });
}

/**
 * Track chat message sent
 */
export function trackChatMessage(messageLength: number): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.CHAT_MESSAGE_SENT,
    eventData: { messageLength },
  });
}

/**
 * Track experience clicked
 */
export function trackExperienceClick(
  experienceId: string,
  company: string
): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.EXPERIENCE_CLICKED,
    eventData: { experienceId, company },
  });
}

/**
 * Track project clicked
 */
export function trackProjectClick(
  projectId: string,
  projectName: string
): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.PROJECT_CLICKED,
    eventData: { projectId, projectName },
  });
}

/**
 * Track blog post clicked
 */
export function trackBlogClick(blogId: string, title: string): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.BLOG_CLICKED,
    eventData: { blogId, title },
  });
}

/**
 * Track contact attempt
 */
export function trackContactAttempt(method: string): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.CONTACT_ATTEMPT,
    eventData: { method },
  });
}

/**
 * Track external link clicked
 */
export function trackExternalLinkClick(url: string, label: string): void {
  trackEvent({
    eventType: ANALYTICS_EVENTS.EXTERNAL_LINK_CLICKED,
    eventData: { url: safeUrlPath(url), label },
  });
}
