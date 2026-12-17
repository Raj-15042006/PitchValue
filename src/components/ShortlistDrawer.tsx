import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  FileSpreadsheet,
  GitCompareArrows,
  Trash2,
  X,
} from 'lucide-react';
import { MLModelOutput, PlayerRecord } from '../types/player';
import { formatContractShort, formatGBPCompact, formatWageCompact } from '../ml/edaStats';
import { exportEnglishPyramidExcel } from '../utils/excelExport';
import { PlayerBadge } from './VisualBadges';

export type ShortlistPriority = 'Primary Target' | 'Monitor' | 'Backup';

export interface ShortlistEntry {
  playerId: string;
  priority: ShortlistPriority;
  note: string;
  addedAt: number;
}

interface ShortlistDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entries: ShortlistEntry[];
  players: PlayerRecord[];
  mlOutput: MLModelOutput;
  onRemove: (playerId: string) => void;
  onUpdateEntry: (playerId: string, patch: Partial<ShortlistEntry>) => void;
  onClearAll: () => void;
  onOpenPlayer: (playerId: string) => void;
  onComparePlayers: (playerIds: string[]) => void;
}

export const ShortlistDrawer: React.FC<ShortlistDrawerProps> = ({
  isOpen,
  onClose,
  entries,
  players,
  mlOutput,
  onRemove,
  onUpdateEntry,
  onClearAll,
  onOpenPlayer,
  onComparePlayers,
}) => {
  const [transferBudgetM, setTransferBudgetM] = useState<number>(120);
  const [wageCapK, setWageCapK] = useState<number>(600);

  const resolved = useMemo(() => {
    return entries
      .map((entry) => {
        const player = players.find((p) => p.id === entry.playerId);
        if (!player) return null;
        return {
          entry,
          player,
          val: mlOutput.valuationsById[player.id],
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [entries, mlOutput.valuationsById, players]);

  const totals = useMemo(() => {
    const asking = resolved.reduce((acc, r) => acc + r.player.askingPrice, 0);
    const market = resolved.reduce((acc, r) => acc + r.player.marketValue, 0);
    const mlFair = resolved.reduce(
      (acc, r) => acc + (r.val?.ensemblePredicted ?? r.player.marketValue),
      0
    );
    const weeklyWageK = resolved.reduce((acc, r) => acc + r.player.wageWeekly / 1000, 0);
    return {
      asking,
      market,
      mlFair,
      equityGain: mlFair - asking,
      weeklyWageK,
    };
  }, [resolved]);

  if (!isOpen) return null;

  const budgetPct = Math.min(100, Math.round((totals.asking / Math.max(transferBudgetM, 1)) * 100));
  const wagePct = Math.min(100, Math.round((totals.weeklyWageK / Math.max(wageCapK, 1)) * 100));
  const overTransferBudget = totals.asking > transferBudgetM;
  const overWageCap = totals.weeklyWageK > wageCapK;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#111317]/40 backdrop-blur-[2px]">
      <div className="w-full max-w-lg bg-white h-full border-l border-[#e4e7ec] shadow-[0_24px_60px_rgba(17,19,23,0.22)] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#e4e7ec] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-bold text-[#111317]">
              Recruitment Shortlist &amp; Budget Planner
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              {resolved.length} saved {resolved.length === 1 ? 'target' : 'targets'} · Persisted locally
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortlist"
            className="p-2 rounded-[10px] text-[#6b7280] hover:text-[#111317] hover:bg-[#f2f3f5] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Synetica Obsidian Budget Planner Module */}
        <div className="p-5 bg-[#f6f7f9] border-b border-[#e4e7ec]">
          <div className="rounded-[16px] bg-[#111317] border border-[#232730] text-white p-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[#9ca3af] font-medium block">Transfer Budget (£M)</span>
                <input
                  type="number"
                  min={5}
                  step={5}
                  value={transferBudgetM}
                  onChange={(e) => setTransferBudgetM(Math.max(1, Number(e.target.value) || 0))}
                  className="w-full rounded-[10px] bg-[#1a1d24] border border-[#2d323e] px-2.5 py-1.5 font-mono tabular-nums font-semibold text-white focus:outline-none focus:border-[#c4f85a]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#9ca3af] font-medium block">Weekly Wage Cap (£K)</span>
                <input
                  type="number"
                  min={25}
                  step={25}
                  value={wageCapK}
                  onChange={(e) => setWageCapK(Math.max(1, Number(e.target.value) || 0))}
                  className="w-full rounded-[10px] bg-[#1a1d24] border border-[#2d323e] px-2.5 py-1.5 font-mono tabular-nums font-semibold text-white focus:outline-none focus:border-[#c4f85a]"
                />
              </label>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex justify-between font-mono tabular-nums mb-1">
                  <span className="font-sans text-[#9ca3af]">Asking Price Commitment</span>
                  <span className={overTransferBudget ? 'font-bold text-[#fb7185]' : 'font-semibold text-white'}>
                    £{totals.asking.toFixed(1)}M / £{transferBudgetM}M
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#232730] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${overTransferBudget ? 'bg-[#fb7185]' : 'bg-[#c4f85a]'}`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between font-mono tabular-nums mb-1">
                  <span className="font-sans text-[#9ca3af]">Weekly Payroll Load</span>
                  <span className={overWageCap ? 'font-bold text-[#fb7185]' : 'font-semibold text-white'}>
                    £{Math.round(totals.weeklyWageK)}K / £{wageCapK}K p/w
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#232730] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${overWageCap ? 'bg-[#fb7185]' : 'bg-[#60a5fa]'}`}
                    style={{ width: `${wagePct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#232730] flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="font-sans text-[#9ca3af]">Portfolio Fair Value Edge</span>
              <span className={`font-bold ${totals.equityGain >= 0 ? 'text-[#c4f85a]' : 'text-[#fb7185]'}`}>
                {totals.equityGain >= 0 ? '+' : ''}£{totals.equityGain.toFixed(1)}M vs. Asking
              </span>
            </div>
          </div>
        </div>

        {/* Shortlisted Players List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#eef0f3]">
          {resolved.length === 0 ? (
            <div className="py-16 px-8 text-center">
              <div className="w-10 h-10 rounded-[12px] bg-[#f2f3f5] text-[#6b7280] flex items-center justify-center mx-auto mb-3">
                <Bookmark className="w-4 h-4" />
              </div>
              <p className="text-sm font-semibold text-[#111317]">Your recruitment shortlist is empty</p>
              <p className="text-xs text-[#6b7280] mt-1 leading-relaxed">
                Click the bookmark icon on any player row in Player Search or inside a Player Profile to build your transfer window target sheet.
              </p>
            </div>
          ) : (
            resolved.map(({ entry, player, val }) => (
              <div key={player.id} className="p-5 space-y-2.5 hover:bg-[#f6f7f9] transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerBadge player={player} size="sm" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPlayer(player.id);
                          onClose();
                        }}
                        className="text-sm font-semibold text-[#111317] hover:text-[#4d7c0f] truncate inline-flex items-center gap-1"
                      >
                        {player.fullName}
                        <ArrowRight className="w-3.5 h-3.5 text-[#9ca3af]" />
                      </button>
                      <p className="text-[11px] text-[#6b7280] truncate">
                        {player.club} · {player.pos} · Age {player.age} · {formatContractShort(player.contractMonths)} left
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(player.id)}
                    aria-label={`Remove ${player.fullName}`}
                    className="p-1.5 rounded-[8px] text-[#8a909e] hover:text-[#dc2626] hover:bg-red-50 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums pt-1">
                  <div>
                    <span className="font-sans text-[#6b7280] block">Asking Price</span>
                    <span className="font-bold text-[#111317]">{formatGBPCompact(player.askingPrice)}</span>
                  </div>
                  <div>
                    <span className="font-sans text-[#6b7280] block">Fair Value</span>
                    <span className="font-bold text-[#4d7c0f]">
                      {val ? formatGBPCompact(val.ensemblePredicted) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="font-sans text-[#6b7280] block">Weekly Wage</span>
                    <span className="font-semibold text-[#374151]">{formatWageCompact(player.wageWeekly)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <select
                    aria-label="Priority tier"
                    value={entry.priority}
                    onChange={(e) =>
                      onUpdateEntry(player.id, { priority: e.target.value as ShortlistPriority })
                    }
                    className="rounded-[9px] bg-white border border-[#dce0e8] px-2 py-1 text-[11px] font-semibold text-[#111317] focus:outline-none focus:border-[#111317]"
                  >
                    <option value="Primary Target">Primary Target</option>
                    <option value="Monitor">Monitor</option>
                    <option value="Backup">Backup</option>
                  </select>
                  <input
                    type="text"
                    value={entry.note}
                    onChange={(e) => onUpdateEntry(player.id, { note: e.target.value })}
                    placeholder="Add scout note..."
                    className="flex-1 rounded-[9px] bg-white border border-[#dce0e8] px-2.5 py-1 text-[11px] text-[#111317] placeholder:text-[#9ca3af] focus:outline-none focus:border-[#111317]"
                  />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Actions */}
        {resolved.length > 0 && (
          <div className="px-6 py-4 border-t border-[#e4e7ec] bg-[#f6f7f9] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-medium text-[#6b7280] hover:text-[#dc2626] transition-colors"
            >
              Clear All
            </button>
            <div className="flex items-center gap-2">
              {resolved.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    onComparePlayers(resolved.slice(0, 3).map((r) => r.player.id));
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-white border border-[#dce0e8] hover:bg-[#f2f3f5] text-xs font-semibold text-[#111317] transition-colors"
                >
                  <GitCompareArrows className="w-3.5 h-3.5 text-[#4d7c0f]" />
                  Compare Top {Math.min(3, resolved.length)}
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  exportEnglishPyramidExcel(
                    resolved.map((r) => r.player),
                    mlOutput,
                    'ALL'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[#111317] hover:bg-[#232730] text-xs font-semibold text-white transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#c4f85a]" />
                Export Shortlist (.xlsx)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
