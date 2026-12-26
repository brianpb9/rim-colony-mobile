import React, { useId, useMemo } from 'react';
import type { Pawn } from '../game/types';

export type BodyPartId =
  | 'head'
  | 'torso'
  | 'left_arm'
  | 'right_arm'
  | 'left_leg'
  | 'right_leg';

export type BodyPartStatus = 'healthy' | 'bruised' | 'wounded' | 'bionic';

export interface BodyPartCondition {
  status: BodyPartStatus;
  label?: string;
  hpPercent?: number;
  bleeding?: boolean;
  detail?: string;
}

export type BodyPartsMap = Partial<Record<BodyPartId, BodyPartCondition>>;

export interface HealthBodyMapSVGProps {
  bodyParts?: BodyPartsMap;
  selectedPart?: BodyPartId | null;
  onSelectPart?: (part: BodyPartId) => void;
  pawn?: Pawn;
  className?: string;
}

export const BODY_PART_STATUS_COLORS: Record<BodyPartStatus, string> = {
  healthy: '#71BD88',
  bruised: '#F1A543',
  wounded: '#E56358',
  bionic: '#65B5CE',
};

export const BODY_PART_STATUS_LABELS: Record<BodyPartStatus, string> = {
  healthy: 'Healthy',
  bruised: 'Bruised',
  wounded: 'Wounded',
  bionic: 'Bionic',
};

export const BODY_PART_NAMES: Record<BodyPartId, { short: string; full: string }> = {
  head: { short: 'HEAD', full: 'Head' },
  torso: { short: 'TORSO', full: 'Torso' },
  left_arm: { short: 'L. ARM', full: 'Left Arm' },
  right_arm: { short: 'R. ARM', full: 'Right Arm' },
  left_leg: { short: 'L. LEG', full: 'Left Leg' },
  right_leg: { short: 'R. LEG', full: 'Right Leg' },
};

const ALL_PARTS: readonly BodyPartId[] = [
  'head',
  'torso',
  'right_arm',
  'left_arm',
  'right_leg',
  'left_leg',
];

/**
 * Helper to derive a baseline anatomical body map from a Pawn's health, bleeding,
 * scars, and bionic upgrade status when an explicit per-limb map is not provided.
 */
export function deriveBodyPartsFromPawn(pawn: Pawn): Record<BodyPartId, BodyPartCondition> {
  const maxHp = Math.max(1, typeof pawn.maxHp === 'number' ? pawn.maxHp : 100);
  const hp = typeof pawn.hp === 'number' ? pawn.hp : maxHp;
  const hpRatio = Math.max(0, Math.min(1, hp / maxHp));
  const bleeding = typeof pawn.bleeding === 'number' ? pawn.bleeding : 0;
  const hasBionic = Boolean(pawn.hasBionic);
  const scars = Array.isArray(pawn.scars) ? pawn.scars : [];

  if (pawn.bodyParts) {
    const mapped = {} as Record<BodyPartId, BodyPartCondition>;
    for (const partId of ALL_PARTS) {
      const bp = pawn.bodyParts[partId];
      if (!bp) {
        mapped[partId] = { status: 'healthy', hpPercent: 100 };
        continue;
      }
      if (hasBionic && partId === 'left_arm' && bp.status === 'healthy') {
        mapped[partId] = {
          status: 'bionic',
          hpPercent: 100,
          label: 'Bionic Arm',
          detail: 'Articulated servo-prosthetic (+30% work & speed)',
        };
        continue;
      }
      const pct = Math.max(0, Math.min(100, Math.round((bp.hp / Math.max(1, bp.maxHp)) * 100)));
      const status: BodyPartStatus =
        bp.status === 'critical' || bp.status === 'wounded'
          ? 'wounded'
          : bp.status === 'bruised'
            ? 'bruised'
            : 'healthy';
      const detailParts: string[] = [];
      if (bp.injuryLabel) detailParts.push(bp.injuryLabel);
      if (bp.bleeding > 0.02) detailParts.push('Active bleeding');
      else if (bp.treated && bp.treatedBy && status !== 'healthy') detailParts.push(`Treated by ${bp.treatedBy}`);
      if (bp.infected) detailParts.push('Infection risk');
      if (bp.scarred) detailParts.push('Permanent scar');
      mapped[partId] = {
        status,
        hpPercent: pct,
        bleeding: bp.bleeding > 0.02,
        label: bp.injuryLabel ?? (status === 'healthy' ? 'Healthy' : BODY_PART_STATUS_LABELS[status]),
        detail: detailParts.join(' · ') || undefined,
      };
    }
    return mapped;
  }

  const result: Record<BodyPartId, BodyPartCondition> = {
    head: { status: 'healthy', hpPercent: 100 },
    torso: { status: 'healthy', hpPercent: 100 },
    left_arm: { status: 'healthy', hpPercent: 100 },
    right_arm: { status: 'healthy', hpPercent: 100 },
    left_leg: { status: 'healthy', hpPercent: 100 },
    right_leg: { status: 'healthy', hpPercent: 100 },
  };

  if (hasBionic) {
    result.left_arm = {
      status: 'bionic',
      hpPercent: 100,
      label: 'Bionic Arm',
      detail: 'Articulated servo-prosthetic (+30% work & speed)',
    };
  }

  if (scars.length > 0 && hpRatio >= 0.85) {
    result.head = {
      status: 'bruised',
      hpPercent: 92,
      label: 'Old Scar',
      detail: scars[0],
    };
  }

  if (hpRatio < 0.92 || bleeding > 0.05) {
    const torsoPct = Math.round(Math.max(15, hpRatio * 100));
    result.torso = {
      status: hpRatio < 0.55 || bleeding >= 0.25 ? 'wounded' : 'bruised',
      hpPercent: torsoPct,
      bleeding: bleeding > 0.05,
      detail: bleeding > 0.05 ? 'Active bleeding' : 'Impact trauma',
    };
  }

  if (hpRatio < 0.72) {
    result.right_arm = {
      status: hpRatio < 0.45 ? 'wounded' : 'bruised',
      hpPercent: Math.round(Math.max(20, hpRatio * 105)),
      bleeding: bleeding >= 0.35,
    };
  }

  if (hpRatio < 0.55 || pawn.downed) {
    result.left_leg = {
      status: hpRatio < 0.35 || pawn.downed ? 'wounded' : 'bruised',
      hpPercent: Math.round(Math.max(10, hpRatio * 95)),
      bleeding: bleeding >= 0.45,
    };
  }

  if (hpRatio < 0.4) {
    result.head = {
      status: 'wounded',
      hpPercent: Math.round(Math.max(15, hpRatio * 110)),
      bleeding: bleeding >= 0.3,
    };
  }

  return result;
}

