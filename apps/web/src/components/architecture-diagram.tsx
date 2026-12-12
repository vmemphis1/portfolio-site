import type { ProviderId } from '@portfolio/content';

/**
 * Hand-placed SVG of how the four platforms connect. Lines never cross. On small screens the
 * request flows listed below the diagram carry the same information.
 */
const boxes: { id: ProviderId; name: string; x: number; lines: string[] }[] = [
  { id: 'cloudflare', name: 'Cloudflare', x: 20, lines: ['Worker, Workers AI', 'KV, R2, Turnstile'] },
  { id: 'vercel', name: 'Vercel', x: 290, lines: ['Next.js pages', 'Functions in Sydney'] },
  { id: 'supabase', name: 'Supabase', x: 560, lines: ['Postgres, Data API', 'Row level security'] },
  { id: 'aws', name: 'AWS', x: 830, lines: ['Lambda, DynamoDB', 'SNS, CDK'] },
];

const BOX_W = 190;
const BOX_Y = 150;
const BOX_H = 96;
const EXT_Y = 356;
const EXT_H = 44;

function Label({ x, y, children, anchor = 'start' }: { x: number; y: number; children: string; anchor?: 'start' | 'middle' | 'end' }) {
  return (
    <text x={x} y={y} textAnchor={anchor} className="fill-ink-2" fontSize={12}>
      {children}
    </text>
  );
}

function External({ x, w, children }: { x: number; w: number; children: string }) {
  return (
    <g>
      <rect x={x} y={EXT_Y} width={w} height={EXT_H} rx={8} className="fill-sunken stroke-line-strong" strokeDasharray="4 3" />
      <text x={x + w / 2} y={EXT_Y + 27} textAnchor="middle" fontSize={13} className="fill-ink">
        {children}
      </text>
    </g>
  );
}

export function ArchitectureDiagram() {
  return (
    <svg
      viewBox="0 0 1040 420"
      role="img"
      aria-labelledby="arch-title arch-desc"
      className="h-auto w-full text-ink-3"
      fontFamily="var(--font-sans)"
    >
      <title id="arch-title">How this site’s platforms connect</title>
      <desc id="arch-desc">
        The visitor’s browser loads pages from Vercel, gets screenshots, AI chat replies and a visit pass from Cloudflare,
        and sends the contact form to AWS. Cloudflare checks each visit once with Turnstile. Vercel reads content from
        Supabase and GitHub data from Cloudflare, and Supabase asks Vercel to rebuild pages when content changes.
        Cloudflare refreshes GitHub data and keeps Supabase awake every six hours. AWS checks the visit pass and emails
        each message to the owner.
      </desc>
      <defs>
        <marker id="arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 1 L9 5 L0 9 z" fill="currentColor" />
        </marker>
      </defs>

      {/* Browser */}
      <rect x={20} y={16} width={1000} height={48} rx={10} className="fill-surface stroke-line-strong" />
      <text x={520} y={45} textAnchor="middle" fontSize={15} fontWeight={600} className="fill-ink">
        Visitor’s browser
      </text>

      {/* Browser to each platform */}
      <g stroke="currentColor" strokeWidth={1.5} fill="none" markerEnd="url(#arch-arrow)">
        <path d="M115 64 V148" />
        <path d="M385 64 V148" />
        <path d="M925 64 V148" />
      </g>
      <Label x={123} y={110}>visit check, chat & screenshots</Label>
      <Label x={393} y={110}>pages</Label>
      <Label x={933} y={110}>contact form</Label>

      {/* Platform boxes */}
      {boxes.map((b) => (
        <g key={b.id}>
          <rect x={b.x} y={BOX_Y} width={BOX_W} height={BOX_H} rx={10} className="fill-surface stroke-line-strong" />
          <circle cx={b.x + 22} cy={BOX_Y + 27} r={5} fill={`var(--${b.id})`} />
          <text x={b.x + 35} y={BOX_Y + 32} fontSize={15} fontWeight={600} className="fill-ink">
            {b.name}
          </text>
          {b.lines.map((line, i) => (
            <text key={line} x={b.x + 17} y={BOX_Y + 58 + i * 19} fontSize={12} className="fill-ink-2">
              {line}
            </text>
          ))}
        </g>
      ))}

      {/* Between platforms */}
      <g stroke="currentColor" strokeWidth={1.5} fill="none" markerEnd="url(#arch-arrow)">
        <path d="M288 186 H213" />
        <path d="M482 182 H557" />
        <path d="M558 216 H483" />
        <path d="M170 246 V300 H655 V249" />
        <path d="M60 246 V353" />
        <path d="M150 246 V353" />
        <path d="M975 246 V353" />
      </g>
      <Label x={250} y={177} anchor="middle">GitHub data</Label>
      <Label x={520} y={173} anchor="middle">content</Label>
      <Label x={520} y={234} anchor="middle">rebuild</Label>
      <Label x={412} y={292} anchor="middle">keep-alive query every 6 hours</Label>
      <Label x={66} y={334}>6-hourly</Label>
      <Label x={156} y={334}>verify</Label>
      <Label x={983} y={334}>email</Label>

      {/* Outside services */}
      <External x={20} w={100}>GitHub API</External>
      <External x={128} w={120}>Turnstile API</External>
      <External x={935} w={85}>Inbox</External>
    </svg>
  );
}
