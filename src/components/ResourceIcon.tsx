import React from 'react';
import { ExtendedResourceType, ResourceType, Resources } from '../game/types';

export type ExtendedResourceIconType = ExtendedResourceType | 'power';

export const RESOURCE_META: Record<
  ExtendedResourceType,
  { label: string; shortLabel: string; color: string; bg: string }
> = {
  wood: { label: 'Wood', shortLabel: 'Wood', color: '#D69E66', bg: 'rgba(214, 158, 102, 0.16)' },
  steel: { label: 'Steel', shortLabel: 'Steel', color: '#94B8D0', bg: 'rgba(148, 184, 208, 0.16)' },
  stone: { label: 'Stone', shortLabel: 'Stone', color: '#C0BEB7', bg: 'rgba(192, 190, 183, 0.16)' },
  raw_food: { label: 'Raw Food', shortLabel: 'Raw', color: '#86C98E', bg: 'rgba(134, 201, 142, 0.16)' },
  meal: { label: 'Meals', shortLabel: 'Meals', color: '#E8AD55', bg: 'rgba(232, 173, 85, 0.16)' },
  medicine: { label: 'Medicine', shortLabel: 'Meds', color: '#F08076', bg: 'rgba(240, 128, 118, 0.16)' },
  silver: { label: 'Silver', shortLabel: 'Silver', color: '#E2E8F0', bg: 'rgba(226, 232, 240, 0.16)' },
  component: { label: 'Components', shortLabel: 'Comp', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.18)' },
  chemfuel: { label: 'Chemfuel', shortLabel: 'Fuel', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.18)' },
};

