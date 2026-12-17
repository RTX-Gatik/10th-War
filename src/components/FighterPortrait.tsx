import { useEffect, useState } from 'react';
import { FIGHTER_ROSTER } from '../game/roster';
import type { FighterId } from '../game/types';

interface FighterPortraitProps {
  id: FighterId;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function FighterPortrait({ id, className = '', size = 'md' }: FighterPortraitProps) {
  const cfg = FIGHTER_ROSTER[id];
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [id, cfg.portraitImage]);

  if (cfg.portraitImage && !imgFailed) {
    const crop = cfg.portraitCrop;
    if (crop) {
      const widthPct = 100 / crop.wFrac;
      const hFrac = crop.wFrac * crop.imgAspect;
      const leftPct = -(crop.xFrac / crop.wFrac) * 100;
      const topPct = -(crop.yFrac / hFrac) * 100;
      return (
        <div
          className={`relative overflow-hidden ${className}`}
          style={{ backgroundColor: getBackdropColor(id) }}
        >
          {!imgLoaded && (
            <div className="absolute inset-0">
              <CustomFighterSvg id={id} size={size} />
            </div>
          )}
          <img
            src={cfg.portraitImage}
            alt={`${cfg.name} fighter portrait`}
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgFailed(true)}
            className={`transition-opacity duration-200 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
            style={{
              position: 'absolute',
              width: `${widthPct}%`,
              maxWidth: 'none',
              height: 'auto',
              left: `${leftPct}%`,
              top: `${topPct}%`,
            }}
          />
        </div>
      );
    }

    return (
      <div
        className={`relative overflow-hidden ${className}`}
        style={{ backgroundColor: getBackdropColor(id) }}
      >
        {!imgLoaded && (
          <div className="absolute inset-0">
            <CustomFighterSvg id={id} size={size} />
          </div>
        )}
        <img
          src={cfg.portraitImage}
          alt={`${cfg.name} fighter portrait`}
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover object-top transition-opacity duration-200 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{ backgroundColor: getBackdropColor(id) }}
    >
      <CustomFighterSvg id={id} size={size} />
    </div>
  );
}

function getBackdropColor(id: FighterId): string {
  switch (id) {
    case 'gg':
      return '#2A183D';
    case 'bacchesh':
      return '#2D1942';
    case 'aloo':
      return '#172A3E';
    case 'kutta':
      return '#271A3E';
    case 'elu':
      return '#1B1626';
    case 'brush':
      return '#1D1C36';
    case 'teju':
      return '#2C1717';
    case 'landu':
      return '#3B0D0C';
  }
}

function CustomFighterSvg({ id, size }: { id: FighterId; size: 'sm' | 'md' | 'lg' }) {
  const cfg = FIGHTER_ROSTER[id];
  const p = cfg.palette;

  return (
    <svg
      viewBox="0 0 160 160"
      className="block w-full h-full"
      role="img"
      aria-label={`${cfg.name} portrait illustration`}
    >
      {/* Subtle diagonal varsity stripe */}
      <polygon points="0,160 72,0 112,0 40,160" fill={p.accent} fillOpacity="0.22" />

      {/* Shoulders & outfit */}
      <path
        d="M22,162 C26,118 46,104 80,104 C114,104 134,118 138,162 Z"
        fill={p.top}
        stroke="#16110E"
        strokeWidth="5"
      />

      {/* Character-specific torso detail */}
      {id === 'gg' && (
        <text
          x="80"
          y="145"
          textAnchor="middle"
          fontFamily="'Barlow Condensed', sans-serif"
          fontWeight="900"
          fontSize="26"
          fill="#1E181A"
        >
          Yes!
        </text>
      )}
      {id === 'kutta' && (
        <>
          <rect x="44" y="108" width="10" height="52" fill="#B8CBE0" />
          <rect x="74" y="106" width="10" height="54" fill="#B8CBE0" />
          <rect x="104" y="108" width="10" height="52" fill="#B8CBE0" />
          <rect x="28" y="128" width="104" height="8" fill="#93B0D4" fillOpacity="0.55" />
          <rect x="26" y="144" width="108" height="8" fill="#93B0D4" fillOpacity="0.55" />
        </>
      )}
      {id === 'bacchesh' && (
        <>
          <rect x="42" y="110" width="10" height="50" fill="#18181B" />
          <rect x="64" y="105" width="10" height="55" fill="#18181B" />
          <rect x="86" y="105" width="10" height="55" fill="#18181B" />
          <rect x="108" y="110" width="10" height="50" fill="#18181B" />
        </>
      )}
      {id === 'teju' && (
        <>
          <path d="M72,105 L88,105 L88,160 L72,160 Z" fill="#FBBF24" />
          <path d="M46,112 L62,106 L58,158 L40,158 Z" fill="#7F1D1D" />
        </>
      )}
      {id === 'brush' && (
        <>
          <rect x="52" y="112" width="56" height="48" fill="#FACC15" stroke="#16110E" strokeWidth="3.5" />
          <circle cx="68" cy="134" r="7" fill="#EC4899" />
          <circle cx="94" cy="146" r="5" fill="#4F46E5" />
        </>
      )}
      {id === 'aloo' && (
        <>
          <rect x="64" y="102" width="32" height="10" rx="2" fill="#38BDF8" stroke="#0369A1" strokeWidth="2" />
          <line x1="80" y1="112" x2="80" y2="148" stroke="#0284C7" strokeWidth="3" />
        </>
      )}
      {id === 'elu' && (
        <>
          <line x1="68" y1="108" x2="66" y2="136" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="92" y1="108" x2="94" y2="136" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" />
          <text
            x="80"
            y="148"
            textAnchor="middle"
            fontFamily="'Barlow Condensed', sans-serif"
            fontWeight="900"
            fontSize="24"
            fill="#D4D4D8"
          >
            GAP
          </text>
        </>
      )}

      {/* Neck */}
      <rect x="67" y="88" width="26" height="24" rx="8" fill={p.skinShadow} stroke="#16110E" strokeWidth="4" />

      {/* Head shape */}
      <ellipse
        cx="80"
        cy={id === 'aloo' ? 62 : 66}
        rx={id === 'aloo' ? 28 : id === 'bacchesh' ? 32 : 31}
        ry={id === 'aloo' ? 39 : id === 'bacchesh' ? 30 : 34}
        fill={p.skin}
        stroke="#16110E"
        strokeWidth="5"
      />

      {/* Hair */}
      {id === 'aloo' && (
        <path
          d="M50,58 C46,24 66,14 82,16 C102,18 112,30 110,56 C98,42 82,38 50,58 Z"
          fill={p.hair}
          stroke="#16110E"
          strokeWidth="4.5"
        />
      )}
      {id === 'kutta' && (
        <path
          d="M46,60 C42,22 68,14 84,16 C104,18 118,32 114,58 L102,44 L90,52 L78,42 L64,52 Z"
          fill={p.hair}
          stroke="#16110E"
          strokeWidth="4.5"
        />
      )}
      {id === 'elu' && (
        <>
          <path
            d="M46,62 C44,24 64,18 82,18 C102,18 116,32 114,62 C100,48 86,44 76,52 C68,42 54,48 46,62 Z"
            fill={p.hair}
            stroke="#16110E"
            strokeWidth="4.5"
          />
          <polygon points="128,28 134,40 128,52 122,40" fill="#7DD3FC" stroke="#0C4A6E" strokeWidth="2.5" />
        </>
      )}
      {id === 'brush' && (
        <>
          <path
            d="M46,60 C42,26 64,16 80,22 C96,14 118,28 114,60 C102,44 62,44 46,60 Z"
            fill={p.hair}
            stroke="#16110E"
            strokeWidth="4.5"
          />
          <line x1="118" y1="112" x2="144" y2="38" stroke="#78350F" strokeWidth="9" strokeLinecap="round" />
          <ellipse cx="146" cy="30" rx="11" ry="15" transform="rotate(20 146 30)" fill="#4F46E5" stroke="#16110E" strokeWidth="3.5" />
        </>
      )}
      {id === 'teju' && (
        <>
          <path
            d="M48,58 C46,24 72,14 96,18 C114,22 118,38 112,56 C100,38 66,40 48,58 Z"
            fill={p.hair}
            stroke="#16110E"
            strokeWidth="4.5"
          />
          <rect x="52" y="57" width="24" height="14" rx="3" fill="#18181B" stroke="#FBBF24" strokeWidth="3" />
          <rect x="84" y="57" width="24" height="14" rx="3" fill="#18181B" stroke="#FBBF24" strokeWidth="3" />
          <line x1="76" y1="62" x2="84" y2="62" stroke="#FBBF24" strokeWidth="3" />
        </>
      )}
      {(id === 'gg' || id === 'bacchesh' || id === 'landu') && (
        <path
          d="M48,58 C46,24 68,18 82,20 C102,20 116,32 112,58 C98,44 64,44 48,58 Z"
          fill={p.hair}
          stroke="#16110E"
          strokeWidth="4.5"
        />
      )}

      {/* Eyes */}
      {id !== 'teju' && (
        <>
          <circle cx="66" cy="66" r="4" fill="#16110E" />
          <circle cx="94" cy="66" r="4" fill="#16110E" />
          <path d="M58,57 L74,59" stroke="#16110E" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M102,57 L86,59" stroke="#16110E" strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}

      {/* GG / Kutta glasses */}
      {id === 'gg' && (
        <>
          <rect x="54" y="58" width="22" height="14" rx="2" fill="rgba(192,132,252,0.22)" stroke="#111827" strokeWidth="3.5" />
          <rect x="84" y="58" width="22" height="14" rx="2" fill="rgba(192,132,252,0.22)" stroke="#111827" strokeWidth="3.5" />
          <line x1="76" y1="64" x2="84" y2="64" stroke="#111827" strokeWidth="3.5" />
        </>
      )}
      {id === 'kutta' && (
        <>
          <rect x="54" y="58" width="22" height="14" rx="2" fill="rgba(255,255,255,0.2)" stroke="#CBD5E1" strokeWidth="3" />
          <rect x="84" y="58" width="22" height="14" rx="2" fill="rgba(255,255,255,0.2)" stroke="#CBD5E1" strokeWidth="3" />
          <line x1="76" y1="64" x2="84" y2="64" stroke="#CBD5E1" strokeWidth="3" />
        </>
      )}

      {/* Expression mouth */}
      {id === 'elu' ? (
        <path d="M68,84 Q80,82 92,84" fill="none" stroke="#16110E" strokeWidth="3.5" strokeLinecap="round" />
      ) : id === 'aloo' ? (
        <path d="M67,82 Q80,90 93,80" fill="none" stroke="#16110E" strokeWidth="3.5" strokeLinecap="round" />
      ) : (
        <path d="M66,80 Q80,92 96,79" fill="none" stroke="#16110E" strokeWidth="3.8" strokeLinecap="round" />
      )}

      {size !== 'sm' && (
        <circle cx="24" cy="24" r="5" fill={p.energy} fillOpacity="0.6" />
      )}
    </svg>
  );
}
