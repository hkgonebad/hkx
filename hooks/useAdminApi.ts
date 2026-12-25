"use client";

import { useState, useCallback, useEffect, useRef } from "react";

/** Pages with their own loading indicators can use the request directly. */
export async function adminFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<{ data: T | null; error: string | null; headers: Headers | null; cancelled: boolean }> {
  if (options.signal?.aborted) return { data: null, error: null, headers: null, cancelled: true };
  try {
    const headers = new Headers(options.headers);
    if (typeof options.body === "string" && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    const res = await fetch(url, {
      ...options,
      credentials: "same-origin",
      headers,
    });
    if (options.signal?.aborted) return { data: null, error: null, headers: null, cancelled: true };
    if (res.status === 401) {
      return { data: null, error: "Session expired — please sign in again", headers: res.headers, cancelled: false };
    }
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      if (options.signal?.aborted) return { data: null, error: null, headers: null, cancelled: true };
      if (res.ok) return { data: null, error: "Invalid response from server.", headers: res.headers, cancelled: false };
    }
    if (options.signal?.aborted) return { data: null, error: null, headers: null, cancelled: true };
    if (!res.ok) {
      const error = json && typeof json === "object" && "error" in json && typeof json.error === "string" ? json.error : `Request failed (${res.status})`;
      return { data: null, error, headers: res.headers, cancelled: false };
    }
    return { data: json as T, error: null, headers: res.headers, cancelled: false };
  } catch {
    if (options.signal?.aborted) return { data: null, error: null, headers: null, cancelled: true };
    return { data: null, error: "Request failed. Check your connection and try again.", headers: null, cancelled: false };
  }
}

/** Same-origin admin requests use the HttpOnly session cookie. */
export function useAdminApi() {
  const [loading, setLoading] = useState(false);
  const activeRequests = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}) => {
      if (options.signal?.aborted) return adminFetch<T>(url, options);
      activeRequests.current++;
      if (mounted.current) setLoading(true);
      try {
        return await adminFetch<T>(url, options);
      } finally {
        activeRequests.current--;
        if (mounted.current) setLoading(activeRequests.current > 0);
      }
    },
    []
  );

  return { apiFetch, loading };
}