interface PartVisualGeometry {
  shapePath: string;
  hitPath: string;
  bionicAccents?: string;
  anchorX: number;
  anchorY: number;
  elbowX: number;
  elbowY: number;
  labelX: number;
  labelY: number;
  align: 'left' | 'right';
}

const PART_GEOMETRY: Record<BodyPartId, PartVisualGeometry> = {
  head: {
    shapePath:
      'M 140 18 C 149 18 155 25 155 35 C 155 45 149 52 140 53 C 131 52 125 45 125 35 C 125 25 131 18 140 18 Z',
    hitPath: 'M 119 13 H 161 V 56 H 119 Z',
    bionicAccents: 'M 142 32 H 153 M 147 28 V 36',
    anchorX: 127,
    anchorY: 31,
    elbowX: 98,
    elbowY: 27,
    labelX: 10,
    labelY: 27,
    align: 'left',
  },
  torso: {
    shapePath:
      'M 124 58 L 156 58 C 161 59 164 64 163 72 L 158 118 C 157 123 152 126 146 126 L 134 126 C 128 126 123 123 122 118 L 117 72 C 116 64 119 59 124 58 Z',
    hitPath: 'M 116 56 H 164 V 128 H 116 Z',
    bionicAccents: 'M 124 78 H 156 M 126 96 H 154 M 140 62 V 122',
    anchorX: 158,
    anchorY: 70,
    elbowX: 184,
    elbowY: 50,
    labelX: 270,
    labelY: 50,
    align: 'right',
  },
  // Anatomical right arm (viewer's left)
  right_arm: {
    shapePath:
      'M 115 62 C 109 64 104 71 101 82 L 92 122 C 91 127 95 131 100 130 C 104 129 107 126 108 121 L 115 88 L 117 68 Z',
    hitPath: 'M 86 59 H 118 V 136 H 86 Z',
    bionicAccents: 'M 101 84 L 114 87 M 96 104 L 110 107',
    anchorX: 102,
    anchorY: 94,
    elbowX: 88,
    elbowY: 94,
    labelX: 10,
    labelY: 94,
    align: 'left',
  },
  // Anatomical left arm (viewer's right)
  left_arm: {
    shapePath:
      'M 165 62 C 171 64 176 71 179 82 L 188 122 C 189 127 185 131 180 130 C 176 129 173 126 172 121 L 165 88 L 163 68 Z',
    hitPath: 'M 162 59 H 194 V 136 H 162 Z',
    bionicAccents: 'M 166 87 L 179 84 M 170 107 L 184 104',
    anchorX: 178,
    anchorY: 108,
    elbowX: 192,
    elbowY: 108,
    labelX: 270,
    labelY: 108,
    align: 'right',
  },
  // Anatomical right leg (viewer's left)
  right_leg: {
    shapePath:
      'M 122 131 L 138 131 L 136 172 L 132 208 C 131 213 126 216 121 215 C 117 214 115 210 116 205 L 119 168 Z',
    hitPath: 'M 110 128 H 139 V 220 H 110 Z',
    bionicAccents: 'M 120 162 H 136 M 118 186 H 134',
    anchorX: 121,
    anchorY: 174,
    elbowX: 94,
    elbowY: 174,
    labelX: 10,
    labelY: 174,
    align: 'left',
  },
  // Anatomical left leg (viewer's right)
  left_leg: {
    shapePath:
      'M 142 131 L 158 131 L 161 168 L 164 205 C 165 210 163 214 159 215 C 154 216 149 213 148 208 L 144 172 Z',
    hitPath: 'M 141 128 H 170 V 220 H 141 Z',
    bionicAccents: 'M 144 162 H 160 M 146 186 H 162',
    anchorX: 159,
    anchorY: 174,
    elbowX: 186,
    elbowY: 174,
    labelX: 270,
    labelY: 174,
    align: 'right',
  },
};

