import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  MLModelOutput,
  PlayerRecord,
  positionToGroup,
  SpecificPosition,
  VALID_POSITIONS,
} from '../types/player';
import { formatContractLong, formatGBPFull, formatWageFull } from '../ml/edaStats';

interface ContractModalProps {
  player: PlayerRecord;
  mlOutput: MLModelOutput;
  onClose: () => void;
  onApply: (updates: Partial<PlayerRecord>) => void;
}

export const ContractNegotiationModal: React.FC<ContractModalProps> = ({
  player,
  mlOutput,
  onClose,
  onApply,
}) => {
  const [contractMonths, setContractMonths] = useState(player.contractMonths);
  const [wageWeekly, setWageWeekly] = useState(player.wageWeekly);
  const [askingPrice, setAskingPrice] = useState(player.askingPrice);
  const [releaseClause, setReleaseClause] = useState<string>(
    player.releaseClause ? String(player.releaseClause) : ''
  );

  const currentVal = mlOutput.valuationsById[player.id]?.ensemblePredicted ?? player.marketValue;

  const simulated = useMemo(() => {
    return mlOutput.predictCustom({
      age: player.age,
      posGroup: player.posGroup,
      overall: player.overall,
      potential: player.potential,
      contractMonths,
      leagueCoefficient: player.leagueCoefficient,
      nineties: player.fbref.nineties,
      npxgPer90: player.fbref.npxgPer90,
      xagPer90: player.fbref.xagPer90,
      scaPer90: player.fbref.scaPer90,
      prgPPer90: player.fbref.prgPPer90,
      prgCPer90: player.fbref.prgCPer90,
      tklIntPer90: player.fbref.tklIntPer90,
      passCmpPct: player.fbref.passCmpPct,
    });
  }, [contractMonths, mlOutput, player]);

  const valueDelta = Number((simulated.ensemblePredicted - currentVal).toFixed(2));
  const annualWageDelta = ((wageWeekly - player.wageWeekly) * 52) / 1_000_000;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedClause = releaseClause.trim() === '' ? null : Number(releaseClause);
    const nextStatus =
      contractMonths >= 24 && player.status === 'Contract Expiring' ? 'First Team Core' : player.status;
    onApply({
      contractMonths,
      wageWeekly,
      askingPrice: Number(askingPrice.toFixed(1)),
      releaseClause: parsedClause && !Number.isNaN(parsedClause) ? parsedClause : null,
      status: nextStatus,
      indicators: {
        ...player.indicators,
        contract: contractMonths >= 24 ? 'positive' : contractMonths >= 14 ? 'neutral' : 'warning',
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111317]/45 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_24px_60px_rgba(17,19,23,0.22)] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#eef0f3]">
          <div>
            <h2 className="text-base font-display font-bold text-[#111317]">
              Contract Negotiation — {player.fullName}
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              Simulate renewal terms and projected transfer value impact
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[10px] text-[#6b7280] hover:text-[#111317] hover:bg-[#f2f3f5] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5">
          {/* Synetica Obsidian Live Valuation Preview Strip */}
          <div className="grid grid-cols-3 gap-4 rounded-[16px] bg-[#111317] border border-[#232730] p-4 text-white">
            <div>
              <p className="text-[11px] text-[#9ca3af]">Current Fair Value</p>
              <p className="text-lg font-mono tabular-nums font-bold text-white mt-1">
                £{currentVal.toFixed(1)}M
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#9ca3af]">Projected Fair Value</p>
              <p className="text-lg font-mono tabular-nums font-bold text-[#c4f85a] mt-1">
                £{simulated.ensemblePredicted.toFixed(1)}M
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#9ca3af]">Contract Leverage Delta</p>
              <p
                className={`text-lg font-mono tabular-nums font-bold mt-1 ${
                  valueDelta >= 0 ? 'text-[#c4f85a]' : 'text-[#fb7185]'
                }`}
              >
                {valueDelta >= 0 ? '+' : ''}£{valueDelta.toFixed(2)}M
              </p>
            </div>
          </div>

          {/* Contract Length Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="contract-months" className="text-[#374151] font-semibold">
                Contract Duration
              </label>
              <span className="font-mono tabular-nums font-semibold text-[#111317]">
                {formatContractLong(contractMonths)} ({contractMonths} months)
              </span>
            </div>
            <input
              id="contract-months"
              type="range"
              min={6}
              max={60}
              step={2}
              value={contractMonths}
              onChange={(e) => setContractMonths(Number(e.target.value))}
              className="w-full accent-[#111317] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-[#6b7280] font-mono tabular-nums">
              <span>6m (Expiring)</span>
              <span>24m</span>
              <span>48m</span>
              <span>60m (5yr)</span>
            </div>
          </div>

          {/* Weekly Wage Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="wage-weekly" className="text-[#374151] font-semibold">
                Weekly Wage
              </label>
              <span className="font-mono tabular-nums font-semibold text-[#111317]">
                {formatWageFull(wageWeekly)}
              </span>
            </div>
            <input
              id="wage-weekly"
              type="range"
              min={1000}
              max={420000}
              step={1000}
              value={wageWeekly}
              onChange={(e) => setWageWeekly(Number(e.target.value))}
              className="w-full accent-[#111317] cursor-pointer"
            />
            <p className="text-xs text-[#6b7280] font-mono tabular-nums">
              Annual payroll delta: {annualWageDelta >= 0 ? '+' : ''}£{annualWageDelta.toFixed(2)}M / yr
            </p>
          </div>

          {/* Asking Price & Release Clause */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="asking-price" className="block text-xs font-medium text-[#525866] mb-1.5">
                Asking Price (£M)
              </label>
              <input
                id="asking-price"
                type="number"
                step="0.5"
                min="0.1"
                value={askingPrice}
                onChange={(e) => setAskingPrice(Number(e.target.value))}
                className="w-full rounded-[11px] bg-[#f6f7f9] border border-[#dce0e8] px-3 py-2 text-sm font-mono tabular-nums text-[#111317] focus:bg-white focus:outline-none focus:border-[#111317]"
              />
              <p className="text-[11px] text-[#6b7280] mt-1 font-mono tabular-nums">
                {formatGBPFull(askingPrice)}
              </p>
            </div>
            <div>
              <label htmlFor="release-clause" className="block text-xs font-medium text-[#525866] mb-1.5">
                Release Clause (£M, optional)
              </label>
              <input
                id="release-clause"
                type="number"
                step="1"
                min="1"
                placeholder="None"
                value={releaseClause}
                onChange={(e) => setReleaseClause(e.target.value)}
                className="w-full rounded-[11px] bg-[#f6f7f9] border border-[#dce0e8] px-3 py-2 text-sm font-mono tabular-nums text-[#111317] placeholder:text-[#9ca3af] focus:bg-white focus:outline-none focus:border-[#111317]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#eef0f3]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#525866] rounded-[10px] hover:bg-[#f2f3f5] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-[#111317] hover:bg-[#232730] rounded-[10px] transition-colors"
            >
              Confirm &amp; Save Terms
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface FBRefEditModalProps {
  player: PlayerRecord;
  onClose: () => void;
  onApply: (updates: Partial<PlayerRecord>) => void;
}

export const FBRefEditModal: React.FC<FBRefEditModalProps> = ({ player, onClose, onApply }) => {
  const [pos, setPos] = useState<SpecificPosition>(player.pos);
  const [secondaryPos, setSecondaryPos] = useState<'' | SpecificPosition>(player.secondaryPos ?? '');
  const [overall, setOverall] = useState(player.overall);
  const [potential, setPotential] = useState(player.potential);
  const [marketValue, setMarketValue] = useState(player.marketValue);
  const [nineties, setNineties] = useState(player.fbref.nineties);
  const [npxgPer90, setNpxgPer90] = useState(player.fbref.npxgPer90);
  const [xagPer90, setXagPer90] = useState(player.fbref.xagPer90);
  const [scaPer90, setScaPer90] = useState(player.fbref.scaPer90);
  const [prgPPer90, setPrgPPer90] = useState(player.fbref.prgPPer90);
  const [prgCPer90, setPrgCPer90] = useState(player.fbref.prgCPer90);
  const [tklIntPer90, setTklIntPer90] = useState(player.fbref.tklIntPer90);
  const [passCmpPct, setPassCmpPct] = useState(player.fbref.passCmpPct);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedHistory = player.priceHistory.map((pt, idx) =>
      idx === player.priceHistory.length - 1 ? { ...pt, marketValue } : pt
    );
    const cleanedSecondary =
      secondaryPos && secondaryPos !== pos ? secondaryPos : undefined;
    onApply({
      pos,
      secondaryPos: cleanedSecondary,
      posGroup: positionToGroup(pos),
      overall,
      potential: Math.max(overall, potential),
      marketValue,
      priceHistory: updatedHistory,
      fbref: {
        ...player.fbref,
        nineties,
        minutes: Math.round(nineties * 90),
        npxgPer90,
        xgPer90: Math.max(npxgPer90, player.fbref.xgPer90),
        xagPer90,
        scaPer90,
        prgPPer90,
        prgCPer90,
        tklIntPer90,
        passCmpPct,
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111317]/45 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-[20px] bg-white border border-[#e4e7ec] shadow-[0_24px_60px_rgba(17,19,23,0.22)] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#eef0f3]">
          <div>
            <h2 className="text-base font-display font-bold text-[#111317]">
              Edit Scouting Metrics — {player.fullName}
            </h2>
            <p className="text-xs text-[#6b7280] mt-0.5">
              Changes automatically update player valuations and peer percentiles
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[10px] text-[#6b7280] hover:text-[#111317] hover:bg-[#f2f3f5] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#525866] mb-1.5">Primary Position</label>
              <select
                value={pos}
                onChange={(e) => setPos(e.target.value as SpecificPosition)}
                className="w-full rounded-[11px] bg-[#f6f7f9] border border-[#dce0e8] px-3 py-2 text-sm font-mono font-semibold text-[#111317] focus:bg-white focus:outline-none focus:border-[#111317]"
              >
                {VALID_POSITIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#525866] mb-1.5">Secondary Position</label>
              <select
                value={secondaryPos}
                onChange={(e) => setSecondaryPos(e.target.value as '' | SpecificPosition)}
                className="w-full rounded-[11px] bg-[#f6f7f9] border border-[#dce0e8] px-3 py-2 text-sm font-mono text-[#111317] focus:bg-white focus:outline-none focus:border-[#111317]"
              >
                <option value="">None</option>
                {VALID_POSITIONS.filter((p) => p !== pos).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            {[
              { label: 'Market Value (£M)', val: marketValue, set: setMarketValue, step: '0.1' },
              { label: 'Performance Index', val: overall, set: setOverall, step: '1' },
              { label: 'Potential Ceiling', val: potential, set: setPotential, step: '1' },
              { label: '90s Played', val: nineties, set: setNineties, step: '0.5' },
              { label: 'npxG / 90', val: npxgPer90, set: setNpxgPer90, step: '0.02' },
              { label: 'xAG / 90', val: xagPer90, set: setXagPer90, step: '0.02' },
              { label: 'SCA / 90', val: scaPer90, set: setScaPer90, step: '0.1' },
              { label: 'Prog. Passes / 90', val: prgPPer90, set: setPrgPPer90, step: '0.1' },
              { label: 'Prog. Carries / 90', val: prgCPer90, set: setPrgCPer90, step: '0.1' },
              { label: 'Tackles + Int / 90', val: tklIntPer90, set: setTklIntPer90, step: '0.1' },
              { label: 'Pass Cmp %', val: passCmpPct, set: setPassCmpPct, step: '0.5' },
            ].map((field) => (
              <div key={field.label}>
                <label className="block text-xs font-medium text-[#525866] mb-1.5">{field.label}</label>
                <input
                  type="number"
                  step={field.step}
                  value={field.val}
                  onChange={(e) => field.set(Number(e.target.value))}
                  className="w-full rounded-[11px] bg-[#f6f7f9] border border-[#dce0e8] px-3 py-2 text-sm font-mono tabular-nums text-[#111317] focus:bg-white focus:outline-none focus:border-[#111317]"
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#eef0f3]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#525866] rounded-[10px] hover:bg-[#f2f3f5] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-[#111317] hover:bg-[#232730] rounded-[10px] transition-colors"
            >
              Save Scouting Metrics
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
