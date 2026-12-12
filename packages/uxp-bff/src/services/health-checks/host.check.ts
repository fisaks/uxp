import { HealthSeverity, HostHealthCheckConfig, HostHealthCheckHost } from "@uxp/common";
import { HealthCheckResult } from "./tls-cert.check";

export const HOST_STALE_SOURCE = "builtin:host-stale";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

type ReportDetails = Record<string, unknown> | null | undefined;

function epochSeconds(details: ReportDetails, field: string): number | null {
    const value = details?.[field];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** A host that keeps reporting warn (pendingSince in epoch seconds) for longer than errorDays becomes an error. */
export function escalateHostReport(
    config: HostHealthCheckConfig,
    severity: HealthSeverity,
    message: string,
    details: ReportDetails,
    now = Date.now(),
): { severity: HealthSeverity; message: string } {
    const since = epochSeconds(details, "pendingSince");
    if (severity !== "warn" || since === null) return { severity, message };

    const days = Math.floor((now - since * 1000) / DAY_MS);
    if (days < (config.errorDays || 30)) return { severity, message };

    return { severity: "error", message: `${message} (pending ${days} days)` };
}

/** Stale = no report within staleAfterHours (warn), twice as long (error). Returns null when the report is fresh. */
export function checkHostStale(
    host: HostHealthCheckHost,
    reportedAt: ReportDetails,
    now = Date.now(),
): HealthCheckResult | null {
    const reported = epochSeconds(reportedAt, "reportedAt");
    const staleMs = (host.staleAfterHours || 3) * HOUR_MS;
    const source = HOST_STALE_SOURCE;

    if (reported === null) {
        return { severity: "warn", message: `${host.id}: no status report received yet`, source };
    }

    const ageMs = now - reported * 1000;
    if (ageMs < staleMs) return null;

    const hours = Math.floor(ageMs / HOUR_MS);
    return {
        severity: ageMs >= staleMs * 2 ? "error" : "warn",
        message: `${host.id}: no status report for ${hours} hours`,
        details: { ...reportedAt, stale: true },
        source,
    };
}