export const HealthBodyMapSVG: React.FC<HealthBodyMapSVGProps> = ({
  bodyParts,
  selectedPart = null,
  onSelectPart,
  pawn,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');

  const resolvedParts = useMemo<Record<BodyPartId, BodyPartCondition>>(() => {
    const base: Record<BodyPartId, BodyPartCondition> = pawn
      ? deriveBodyPartsFromPawn(pawn)
      : {
          head: { status: 'healthy', hpPercent: 100 },
          torso: { status: 'healthy', hpPercent: 100 },
          left_arm: { status: 'healthy', hpPercent: 100 },
          right_arm: { status: 'healthy', hpPercent: 100 },
          left_leg: { status: 'healthy', hpPercent: 100 },
          right_leg: { status: 'healthy', hpPercent: 100 },
        };

    if (!bodyParts) return base;

    const merged = { ...base };
    for (const part of ALL_PARTS) {
      const override = bodyParts[part];
      if (override) {
        merged[part] = override;
      }
    }
    return merged;
  }, [bodyParts, pawn]);

  const handleActivate = (part: BodyPartId) => {
    onSelectPart?.(part);
  };

  const handleKeyDown = (e: React.KeyboardEvent, part: BodyPartId) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectPart?.(part);
    }
  };

  return (
    <svg
      viewBox="0 0 280 230"
      role="group"
      aria-label="Anatomical health diagram"
      className={`w-full h-auto select-none ${className}`.trim()}
      style={{ display: 'block' }}
    >
      <defs>
        <style>{`
          @keyframes rf-wound-pulse {
            0%, 100% { opacity: 0.92; }
            50% { opacity: 0.42; }
          }
          .rf-wound-pulse {
            animation: rf-wound-pulse 1.5s ease-in-out infinite;
          }
        `}</style>
        <radialGradient id={`med-bg-${uid}`} cx="50%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#1E2833" />
          <stop offset="100%" stopColor="#11161D" />
        </radialGradient>
        <pattern id={`med-grid-${uid}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <path
            d="M 16 0 L 0 0 0 16"
            fill="none"
            stroke="rgba(148, 163, 184, 0.08)"
            strokeWidth="0.7"
          />
        </pattern>
      </defs>

      {/* Medical tactical chart surface */}
      <rect
        x="1"
        y="1"
        width="278"
        height="228"
        rx="12"
        fill={`url(#med-bg-${uid})`}
        stroke="rgba(217, 155, 67, 0.28)"
        strokeWidth="1.2"
      />
      <rect x="2" y="2" width="276" height="226" rx="11" fill={`url(#med-grid-${uid})`} />

      {/* Center vertical anatomical axis */}
      <line
        x1="140"
        y1="10"
        x2="140"
        y2="220"
        stroke="rgba(148, 163, 184, 0.14)"
        strokeWidth="1"
        strokeDasharray="3 4"
      />

      {/* Neck connector (non-interactive anatomical link) */}
      <rect
        x="135"
        y="51"
        width="10"
        height="8"
        rx="2"
        fill="rgba(148, 163, 184, 0.22)"
      />

      {/* Interactive body parts + leader labels */}
      {ALL_PARTS.map((partId) => {
        const geom = PART_GEOMETRY[partId];
        const cond = resolvedParts[partId];
        const color = BODY_PART_STATUS_COLORS[cond.status];
        const statusText = cond.label || BODY_PART_STATUS_LABELS[cond.status];
        const isSelected = selectedPart === partId;
        const isWounded = cond.status === 'wounded' || Boolean(cond.bleeding);
        const isBionic = cond.status === 'bionic';
        const pct = typeof cond.hpPercent === 'number' ? `${Math.round(cond.hpPercent)}%` : null;

        const boxWidth = 74;
        const boxHeight = 32;
        const boxX = geom.align === 'left' ? geom.labelX : geom.labelX - boxWidth;
        const boxY = geom.labelY - boxHeight / 2;
        const lineEndX = geom.align === 'left' ? boxX + boxWidth : boxX;

        const ariaLabel = `${BODY_PART_NAMES[partId].full}: ${statusText}${
          pct ? `, ${pct} health` : ''
        }${cond.bleeding ? ', bleeding' : ''}`;

        return (
          <g
            key={partId}
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
            aria-pressed={isSelected}
            onClick={() => handleActivate(partId)}
            onKeyDown={(e) => handleKeyDown(e, partId)}
            style={{ cursor: 'pointer', outline: 'none' }}
          >
            {/* Leader connector line */}
            <polyline
              points={`${geom.anchorX},${geom.anchorY} ${geom.elbowX},${geom.elbowY} ${lineEndX},${geom.labelY}`}
              fill="none"
              stroke={isSelected ? '#E5AE56' : color}
              strokeWidth={isSelected ? '1.6' : '1.1'}
              strokeOpacity={isSelected ? 0.95 : 0.65}
            />
            <circle
              cx={geom.anchorX}
              cy={geom.anchorY}
              r={isSelected ? '2.8' : '2.1'}
              fill={isSelected ? '#E5AE56' : color}
            />

            {/* Selected brass halo behind limb */}
            {isSelected && (
              <path
                d={geom.shapePath}
                fill="none"
                stroke="#E5AE56"
                strokeWidth="5.2"
                strokeOpacity="0.45"
                strokeLinejoin="round"
              />
            )}

            {/* Limb silhouette segment */}
            <path
              d={geom.shapePath}
              fill={color}
              fillOpacity={isSelected ? 0.44 : 0.24}
              stroke={isSelected ? '#F2CA74' : color}
              strokeWidth={isSelected ? '2.4' : '1.8'}
              strokeLinejoin="round"
              className={isWounded && !isSelected ? 'rf-wound-pulse' : undefined}
            />

            {/* Bionic mechanical joint lines */}
            {isBionic && geom.bionicAccents && (
              <path
                d={geom.bionicAccents}
                fill="none"
                stroke="#D8F6FF"
                strokeWidth="1.2"
                strokeDasharray="2 1.5"
                opacity="0.82"
              />
            )}

            {/* Generous invisible touch hitzone over limb */}
            <path d={geom.hitPath} fill="transparent" />

            {/* Crisp leader callout pill (also clickable touch zone!) */}
            <g>
              <rect
                x={boxX}
                y={boxY}
                width={boxWidth}
                height={boxHeight}
                rx="6"
                fill={isSelected ? 'rgba(42, 34, 24, 0.94)' : 'rgba(17, 22, 29, 0.88)'}
                stroke={isSelected ? '#E5AE56' : color}
                strokeWidth={isSelected ? '1.5' : '1'}
                strokeOpacity={isSelected ? 1 : 0.55}
              />
              {/* Status indicator bar */}
              <rect
                x={geom.align === 'left' ? boxX + 2 : boxX + boxWidth - 5}
                y={boxY + 5}
                width="3"
                height={boxHeight - 10}
                rx="1.5"
                fill={color}
              />
              {/* Part short title */}
              <text
                x={geom.align === 'left' ? boxX + 9 : boxX + boxWidth - 9}
                y={boxY + 13}
                textAnchor={geom.align === 'left' ? 'start' : 'end'}
                fill="#E8E3D9"
                fontSize="8.8"
                fontWeight="700"
                fontFamily="system-ui, -apple-system, sans-serif"
                letterSpacing="0.06em"
              >
                {BODY_PART_NAMES[partId].short}
              </text>
              {/* Status & optional HP% */}
              <text
                x={geom.align === 'left' ? boxX + 9 : boxX + boxWidth - 9}
                y={boxY + 25}
                textAnchor={geom.align === 'left' ? 'start' : 'end'}
                fill={color}
                fontSize="8.2"
                fontWeight="600"
                fontFamily="system-ui, -apple-system, sans-serif"
              >
                {cond.bleeding ? 'Bleeding' : statusText}
                {pct && !isBionic && cond.status !== 'healthy' ? ` ${pct}` : ''}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
};

export default HealthBodyMapSVG;
