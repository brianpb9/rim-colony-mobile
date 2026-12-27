import React, { useId, useMemo } from 'react';
import type { Pawn } from '../game/types';
import { wildlifePortrait } from '../game/character/wildlife';
import {
  adjustHex,
  resolveAppearance,
  type BrowStyle,
  type CharacterAppearance,
  type EyeShape,
  type FaceShape,
  type FacialHairStyle,
  type HairStyle,
} from '../game/character/appearance';
import {
  EXPRESSION_LABELS,
  resolveExpression,
  type CharacterExpression,
} from '../game/character/expressions';

export interface CharacterPortraitSVGProps {
  pawn: Pawn;
  size?: number;
  fullBody?: boolean;
  expression?: CharacterExpression;
  memorial?: boolean;
  animate?: boolean;
  hasHostiles?: boolean;
  isRally?: boolean;
  className?: string;
}

const INK = '#241A14';
const INK_SOFT = '#3B2B22';

function getDelayFromId(id: string | undefined): string {
  let acc = 0;
  const str = id || 'pawn';
  for (let i = 0; i < str.length; i++) {
    acc = (acc * 31 + str.charCodeAt(i)) % 40;
  }
  return `-${(acc * 0.12).toFixed(2)}s`;
}

function getFacePath(shape: FaceShape): string {
  switch (shape) {
    case 'square':
      return 'M 40 44 C 40 31 48 27 60 27 C 72 27 80 31 80 44 L 80 58 C 80 68 73 74 60 75 C 47 74 40 68 40 58 Z';
    case 'round':
      return 'M 40 49 C 40 33 48 27 60 27 C 72 27 80 33 80 49 C 80 65 72 74 60 75 C 48 74 40 65 40 49 Z';
    case 'angular':
      return 'M 41 44 C 41 31 49 27 60 27 C 71 27 79 31 79 44 L 77 60 L 66 73 C 62 76 58 76 54 73 L 43 60 Z';
    case 'heart':
      return 'M 40 45 C 40 31 48 27 60 27 C 72 27 80 31 80 45 C 80 57 72 67 64 73 C 61 75.5 59 75.5 56 73 C 48 67 40 57 40 45 Z';
    case 'oval':
    default:
      return 'M 41 46 C 41 32 49 27 60 27 C 71 27 79 32 79 46 C 79 62 71 74 60 75 C 49 74 41 62 41 46 Z';
  }
}

function renderBackHair(style: HairStyle, hair: string, shade: string): React.ReactNode {
  switch (style) {
    case 'braid':
      return (
        <g>
          {/* Full auburn crown volume behind head */}
          <path
            d="M 35 46 C 34 27 46 20 60 20 C 74 20 86 27 85 46 C 85 57 82 67 77 75 L 43 75 C 38 67 35 57 35 46 Z"
            fill={shade}
            stroke={INK}
            strokeWidth="2.1"
          />
          {/* Thick woven side braid draped over viewer's left shoulder */}
          <g>
            <path
              d="M 41 64 C 35 72 33 82 35 94 C 36 101 38 107 41 112"
              fill="none"
              stroke={INK}
              strokeWidth="12.5"
              strokeLinecap="round"
            />
            <path
              d="M 41 64 C 35 72 33 82 35 94 C 36 101 38 107 41 112"
              fill="none"
              stroke={hair}
              strokeWidth="8.6"
              strokeLinecap="round"
            />
            {/* Braid plait segments */}
            <path
              d="M 33 74 L 41 78 M 32 82 L 40 86 M 32 90 L 40 94 M 34 98 L 41 101"
              stroke={INK}
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.72"
            />
            {/* Leather tie & tassel */}
            <rect
              x="35.5"
              y="104"
              width="7.5"
              height="3.5"
              rx="1.2"
              fill="#C5924E"
              stroke={INK}
              strokeWidth="1.3"
            />
            <path
              d="M 39.2 108 L 36.5 115 L 42.5 115 Z"
              fill={hair}
              stroke={INK}
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </g>
        </g>
      );
    case 'ponytail':
      return (
        <g>
          <path
            d="M 74 34 C 89 35 96 47 93 66 C 91 75 86 82 81 85 C 83 74 82 61 76 52 Z"
            fill={shade}
            stroke={INK}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <ellipse cx="77" cy="40" rx="3.4" ry="5" fill="#C9944A" stroke={INK} strokeWidth="1.4" />
        </g>
      );
    case 'bun':
      return (
        <g>
          {/* Neat high-pinned surgeon bun */}
          <circle cx="60" cy="20" r="10.5" fill={shade} stroke={INK} strokeWidth="2.1" />
          <path
            d="M 52 19 C 56 15 64 15 68 19"
            fill="none"
            stroke={adjustHex(hair, 1.3)}
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.55"
          />
          {/* Brass hairpin */}
          <line x1="48" y1="22" x2="73" y2="17" stroke="#D9A854" strokeWidth="2" strokeLinecap="round" />
          <circle cx="73.5" cy="16.8" r="2.2" fill="#E8BE6E" stroke={INK} strokeWidth="1" />
          <path
            d="M 38 47 C 37 29 47 22 60 22 C 73 22 83 29 82 47 L 80 61 L 40 61 Z"
            fill={shade}
            stroke={INK}
            strokeWidth="1.9"
          />
        </g>
      );
    case 'bob':
      return (
        <path
          d="M 34 48 C 34 26 45 20 60 20 C 75 20 86 26 86 48 C 87 62 84 72 78 76 L 42 76 C 36 72 33 62 34 48 Z"
          fill={shade}
          stroke={INK}
          strokeWidth="2.1"
        />
      );
    case 'curly':
      return (
        <g fill={shade} stroke={INK} strokeWidth="2">
          <circle cx="38" cy="42" r="9.5" />
          <circle cx="82" cy="42" r="9.5" />
          <circle cx="36" cy="54" r="8.5" />
          <circle cx="84" cy="54" r="8.5" />
          <circle cx="44" cy="27" r="10" />
          <circle cx="60" cy="23" r="11" />
          <circle cx="76" cy="27" r="10" />
        </g>
      );
    case 'shaggy':
      return (
        <path
          d="M 34 48 C 33 27 45 20 60 20 C 75 20 87 27 86 48 L 88 64 L 80 72 L 77 65 L 43 65 L 40 72 L 32 64 Z"
          fill={shade}
          stroke={INK}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
      );
    case 'tousled':
      return (
        <path
          d="M 36 47 C 35 28 45 21 60 21 C 75 21 85 28 84 47 L 82 57 L 38 57 Z"
          fill={shade}
          stroke={INK}
          strokeWidth="2"
        />
      );
    default:
      return null;
  }
}

