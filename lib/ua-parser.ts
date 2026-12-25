/**
 * User-Agent Parsing (powered by bowser)
 * Used by both chat route (server-side) and analytics (client-side)
 */

import Bowser from "bowser";

export interface ParsedUA {
  browser: string;
  browserVersion: string;
  os: string;
  osVersion: string;
  deviceType: "desktop" | "mobile" | "tablet";
}

export function parseUserAgent(userAgent: string): ParsedUA {
  if (!userAgent || isSDKUserAgent(userAgent)) {
    return {
      browser: "Unknown",
      browserVersion: "",
      os: "Unknown",
      osVersion: "",
      deviceType: "desktop",
    };
  }

  const parsed = Bowser.parse(userAgent);

  return {
    browser: parsed.browser.name || "Unknown",
    browserVersion: parsed.browser.version || "",
    os: parsed.os.name || "Unknown",
    osVersion: parsed.os.version || "",
    deviceType: (parsed.platform.type as ParsedUA["deviceType"]) || "desktop",
  };
}

/** Detect synthetic user-agent strings injected by HTTP client libraries */
function isSDKUserAgent(ua: string): boolean {
  return /^(ai-sdk|node-fetch|axios|undici|got)\//i.test(ua);
}
