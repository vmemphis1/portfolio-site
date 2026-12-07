/** Friendly names for the region and location codes each platform reports. Unknown codes are shown as they are. */
const vercelRegions: Record<string, string> = {
  syd1: 'Sydney', hnd1: 'Tokyo', kix1: 'Osaka', icn1: 'Seoul', sin1: 'Singapore', bom1: 'Mumbai', hkg1: 'Hong Kong',
  iad1: 'Washington, D.C.', cle1: 'Cleveland', pdx1: 'Portland', sfo1: 'San Francisco', yul1: 'Montréal',
  gru1: 'São Paulo', lhr1: 'London', dub1: 'Dublin', cdg1: 'Paris', fra1: 'Frankfurt', arn1: 'Stockholm',
  cpt1: 'Cape Town', dxb1: 'Dubai',
};

const awsRegions: Record<string, string> = {
  'ap-southeast-2': 'Sydney', 'ap-southeast-4': 'Melbourne', 'ap-southeast-1': 'Singapore', 'ap-northeast-1': 'Tokyo',
  'ap-south-1': 'Mumbai', 'us-east-1': 'N. Virginia', 'us-east-2': 'Ohio', 'us-west-1': 'N. California',
  'us-west-2': 'Oregon', 'eu-west-1': 'Ireland', 'eu-west-2': 'London', 'eu-central-1': 'Frankfurt',
  'ca-central-1': 'Canada', 'sa-east-1': 'São Paulo',
};

/** Cloudflare reports the IATA code of the airport nearest the data centre that answered. */
const cloudflareColos: Record<string, string> = {
  SYD: 'Sydney', MEL: 'Melbourne', BNE: 'Brisbane', PER: 'Perth', ADL: 'Adelaide', CBR: 'Canberra', HBA: 'Hobart',
  AKL: 'Auckland', SIN: 'Singapore', NRT: 'Tokyo', KIX: 'Osaka', HKG: 'Hong Kong', ICN: 'Seoul', BOM: 'Mumbai',
  LAX: 'Los Angeles', SJC: 'San Jose', SEA: 'Seattle', ORD: 'Chicago', DFW: 'Dallas', IAD: 'Ashburn', EWR: 'Newark',
  YYZ: 'Toronto', LHR: 'London', AMS: 'Amsterdam', FRA: 'Frankfurt', CDG: 'Paris', DUB: 'Dublin', ARN: 'Stockholm',
  GRU: 'São Paulo', JNB: 'Johannesburg', DXB: 'Dubai',
};

export const vercelRegionName = (code: string | null | undefined): string | null =>
  code ? vercelRegions[code] ?? code : null;

export const awsRegionName = (code: string | null | undefined): string | null => (code ? awsRegions[code] ?? code : null);

export const cloudflareColoName = (code: string | null | undefined): string | null =>
  code ? cloudflareColos[code.toUpperCase()] ?? code.toUpperCase() : null;

/** x-vercel-id looks like "syd1::iad1::abc-123": the edge location first, then the function region. */
export function parseVercelId(header: string | null): { edge: string | null; region: string | null } {
  if (!header) return { edge: null, region: null };
  const parts = header.split('::');
  return parts.length >= 3 ? { edge: parts[0] ?? null, region: parts[1] ?? null } : { edge: parts[0] ?? null, region: null };
}
