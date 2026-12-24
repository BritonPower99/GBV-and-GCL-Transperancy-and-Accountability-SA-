import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}

export function BrandLogo({ size = 'md', animated = true }: BrandLogoProps) {
  const dims =
    size === 'lg' ? 'w-14 h-14' : size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';

  return (
    <div
      className={`relative ${dims} shrink-0 flex items-center justify-center ${
        animated ? 'animate-gold-glow' : ''
      }`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
      >
        <defs>
          <linearGradient id="goldFrame" x1="8" y1="14" x2="56" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F3DC8B" />
            <stop offset="50%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#9A781C" />
          </linearGradient>
          <linearGradient id="screenGrad" x1="12" y1="20" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0E2E24" />
            <stop offset="100%" stopColor="#0A131A" />
          </linearGradient>
        </defs>

        {/* Broadcast Signal Arcs */}
        <path
          d="M22 10C27.5 6 36.5 6 42 10"
          stroke="url(#goldFrame)"
          strokeWidth="2.4"
          strokeLinecap="round"
          className={animated ? 'animate-broadcast-wave' : undefined}
        />
        <path
          d="M26 15C29.5 12.5 34.5 12.5 38 15"
          stroke="#10B981"
          strokeWidth="2.2"
          strokeLinecap="round"
          className={animated ? 'animate-broadcast-wave' : undefined}
        />

        {/* Antenna V */}
        <path
          d="M24 17L30 22M40 17L34 22"
          stroke="url(#goldFrame)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />

        {/* Broadcast Monitor Frame */}
        <rect
          x="8"
          y="21"
          width="42"
          height="30"
          rx="6"
          fill="url(#screenGrad)"
          stroke="url(#goldFrame)"
          strokeWidth="2.6"
        />
        {/* Inner bezel */}
        <rect
          x="12"
          y="25"
          width="34"
          height="22"
          rx="3"
          stroke="rgba(212,175,55,0.4)"
          strokeWidth="1.2"
        />

        {/* Emerald SA Accountability Horizon */}
        <path
          d="M14 41C19 37 25 38 30 35C35 32 40 33 44 37"
          stroke="#10B981"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="29" cy="35" r="2.2" fill="#E5C158" />

        {/* Stand Base */}
        <path
          d="M19 55H39"
          stroke="url(#goldFrame)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Integrated Broadcast Microphone */}
        <rect
          x="44"
          y="26"
          width="11"
          height="17"
          rx="5.5"
          fill="#12141A"
          stroke="url(#goldFrame)"
          strokeWidth="2.3"
        />
        <path
          d="M47 32H52M47 36H52"
          stroke="#D4AF37"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M41 37C41 42.5 44.8 46.5 49.5 46.5C54.2 46.5 58 42.5 58 37"
          stroke="url(#goldFrame)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M49.5 46.5V54M45 54H54"
          stroke="url(#goldFrame)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
