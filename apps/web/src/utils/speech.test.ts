import { describe, expect, it } from 'vitest';
import { formatDuration, formatDateShort, formatRelative } from './speech';

describe('web speech & formatting utils', () => {
  it('formats durations cleanly', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(125)).toBe('2:05');
    expect(formatDuration(-5)).toBe('0:00');
  });

  it('formats valid and invalid ISO dates safely', () => {
    expect(formatDateShort('2026-12-26T00:00:00.000Z')).toContain('2026');
    expect(formatDateShort('not-a-date')).toBe('—');
    expect(formatDateShort(null)).toBe('—');
  });

  it('formats relative timestamps safely', () => {
    expect(formatRelative(new Date().toISOString())).toBe('Just now');
    expect(formatRelative(null)).toBe('');
  });
});
