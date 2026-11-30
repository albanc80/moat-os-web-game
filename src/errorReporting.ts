// Client error reporting: uncaught errors go to the console and, when served by the Docker image,
// to POST /api/log, which nginx appends to logs/client-errors.log. Reporting must never break the game.
const ENDPOINT = '/api/log';
/** Caps one session's reports so a render loop cannot flood the log; nginx also rate-limits per client. */
export const MAX_REPORTS_PER_SESSION = 20;

export interface ErrorReport {
  source: string;
  message: string;
  stack?: string;
  path: string;
  ts: string; // ISO 8601
  ua: string;
}

const reported = new Set<string>();

/** Text for a non-Error rejection reason; circular objects and BigInts make JSON.stringify throw, so fall back. */
function describe(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function buildReport(error: unknown, source: string): ErrorReport {
  const err = error instanceof Error ? error : new Error(describe(error));
  return {
    source,
    message: String(err.message).slice(0, 500),
    stack: typeof err.stack === 'string' ? err.stack.slice(0, 2000) : undefined,
    path: location.pathname.slice(0, 200),
    ts: new Date().toISOString(),
    ua: navigator.userAgent.slice(0, 200),
  };
}

/** Logs and ships one error; repeats of the same error and anything past the session cap are dropped. Returns whether it was sent. */
export function reportError(error: unknown, source: string, send: (body: string) => void = beacon): boolean {
  const report = buildReport(error, source);
  const key = `${source}|${report.message}`;
  if (reported.has(key) || reported.size >= MAX_REPORTS_PER_SESSION) return false;
  reported.add(key);
  console.error(`[${source}]`, error);
  send(JSON.stringify(report));
  return true;
}

function beacon(body: string) {
  try {
    navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'application/json' }));
  } catch {
    /* no endpoint (dev server, static host) or beacon refused: the console still has it */
  }
}

export function installGlobalErrorReporting() {
  addEventListener('error', (e) => reportError(e.error ?? e.message, 'window.error'));
  addEventListener('unhandledrejection', (e) => reportError(e.reason, 'unhandledrejection'));
}

/** Test hook: forget what this session already reported. */
export function resetReportedErrors() {
  reported.clear();
}
