import { Scissors, Grid2x2, Wheat, Anvil, Leaf, Droplets } from 'lucide-react';
import React from 'react';
import { StructureType } from '../game/types';

interface BuildIconProps {
  type: StructureType;
  className?: string;
}

export const BuildIcon: React.FC<BuildIconProps> = ({ type, className = 'w-4 h-4 shrink-0' }) => {
  switch (type) {
    case 'sewing_table': return <Scissors className={className} color="#79bdb0"/>;
    case 'loom': return <Grid2x2 className={className} color="#d09974"/>;
    case 'mill': return <Wheat className={className} color="#edbd72"/>;
    case 'forge': return <Anvil className={className} color="#e98752"/>;
    case 'herb_bench': return <Leaf className={className} color="#92c37c"/>;
    case 'irrigator': return <Droplets className={className} color="#73c8e7"/>;

    case 'wood_wall':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2" y="3" width="16" height="14" rx="2" fill="#8f582c" stroke="#3b210d" strokeWidth="1.4" />
          <line x1="2.5" y1="7.5" x2="17.5" y2="7.5" stroke="#4a2a11" strokeWidth="1.2" />
          <line x1="2.5" y1="12.5" x2="17.5" y2="12.5" stroke="#4a2a11" strokeWidth="1.2" />
          <line x1="8" y1="3.5" x2="8" y2="7.5" stroke="#5c3618" strokeWidth="1.1" />
          <line x1="13" y1="7.5" x2="13" y2="12.5" stroke="#5c3618" strokeWidth="1.1" />
          <line x1="6" y1="12.5" x2="6" y2="16.5" stroke="#5c3618" strokeWidth="1.1" />
          <rect x="3" y="4" width="14" height="2" rx="0.8" fill="#be7e46" opacity="0.65" />
        </svg>
      );
    case 'stone_wall':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2" y="3" width="16" height="14" rx="2" fill="#7c8798" stroke="#2c3544" strokeWidth="1.4" />
          <line x1="2.5" y1="8" x2="17.5" y2="8" stroke="#334155" strokeWidth="1.2" />
          <line x1="2.5" y1="12.8" x2="17.5" y2="12.8" stroke="#334155" strokeWidth="1.2" />
          <line x1="10" y1="3.5" x2="10" y2="8" stroke="#334155" strokeWidth="1.2" />
          <line x1="6" y1="8" x2="6" y2="12.8" stroke="#334155" strokeWidth="1.2" />
          <line x1="14" y1="8" x2="14" y2="12.8" stroke="#334155" strokeWidth="1.2" />
          <line x1="10" y1="12.8" x2="10" y2="16.5" stroke="#334155" strokeWidth="1.2" />
          <rect x="3" y="4" width="14" height="1.8" rx="0.6" fill="#cbd5e1" opacity="0.45" />
        </svg>
      );
    case 'door':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="4" y="2.5" width="12" height="15" rx="1.5" fill="#a86d38" stroke="#3e220d" strokeWidth="1.5" />
          <rect x="6.5" y="4.8" width="7" height="4.2" rx="0.8" fill="#804e23" />
          <rect x="6.5" y="10.8" width="7" height="4.5" rx="0.8" fill="#804e23" />
          <circle cx="13.5" cy="10.2" r="1.2" fill="#facc15" stroke="#422006" strokeWidth="0.6" />
        </svg>
      );
    case 'bed':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="2.5" width="14" height="15" rx="2.2" fill="#7c4a21" stroke="#3a200b" strokeWidth="1.3" />
          <rect x="5" y="4.2" width="10" height="3.8" rx="1.2" fill="#f8fafc" />
          <rect x="5" y="8.8" width="10" height="7" rx="1" fill="#3b82f6" />
          <line x1="5" y1="10.6" x2="15" y2="10.6" stroke="#93c5fd" strokeWidth="1.1" />
        </svg>
      );
    case 'med_bed':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="2.5" width="14" height="15" rx="2.2" fill="#475569" stroke="#1e293b" strokeWidth="1.3" />
          <rect x="5" y="4.2" width="10" height="3.5" rx="1.2" fill="#ffffff" />
          <rect x="5" y="8.5" width="10" height="7.3" rx="1" fill="#e2e8f0" />
          <path d="M10 10V14.4M7.8 12.2H12.2" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'table':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="7" y="2" width="6" height="2.4" rx="1" fill="#78350f" />
          <rect x="7" y="15.6" width="6" height="2.4" rx="1" fill="#78350f" />
          <rect x="2.5" y="5.2" width="15" height="9.6" rx="2" fill="#b47133" stroke="#451a03" strokeWidth="1.4" />
          <line x1="4" y1="8.5" x2="16" y2="8.5" stroke="#7c471b" strokeWidth="0.9" />
          <line x1="4" y1="11.5" x2="16" y2="11.5" stroke="#7c471b" strokeWidth="0.9" />
        </svg>
      );
    case 'shelf':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="3" width="15" height="14" rx="2" fill="#6b3e1b" stroke="#2c1708" strokeWidth="1.3" />
          <rect x="4" y="9.2" width="12" height="1.6" fill="#a86832" />
          <rect x="4.5" y="4.8" width="4.8" height="3.8" rx="0.8" fill="#cbd5e1" />
          <rect x="10.5" y="4.8" width="5" height="3.8" rx="0.8" fill="#f59e0b" />
          <rect x="5.5" y="11.5" width="9" height="3.8" rx="0.8" fill="#38bdf8" />
        </svg>
      );
    case 'campfire':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <line x1="4" y1="15.5" x2="16" y2="11.5" stroke="#78350f" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="4" y1="11.5" x2="16" y2="15.5" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M10 3C12.5 6.2 14 8.5 14 11.2A4 4 0 1 1 6 11.2C6 8.5 7.5 6.2 10 3Z" fill="#f97316" />
          <path d="M10 6.5C11.4 8.5 12.2 9.8 12.2 11.3A2.2 2.2 0 1 1 7.8 11.3C7.8 9.8 8.6 8.5 10 6.5Z" fill="#fde047" />
        </svg>
      );
    case 'stove':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="#475569" stroke="#1e293b" strokeWidth="1.4" />
          <circle cx="7" cy="8.5" r="2.3" fill="#1e293b" stroke="#f97316" strokeWidth="1" />
          <circle cx="13" cy="8.5" r="2.3" fill="#1e293b" stroke="#94a3b8" strokeWidth="1" />
          <rect x="5" y="12.8" width="10" height="2" rx="0.8" fill="#cbd5e1" />
        </svg>
      );
    case 'sandbag':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="10" width="7" height="5.5" rx="2.4" fill="#c9b084" stroke="#5c4a2d" strokeWidth="1.2" />
          <rect x="10.5" y="10" width="7" height="5.5" rx="2.4" fill="#c9b084" stroke="#5c4a2d" strokeWidth="1.2" />
          <rect x="6" y="5.2" width="8" height="5.5" rx="2.4" fill="#dec89d" stroke="#5c4a2d" strokeWidth="1.2" />
        </svg>
      );
    case 'spike_trap':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="3" width="14" height="14" rx="2" fill="#334155" stroke="#ef4444" strokeWidth="1.2" />
          <path d="M6.5 6L8 10H5L6.5 6ZM13.5 6L15 10H12L13.5 6ZM10 10L11.8 14.5H8.2L10 10Z" fill="#e2e8f0" />
        </svg>
      );
    case 'turret':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <circle cx="10" cy="11" r="6" fill="#475569" stroke="#0f172a" strokeWidth="1.4" />
          <rect x="8.5" y="2.5" width="3" height="8" rx="1" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1" />
          <circle cx="10" cy="11" r="2.2" fill="#38bdf8" />
        </svg>
      );
    case 'mortar':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="4" width="14" height="12" rx="3" fill="#3f6212" stroke="#1a2e05" strokeWidth="1.3" />
          <path d="M7 13L13.5 5.5" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
          <circle cx="13.5" cy="5.5" r="1.8" fill="#f97316" />
        </svg>
      );
    case 'solar_panel':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="3.5" width="15" height="13" rx="1.8" fill="#0369a1" stroke="#0f172a" strokeWidth="1.3" />
          <line x1="10" y1="4" x2="10" y2="16" stroke="#38bdf8" strokeWidth="1.1" />
          <line x1="3" y1="10" x2="17" y2="10" stroke="#38bdf8" strokeWidth="1.1" />
        </svg>
      );
    case 'battery':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="4" y="3" width="12" height="14" rx="2" fill="#1e293b" stroke="#64748b" strokeWidth="1.3" />
          <rect x="6.5" y="5.5" width="7" height="2" rx="0.5" fill="#10b981" />
          <rect x="6.5" y="9" width="7" height="2" rx="0.5" fill="#10b981" />
          <rect x="6.5" y="12.5" width="7" height="2" rx="0.5" fill="#10b981" />
        </svg>
      );
    case 'research_bench':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="5" width="15" height="11" rx="2" fill="#4c1d95" stroke="#1e1b4b" strokeWidth="1.3" />
          <rect x="4.5" y="7" width="6" height="5" rx="0.8" fill="#c084fc" />
          <circle cx="13.8" cy="10.5" r="2.2" fill="#38bdf8" />
        </svg>
      );
    case 'torch':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="8.8" y="9" width="2.4" height="8" rx="1" fill="#854d0e" />
          <path d="M10 2.5C12 5 13 6.8 13 8.2A3 3 0 1 1 7 8.2C7 6.8 8 5 10 2.5Z" fill="#f59e0b" />
          <circle cx="10" cy="8.2" r="1.4" fill="#fef08a" />
        </svg>
      );
    case 'horseshoe_pin':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="9" y="4" width="2" height="12" rx="1" fill="#78350f" />
          <path d="M6.5 13.5A3.8 3.8 0 1 0 13.5 13.5" stroke="#facc15" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'tavern_bar':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2" y="12" width="16" height="5" rx="1.4" fill="#7c3f14" stroke="#3b1d07" strokeWidth="1.2" />
          <line x1="3.5" y1="13.5" x2="16.5" y2="13.5" stroke="#d97706" strokeWidth="1" />
          <rect x="6" y="5.5" width="6.5" height="6.8" rx="1.2" fill="#f59e0b" stroke="#451a03" strokeWidth="1.2" />
          <path d="M12.5 7H14.2A1.4 1.4 0 0 1 15.6 8.4V9.4A1.4 1.4 0 0 1 14.2 10.8H12.5" stroke="#f59e0b" strokeWidth="1.3" />
          <path d="M5.6 5.6C6 4.2 7.5 3.8 8.6 4.3C9.6 3.5 11.4 3.8 12.2 5.2" fill="#fef3c7" stroke="#fde68a" strokeWidth="1.1" strokeLinecap="round" />
          <circle cx="15.8" cy="4.8" r="1.5" fill="#fde047" />
        </svg>
      );
    case 'hearth_cafe':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="13" width="15" height="4.2" rx="1.3" fill="#9a3412" stroke="#431407" strokeWidth="1.2" />
          <path d="M6 8.5H13.5V11.2A2.8 2.8 0 0 1 10.7 14H8.8A2.8 2.8 0 0 1 6 11.2V8.5Z" fill="#fef3c7" stroke="#78350f" strokeWidth="1.2" />
          <path d="M13.5 9.4H14.8A1.2 1.2 0 0 1 16 10.6A1.2 1.2 0 0 1 14.8 11.8H13.5" stroke="#78350f" strokeWidth="1.2" />
          <path d="M8 6.8C7.6 5.7 8.4 4.8 8 3.8M11 6.8C10.6 5.7 11.4 4.8 11 3.8" stroke="#fbbf24" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'game_hall':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="4.5" width="15" height="11" rx="2" fill="#6b21a8" stroke="#2e1065" strokeWidth="1.3" />
          <rect x="4.5" y="6.5" width="3" height="3" fill="#fef3c7" />
          <rect x="7.5" y="9.5" width="3" height="3" fill="#fef3c7" />
          <rect x="7.5" y="6.5" width="3" height="3" fill="#3b0764" />
          <rect x="4.5" y="9.5" width="3" height="3" fill="#3b0764" />
          <path d="M13.8 12.2V7.2L16.2 6.6V11.2" stroke="#fde047" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="13" cy="12.5" r="1.2" fill="#fde047" />
        </svg>
      );
    case 'wood_floor':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="2.5" width="15" height="15" rx="1.8" fill="#a87243" stroke="#4a2b13" strokeWidth="1.3" />
          <line x1="3" y1="7.5" x2="17" y2="7.5" stroke="#5c3618" strokeWidth="1" />
          <line x1="3" y1="12.5" x2="17" y2="12.5" stroke="#5c3618" strokeWidth="1" />
          <line x1="9" y1="3" x2="9" y2="7.5" stroke="#6c401d" strokeWidth="1" />
          <line x1="13" y1="7.5" x2="13" y2="12.5" stroke="#6c401d" strokeWidth="1" />
          <line x1="7" y1="12.5" x2="7" y2="17" stroke="#6c401d" strokeWidth="1" />
        </svg>
      );
    case 'stone_floor':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="2.5" width="15" height="15" rx="1.8" fill="#8b95a5" stroke="#334155" strokeWidth="1.3" />
          <line x1="10" y1="3" x2="10" y2="17" stroke="#475569" strokeWidth="1" />
          <line x1="3" y1="10" x2="17" y2="10" stroke="#475569" strokeWidth="1" />
        </svg>
      );
    case 'ship_reactor':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="3" width="14" height="14" rx="3" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.5" />
          <circle cx="10" cy="10" r="4" fill="#06b6d4" />
          <circle cx="10" cy="10" r="1.8" fill="#ecfeff" />
        </svg>
      );
    case 'prison_bed':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="2.5" width="14" height="15" rx="2.2" fill="#475569" stroke="#1e293b" strokeWidth="1.3" />
          <rect x="5" y="4.2" width="10" height="3.5" rx="1" fill="#e2e8f0" />
          <rect x="5" y="8.5" width="10" height="7.2" rx="1" fill="#d97706" />
          <line x1="7.5" y1="3" x2="7.5" y2="17" stroke="#0f172a" strokeWidth="1.2" opacity="0.65" />
          <line x1="12.5" y1="3" x2="12.5" y2="17" stroke="#0f172a" strokeWidth="1.2" opacity="0.65" />
        </svg>
      );
    case 'lamp':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <line x1="10" y1="9" x2="10" y2="16.5" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
          <line x1="6.5" y1="16.5" x2="13.5" y2="16.5" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
          <circle cx="10" cy="6.8" r="4" fill="#fde047" stroke="#ca8a04" strokeWidth="1.2" />
          <circle cx="10" cy="6.8" r="1.8" fill="#fefce8" />
        </svg>
      );
    case 'heater':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="4" width="14" height="12" rx="2" fill="#334155" stroke="#0f172a" strokeWidth="1.3" />
          <line x1="5.5" y1="7.2" x2="14.5" y2="7.2" stroke="#fb7185" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="5.5" y1="10.2" x2="14.5" y2="10.2" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="5.5" y1="13.2" x2="14.5" y2="13.2" stroke="#fb7185" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'cooler':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.8" y="3.5" width="14.4" height="13" rx="2" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="1.3" />
          <path d="M10 6V14M6 10H14M7.2 7.2L12.8 12.8M12.8 7.2L7.2 12.8" stroke="#bae6fd" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'grave':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <path d="M5.5 16V8.5A4.5 4.5 0 0 1 14.5 8.5V16H5.5Z" fill="#94a3b8" stroke="#334155" strokeWidth="1.3" />
          <line x1="8" y1="9" x2="12" y2="9" stroke="#334155" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="10" y1="7" x2="10" y2="12" stroke="#334155" strokeWidth="1.2" strokeLinecap="round" />
          <rect x="3.5" y="15.5" width="13" height="2.2" rx="0.8" fill="#475569" />
        </svg>
      );
    case 'xeno_lab':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="13.5" width="15" height="3.8" rx="1.4" fill="#1e293b" stroke="#0891b2" strokeWidth="1.2" />
          <rect x="4.5" y="3" width="11" height="10.5" rx="2.4" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.3" />
          <path d="M10 4.8L13 8.3L10 11.8L7 8.3L10 4.8Z" fill="#22d3ee" stroke="#a5f3fc" strokeWidth="0.9" />
          <circle cx="10" cy="8.3" r="1.2" fill="#ecfeff" />
          <line x1="5.5" y1="15.4" x2="9.2" y2="15.4" stroke="#38bdf8" strokeWidth="1.1" strokeLinecap="round" />
          <circle cx="14.2" cy="15.4" r="1" fill="#2dd4bf" />
        </svg>
      );
    case 'xeno_forge':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <path d="M3 12.2H17L15.4 16.5H4.6L3 12.2Z" fill="#3b0764" stroke="#a855f7" strokeWidth="1.3" strokeLinejoin="round" />
          <rect x="5" y="7.8" width="10" height="4.4" rx="1.2" fill="#1e1b4b" stroke="#c084fc" strokeWidth="1.2" />
          <path d="M10 3L12.6 7.5H7.4L10 3Z" fill="#e879f9" />
          <path d="M4.2 5.2L6.8 7.5M15.8 5.2L13.2 7.5" stroke="#22d3ee" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="10" cy="10" r="1.5" fill="#22d3ee" />
        </svg>
      );
    case 'android_cradle':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="4" y="2.4" width="12" height="15.2" rx="4.2" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="1.3" />
          <ellipse cx="10" cy="6.2" rx="4.2" ry="1.2" stroke="#7dd3fc" strokeWidth="1" />
          <ellipse cx="10" cy="13.8" rx="4.2" ry="1.2" stroke="#7dd3fc" strokeWidth="1" />
          <circle cx="10" cy="6.8" r="2" fill="#e0f2fe" />
          <path d="M7.2 13.4C7.2 11.1 8.4 9.8 10 9.8C11.6 9.8 12.8 11.1 12.8 13.4" stroke="#bae6fd" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="8.7" y1="6.8" x2="11.3" y2="6.8" stroke="#0284c7" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );
    case 'synth_kitchen':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.5" y="12.5" width="15" height="4.8" rx="1.4" fill="#134e4a" stroke="#14b8a6" strokeWidth="1.2" />
          <path d="M5.2 4.2H8.4V7.2L9.6 11.4H4L5.2 7.2V4.2Z" fill="#0f766e" stroke="#5eead4" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M11.6 4.2H14.8V7.2L16 11.4H10.4L11.6 7.2V4.2Z" fill="#0f766e" stroke="#2dd4bf" strokeWidth="1.1" strokeLinejoin="round" />
          <circle cx="6.8" cy="9.4" r="1.1" fill="#ccfbf1" />
          <circle cx="13.2" cy="9.4" r="1.1" fill="#fde047" />
          <line x1="5" y1="14.9" x2="15" y2="14.9" stroke="#5eead4" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case 'zero_point_gen':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.6" y="2.6" width="14.8" height="14.8" rx="3.2" fill="#0f172a" stroke="#06b6d4" strokeWidth="1.3" />
          <ellipse cx="10" cy="10" rx="6.2" ry="2.7" transform="rotate(-32 10 10)" stroke="#38bdf8" strokeWidth="1.1" />
          <ellipse cx="10" cy="10" rx="6.2" ry="2.7" transform="rotate(32 10 10)" stroke="#22d3ee" strokeWidth="1.1" />
          <circle cx="10" cy="10" r="3" fill="#06b6d4" stroke="#a5f3fc" strokeWidth="0.9" />
          <circle cx="10" cy="10" r="1.5" fill="#fde047" />
        </svg>
      );
    case 'bio_alloy_wall':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="2.2" y="2.6" width="15.6" height="14.8" rx="2.2" fill="#0f766e" stroke="#134e4a" strokeWidth="1.4" />
          <path d="M6.8 5.2L10 3.6L13.2 5.2V8.8L10 10.4L6.8 8.8V5.2Z" stroke="#5eead4" strokeWidth="1.1" />
          <path d="M3.6 10.4L6.8 8.8L10 10.4V14L6.8 15.6L3.6 14V10.4Z" stroke="#2dd4bf" strokeWidth="1" />
          <path d="M10 10.4L13.2 8.8L16.4 10.4V14L13.2 15.6L10 14V10.4Z" stroke="#2dd4bf" strokeWidth="1" />
          <circle cx="10" cy="7" r="1.2" fill="#ccfbf1" />
        </svg>
      );
    case 'dream_dome':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <path d="M3 13.5A7 7 0 0 1 17 13.5Z" fill="#4c1d95" stroke="#c084fc" strokeWidth="1.3" />
          <path d="M5.5 11.4C7.2 9.4 9.2 10.6 11 8.8C12.4 7.4 13.8 8.6 14.8 10.8" stroke="#f5d0fe" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="8" cy="8.2" r="1" fill="#fde047" />
          <circle cx="12.6" cy="7.2" r="0.9" fill="#38bdf8" />
          <rect x="2.4" y="13.5" width="15.2" height="3.2" rx="1.4" fill="#334155" stroke="#a855f7" strokeWidth="1.1" />
        </svg>
      );
    case 'grav_pad':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <polygon points="6.2,2.8 13.8,2.8 17.2,6.2 17.2,13.8 13.8,17.2 6.2,17.2 2.8,13.8 2.8,6.2" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="1.3" />
          <circle cx="10" cy="10" r="4.2" stroke="#22d3ee" strokeWidth="1.1" strokeDasharray="2.2 1.6" />
          <path d="M7.5 11.5L10 8.8L12.5 11.5" stroke="#bae6fd" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.2 8.2L10 6.3L11.8 8.2" stroke="#7dd3fc" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'phase_gate':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="3.2" width="3.2" height="13.6" rx="1" fill="#312e81" stroke="#818cf8" strokeWidth="1.2" />
          <rect x="13.8" y="3.2" width="3.2" height="13.6" rx="1" fill="#312e81" stroke="#818cf8" strokeWidth="1.2" />
          <path d="M4.6 3.5H15.4" stroke="#a5b4fc" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="10" cy="10.2" rx="3.2" ry="4.6" fill="#0ea5e9" fillOpacity="0.35" stroke="#38bdf8" strokeWidth="1.2" />
          <ellipse cx="10" cy="10.2" rx="1.5" ry="2.5" stroke="#e879f9" strokeWidth="1.1" />
          <rect x="2.5" y="15.8" width="15" height="2" rx="0.9" fill="#475569" />
        </svg>
      );
    case 'school_desk':
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3.5" y="2.4" width="13" height="6.2" rx="1.2" fill="#1e293b" stroke="#f59e0b" strokeWidth="1.2" />
          <line x1="5.5" y1="4.8" x2="11" y2="4.8" stroke="#fef3c7" strokeWidth="1.1" strokeLinecap="round" />
          <line x1="5.5" y1="6.8" x2="9.2" y2="6.8" stroke="#93c5fd" strokeWidth="1.1" strokeLinecap="round" />
          <rect x="2.5" y="9.8" width="15" height="4.2" rx="1.3" fill="#b47133" stroke="#451a03" strokeWidth="1.2" />
          <rect x="4.5" y="14" width="2" height="3.6" rx="0.7" fill="#78350f" />
          <rect x="13.5" y="14" width="2" height="3.6" rx="0.7" fill="#78350f" />
          <rect x="11.6" y="10.6" width="2.4" height="2.4" rx="0.5" fill="#38bdf8" />
          <rect x="8.4" y="10.6" width="2.4" height="2.4" rx="0.5" fill="#f43f5e" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 20 20" className={className} fill="none">
          <rect x="3" y="3" width="14" height="14" rx="2" fill="#94a3b8" />
        </svg>
      );
  }
};
