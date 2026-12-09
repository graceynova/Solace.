import React, { useMemo, useState } from 'react';

export interface BubbleCategorySlice {
  id: string;
  label: string;
  amount: number;
  color: string;
}

interface BubbleCategoryChartProps {
  title: string;
  subtitle?: string;
  items: BubbleCategorySlice[];
  formatValue: (value: number) => string;
  totalLabel?: string;
  emptyText?: string;
}

interface BubbleNode {
  id: string;
  label: string;
  amount: number;
  color: string;
  percent: number;
  cx: number;
  cy: number;
  r: number;
}

export const BubbleCategoryChart: React.FC<BubbleCategoryChartProps> = ({
  title,
  subtitle,
  items,
  formatValue,
  totalLabel = 'รวมทั้งหมด',
  emptyText = 'ยังไม่มีข้อมูลสำหรับแสดงสัดส่วน',
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    items.length > 0 ? items[0].id : null
  );

  const { total, nodes } = useMemo(() => {
    const validItems = items
      .filter((i) => Number.isFinite(i.amount) && i.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const sum = validItems.reduce((acc, item) => acc + item.amount, 0);
    if (sum <= 0 || validItems.length === 0) {
      return { total: 0, nodes: [] as BubbleNode[] };
    }

    const topItems = validItems.slice(0, 6);
    const anchors = [
      { cx: 170, cy: 112, baseR: 58 },
      { cx: 268, cy: 84, baseR: 42 },
      { cx: 244, cy: 158, baseR: 34 },
      { cx: 102, cy: 154, baseR: 28 },
      { cx: 318, cy: 142, baseR: 25 },
      { cx: 112, cy: 78, baseR: 22 },
    ];

    const computed: BubbleNode[] = topItems.map((item, idx) => {
      const ratio = item.amount / sum;
      const pct = Math.round(ratio * 1000) / 10;
      const slot = anchors[idx] ?? { cx: 200, cy: 120, baseR: 24 };
      const scaledR = Math.max(
        20,
        Math.min(64, slot.baseR * (0.78 + Math.sqrt(ratio) * 0.55))
      );

      return {
        id: item.id,
        label: item.label,
        amount: item.amount,
        color: item.color,
        percent: pct,
        cx: slot.cx,
        cy: slot.cy,
        r: scaledR,
      };
    });

    return { total: sum, nodes: computed };
  }, [items]);

  const activeNode = useMemo(() => {
    if (nodes.length === 0) return null;
    if (selectedId) {
      return nodes.find((n) => n.id === selectedId) ?? nodes[0];
    }
    return nodes[0];
  }, [nodes, selectedId]);

  return (
    <div className="rounded-3xl bg-white p-5 sm:p-6 border border-[#111113]/8">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-[#111113]">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[#8E8E93]">{subtitle}</p>
          )}
        </div>
        <div className="text-right tabular-nums">
          <span className="text-[11px] font-medium text-[#8E8E93]">
            {totalLabel}
          </span>
          <p className="text-sm font-extrabold text-[#111113]">
            {formatValue(total)}
          </p>
        </div>
      </div>

      {nodes.length === 0 ? (
        <div className="mt-6 flex h-48 items-center justify-center rounded-2xl bg-[#F5F6F8] text-sm text-[#8E8E93]">
          {emptyText}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-7 flex items-center justify-center">
            <svg
              viewBox="0 0 420 225"
              className="w-full max-w-[420px] h-52 select-none"
              role="img"
              aria-label={title}
            >
              {nodes.map((node) => {
                const isSelected = activeNode?.id === node.id;
                return (
                  <g
                    key={node.id}
                    onClick={() => setSelectedId(node.id)}
                    onMouseEnter={() => setSelectedId(node.id)}
                    className="cursor-pointer transition-transform duration-200"
                  >
                    <circle
                      cx={node.cx}
                      cy={node.cy}
                      r={isSelected ? node.r + 3 : node.r}
                      fill={node.color}
                      fillOpacity={isSelected ? 0.96 : 0.78}
                      stroke={isSelected ? '#111113' : '#FFFFFF'}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                    <text
                      x={node.cx}
                      y={node.cy - 3}
                      textAnchor="middle"
                      className="fill-[#111113] text-[11px] font-bold pointer-events-none"
                    >
                      {node.label.length > 10
                        ? `${node.label.slice(0, 9)}…`
                        : node.label}
                    </text>
                    <text
                      x={node.cx}
                      y={node.cy + 12}
                      textAnchor="middle"
                      className="fill-[#111113] text-[10px] font-extrabold tabular-nums pointer-events-none"
                    >
                      {node.percent}%
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="md:col-span-5 space-y-2">
            {nodes.map((node) => {
              const isSelected = activeNode?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedId(node.id)}
                  onMouseEnter={() => setSelectedId(node.id)}
                  className={`flex w-full items-center justify-between rounded-2xl px-3 py-2 text-left text-xs transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#F5F6F8] border border-[#111113]/10 font-bold text-[#111113]'
                      : 'hover:bg-[#F5F6F8]/70 text-[#6E6E73]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full ring-1 ring-[#111113]/10"
                      style={{ backgroundColor: node.color }}
                    />
                    <span className="truncate font-semibold text-[#111113]">
                      {node.label}
                    </span>
                  </span>
                  <span className="ml-2 shrink-0 tabular-nums text-right">
                    <strong className="font-bold text-[#111113]">
                      {formatValue(node.amount)}
                    </strong>
                    <span className="ml-1.5 text-[11px] text-[#8E8E93]">
                      ({node.percent}%)
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};