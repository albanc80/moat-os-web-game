// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildReport, MAX_REPORTS_PER_SESSION, reportError, resetReportedErrors } from './errorReporting';

describe('error reporting', () => {
  beforeEach(() => {
    resetReportedErrors();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('sends a JSON report with message, stack, source and timestamp', () => {
    const send = vi.fn();
    expect(reportError(new Error('boom'), 'react', send)).toBe(true);
    const report = JSON.parse(send.mock.calls[0][0]);
    expect(report).toMatchObject({ source: 'react', message: 'boom', path: '/' });
    expect(report.stack).toContain('boom');
    expect(new Date(report.ts).toISOString()).toBe(report.ts);
  });

  it('drops repeats of the same error and stops at the session cap', () => {
    const send = vi.fn();
    reportError(new Error('same'), 'react', send);
    expect(reportError(new Error('same'), 'react', send)).toBe(false);
    for (let i = 0; i < MAX_REPORTS_PER_SESSION + 5; i++) reportError(new Error(`e${i}`), 'window.error', send);
    expect(send).toHaveBeenCalledTimes(MAX_REPORTS_PER_SESSION);
  });

  it('handles non-Error rejections and truncates long fields', () => {
    expect(buildReport('plain string', 'unhandledrejection').message).toBe('plain string');
    expect(buildReport({ code: 42 }, 'unhandledrejection').message).toBe('{"code":42}');
    expect(buildReport(undefined, 'unhandledrejection').message).toBe('undefined');
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(buildReport(circular, 'unhandledrejection').message).toBe('[object Object]');
    expect(buildReport(10n, 'unhandledrejection').message).toBe('10');
    expect(buildReport(new Error('x'.repeat(5000)), 'react').message).toHaveLength(500);
  });
});
