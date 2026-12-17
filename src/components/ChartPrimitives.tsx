import React from 'react';

export interface TooltipRow {
  label: string;
  value: string;
  color?: string;
  emphasis?: boolean;
  tone?: 'positive' | 'negative' | 'neutral';
}

interface InstitutionalTooltipProps {
  title: string;
  subtitle?: string;
  rows: TooltipRow[];
  footnote?: string;
}

/**
 * Synetica-inspired obsidian chart tooltip with high-contrast tabular alignment.
 */
export const InstitutionalTooltip: React.FC<InstitutionalTooltipProps> = ({
  title,
  subtitle,
  rows,
  footnote,
}) => {
  return (
    <div className="min-w-[200px] max-w-[276px] rounded-[14px] bg-[#111317] border border-[#272b35] shadow-[0_18px_40px_rgba(17,19,23,0.28)] overflow-hidden pointer-events-none">
      <div className="px-3.5 py-2.5 border-b border-[#232730]">
        <p className="text-[12px] font-display font-bold text-white leading-tight truncate">{title}</p>
        {subtitle && <p className="text-[10.5px] text-[#9ca3af] mt-0.5 truncate">{subtitle}</p>}
      </div>
      <div className="px-3.5 py-2.5 space-y-1.5">
        {rows.map((row) => {
          const valColor =
            row.tone === 'positive'
              ? 'text-[#c4f85a]'
              : row.tone === 'negative'
              ? 'text-[#fb7185]'
              : 'text-white';
          return (
            <div key={row.label} className="flex items-center justify-between gap-4 text-[11.5px]">
              <span className="flex items-center gap-1.5 text-[#9ca3af] truncate">
                {row.color && (
                  <span
                    className="w-2 h-2 rounded-[3px] shrink-0"
                    style={{ backgroundColor: row.color }}
                    aria-hidden="true"
                  />
                )}
                {row.label}
              </span>
              <span
                className={`font-mono tabular-nums shrink-0 ${
                  row.emphasis ? 'font-bold' : 'font-semibold'
                } ${valColor}`}
              >
                {row.value}
              </span>
            </div>
          );
        })}
      </div>
      {footnote && (
        <div className="px-3.5 py-2 bg-[#181b22] border-t border-[#232730] text-[10.5px] text-[#9ca3af] leading-snug">
          {footnote}
        </div>
      )}
    </div>
  );
};

export interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
}

export const ChartInlineLegend: React.FC<{ items: LegendItem[] }> = ({ items }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-medium text-[#525866]">
    {items.map((item) => (
      <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
        {item.dashed ? (
          <span
            className="w-3.5 h-0 border-t-2 border-dashed shrink-0"
            style={{ borderColor: item.color }}
            aria-hidden="true"
          />
        ) : (
          <span
            className="w-2.5 h-2.5 rounded-[3px] shrink-0"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
        )}
        {item.label}
      </span>
    ))}
  </div>
);

export const CHART_AXIS_TICK = {
  fill: '#6b7280',
  fontSize: 11,
  fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
};

export const CHART_LABEL_TICK = {
  fill: '#374151',
  fontSize: 11.5,
  fontWeight: 500,
};

export const CHART_GRID_STROKE = '#eceef2';
export const CHART_AXIS_STROKE = '#dce0e8';
