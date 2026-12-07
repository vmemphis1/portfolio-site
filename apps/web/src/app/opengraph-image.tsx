import { ImageResponse } from 'next/og';
import { profile } from '@portfolio/content';

export const alt = `${profile.name}, ${profile.role}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const dots = ['#338ced', '#e76624', '#00a888', '#d28e05'];

/** The preview card shown when a link to the site is shared. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#0b0b0b',
          color: '#efefef',
          padding: 80,
        }}
      >
        <div style={{ display: 'flex', gap: 14 }}>
          {dots.map((colour) => (
            <div key={colour} style={{ width: 26, height: 26, borderRadius: 13, background: colour }} />
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 80, fontWeight: 700, letterSpacing: -2 }}>{profile.name}</div>
          <div style={{ fontSize: 34, color: '#a6a6a6', marginTop: 24, lineHeight: 1.4, maxWidth: 980 }}>{profile.intro}</div>
        </div>
        <div style={{ display: 'flex', fontSize: 26, color: '#8a8a8a' }}>
          {profile.role} · {profile.location}
        </div>
      </div>
    ),
    size,
  );
}