function renderFrontHair(
  style: HairStyle,
  hair: string,
  highlight: string,
  shade: string
): React.ReactNode {
  switch (style) {
    case 'bald':
      return (
        <path
          d="M 48 32 C 53 29 63 29 68 32"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.32"
        />
      );
    case 'braid':
      return (
        <g>
          <path
            d="M 38 48 C 37 31 46 22 60 22 C 74 22 83 31 82 48 C 80 39 74 34 65 34 C 55 34 46 39 38 48 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Side-swept auburn bang */}
          <path
            d="M 42 35 C 51 39 63 39 74 33"
            fill="none"
            stroke={highlight}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.78"
          />
          <path
            d="M 38 45 C 40 37 46 33 52 32"
            fill="none"
            stroke={shade}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
      );
    case 'ponytail':
      return (
        <g>
          <path
            d="M 39 46 C 39 30 47 22 60 22 C 73 22 81 30 81 46 C 77 36 69 32 60 32 C 50 32 43 37 39 46 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
          />
          <path
            d="M 47 29 C 55 26 65 26 73 29"
            fill="none"
            stroke={highlight}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
      );
    case 'tousled':
      return (
        <g>
          <path
            d="M 38 46 C 36 33 43 22 57 21 L 60 26 L 66 20 C 76 22 84 31 82 46 C 79 39 75 35 71 37 L 67 32 C 62 37 56 38 52 34 L 47 39 C 43 37 40 41 38 46 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 46 28 C 53 25 63 25 71 29"
            fill="none"
            stroke={highlight}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.65"
          />
        </g>
      );
    case 'short_crop':
      return (
        <g>
          <path
            d="M 39 44 C 39 29 47 23 60 23 C 73 23 81 29 81 44 C 78 36 72 32 60 32 C 48 32 42 36 39 44 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 48 28 C 56 26 64 26 72 28"
            fill="none"
            stroke={highlight}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.55"
          />
        </g>
      );
    case 'bun':
      return (
        <g>
          <path
            d="M 39 47 C 39 30 47 23 60 23 C 73 23 81 30 81 47 C 78 38 71 33 61 32 C 60 35 59 35 58 32 C 48 33 42 38 39 47 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 46 31 C 51 28 56 28 59 30 M 62 30 C 66 28 71 28 75 31"
            fill="none"
            stroke={highlight}
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.6"
          />
        </g>
      );
    case 'curly':
      return (
        <g fill={hair} stroke={INK} strokeWidth="1.9">
          <circle cx="43" cy="34" r="6.5" />
          <circle cx="52" cy="29" r="7.5" />
          <circle cx="63" cy="28" r="7.5" />
          <circle cx="74" cy="32" r="6.8" />
          <circle cx="79" cy="39" r="5" />
          <circle cx="40" cy="40" r="5" />
          <path
            d="M 50 26 C 55 24 62 24 67 26"
            fill="none"
            stroke={highlight}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.65"
          />
        </g>
      );
    case 'mohawk':
      return (
        <g>
          {/* Shaved temple shadow */}
          <path
            d="M 40 44 C 41 36 44 32 49 30 L 49 38 Z M 80 44 C 79 36 76 32 71 30 L 71 38 Z"
            fill={shade}
            opacity="0.32"
          />
          {/* Bold central crest */}
          <path
            d="M 53 33 L 51 16 L 57 20 L 60 13 L 64 20 L 69 16 L 67 33 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 58 29 L 60 17"
            stroke={highlight}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
      );
    case 'bob':
      return (
        <g>
          <path
            d="M 37 50 C 37 29 46 21 60 21 C 74 21 83 29 83 50 C 79 39 73 35 64 34 L 58 37 L 54 34 C 45 35 40 40 37 50 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 46 29 C 54 26 66 26 74 29"
            fill="none"
            stroke={highlight}
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity="0.65"
          />
        </g>
      );
    case 'swept':
      return (
        <g>
          <path
            d="M 39 45 C 38 30 47 21 62 21 C 75 21 82 29 81 44 C 77 35 67 31 53 33 C 46 34 42 39 39 45 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
          />
          <path
            d="M 45 31 C 54 26 66 26 75 30"
            fill="none"
            stroke={highlight}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
      );
    case 'shaggy':
      return (
        <g>
          <path
            d="M 37 47 C 37 29 46 21 60 21 C 74 21 83 29 83 47 L 78 39 L 73 42 L 66 35 L 59 41 L 52 35 L 45 42 L 41 39 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 47 28 C 55 25 65 25 73 28"
            fill="none"
            stroke={highlight}
            strokeWidth="1.9"
            strokeLinecap="round"
            opacity="0.6"
          />
        </g>
      );
    case 'undercut':
    default:
      return (
        <g>
          <path
            d="M 40 44 C 41 35 45 31 48 31 L 48 40 Z M 80 44 C 79 35 75 31 72 31 L 72 40 Z"
            fill={shade}
            opacity="0.45"
          />
          <path
            d="M 43 34 C 44 23 53 19 65 20 C 74 21 79 26 78 35 C 71 31 55 30 43 34 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 49 26 C 57 23 67 24 73 27"
            fill="none"
            stroke={highlight}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.65"
          />
        </g>
      );
  }
}

function renderFacialHair(
  style: FacialHairStyle,
  hair: string,
  shade: string
): React.ReactNode {
  switch (style) {
    case 'stubble':
      return (
        <path
          d="M 43 58 C 44 68 50 74 60 75 C 70 74 76 68 77 58 C 75 64 70 67 60 67 C 50 67 45 64 43 58 Z"
          fill={shade}
          opacity="0.28"
        />
      );
    case 'full_beard':
      return (
        <g>
          <path
            d="M 40 54 C 39 67 46 79 60 82 C 74 79 81 67 80 54 C 77 60 73 63 68 63 C 64 60 56 60 52 63 C 47 63 43 60 40 54 Z"
            fill={hair}
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Sculpted mustache */}
          <path
            d="M 49 64 C 53 60 57 60 60 62 C 63 60 67 60 71 64 C 67 66 63 65 60 64 C 57 65 53 66 49 64 Z"
            fill={shade}
            stroke={INK}
            strokeWidth="1.4"
          />
          <path
            d="M 52 72 L 54 77 M 60 73 L 60 79 M 68 72 L 66 77"
            stroke={shade}
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.7"
          />
        </g>
      );
    case 'trimmed_beard':
      return (
        <path
          d="M 41 56 C 42 68 49 76 60 77 C 71 76 78 68 79 56 C 76 62 71 66 65 66 C 62 63 58 63 55 66 C 49 66 44 62 41 56 Z"
          fill={hair}
          stroke={INK}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );
    case 'goatee':
      return (
        <path
          d="M 53 65 C 53 73 56 77 60 78 C 64 77 67 73 67 65 C 64 67 56 67 53 65 Z"
          fill={hair}
          stroke={INK}
          strokeWidth="1.5"
        />
      );
    case 'mustache':
      return (
        <path
          d="M 50 63 C 54 60 57 60 60 62 C 63 60 66 60 70 63 C 66 65 63 64 60 63.5 C 57 64 54 65 50 63 Z"
          fill={hair}
          stroke={INK}
          strokeWidth="1.3"
        />
      );
    case 'none':
    default:
      return null;
  }
}

function renderEyes(
  expression: CharacterExpression,
  eyeShape: EyeShape,
  eyeColor: string,
  hasBionicEye: boolean
): React.ReactNode {
  const rx = eyeShape === 'wide' ? 4.4 : eyeShape === 'narrow' || eyeShape === 'sharp' ? 4.2 : 4.0;
  const ry =
    eyeShape === 'wide'
      ? 4.1
      : eyeShape === 'narrow'
      ? 2.8
      : eyeShape === 'sharp'
      ? 3.1
      : 3.6;

  if (expression === 'sleeping') {
    return (
      <g stroke={INK} strokeWidth="2.1" fill="none" strokeLinecap="round">
        <path d="M 45.5 52.5 Q 50 56 54.5 52.5" />
        {!hasBionicEye && <path d="M 65.5 52.5 Q 70 56 74.5 52.5" />}
      </g>
    );
  }

  if (expression === 'in_pain') {
    return (
      <g stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 46 49.5 L 53.5 52.5 L 46 55.5" />
        {!hasBionicEye && <path d="M 74 49.5 L 66.5 52.5 L 74 55.5" />}
      </g>
    );
  }

  const eyeScaleY =
    expression === 'afraid' || expression === 'excited'
      ? 1.15
      : expression === 'exhausted' || expression === 'depressed'
      ? 0.72
      : expression === 'angry' || expression === 'confident'
      ? 0.85
      : 1;

  const actualRy = ry * eyeScaleY;
  const pupilR = expression === 'afraid' ? 1.35 : expression === 'excited' ? 2.15 : 1.75;
  const irisR = Math.min(actualRy * 0.92, 2.75);
  const gazeY = expression === 'sad' || expression === 'depressed' ? 0.6 : 0;

  const renderSingleEye = (cx: number) => (
    <g key={cx}>
      <ellipse cx={cx} cy={52} rx={rx} ry={actualRy} fill="#FBF8F1" stroke={INK} strokeWidth="1.5" />
      <circle cx={cx} cy={52 + gazeY} r={irisR} fill={eyeColor} />
      <circle cx={cx} cy={52 + gazeY} r={pupilR} fill="#161210" />
      {/* Warm specular catchlight */}
      <circle cx={cx - 1.2} cy={50.8 + gazeY * 0.4} r="1" fill="#FFFFFF" opacity="0.92" />
      {expression === 'excited' && (
        <circle cx={cx + 1.3} cy={53} r="0.6" fill="#FFFFFF" opacity="0.85" />
      )}
      {/* Heavy upper lid for tired/angry/sad */}
      {(expression === 'exhausted' || expression === 'depressed') && (
        <path
          d={`M ${cx - rx - 0.5} 50.5 Q ${cx} 52.5 ${cx + rx + 0.5} 50.5`}
          stroke={INK}
          strokeWidth="1.8"
          fill="none"
          strokeLinecap="round"
        />
      )}
      {expression === 'exhausted' && (
        <path
          d={`M ${cx - 3.2} 57 Q ${cx} 58.6 ${cx + 3.2} 57`}
          stroke={INK_SOFT}
          strokeWidth="1.1"
          fill="none"
          opacity="0.55"
        />
      )}
    </g>
  );

  return (
    <g>
      {renderSingleEye(50)}
      {!hasBionicEye && renderSingleEye(70)}
    </g>
  );
}

