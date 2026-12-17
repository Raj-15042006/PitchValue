import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  FileSpreadsheet,
  GitCompareArrows,
  Search,
  User,
  X,
} from 'lucide-react';
import { MLModelOutput, PlayerRecord } from '../types/player';
import { formatGBPCompact } from '../ml/edaStats';
import { CountryFlag } from './VisualBadges';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  players: PlayerRecord[];
  mlOutput: MLModelOutput;
  onSelectPlayer: (id: string) => void;
  onNavigate: (view: 'search' | 'dossier' | 'compare' | 'eda') => void;
  onOpenShortlist: () => void;
  onExportExcel: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  players,
  mlOutput,
  onSelectPlayer,
  onNavigate,
  onOpenShortlist,
  onExportExcel,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const playerMatches = useMemo(() => {
    const norm = (s: string) => s.replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = norm(query.trim());
    if (!q) {
      return [...players].sort((a, b) => b.marketValue - a.marketValue).slice(0, 6);
    }
    return players
      .filter(
        (p) =>
          norm(p.fullName).includes(q) ||
          norm(p.club).includes(q) ||
          p.pos.toLowerCase().includes(q) ||
          norm(p.league).includes(q)
      )
      .slice(0, 7);
  }, [players, query]);

  if (!isOpen) return null;

  const actions = [
    {
      label: 'Player Search Directory',
      hint: 'England, Spain, France & Germany',
      icon: Search,
      run: () => onNavigate('search'),
    },
    {
      label: 'Head-to-Head Player Compare',
      hint: 'Compare up to 3 players',
      icon: GitCompareArrows,
      run: () => onNavigate('compare'),
    },
    {
      label: 'Market Analytics',
      hint: 'Trends & correlations',
      icon: BarChart3,
      run: () => onNavigate('eda'),
    },
    {
      label: 'Open Recruitment Shortlist',
      hint: 'Saved targets & budget',
      icon: Bookmark,
      run: () => onOpenShortlist(),
    },
    {
      label: 'Download All-Leagues Excel',
      hint: '.xlsx workbook',
      icon: FileSpreadsheet,
      run: () => onExportExcel(),
    },
  ];

  const filteredActions = query.trim()
    ? actions.filter(
        (a) =>
          a.label.toLowerCase().includes(query.trim().toLowerCase()) ||
          a.hint.toLowerCase().includes(query.trim().toLowerCase())
      )
    : actions;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-[#111317]/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_24px_64px_rgba(17,19,23,0.24)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-[#e4e7ec] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#6b7280] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any player, club, or workspace tool..."
            className="flex-1 text-sm text-[#111317] placeholder:text-[#9ca3af] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="p-1 rounded-[8px] text-[#6b7280] hover:text-[#111317] hover:bg-[#f2f3f5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[#eef0f3]">
          <div className="p-2">
            <p className="px-3 py-1.5 text-[11px] font-semibold text-[#6b7280]">
              {query.trim() ? 'Matching Players' : 'Top Market Valuations'}
            </p>
            {playerMatches.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[#9ca3af]">No players match "{query}"</p>
            ) : (
              playerMatches.map((p) => {
                const v = mlOutput.valuationsById[p.id];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectPlayer(p.id);
                      onClose();
                    }}
                    className="w-full px-3 py-2 rounded-[11px] hover:bg-[#f6f7f9] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <User className="w-3.5 h-3.5 text-[#6b7280] shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#111317] truncate">{p.fullName}</span>
                          <CountryFlag code={p.nationalityCode} className="w-3.5 h-2.5" />
                        </div>
                        <p className="text-[11px] text-[#6b7280] truncate">
                          {p.club} · {p.pos} · {p.league}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums text-xs shrink-0">
                      <span className="font-semibold text-[#111317]">{formatGBPCompact(p.marketValue)}</span>
                      <span className="text-[#4d7c0f] font-semibold text-[11px]">
                        Fair {v ? formatGBPCompact(v.ensemblePredicted) : '—'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#9ca3af]" />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {filteredActions.length > 0 && (
            <div className="p-2">
              <p className="px-3 py-1.5 text-[11px] font-semibold text-[#6b7280]">Workspace Actions</p>
              {filteredActions.map((act) => {
                const Icon = act.icon;
                return (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => {
                      act.run();
                      onClose();
                    }}
                    className="w-full px-3 py-2 rounded-[11px] hover:bg-[#f6f7f9] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-xs font-medium text-[#111317]">
                      <Icon className="w-3.5 h-3.5 text-[#4d7c0f]" />
                      {act.label}
                    </span>
                    <span className="text-[11px] text-[#6b7280]">{act.hint}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#f6f7f9] border-t border-[#e4e7ec] flex items-center justify-between text-[11px] text-[#6b7280]">
          <span>Click any result to jump immediately</span>
          <span className="font-mono">ESC to close</span>
        </div>
      </div>
    </div>
  );
};