export const ResourceIcon: React.FC<{
  type: ExtendedResourceIconType;
  className?: string;
}> = ({ type, className = 'w-4 h-4 shrink-0' }) => {
  switch (type) {
    case 'wood':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <rect x="2.5" y="9.5" width="15" height="6" rx="2.4" fill="#9E6334" stroke="#3D220E" strokeWidth="1.3" />
          <ellipse cx="15.2" cy="12.5" rx="2" ry="2.8" fill="#D9A36A" stroke="#3D220E" strokeWidth="1" />
          <rect x="4" y="4.5" width="13.5" height="5.5" rx="2.2" fill="#B8763F" stroke="#3D220E" strokeWidth="1.3" />
          <ellipse cx="15.2" cy="7.2" rx="1.8" ry="2.4" fill="#E3B57E" stroke="#3D220E" strokeWidth="1" />
        </svg>
      );
    case 'steel':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M3 7L10 3.5L17 7V13L10 16.5L3 13V7Z" fill="#7FA4BC" stroke="#1C2C38" strokeWidth="1.4" />
          <path d="M3 7L10 10.5L17 7" stroke="#D7E8F4" strokeWidth="1.3" />
          <line x1="10" y1="10.5" x2="10" y2="16.2" stroke="#1C2C38" strokeWidth="1.3" />
        </svg>
      );
    case 'stone':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M3.5 14.5L5.2 6.8L10.5 4L16.2 7.5L16.8 14.8L10 16.5L3.5 14.5Z" fill="#A6A49D" stroke="#2D2F30" strokeWidth="1.4" />
          <path d="M5.5 7.2L10.5 10L16 7.8" stroke="#D9D7CE" strokeWidth="1.1" opacity="0.7" />
          <line x1="10.5" y1="10" x2="10" y2="16" stroke="#4D4E4A" strokeWidth="1.1" />
        </svg>
      );
    case 'raw_food':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M10 16.5C13.8 16.5 16 13.5 16 9.5C16 6.2 13.4 4.2 10 4.2C6.6 4.2 4 6.2 4 9.5C4 13.5 6.2 16.5 10 16.5Z" fill="#71BD88" stroke="#1D442B" strokeWidth="1.3" />
          <path d="M10 4.5C10.5 2.6 12.2 1.8 14 2.2C13.4 3.8 11.8 4.8 10 4.5Z" fill="#A7E0B5" stroke="#1D442B" strokeWidth="1" />
          <path d="M7.5 8.5C8.5 10.5 11.5 10.5 12.5 8.5" stroke="#DCFCE7" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'meal':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M3 10.5H17C16.5 14.4 13.6 16.8 10 16.8C6.4 16.8 3.5 14.4 3 10.5Z" fill="#E8AD55" stroke="#4B2F0E" strokeWidth="1.4" />
          <ellipse cx="10" cy="10.5" rx="6.6" ry="2.1" fill="#F8D49A" stroke="#4B2F0E" strokeWidth="1.1" />
          <path d="M7.5 6.8C7.5 5.4 8.5 5.2 8.5 4M12 6.8C12 5.4 13 5.2 13 4" stroke="#F1EDE2" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'medicine':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <rect x="2.5" y="4.5" width="15" height="12" rx="2.4" fill="#F1EDE2" stroke="#5A1C19" strokeWidth="1.4" />
          <path d="M7.5 4.5V3.4C7.5 2.7 8 2.2 8.7 2.2H11.3C12 2.2 12.5 2.7 12.5 3.4V4.5" stroke="#5A1C19" strokeWidth="1.3" />
          <path d="M10 7.4V13.6M6.9 10.5H13.1" stroke="#E56358" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
    case 'silver':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="7" fill="#CBD5E1" stroke="#334155" strokeWidth="1.4" />
          <circle cx="10" cy="10" r="4.5" fill="#F1F5F9" stroke="#64748B" strokeWidth="1" />
          <path d="M10 7V13M8.2 8.8H11.8" stroke="#334155" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'component':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="5.4" fill="#F59E0B" stroke="#451A03" strokeWidth="1.4" />
          <circle cx="10" cy="10" r="2.2" fill="#1E293B" stroke="#FDE68A" strokeWidth="1.1" />
          <path d="M10 2.6V4.6M10 15.4V17.4M2.6 10H4.6M15.4 10H17.4M4.8 4.8L6.2 6.2M13.8 13.8L15.2 15.2M15.2 4.8L13.8 6.2M6.2 13.8L4.8 15.2" stroke="#FCD34D" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'chemfuel':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M7.2 4.4V3.1C7.2 2.6 7.6 2.2 8.1 2.2H11.9C12.4 2.2 12.8 2.6 12.8 3.1V4.4" stroke="#451A03" strokeWidth="1.3" strokeLinecap="round" />
          <rect x="4.5" y="4.5" width="11" height="12.8" rx="2.1" fill="#F59E0B" stroke="#451A03" strokeWidth="1.4" />
          <rect x="6.5" y="6.6" width="7" height="2" rx="0.8" fill="#FDE68A" opacity="0.85" />
          <path d="M10 9.6C11.4 11 12.2 12 12.2 13.1C12.2 14.3 11.2 15.2 10 15.2C8.8 15.2 7.8 14.3 7.8 13.1C7.8 12 8.6 11 10 9.6Z" fill="#FEF3C7" stroke="#78350F" strokeWidth="0.9" />
        </svg>
      );
    case 'power':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none" aria-hidden="true">
          <path d="M11.2 2.2L4.5 11H9.8L8.8 17.8L15.5 9H10.2L11.2 2.2Z" fill="#E8AD55" stroke="#422006" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      );
  }
};

export const ResourceCostPills: React.FC<{
  cost: Partial<Record<ExtendedResourceType, number>>;
  available?: Resources | Partial<Record<ExtendedResourceType, number>>;
  compact?: boolean;
}> = ({ cost, available, compact = false }) => {
  const entries = Object.entries(cost).filter(([, v]) => (v ?? 0) > 0) as Array<[ExtendedResourceType, number]>;
  if (entries.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {entries.map(([type, amount]) => {
        const meta = RESOURCE_META[type];
        const have = available ? available[type] ?? 0 : Infinity;
        const missing = have < amount;
        return (
          <span
            key={type}
            title={`${meta.label}: need ${amount}${available ? ` (have ${have})` : ''}`}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 rf-nums font-semibold ${
              compact ? 'text-[11px]' : 'text-xs'
            } ${
              missing
                ? 'bg-[#B9382F]/25 text-[#F08076] border border-[#E56358]/50'
                : 'bg-[#26363B] text-[#F1EDE2] border border-[#3E5056]/60'
            }`}
          >
            <ResourceIcon type={type} className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            <span>{amount}</span>
            {!compact && <span className="text-[11px] opacity-80">{meta.shortLabel}</span>}
          </span>
        );
      })}
    </span>
  );
};