function renderBrows(
  expression: CharacterExpression,
  browStyle: BrowStyle,
  hairColor: string
): React.ReactNode {
  const strokeW = browStyle === 'thick' ? 3.1 : browStyle === 'straight' ? 2.3 : 2.1;
  const color = adjustHex(hairColor, 0.72);

  let leftPath = 'M 44 45.5 Q 50 43.8 55.5 45.5';
  let rightPath = 'M 64.5 45.5 Q 70 43.8 76 45.5';

  if (browStyle === 'arched') {
    leftPath = 'M 44.5 46 Q 50 42.5 55.5 45.2';
    rightPath = 'M 64.5 45.2 Q 70 42.5 75.5 46';
  } else if (browStyle === 'angled') {
    leftPath = 'M 44 45.8 L 51 43.4 L 55.5 45.6';
    rightPath = 'M 64.5 45.6 L 69 43.4 L 76 45.8';
  }

  switch (expression) {
    case 'angry':
      leftPath = 'M 44 44 L 55.5 47.5';
      rightPath = 'M 76 44 L 64.5 47.5';
      break;
    case 'in_pain':
      leftPath = 'M 44 46.5 L 55 43.5';
      rightPath = 'M 76 46.5 L 65 43.5';
      break;
    case 'afraid':
    case 'sad':
    case 'depressed':
    case 'injured':
      leftPath = 'M 44 46.5 Q 49.5 45 55 43';
      rightPath = 'M 76 46.5 Q 70.5 45 65 43';
      break;
    case 'confident':
      leftPath = 'M 44 45.5 Q 50 44.2 55.5 46';
      rightPath = 'M 64.5 45 Q 70 42 76 44.5';
      break;
    case 'excited':
    case 'happy':
      leftPath = 'M 44.5 44.5 Q 50 42 55.5 44.5';
      rightPath = 'M 64.5 44.5 Q 70 42 75.5 44.5';
      break;
    case 'exhausted':
      leftPath = 'M 44.5 46.2 Q 50 45.5 55.5 46.5';
      rightPath = 'M 64.5 46.5 Q 70 45.5 75.5 46.2';
      break;
    case 'sleeping':
      leftPath = 'M 45 46 Q 50 44.8 55 46';
      rightPath = 'M 65 46 Q 70 44.8 75 46';
      break;
    default:
      break;
  }

  return (
    <g stroke={color} strokeWidth={strokeW} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={leftPath} />
      <path d={rightPath} />
    </g>
  );
}

function renderMouth(expression: CharacterExpression, hasFullBeard: boolean): React.ReactNode {
  const yOff = hasFullBeard ? 0.8 : 0;
  switch (expression) {
    case 'happy':
      return (
        <path
          d={`M 53.5 ${64.2 + yOff} Q 60 ${69 + yOff} 66.5 ${64.2 + yOff}`}
          fill="none"
          stroke={INK}
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    case 'excited':
      return (
        <g>
          <path
            d={`M 53 ${63.5 + yOff} Q 60 ${71 + yOff} 67 ${63.5 + yOff} Z`}
            fill="#6E2D2A"
            stroke={INK}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d={`M 55.2 ${64.7 + yOff} L 64.8 ${64.7 + yOff}`} stroke="#FBF6EC" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );
    case 'confident':
      return (
        <path
          d={`M 54.5 ${65.5 + yOff} Q 61 ${67.2 + yOff} 67 ${63.4 + yOff}`}
          fill="none"
          stroke={INK}
          strokeWidth="2"
          strokeLinecap="round"
        />
      );
    case 'angry':
      return (
        <path
          d={`M 54 ${67 + yOff} Q 60 ${63.2 + yOff} 66 ${67 + yOff} Z`}
          fill="#F5EFE6"
          stroke={INK}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      );
    case 'in_pain':
      return (
        <path
          d={`M 53.5 ${66.5 + yOff} Q 56.5 ${63.8 + yOff} 60 ${65.5 + yOff} Q 63.5 ${63.8 + yOff} 66.5 ${66.5 + yOff} Q 60 ${69.5 + yOff} 53.5 ${66.5 + yOff} Z`}
          fill="#F5EFE6"
          stroke={INK}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      );
    case 'afraid':
      return (
        <ellipse
          cx="60"
          cy={66.2 + yOff}
          rx="3.8"
          ry="2.9"
          fill="#5B2926"
          stroke={INK}
          strokeWidth="1.7"
        />
      );
    case 'hungry':
      return (
        <path
          d={`M 55.5 ${66.2 + yOff} Q 60 ${63.8 + yOff} 64.5 ${66.2 + yOff} Q 60 ${68.5 + yOff} 55.5 ${66.2 + yOff} Z`}
          fill="#6B312B"
          stroke={INK}
          strokeWidth="1.6"
        />
      );
    case 'sad':
    case 'depressed':
    case 'injured':
      return (
        <path
          d={`M 54.5 ${67.2 + yOff} Q 60 ${63.6 + yOff} 65.5 ${67.2 + yOff}`}
          fill="none"
          stroke={INK}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      );
    case 'exhausted':
      return (
        <path
          d={`M 55.5 ${66.2 + yOff} Q 60 ${65.2 + yOff} 64.5 ${66.8 + yOff}`}
          fill="none"
          stroke={INK}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      );
    case 'sleeping':
      return (
        <ellipse
          cx="60"
          cy={66 + yOff}
          rx="2.3"
          ry="1.5"
          fill="#7D3E38"
          stroke={INK}
          strokeWidth="1.4"
        />
      );
    case 'neutral':
    default:
      return (
        <path
          d={`M 55 ${65.6 + yOff} Q 60 ${66.5 + yOff} 65 ${65.6 + yOff}`}
          fill="none"
          stroke={INK}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      );
  }
}

function renderBionicOpticalSensor(): React.ReactNode {
  return (
    <g>
      {/* Titanium mounting bracket */}
      <path
        d="M 63.5 48.2 L 77.5 47.6 L 79.5 52 L 77.2 56.5 L 63.5 55.6 Z"
        fill="#4A5563"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <line x1="77.8" y1="51.8" x2="82" y2="51.8" stroke="#9AA8B8" strokeWidth="1.8" />
      {/* Glowing cyan lens */}
      <circle cx="70.5" cy="52" r="3.9" fill="#18323F" stroke="#B7C6D4" strokeWidth="1.2" />
      <circle cx="70.5" cy="52" r="2.7" fill="#65B5CE" />
      <circle cx="70.5" cy="52" r="1.2" fill="#DDF8FF" />
      <circle cx="69.2" cy="50.7" r="0.8" fill="#FFFFFF" />
    </g>
  );
}

function renderBionicLeftArm(): React.ReactNode {
  return (
    <g>
      {/* Articulated bionic left shoulder & upper arm (viewer's right) */}
      <path
        d="M 81 82 C 92 84 99 93 102 108 L 103 122 L 85 122 L 82 95 Z"
        fill="#6D7A89"
        stroke={INK}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Upper mechanical pauldron */}
      <path
        d="M 82 82 C 91 83 97 89 99 97 L 83 98 Z"
        fill="#92A1B2"
        stroke={INK}
        strokeWidth="1.6"
      />
      {/* Articulation seams */}
      <path d="M 84 105 L 101 104 M 85 113 L 102 112" stroke={INK} strokeWidth="1.5" />
      {/* Cyan hydraulic actuator core */}
      <circle cx="91.5" cy="91.5" r="3.4" fill="#17303C" stroke={INK} strokeWidth="1.3" />
      <circle cx="91.5" cy="91.5" r="2" fill="#65B5CE" />
      <circle cx="90.8" cy="90.8" r="0.7" fill="#E3FAFF" />
      <rect x="89" y="106.5" width="7" height="3.2" rx="1.4" fill="#65B5CE" stroke={INK} strokeWidth="1" />
    </g>
  );
}

