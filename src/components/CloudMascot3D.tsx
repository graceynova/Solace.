import React, { useState } from 'react';

interface CloudMascot3DProps {
  className?: string;
}

export const CloudMascot3D: React.FC<CloudMascot3DProps> = ({
  className = '',
}) => {
  const [imgMissing, setImgMissing] = useState<boolean>(false);

  const responsiveSizeStyle: React.CSSProperties = {
    width: 'clamp(140px, 23vw, 340px)',
    maxWidth: '100%',
    animation: 'cloudFloatGentle 4.2s ease-in-out infinite',
    willChange: 'transform',
  };

  return (
    <div
      className={`relative select-none flex items-end justify-center ${className}`}
      aria-label="3D Blue Cloud Mascot"
    >
      <style>{`
        @keyframes cloudFloatGentle {
          0%, 100% {
            transform: translate3d(0, 0px, 0);
          }
          50% {
            transform: translate3d(0, -7px, 0);
          }
        }
      `}</style>

      {!imgMissing ? (
        <img
          src="/characters/cloud-blue.png"
          alt="Blue character with a cloud above its head"
          onError={() => setImgMissing(true)}
          style={{
            ...responsiveSizeStyle,
            filter: 'drop-shadow(0 20px 28px rgba(37, 99, 235, 0.2))',
          }}
          className="h-auto object-contain rounded-[28px]"
        />
      ) : (
        <svg
          viewBox="0 0 220 260"
          style={{
            ...responsiveSizeStyle,
            filter: 'drop-shadow(0 20px 28px rgba(59, 130, 246, 0.2))',
          }}
          className="h-auto overflow-visible"
        >
          <defs>
            <linearGradient id="skyBackdropGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#CBE5FF" />
              <stop offset="65%" stopColor="#E6F2FF" />
              <stop offset="100%" stopColor="#F8FBFF" />
            </linearGradient>
            <radialGradient id="blueBodyGrad" cx="38%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#D8ECFF" />
              <stop offset="55%" stopColor="#A5CBF2" />
              <stop offset="100%" stopColor="#7EAAD9" />
            </radialGradient>
            <radialGradient id="cloudTopGrad" cx="40%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#EBF3FC" />
            </radialGradient>
            <radialGradient id="tearEyeGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#EBF6FF" />
              <stop offset="65%" stopColor="#8CC0EC" />
              <stop offset="100%" stopColor="#5C96C9" />
            </radialGradient>
          </defs>

          <rect
            x="8"
            y="8"
            width="204"
            height="244"
            rx="28"
            fill="url(#skyBackdropGrad)"
          />

          <circle cx="42" cy="54" r="3.5" fill="#FFFFFF" opacity="0.9" />
          <circle cx="176" cy="44" r="3" fill="#FFFFFF" opacity="0.85" />
          <circle cx="186" cy="96" r="2.5" fill="#FFFFFF" opacity="0.75" />
          <circle cx="48" cy="186" r="3.5" fill="#FFFFFF" opacity="0.85" />

          <g>
            <ellipse
              cx="110"
              cy="64"
              rx="48"
              ry="12"
              fill="#6096C8"
              opacity="0.16"
            />
            <circle cx="88" cy="48" r="15" fill="url(#cloudTopGrad)" />
            <circle cx="110" cy="40" r="20" fill="url(#cloudTopGrad)" />
            <circle cx="133" cy="48" r="14" fill="url(#cloudTopGrad)" />
            <rect
              x="76"
              y="44"
              width="68"
              height="18"
              rx="9"
              fill="url(#cloudTopGrad)"
            />
          </g>

          <ellipse
            cx="54"
            cy="168"
            rx="13"
            ry="24"
            transform="rotate(14 54 168)"
            fill="url(#blueBodyGrad)"
          />
          <ellipse
            cx="166"
            cy="168"
            rx="13"
            ry="24"
            transform="rotate(-14 166 168)"
            fill="url(#blueBodyGrad)"
          />

          <ellipse
            cx="84"
            cy="218"
            rx="15"
            ry="12"
            fill="url(#blueBodyGrad)"
          />
          <ellipse
            cx="136"
            cy="218"
            rx="15"
            ry="12"
            fill="url(#blueBodyGrad)"
          />

          <path
            d="M110 84 C68 84 52 122 52 164 C52 198 70 214 110 214 C150 214 168 198 168 164 C168 122 152 84 110 84 Z"
            fill="url(#blueBodyGrad)"
          />

          <ellipse
            cx="74"
            cy="154"
            rx="10"
            ry="6"
            fill="#F9B8C8"
            opacity="0.5"
          />
          <ellipse
            cx="146"
            cy="154"
            rx="10"
            ry="6"
            fill="#F9B8C8"
            opacity="0.5"
          />

          <path
            d="M88 112 C88 112 73 129 73 140 C73 148 80 154 88 154 C96 154 103 148 103 140 C103 129 88 112 88 112 Z"
            fill="url(#tearEyeGrad)"
          />
          <ellipse
            cx="82"
            cy="132"
            rx="2.6"
            ry="4.5"
            transform="rotate(-16 82 132)"
            fill="#FFFFFF"
            opacity="0.9"
          />

          <path
            d="M132 112 C132 112 117 129 117 140 C117 148 124 154 132 154 C140 154 147 148 147 140 C147 129 132 112 132 112 Z"
            fill="url(#tearEyeGrad)"
          />
          <ellipse
            cx="126"
            cy="132"
            rx="2.6"
            ry="4.5"
            transform="rotate(-16 126 132)"
            fill="#FFFFFF"
            opacity="0.9"
          />

          <path
            d="M102 152 Q110 158 118 152"
            fill="none"
            stroke="#3B648E"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      )}
    </div>
  );
};