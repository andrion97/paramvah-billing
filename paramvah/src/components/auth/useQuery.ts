"use client";
import { useSyncExternalStore } from "react";
/** Reads one query-string value without Suspense (empty during server render). */
export function useQueryParam(name: string): string {
  return useSyncExternalStore(() => () => {}, () => new URLSearchParams(window.location.search).get(name) ?? "", () => "");
}