function renderOutfit(
  appearance: CharacterAppearance,
  hasArmor: boolean,
  isMayor: boolean,
  isRaider: boolean
): React.ReactNode {
  const coat = appearance.coatColor;
  const coatShade = adjustHex(coat, 0.74);
  const trim = appearance.trimColor;
  const broad = appearance.outfitStyle === 'timber_vest' || appearance.faceShape === 'square';
  const shoulderL = broad ? 16 : 20;
  const shoulderR = broad ? 104 : 100;

  return (
    <g>
      {/* Base torso silhouette */}
      <path
        d={`M ${shoulderL} 122 C ${shoulderL + 1} 96 ${shoulderL + 8} 84 44 80 L 60 85 L 76 80 C ${shoulderR - 8} 84 ${shoulderR - 1} 96 ${shoulderR} 122 Z`}
        fill={coat}
        stroke={INK}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Side shadow contour */}
      <path
        d={`M ${shoulderL + 2} 121 C ${shoulderL + 3} 102 ${shoulderL + 9} 90 38 84 L 41 121 Z`}
        fill={coatShade}
        opacity="0.45"
      />
      <path
        d={`M ${shoulderR - 2} 121 C ${shoulderR - 3} 102 ${shoulderR - 9} 90 82 84 L 79 121 Z`}
        fill={coatShade}
        opacity="0.45"
      />

      {/* Style-specific details */}
      {appearance.outfitStyle === 'parka' && (
        <g>
          {/* Center placket & brass toggle */}
          <line x1="60" y1="88" x2="60" y2="122" stroke={INK} strokeWidth="1.9" />
          <rect x="54" y="99" width="12" height="3.2" rx="1.4" fill="#C9944A" stroke={INK} strokeWidth="1.2" />
          <rect x="54" y="109" width="12" height="3.2" rx="1.4" fill="#C9944A" stroke={INK} strokeWidth="1.2" />
        </g>
      )}

      {appearance.outfitStyle === 'timber_vest' && (
        <g>
          {/* Inner warm flannel / henley shirt */}
          <path
            d="M 46 80 L 60 95 L 74 80 L 70 122 L 50 122 Z"
            fill="#C9BBA3"
            stroke={INK}
            strokeWidth="1.7"
          />
          <line x1="60" y1="87" x2="60" y2="122" stroke={INK} strokeWidth="1.4" opacity="0.55" />
          {/* Vest lapels & stitching */}
          <path
            d="M 43 81 L 51 122 M 77 81 L 69 122"
            stroke={trim}
            strokeWidth="2.1"
            strokeDasharray="3 2.5"
            opacity="0.8"
          />
        </g>
      )}

      {appearance.outfitStyle === 'engineer_jacket' && (
        <g>
          {/* Inner dark tech tee */}
          <path d="M 49 80 L 60 94 L 71 80 Z" fill="#27313D" stroke={INK} strokeWidth="1.6" />
          {/* Utility lapels & brass zipper */}
          <path d="M 45 81 L 55 98 L 58 122" fill="none" stroke={trim} strokeWidth="1.8" />
          <path d="M 75 81 L 65 98 L 62 122" fill="none" stroke={trim} strokeWidth="1.8" />
          <line x1="60" y1="94" x2="60" y2="122" stroke="#D8A74E" strokeWidth="2" strokeDasharray="2.5 1.8" />
          {/* Chest pocket */}
          <rect x="67" y="99" width="12" height="9" rx="1.5" fill={coatShade} stroke={INK} strokeWidth="1.4" />
          <line x1="67" y1="102" x2="79" y2="102" stroke={trim} strokeWidth="1.2" />
        </g>
      )}

      {appearance.outfitStyle === 'medic_coat' && (
        <g>
          {/* Dark surgical scrub collar underneath */}
          <path d="M 48 80 L 60 95 L 72 80 Z" fill="#32404B" stroke={INK} strokeWidth="1.6" />
          {/* Crisp folded medical lapels */}
          <path
            d="M 45 80 L 58 98 L 58 122 M 75 80 L 62 98 L 62 122"
            fill="none"
            stroke={INK}
            strokeWidth="1.8"
          />
          {/* Subtle stitch marks on coat */}
          <path d="M 48 103 L 54 103 M 66 108 L 73 108" stroke="#9B9283" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}

      {appearance.outfitStyle === 'work_apron' && (
        <g>
          <path
            d="M 43 92 L 77 92 L 79 122 L 41 122 Z"
            fill="#7D5231"
            stroke={INK}
            strokeWidth="1.9"
          />
          <line x1="47" y1="81" x2="47" y2="92" stroke="#5A3921" strokeWidth="3.2" />
          <line x1="73" y1="81" x2="73" y2="92" stroke="#5A3921" strokeWidth="3.2" />
          <rect x="52" y="102" width="16" height="10" rx="1.5" fill="#633F24" stroke={INK} strokeWidth="1.4" />
        </g>
      )}

      {(appearance.outfitStyle === 'frontier_duster' ||
        appearance.outfitStyle === 'scout_tunic' ||
        appearance.outfitStyle === 'raider_rig') && (
        <g>
          <path d="M 48 80 L 60 94 L 72 80 Z" fill="#2A2421" stroke={INK} strokeWidth="1.5" />
          <path
            d="M 44 82 L 56 98 L 56 122 M 76 82 L 64 98 L 64 122"
            fill="none"
            stroke={trim}
            strokeWidth="1.6"
            opacity="0.75"
          />
        </g>
      )}

      {/* Fur-trimmed parka collar */}
      {appearance.accessories.includes('collar_fur') && (
        <path
          d="M 37 83 C 38 77 45 76 49 79 C 53 77 57 79 60 82 C 63 79 67 77 71 79 C 75 76 82 77 83 83 C 82 90 74 93 60 93 C 46 93 38 90 37 83 Z"
          fill={trim}
          stroke={INK}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
      )}

      {/* Bandana / neckerchief */}
      {appearance.accessories.includes('bandana') && (
        <path
          d="M 43 80 C 50 86 70 86 77 80 L 72 91 L 60 97 L 48 91 Z"
          fill={isRaider ? '#8C2D2B' : trim}
          stroke={INK}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}

      {/* Diagonal leather gear strap */}
      {appearance.accessories.includes('leather_strap') && (
        <g>
          <path
            d="M 38 83 L 78 122 L 69 122 L 32 87 Z"
            fill="#5C3B24"
            stroke={INK}
            strokeWidth="1.6"
          />
          <rect
            x="45"
            y="95"
            width="7"
            height="5"
            rx="1"
            transform="rotate(42 48.5 97.5)"
            fill="#D8A74E"
            stroke={INK}
            strokeWidth="1.2"
          />
        </g>
      )}

      {/* Red medical brassard on sleeve */}
      {appearance.accessories.includes('medic_brassard') && (
        <g>
          <path
            d="M 22 99 L 36 96 L 35 109 L 20 111 Z"
            fill="#B93632"
            stroke={INK}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Crisp white medical cross */}
          <path d="M 28 99.8 L 28 107.2 M 24.3 103.5 L 31.7 103.5" stroke="#FAF6EE" strokeWidth="2.3" />
        </g>
      )}

      {/* Raider spiked shoulder guard */}
      {isRaider && (
        <g>
          <path
            d="M 20 94 C 22 83 31 79 41 81 L 38 94 Z"
            fill="#4B4F55"
            stroke={INK}
            strokeWidth="1.8"
          />
          <path d="M 23 85 L 17 77 L 28 82 Z" fill="#A6ADB5" stroke={INK} strokeWidth="1.4" />
        </g>
      )}

      {appearance.patched && <g transform="translate(23 101) rotate(-11)">
        <rect width="15" height="14" rx="2" fill="#d49b62" stroke={INK} strokeWidth="1.5"/>
        <rect x="2" y="2" width="11" height="10" rx="1" fill="none" stroke="#74452c" strokeWidth="1.4" strokeDasharray="2 2"/>
      </g>}
      {/* Articulated bionic left arm overlay */}
      {appearance.hasBionicArm && renderBionicLeftArm()}

      {/* Flak Vest armor plate */}
      {hasArmor && (
        <g>
          <path
            d="M 38 84 L 46 82 L 50 92 L 70 92 L 74 82 L 82 84 L 84 122 L 36 122 Z"
            fill="#434D46"
            stroke={INK}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M 43 96 L 77 96 L 78 113 L 42 113 Z"
            fill="#546158"
            stroke={INK}
            strokeWidth="1.5"
          />
          {/* Tactical ballistic rivets & MOLLE straps */}
          <line x1="46" y1="102" x2="74" y2="102" stroke="#2A312C" strokeWidth="2" />
          <line x1="46" y1="108" x2="74" y2="108" stroke="#2A312C" strokeWidth="2" />
          <circle cx="44" cy="87" r="1.5" fill="#C4B596" />
          <circle cx="76" cy="87" r="1.5" fill="#C4B596" />
        </g>
      )}

      {/* Mayor brass leader lapel pin */}
      {isMayor && (
        <g transform="translate(46, 97)">
          <circle cx="0" cy="0" r="6.2" fill="#2A2016" stroke="#E5B257" strokeWidth="1.6" />
          <polygon
            points="0,-4.4 1.3,-1.4 4.5,-1.2 2,1 2.8,4.1 0,2.4 -2.8,4.1 -2,1 -4.5,-1.2 -1.3,-1.4"
            fill="#F2C96B"
            stroke={INK}
            strokeWidth="0.7"
          />
        </g>
      )}
    </g>
  );
}

