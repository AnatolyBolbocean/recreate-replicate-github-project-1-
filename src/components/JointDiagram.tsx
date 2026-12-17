"use client";

import { useState } from 'react';
import { magnetSpec, type LampSettings, type WallJoint } from '../lib/lampTypes';

const BOX = '#7c6e5b';
const BOX_STROKE = '#a99a83';
const PANEL = '#d7c099';
const PANEL_STROKE = '#f3e2c3';
const ACCENT = '#e2bd83';
const MUTED = '#959d92';

export function JointDiagram({ joint, settings }: { joint: WallJoint; settings: LampSettings }) {
  const round = settings.shape === 'round';
  const m = magnetSpec(settings);
  const [release, setRelease] = useState(false);

  return (
    <div className="joint-diagram" aria-label="Схема крепления в разрезе">
      {joint === 'snap' && (<>
        <div className="snap-diagram-tabs" role="group" aria-label="Состояние защёлки">
          <button type="button" aria-pressed={!release} onClick={() => setRelease(false)}>Зафиксирована</button>
          <button type="button" aria-pressed={release} onClick={() => setRelease(true)}>Как снять</button>
        </div>
        <svg viewBox="0 0 284 112" role="img" aria-label={release ? 'Освобождение язычка пластиковой лопаткой' : 'Защёлка с двусторонним скосом в кармане'}>
          {/* Wall surface at bottom */}
          <line x1="12" y1="96" x2="272" y2="96" stroke="#485047" strokeWidth="1.5" strokeDasharray="4 3" />
          <text x="14" y="107" fill={MUTED} fontSize="8.5">стена</text>

          {/* Box wall + locking pocket + outer retaining jaw (for rect) */}
          <path
            d="M 22 95 L 22 26 L 60 26 L 68 34 L 68 56 L 52 56 L 52 78 L 68 78 L 68 95 Z"
            fill={BOX}
            stroke={BOX_STROKE}
            strokeWidth="1"
          />
          {!round && (
            <path
              d="M 68 95 L 112 95 L 112 46 L 104 46 L 100 52 L 100 85 L 68 85 Z"
              fill="#6a5e4d"
              fillOpacity="0.86"
              stroke={BOX_STROKE}
              strokeWidth="1"
              strokeDasharray="3 1.5"
            />
          )}

          {/* The tab moves independently of the neighbouring retaining jaws. */}
          <path
            className="snap-diagram-tongue"
            style={{ transform: release ? 'translate(14px, -8px)' : 'translate(0px, 0px)' }}
            d="M 73 10 L 94 10 L 94 82 L 73 82 L 73 75 L 56 67 L 56 64 L 73 58 Z"
            fill={PANEL}
            stroke={PANEL_STROKE}
            strokeWidth="1"
          />

          {release ? (
            <>
              <path d="M 118 88 L 74 85 L 82 79 L 119 84 Z" fill="#9abca0" />
              <path d="M 96 46 L 96 15 M 91 20 L 96 14 L 101 20" stroke="#17251b" strokeWidth="2" fill="none" />
            </>
          ) : (
            <>
              <path d="M 83.5 15 L 83.5 38 M 79 34 L 83.5 40 L 88 34" stroke="#24201a" strokeWidth="2" fill="none" />
              <path d="M 60 65 L 46 65" stroke="#91ac85" strokeWidth="1.3" />
              <circle cx="58" cy="65" r="2.2" fill="#91ac85" />
            </>
          )}

          {/* Callout labels */}
          <text x="126" y="24" fill="#efefe5" fontSize="9.8" fontWeight="600">
            {release ? 'Отвести язычок' : round ? 'Съёмная защёлка' : 'Защёлка и скоба'}
          </text>
          {release ? (
            <>
              <text x="126" y="40" fill={MUTED} fontSize="8.6">1. Лопатка входит в выемку</text>
              <text x="126" y="54" fill={MUTED} fontSize="8.6">2. Отведите зуб от корпуса</text>
              <text x="126" y="68" fill={ACCENT} fontSize="8.6">3. Сдвиньте стенку от стены</text>
            </>
          ) : (
            <>
              <text x="126" y="40" fill={MUTED} fontSize="8.6">Зуб входит в карман корпуса</text>
              <text x="126" y="54" fill={MUTED} fontSize="8.6">Зацеп {settings.snapDepth.toFixed(2)} мм</text>
              <text x="126" y="69" fill={ACCENT} fontSize="8.6">Под язычком есть выемка</text>
            </>
          )}
          <text x="27" y="42" fill="#efe9de" fontSize="8">корпус</text>
          {!round && <text x="106" y="107" fill={MUTED} fontSize="8" textAnchor="middle">скоба</text>}
        </svg>
      </>)}

      {joint === 'magnet' && (
        <svg viewBox="0 0 284 104" role="img" aria-label="Схема магнитного крепления в разрезе">
          <line x1="12" y1="90" x2="272" y2="90" stroke="#485047" strokeWidth="1.5" strokeDasharray="4 3" />
          {/* Box wall + inner boss if needed */}
          <path
            d={m.needsBoss
              ? 'M 32 89 L 32 76 L 22 76 L 22 32 L 32 32 L 32 18 L 64 18 L 64 38 L 45 38 L 45 70 L 64 70 L 64 89 Z'
              : 'M 30 89 L 30 18 L 64 18 L 64 38 L 46 38 L 46 70 L 64 70 L 64 89 Z'}
            fill={BOX}
            stroke={BOX_STROKE}
            strokeWidth="1"
          />
          {/* Panel wall with blind pocket */}
          <path
            d="M 72 8 L 104 8 L 104 89 L 72 89 L 72 70 L 90 70 L 90 38 L 72 38 Z"
            fill={PANEL}
            stroke={PANEL_STROKE}
            strokeWidth="1"
          />
          {/* Two opposing magnets */}
          <rect x="46.5" y="40" width="16.5" height="28" rx="1.5" fill="#c95b52" stroke="#f2b2ac" strokeWidth="0.8" />
          <text x="54.8" y="57" fill="#fff" fontSize="8.5" fontWeight="700" textAnchor="middle">N</text>
          <rect x="73" y="40" width="16" height="28" rx="1.5" fill="#4f83b8" stroke="#b5d4f5" strokeWidth="0.8" />
          <text x="81" y="57" fill="#fff" fontSize="8.5" fontWeight="700" textAnchor="middle">S</text>

          <text x="120" y="25" fill="#efefe5" fontSize="9.8" fontWeight="600">Пара магнитов</text>
          <text x="120" y="40" fill={ACCENT} fontSize="8.8">Магнит: {m.label}</text>
          <text x="120" y="54" fill={MUTED} fontSize="8.5">Карман: Ø{m.pocketD.toFixed(1)} × {m.pocketDepth.toFixed(2)} мм</text>
          <text x="120" y="68" fill={MUTED} fontSize="8.5">Глухие ниши в обеих деталях,</text>
          <text x="120" y="79" fill={MUTED} fontSize="8.5">вклеиваются разной полярностью</text>
        </svg>
      )}

      {joint === 'dovetail' && (
        <svg viewBox="0 0 260 94" role="img" aria-label="Схема направляющей ласточкин хвост (вид сверху)">
          {/* Top-down cross section */}
          <path d="M 28 24 L 122 24 L 122 50 L 90 50 L 97 35 L 53 35 L 60 50 L 28 50 Z" fill={BOX} stroke={BOX_STROKE} strokeWidth="1" />
          <path d="M 28 54 L 63 54 L 56 38 L 94 38 L 87 54 L 122 54 L 122 72 L 28 72 Z" fill={PANEL} stroke={PANEL_STROKE} strokeWidth="1" />
          <text x="75" y="17" fill={MUTED} fontSize="8" textAnchor="middle">вид сверху (сечение)</text>
          <text x="138" y="31" fill="#efefe5" fontSize="9.5" fontWeight="600">Ласточкин хвост</text>
          <text x="138" y="46" fill={MUTED} fontSize="8.3">Рейка на стенке скользит</text>
          <text x="138" y="57" fill={MUTED} fontSize="8.3">в паз корпуса сверху вниз.</text>
          <text x="138" y="71" fill="#d8c098" fontSize="8.3">Жёстко держит по всем</text>
          <text x="138" y="81" fill="#d8c098" fontSize="8.3">осям без гибких деталей</text>
        </svg>
      )}

      {joint === 'screw' && (
        <svg viewBox="0 0 260 96" role="img" aria-label="Схема крепления саморезом M2">
          <path d="M 56 84 L 56 68 L 38 68 L 38 30 L 56 30 L 56 14 L 84 14 L 84 84 Z" fill={BOX} stroke={BOX_STROKE} strokeWidth="1" />
          <path d="M 88 8 L 116 8 L 116 36 L 106 36 L 106 43 L 88 43 Z M 88 55 L 106 55 L 106 62 L 116 62 L 116 84 L 88 84 Z" fill={PANEL} stroke={PANEL_STROKE} strokeWidth="1" />
          {/* Screw */}
          <rect x="108" y="39" width="7" height="20" rx="1" fill="#b7bec2" stroke="#eef2f5" strokeWidth="0.6" />
          <rect x="52" y="45" width="56" height="8" rx="1" fill="#9aa3a8" />
          <text x="134" y="30" fill="#efefe5" fontSize="9.5" fontWeight="600">Саморез M2 × 6 мм</text>
          <text x="134" y="45" fill={MUTED} fontSize="8.3">Головка утоплена в стенку,</text>
          <text x="134" y="56" fill={MUTED} fontSize="8.3">резьба входит в усиленную</text>
          <text x="134" y="67" fill={MUTED} fontSize="8.3">бобышку внутри корпуса</text>
        </svg>
      )}

      {joint === 'bayonet' && (
        <svg viewBox="0 0 260 96" role="img" aria-label="Схема байонетного замка">
          <rect x="28" y="16" width="92" height="66" rx="3" fill={PANEL} stroke={PANEL_STROKE} strokeWidth="1" />
          {/* L-groove */}
          <path d="M 50 82 L 50 38 L 96 38 L 96 54 L 66 54 L 66 82 Z" fill="#2a2d29" />
          {/* Pin */}
          <circle cx="88" cy="46" r="6" fill={BOX} stroke="#f3e2c3" strokeWidth="1.2" />
          <path d="M 58 75 L 58 46 L 77 46" fill="none" stroke={ACCENT} strokeWidth="1.6" strokeDasharray="3 2" />
          <polygon points="80,46 74,43 74,49" fill={ACCENT} />
          <text x="136" y="30" fill="#efefe5" fontSize="9.5" fontWeight="600">Байонетный замок</text>
          <text x="136" y="45" fill={MUTED} fontSize="8.3">Наденьте цилиндр на штифты</text>
          <text x="136" y="56" fill={MUTED} fontSize="8.3">до упора и поверните</text>
          <text x="136" y="67" fill={MUTED} fontSize="8.3">по часовой стрелке</text>
        </svg>
      )}

      {joint === 'none' && (
        <div className="joint-diagram-plain">
          Стенки и корпус гладкие, без пазов и выступов — соединяются клеем (например, секундным гелем или дихлорметаном/космофеном).
        </div>
      )}
    </div>
  );
}
