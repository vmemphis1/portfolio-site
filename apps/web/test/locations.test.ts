import { describe, expect, it } from 'vitest';
import { awsRegionName, cloudflareColoName, parseVercelId, vercelRegionName } from '@/lib/locations';

describe('location names', () => {
  it('names known codes and passes unknown ones through', () => {
    expect(vercelRegionName('syd1')).toBe('Sydney');
    expect(vercelRegionName('zzz9')).toBe('zzz9');
    expect(vercelRegionName(null)).toBeNull();
    expect(awsRegionName('ap-southeast-2')).toBe('Sydney');
    expect(cloudflareColoName('bne')).toBe('Brisbane');
    expect(cloudflareColoName('XYZ')).toBe('XYZ');
  });
});

describe('parseVercelId', () => {
  it('reads the edge location and the function region', () => {
    expect(parseVercelId('syd1::syd1::abc-123')).toEqual({ edge: 'syd1', region: 'syd1' });
    expect(parseVercelId('hnd1::abc-123')).toEqual({ edge: 'hnd1', region: null });
    expect(parseVercelId(null)).toEqual({ edge: null, region: null });
  });
});