function renderAccessoriesOverHead(
  appearance: CharacterAppearance,
  isRaider: boolean
): React.ReactNode {
  return (
    <g>
      {/* Brass forehead goggles (Dax signature!) */}
      {appearance.accessories.includes('goggles') && (
        <g>
          {/* Leather goggle strap */}
          <path
            d="M 38 38 C 46 34 74 34 82 38"
            fill="none"
            stroke="#593822"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M 38 38 C 46 34 74 34 82 38"
            fill="none"
            stroke={INK}
            strokeWidth="1.2"
          />
          {/* Twin brass housings */}
          <circle cx="49" cy="34.5" r="7.2" fill="#C8913D" stroke={INK} strokeWidth="1.8" />
          <circle cx="71" cy="34.5" r="7.2" fill="#C8913D" stroke={INK} strokeWidth="1.8" />
          <rect x="55.5" y="32.5" width="9" height="3.8" rx="1.5" fill="#9E6D28" stroke={INK} strokeWidth="1.3" />
          {/* Tinted glass lenses */}
          <circle cx="49" cy="34.5" r="4.8" fill="#5CA4B8" stroke={INK} strokeWidth="1.1" />
          <circle cx="71" cy="34.5" r="4.8" fill="#5CA4B8" stroke={INK} strokeWidth="1.1" />
          {/* Lens reflections */}
          <path d="M 46.5 32.5 L 49.5 31.2 M 68.5 32.5 L 71.5 31.2" stroke="#E8FAFF" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}

      {/* Wire-rimmed glasses */}
      {appearance.accessories.includes('glasses') && !isRaider && (
        <g fill="rgba(220, 240, 248, 0.22)" stroke="#B68A4A" strokeWidth="1.5">
          <rect x="43.5" y="47.5" width="13" height="9" rx="3.2" />
          <rect x="63.5" y="47.5" width="13" height="9" rx="3.2" />
          <line x1="56.5" y1="51.5" x2="63.5" y2="51.5" />
          <line x1="40" y1="50.5" x2="43.5" y2="51" />
          <line x1="76.5" y1="51" x2="80" y2="50.5" />
        </g>
      )}

      {/* Raider tactical visor */}
      {isRaider && (
        <g>
          <path
            d="M 41 47.5 L 79 47.5 L 76.5 56 L 63 55 L 60 52.5 L 57 55 L 43.5 56 Z"
            fill="#1D191B"
            stroke={INK}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M 45 50.5 L 56 50.5 L 55 53 L 45.5 53 Z M 64 50.5 L 75 50.5 L 74.5 53 L 65 53 Z"
            fill="#E5584C"
            opacity="0.9"
          />
          <line x1="47" y1="49.5" x2="53" y2="49.5" stroke="#FFB4A8" strokeWidth="0.9" opacity="0.7" />
        </g>
      )}

      {/* Frontier hat / cap accent when pawn.hatColor is set (non-raider) */}
      {!isRaider && appearance.hatColor && !appearance.accessories.includes('goggles') && (
        <g>
          <path
            d="M 37 37 C 39 22 48 17 60 17 C 72 17 81 22 83 37 Z"
            fill={appearance.hatColor}
            stroke={INK}
            strokeWidth="2"
          />
          <path
            d={appearance.hatStyle==='field' ?
              'M 23 37 Q 27 32 59 31 Q 93 32 97 37 Q 84 44 60 40 Q 35 44 23 37Z' :
              'M 34 37 C 46 33 74 33 86 37 C 74 40 46 40 34 37 Z'}
            fill={adjustHex(appearance.hatColor, 0.78)}
            stroke={INK}
            strokeWidth="1.8"
          />
        </g>
      )}
    </g>
  );
}

function renderScars(scars: readonly string[]): React.ReactNode {
  if (!scars.length) return null;
  return (
    <g stroke="#9D544C" strokeLinecap="round" fill="none">
      {/* Primary brow scar (signature for Lina or first scar) */}
      <path d="M 48 41 L 52.5 48.5" strokeWidth="1.7" opacity="0.88" />
      <path d="M 48.5 41.2 L 53 48.7" stroke="#F0CBB8" strokeWidth="0.8" opacity="0.65" />
      {scars.length > 1 && (
        <path d="M 67 59 L 73 63.5" strokeWidth="1.5" opacity="0.8" />
      )}
    </g>
  );
}

function renderForeheadBandage(isBleeding: boolean): React.ReactNode {
  return (
    <g>
      <path
        d="M 40 38.5 C 50 35.2 70 35.2 80 38.5 L 79.5 44.5 C 69.5 41.4 50.5 41.4 40.5 44.5 Z"
        fill="#EFE9DC"
        stroke={INK}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M 52 37 L 54 42.6 M 66 37 L 64 42.6" stroke="#C8BEAD" strokeWidth="1.2" />
      {isBleeding && (
        <ellipse cx="64" cy="40" rx="3.4" ry="2.1" fill="#C9413A" opacity="0.82" />
      )}
    </g>
  );
}

function renderPetPortrait(
  pawn: Pawn,
  expression: CharacterExpression,
  shouldAnimate: boolean,
  animDelay: string
): React.ReactNode {
  const fur = pawn.skinColor || '#C97B36';
  const furLight = adjustHex(fur, 1.24);
  const furDark = adjustHex(fur, 0.72);
  const isAfraid = expression === 'afraid' || expression === 'sad' || expression === 'injured';
  const isAngry = expression === 'angry';
  const isSleeping = expression === 'sleeping';
  const isHappy = expression === 'happy' || expression === 'excited' || expression === 'confident';
  const isInjured =
    (pawn.bleeding ?? 0) > 0.05 ||
    (pawn.hp ?? 75) / Math.max(1, pawn.maxHp ?? 75) < 0.75 ||
    expression === 'injured' ||
    expression === 'in_pain';

  return (
    <g className={shouldAnimate ? 'rf-breathe' : undefined} style={{ animationDelay: animDelay }}>
      {/* Chest / shoulders fur */}
      <path
        d="M 24 122 C 26 98 37 86 60 86 C 83 86 94 98 96 122 Z"
        fill={fur}
        stroke={INK}
        strokeWidth="2.2"
      />
      {/* Fluffy cream chest ruff */}
      <path
        d="M 43 91 C 48 106 54 114 60 116 C 66 114 72 106 77 91 Z"
        fill={furLight}
        stroke={INK}
        strokeWidth="1.6"
      />

      {/* Frontier red bandana collar */}
      <path
        d="M 37 88 C 48 94 72 94 83 88 L 77 100 L 60 109 L 43 100 Z"
        fill="#B93B32"
        stroke={INK}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      {/* Brass collar tag */}
      <circle cx="60" cy="100" r="4" fill="#E3B155" stroke={INK} strokeWidth="1.4" />

      {/* Perked or lowered hound ears */}
      <g>
        <path
          d={isAfraid ? 'M 42 42 L 24 54 L 35 62 Z' : 'M 44 38 L 32 18 L 51 31 Z'}
          fill={furDark}
          stroke={INK}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d={isAfraid ? 'M 78 42 L 96 54 L 85 62 Z' : 'M 76 38 L 88 18 L 69 31 Z'}
          fill={furDark}
          stroke={INK}
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
      </g>

      {/* Hound head */}
      <path
        d="M 37 52 C 37 35 46 28 60 28 C 74 28 83 35 83 52 C 83 68 74 82 60 84 C 46 82 37 68 37 52 Z"
        fill={fur}
        stroke={INK}
        strokeWidth="2.2"
      />
      {/* Muzzle & cheek mask */}
      <path
        d="M 45 64 C 45 55 52 52 60 52 C 68 52 75 55 75 64 C 75 74 68 81 60 82 C 52 81 45 74 45 64 Z"
        fill={furLight}
        stroke={INK}
        strokeWidth="1.6"
      />
      {/* Brow spots */}
      <ellipse cx="49" cy="44" rx="4" ry="2.5" fill={furLight} opacity="0.8" />
      <ellipse cx="71" cy="44" rx="4" ry="2.5" fill={furLight} opacity="0.8" />

      {/* Eyes */}
      <g
        className={shouldAnimate && !isSleeping ? 'rf-blink' : undefined}
        style={{ animationDelay: animDelay }}
      >
        {isSleeping ? (
          <g stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round">
            <path d="M 45 52 Q 49.5 55.5 54 52" />
            <path d="M 66 52 Q 70.5 55.5 75 52" />
          </g>
        ) : (
          <g>
            <circle cx="49.5" cy="51.5" r="4" fill="#2A1D15" />
            <circle cx="70.5" cy="51.5" r="4" fill="#2A1D15" />
            <circle cx="48.2" cy="50.2" r="1.3" fill="#FFFFFF" />
            <circle cx="69.2" cy="50.2" r="1.3" fill="#FFFFFF" />
            {isAngry && (
              <g stroke={INK} strokeWidth="2.2" strokeLinecap="round">
                <line x1="44" y1="45" x2="54" y2="48" />
                <line x1="76" y1="45" x2="66" y2="48" />
              </g>
            )}
          </g>
        )}
      </g>

      {/* Nose */}
      <path
        d="M 54.5 61.5 C 54.5 59 65.5 59 65.5 61.5 C 65.5 65 62.5 67 60 67 C 57.5 67 54.5 65 54.5 61.5 Z"
        fill="#241915"
      />
      <ellipse cx="58.2" cy="61.2" rx="1.6" ry="0.9" fill="#FFFFFF" opacity="0.35" />

      {/* Mouth / tongue */}
      <path
        d="M 60 67 L 60 71 M 53 71.5 Q 56.5 74.5 60 71 Q 63.5 74.5 67 71.5"
        fill="none"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {isHappy && (
        <path
          d="M 56.8 73 C 56.8 78.5 63.2 78.5 63.2 73 Z"
          fill="#E5787B"
          stroke={INK}
          strokeWidth="1.4"
        />
      )}

      {/* Bandage if injured */}
      {isInjured && renderForeheadBandage((pawn.bleeding ?? 0) > 0.05)}
    </g>
  );
}

export const CharacterPortraitSVG: React.FC<CharacterPortraitSVGProps> = ({
  pawn,
  size = 64,
  fullBody = false,
  expression: expressionProp,
  memorial = false,
  animate = true,
  hasHostiles = false,
  isRally = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const appearance = useMemo(() => resolveAppearance(pawn), [
    pawn, pawn.look, pawn.worn, pawn.appearanceSeed, pawn.heroKey, pawn.origin?.profession, pawn.coatTint, pawn.age, pawn.isYouth,
    pawn.hasBionic, pawn.scars?.length, pawn.hairColor, pawn.shirtColor, pawn.skinColor, pawn.hatColor,
  ]);
  // Simulation ticks mutate the pawn in place, including sleep and travel status.
  const expression = expressionProp ?? resolveExpression(pawn, hasHostiles, isRally);

  const isPet = pawn.faction === 'pet';
  const wildPortrait = pawn.faction === 'animal' || pawn.faction === 'wildlife' ? wildlifePortrait(pawn) : null;
  const isRaider = pawn.faction === 'raider';
  const shouldAnimate = animate && !memorial && !pawn.dead;
  const animDelay = useMemo(() => getDelayFromId(pawn.id), [pawn.id]);

  const maxHp = Math.max(1, typeof pawn.maxHp === 'number' ? pawn.maxHp : 100);
  const hp = typeof pawn.hp === 'number' ? pawn.hp : maxHp;
  const isBleeding = (pawn.bleeding ?? 0) > 0.05;
  const showBandage =
    !memorial &&
    (isBleeding || hp / maxHp < 0.72 || expression === 'injured' || expression === 'in_pain');

  const hairShade = adjustHex(appearance.hairColor, 0.72);
  const bgTop = memorial
    ? '#3D3226'
    : isRaider
    ? '#3A2322'
    : pawn.drafted
    ? '#2C3846'
    : '#35302B';
  const bgBottom = memorial
    ? '#1F1811'
    : isRaider
    ? '#1B1112'
    : pawn.drafted
    ? '#171E27'
    : '#1B1917';

  const label = `${pawn.name || 'Colonist'} portrait (${
    memorial ? 'Memorial' : EXPRESSION_LABELS[expression]
  })`;

  return (
    <svg
      width={size}
      height={fullBody ? size*1.65 : size}
      viewBox={fullBody ? "0 0 120 198" : "0 0 120 120"}
      role="img"
      aria-label={label}
      className={`select-none shrink-0 ${className}`.trim()}
      style={{ display: 'block' }}
    >
      <defs>
        <style>{`
          @keyframes rf-breathe-anim {
            0%, 100% { transform: translateY(0px); }
            50% { transform: translateY(-1.25px); }
          }
          @keyframes rf-blink-anim {
            0%, 92%, 100% { transform: scaleY(1); }
            96% { transform: scaleY(0.08); }
          }
          .rf-breathe {
            animation: rf-breathe-anim 3.8s ease-in-out infinite;
            transform-box: fill-box;
            transform-origin: center bottom;
          }
          .rf-blink {
            animation: rf-blink-anim 4.8s ease-in-out infinite;
            transform-box: fill-box;
            transform-origin: 50% 52%;
          }
        `}</style>

        <radialGradient id={`bg-${uid}`} cx="50%" cy="38%" r="68%">
          <stop offset="0%" stopColor={bgTop} />
          <stop offset="100%" stopColor={bgBottom} />
        </radialGradient>

        <linearGradient id={`skin-${uid}`} x1="25%" y1="15%" x2="80%" y2="90%">
          <stop offset="0%" stopColor={adjustHex(appearance.skinHex, 1.05)} />
          <stop offset="72%" stopColor={appearance.skinHex} />
          <stop offset="100%" stopColor={appearance.skinShade} />
        </linearGradient>

        <linearGradient id={`brass-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E6BA66" />
          <stop offset="50%" stopColor="#A97934" />
          <stop offset="100%" stopColor="#6D4A1D" />
        </linearGradient>

        <clipPath id={`clip-${uid}`}>
          <rect x="4" y="4" width="112" height={fullBody?190:112} rx="14" />
        </clipPath>

        {memorial && (
          <filter id={`sepia-${uid}`}>
            <feColorMatrix
              type="matrix"
              values="
                0.42 0.66 0.16 0 0.03
                0.34 0.56 0.13 0 0.01
                0.24 0.40 0.10 0 0
                0    0    0    1 0
              "
            />
          </filter>
        )}
      </defs>

      {/* Main clipped portrait viewport */}
      <g clipPath={`url(#clip-${uid})`} filter={memorial ? `url(#sepia-${uid})` : undefined}>
        {/* Warm atmospheric backdrop */}
        <rect x="0" y="0" width="120" height={fullBody?198:120} fill={`url(#bg-${uid})`} />

        {/* Subtle frontier sun-rim halo behind head */}
        <circle
          cx="60"
          cy="50"
          r="38"
          fill={isRaider ? '#B83D35' : '#E5AE56'}
          opacity={memorial ? 0.1 : 0.13}
        />

        {wildPortrait ? (
          <g transform="translate(0 6) scale(3.3333)" shapeRendering="crispEdges">
            {wildPortrait.map(({ fill, d }) => <path key={fill} fill={fill} d={d} />)}
          </g>
        ) : isPet ? (
          renderPetPortrait(pawn, expression, shouldAnimate, animDelay)
        ) : (
          <g
            className={shouldAnimate ? 'rf-breathe' : undefined}
            style={{ animationDelay: animDelay }}
          >
            {/* Raider outer hood back */}
            {isRaider && (
              <path
                d="M 29 52 C 28 24 41 14 60 14 C 79 14 92 24 91 52 L 95 88 L 25 88 Z"
                fill={adjustHex(appearance.coatColor, 0.72)}
                stroke={INK}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            )}

            {/* Back hair layer (behind ears/head) */}
            {!isRaider && renderBackHair(appearance.hairStyle, appearance.hairColor, hairShade)}

            {fullBody && <g stroke={INK} strokeWidth="2.2" strokeLinejoin="round">
              <ellipse cx="60" cy="181" rx="43" ry="7" fill="#080c0d" opacity=".65" stroke="none"/>
              <path d="M32 115H88L86 164H63L60 139L57 164H34Z" fill={appearance.pants??'#4a504c'}/>
              <path d="M33 128L37 158H46L42 128ZM69 128L72 158H80L79 128Z" stroke="none" fill="#fff" opacity=".10"/>
              <path d="M32 155H57V179H24Q23 170 32 166ZM63 155H88V166Q97 168 97 179H63Z" fill="#563b2d"/>
              <path d="M31 161H57M63 161H89M24 176H57M63 176H97" stroke="#b5845c" strokeWidth="3"/>
              <path d="M25 110Q13 124 22 136Q32 143 34 129L33 120ZM95 110Q107 124 98 136Q88 143 86 129L87 120Z" fill={appearance.skinHex}/>
              <path d="M29 112H91V130H29Z" fill={appearance.coatColor}/>
              <path d="M32 119H88V126H32Z" fill="#513525"/>
              <rect x="54" y="118" width="12" height="9" rx="2" fill="#c39349"/>
            </g>}

            {/* Torso / Coat / Armor / Bionic Arm / Mayor Pin */}
            {renderOutfit(
              appearance,
              Boolean(pawn.hasArmor),
              Boolean(pawn.isMayor),
              isRaider
            )}

            {pawn.worn?.pattern==='wrap' && <path d="M36 81Q58 105 91 111L87 121Q54 110 28 86Z" fill="#f7edd0" stroke="#9c753e" strokeWidth="2"/>}
            {pawn.worn?.pattern==='parka' && <path d="M32 99Q60 108 88 99M32 110Q60 119 88 110" fill="none" stroke="#bbd8de" strokeWidth="2"/>}
            {pawn.workGear?.kind==='satchel' && <g stroke={INK} strokeLinejoin="round" strokeWidth="2">
              <path d="M31 82L83 112L78 119L26 88Z" fill="#845737"/>
              <rect x="66" y="101" width="28" height="23" rx="4" fill="#ac4033"/>
              <path d="M73 112H87M80 105V119" stroke="#fff2d8" strokeWidth="5"/>
            </g>}
            {pawn.workGear?.kind==='cape' && <g stroke={INK} strokeWidth="2">
              <path d="M41 80Q60 94 79 80Q104 83 109 117L84 99Q59 108 36 99L11 117Q16 83 41 80Z" fill="#ae4227"/>
              <circle cx="60" cy="94" r="4" fill="#fbc672"/>
            </g>}
            {pawn.workGear?.kind==='apron' && <g stroke={INK} strokeWidth="2">
              <path d="M39 81L45 81L47 91H73L75 81L81 81L80 101L86 131H34L40 101Z" fill="#367365"/>
              <path d="M44 108H76V118Q60 126 44 118Z" fill="#98cead"/>
            </g>}
            {(pawn.workGear?.kind==='vest'||pawn.workGear?.kind==='mining') && !pawn.hasArmor && <g stroke={INK} strokeWidth="2">
              <path d="M33 84L46 80L60 96L74 80L87 84L84 119H36Z" fill="#353e57"/>
              <path d="M36 99H84M36 106H84M36 113H84" stroke="#7989a0"/>
            </g>}
            {pawn.workGear?.kind==='cuffs' && <g stroke={INK} strokeWidth="2">
              <rect x="13" y="99" width="18" height="12" rx="2" fill="#40779b"/>
              <rect x="89" y="99" width="18" height="12" rx="2" fill="#40779b"/>
            </g>}
            {pawn.workGear?.kind==='belt' && <g stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
              <path d="M26 107Q60 113 94 107V116Q60 121 26 116Z" fill="#68422b"/>
              <rect x="53" y="109" width="14" height="10" rx="1.5" fill="#e7b464"/>
              <rect x="57" y="112" width="6" height="4" fill="#68422b" stroke="none"/>
              <path d="M33 105L36 95L40 96L37 107Z" fill="#936342"/>
              <path d="M31 92L46 95L45 100L30 97Z" fill="#adc4c8"/>
              <rect x="24" y="103" width="19" height="18" rx="3" fill="#a26239"/>
              <path d="M25 107L34 111L42 107" fill="none"/>
            </g>}
            {(pawn.workGear?.kind==='mitts' || pawn.workGear?.kind==='gloves') && <g stroke={INK} strokeWidth="2">
              {[1,-1].map(sign=><g key={sign} transform={sign===1?'':'translate(120 0) scale(-1 1)'}>
                <path d="M15 105L29 107L29 112Q37 106 37 114L31 123Q21 131 15 122Z" fill={pawn.workGear?.kind==='gloves'?'#598640':'#c35038'}/>
                <path d="M14 101H30V108H14Z" fill="#f2c582"/>
                <path d="M18 113L26 122M25 113L18 122" stroke="#f2c582" strokeWidth="1.6"/>
              </g>)}
            </g>}

            {/* Neck with warm chin shadow */}
            <path
              d="M 52 70 L 68 70 L 69 84 C 65 88 55 88 51 84 Z"
              fill={appearance.skinHex}
              stroke={INK}
              strokeWidth="2"
            />
            <path d="M 52.5 71 C 57 76 63 76 67.5 71 L 67.5 78 C 63 80.5 57 80.5 52.5 78 Z" fill={appearance.skinShade} opacity="0.72" />

            {/* Ears */}
            <ellipse cx="40" cy="53" rx="4.2" ry="6.2" fill={appearance.skinHex} stroke={INK} strokeWidth="1.9" />
            <ellipse cx="80" cy="53" rx="4.2" ry="6.2" fill={appearance.skinHex} stroke={INK} strokeWidth="1.9" />
            <path d="M 39.5 51.5 Q 38.5 53.5 40 55.2 M 80.5 51.5 Q 81.5 53.5 80 55.2" stroke={appearance.skinShade} strokeWidth="1.2" fill="none" />

            {/* Earring accessory */}
            {appearance.accessories.includes('earring') && (
              <circle cx="39.2" cy="59.2" r="2.2" fill="none" stroke="#E5B257" strokeWidth="1.6" />
            )}

            {/* Head / Face contour */}
            <path
              d={getFacePath(appearance.faceShape)}
              fill={`url(#skin-${uid})`}
              stroke={INK}
              strokeWidth="2.2"
              strokeLinejoin="round"
            />

            {/* Soft blush / warmth */}
            {(expression === 'happy' || expression === 'excited' || appearance.aging === 'youth') && (
              <g opacity="0.22" fill="#D96B5C">
                <ellipse cx="47.5" cy="58.5" rx="4.2" ry="2.3" />
                <ellipse cx="72.5" cy="58.5" rx="4.2" ry="2.3" />
              </g>
            )}

            {/* Freckles */}
            {appearance.freckles && (
              <g fill="#9A5C3B" opacity="0.52">
                <circle cx="47" cy="57.5" r="0.8" />
                <circle cx="50" cy="58.8" r="0.75" />
                <circle cx="48.5" cy="60" r="0.7" />
                <circle cx="73" cy="57.5" r="0.8" />
                <circle cx="70" cy="58.8" r="0.75" />
                <circle cx="71.5" cy="60" r="0.7" />
              </g>
            )}

            {/* Aging lines */}
            {(appearance.aging === 'seasoned' || appearance.aging === 'elder') && (
              <g stroke={appearance.skinShade} strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.72">
                <path d="M 52 40.5 Q 60 39.2 68 40.5" />
                <path d="M 48.5 62.5 Q 50 65.5 49 68 M 71.5 62.5 Q 70 65.5 71 68" />
                {appearance.aging === 'elder' && (
                  <path d="M 54 37.5 Q 60 36.6 66 37.5" opacity="0.8" />
                )}
              </g>
            )}

            {/* Nose */}
            <path
              d="M 60 52 L 58.6 58.4 C 59.5 59.8 61.5 59.8 62.4 58.4"
              fill="none"
              stroke={INK_SOFT}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Scars */}
            {renderScars(appearance.scars)}

            {/* Facial hair */}
            {renderFacialHair(appearance.facialHair, appearance.hairColor, hairShade)}

            {/* Mouth */}
            {renderMouth(expression, appearance.facialHair === 'full_beard')}

            {/* Eyes (with blink group) */}
            {!isRaider && (
              <g
                className={
                  shouldAnimate && expression !== 'sleeping' && expression !== 'in_pain'
                    ? 'rf-blink'
                    : undefined
                }
                style={{ animationDelay: animDelay }}
              >
                {renderEyes(
                  expression,
                  appearance.eyeShape,
                  appearance.eyeColor,
                  appearance.hasBionicEye
                )}
              </g>
            )}

            {/* Bionic cyan optical sensor over character's left eye (viewer's right) */}
            {!isRaider && appearance.hasBionicEye && renderBionicOpticalSensor()}

            {/* Brows */}
            {!isRaider && renderBrows(expression, appearance.browStyle, appearance.hairColor)}

            {/* Sweat drop cue for afraid or exhausted */}
            {(expression === 'afraid' || expression === 'exhausted') && !memorial && (
              <path
                d="M 76.5 42 C 74.2 46 74.2 48.5 76.5 48.5 C 78.8 48.5 78.8 46 76.5 42 Z"
                fill="#8FD3EA"
                stroke={INK}
                strokeWidth="1.1"
              />
            )}

            {/* Forehead bandage when bleeding or injured */}
            {showBandage && renderForeheadBandage(isBleeding)}

            {/* Front hair layer */}
            {!isRaider &&
              renderFrontHair(
                appearance.hairStyle,
                appearance.hairColor,
                appearance.hairHighlight,
                hairShade
              )}

            {/* Raider hood front rim */}
            {isRaider && (
              <path
                d="M 34 45 C 34 25 45 18 60 18 C 75 18 86 25 86 45 C 80 35 72 31 60 31 C 48 31 40 35 34 45 Z"
                fill={appearance.coatColor}
                stroke={INK}
                strokeWidth="2.1"
              />
            )}

            {/* Headgear / Goggles / Glasses / Raider Visor */}
            {renderAccessoriesOverHead(appearance, isRaider)}

            {/* Subtle Zzz indicator when sleeping */}
            {expression === 'sleeping' && !memorial && (
              <g fill="#E6D5B8" fontFamily="system-ui, sans-serif" fontWeight="700" opacity="0.82">
                <text x="86" y="34" fontSize="10">z</text>
                <text x="93" y="25" fontSize="13">Z</text>
              </g>
            )}
          </g>
        )}

        {/* Subtle warm bottom vignette */}
        <rect
          x="0"
          y={fullBody?174:96}
          width="120"
          height="24"
          fill={bgBottom}
          opacity="0.32"
        />
      </g>

      {/* Outer frame: Standard beveled border OR Memorial Sepia-Etched Brass Frame */}
      {memorial ? (
        <g>
          <rect
            x="3"
            y="3"
            width="114"
            height="114"
            rx="14"
            fill="none"
            stroke={`url(#brass-${uid})`}
            strokeWidth="4.2"
          />
          <rect
            x="7"
            y="7"
            width="106"
            height="106"
            rx="11"
            fill="none"
            stroke="#3C2A16"
            strokeWidth="1.2"
            strokeDasharray="4 2"
          />
          {/* Engraved brass corner rivets */}
          <circle cx="11.5" cy="11.5" r="2.2" fill="#E6BA66" stroke="#3C2A16" strokeWidth="1" />
          <circle cx="108.5" cy="11.5" r="2.2" fill="#E6BA66" stroke="#3C2A16" strokeWidth="1" />
          <circle cx="11.5" cy="108.5" r="2.2" fill="#E6BA66" stroke="#3C2A16" strokeWidth="1" />
          <circle cx="108.5" cy="108.5" r="2.2" fill="#E6BA66" stroke="#3C2A16" strokeWidth="1" />
          {/* Top memorial crest notch */}
          <path
            d="M 48 3 L 60 9 L 72 3"
            fill="#8F652A"
            stroke="#E8BE6E"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </g>
      ) : (
        <rect
          x="3.5"
          y="3.5"
          width="113"
          height={fullBody?191:113}
          rx="14"
          fill="none"
          stroke={pawn.drafted ? '#E5AE56' : isRaider ? '#B8443E' : 'rgba(217, 175, 110, 0.38)'}
          strokeWidth={pawn.drafted ? '2.6' : '2'}
        />
      )}
    </svg>
  );
};

export default CharacterPortraitSVG;
