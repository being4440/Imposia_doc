import React, { useState } from 'react';
import { ArrowLeftRight, RotateCcw } from 'lucide-react';
import type {
  AdvancedConfig,
  ComputedPlan,
  CutMarksOption,
  FlipEdgeOption,
  ReadingOrderOption,
  RotationOption,
  SheetOrientationOption,
} from '../types/imposition';
import { DEFAULT_ADVANCED_CONFIG } from '../utils/impositionEngine';

interface AdvancedSettingsPanelProps {
  advanced: AdvancedConfig;
  plan: ComputedPlan;
  isDoubleSided: boolean;
  onChange: (next: AdvancedConfig) => void;
}

export const AdvancedSettingsPanel: React.FC<AdvancedSettingsPanelProps> = ({
  advanced,
  plan,
  isDoubleSided,
  onChange,
}) => {
  const [selectedCellIdx, setSelectedCellIdx] = useState<number | null>(null);

  const pagesPerSide = plan.cols * plan.rows;
  const activeOrder =
    advanced.customCellOrder && advanced.customCellOrder.length === pagesPerSide
      ? advanced.customCellOrder
      : Array.from({ length: pagesPerSide }, (_, i) => i);

  const handleCellClick = (visualIdx: number) => {
    if (selectedCellIdx === null) {
      setSelectedCellIdx(visualIdx);
      return;
    }
    if (selectedCellIdx === visualIdx) {
      setSelectedCellIdx(null);
      return;
    }
    const nextOrder = [...activeOrder];
    const tmp = nextOrder[selectedCellIdx];
    nextOrder[selectedCellIdx] = nextOrder[visualIdx];
    nextOrder[visualIdx] = tmp;
    setSelectedCellIdx(null);
    onChange({ ...advanced, customCellOrder: nextOrder });
  };

  return (
    <div className="mt-4 rounded-xl border border-[#D4E4F2] bg-[#F8FBFE] p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2EEF7] pb-4">
        <div>
          <h4 className="font-display text-base font-semibold text-[#0F2438]">
            Advanced Layout Controls
          </h4>
          <p className="text-sm text-[#47647E]">
            Fine-tune sheet geometry manually. Simple mode handles these automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSelectedCellIdx(null);
            onChange(DEFAULT_ADVANCED_CONFIG);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-white px-3 py-1.5 text-xs font-semibold text-[#334E68] hover:bg-[#F0F7FC] cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset to Auto
        </button>
      </div>

      {/* Grid & Orientation */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Sheet Orientation
          </label>
          <select
            value={advanced.orientation}
            onChange={(e) =>
              onChange({
                ...advanced,
                orientation: e.target.value as SheetOrientationOption,
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="auto">Auto ({plan.sheetOrientation})</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Columns
          </label>
          <select
            value={advanced.cols}
            onChange={(e) =>
              onChange({
                ...advanced,
                cols: e.target.value === 'auto' ? 'auto' : Number(e.target.value),
                customCellOrder: null,
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="auto">Auto ({plan.cols})</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'column' : 'columns'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Rows
          </label>
          <select
            value={advanced.rows}
            onChange={(e) =>
              onChange({
                ...advanced,
                rows: e.target.value === 'auto' ? 'auto' : Number(e.target.value),
                customCellOrder: null,
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="auto">Auto ({plan.rows})</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'row' : 'rows'}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Margins & Gutters */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <span className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Outer Margins (mm)
          </span>
          <div className="grid grid-cols-4 gap-2">
            {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
              <label key={side} className="block">
                <span className="block text-[11px] capitalize text-[#5B7690] mb-1">
                  {side}
                </span>
                <input
                  type="number"
                  min={0}
                  max={40}
                  step={1}
                  value={advanced.marginsMm[side]}
                  onChange={(e) =>
                    onChange({
                      ...advanced,
                      marginsMm: {
                        ...advanced.marginsMm,
                        [side]: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Spacing Between Pages / Gutters (mm)
          </span>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[11px] text-[#5B7690] mb-1">
                Horizontal gap
              </span>
              <input
                type="number"
                min={0}
                max={30}
                step={1}
                value={advanced.gutterXMm}
                onChange={(e) =>
                  onChange({
                    ...advanced,
                    gutterXMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                  })
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] text-[#5B7690] mb-1">
                Vertical gap
              </span>
              <input
                type="number"
                min={0}
                max={30}
                step={1}
                value={advanced.gutterYMm}
                onChange={(e) =>
                  onChange({
                    ...advanced,
                    gutterYMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                  })
                }
                className="w-full rounded-lg border border-[#CBDCEB] bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Reading Order, Rotation, Duplex Flip, Cut Marks */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Reading / Stack Order
          </label>
          <select
            value={advanced.readingOrder}
            onChange={(e) =>
              onChange({
                ...advanced,
                readingOrder: e.target.value as ReadingOrderOption,
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="left-to-right">Sheet-by-sheet pairs (recommended)</option>
            <option value="cut-and-stack">Cut &amp; stack (cross-sheet bulk)</option>
            <option value="snake">Snake row-by-row</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Page Rotation
          </label>
          <select
            value={advanced.rotation}
            onChange={(e) => {
              const val = e.target.value;
              onChange({
                ...advanced,
                rotation: val === 'auto' ? 'auto' : (Number(val) as RotationOption),
              });
            }}
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="auto">Auto ({plan.effectiveRotationDeg}°)</option>
            <option value={0}>0° (Upright)</option>
            <option value={90}>90° Counter-clockwise</option>
            <option value={180}>180° Upside down</option>
            <option value={270}>270° Clockwise</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Duplex Flip Edge
          </label>
          <select
            value={advanced.flipEdge}
            disabled={!isDoubleSided}
            onChange={(e) =>
              onChange({
                ...advanced,
                flipEdge: e.target.value as FlipEdgeOption,
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] disabled:bg-[#EEF4F9] disabled:text-[#8CA3B8] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="auto">
              Auto ({plan.duplexFlip === 'short-edge' ? 'Short Edge' : 'Long Edge'})
            </option>
            <option value="long-edge">Flip on Long Edge</option>
            <option value="short-edge">Flip on Short Edge</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#334E68] mb-1.5">
            Cut Marks in PDF
          </label>
          <select
            value={advanced.cutMarks}
            onChange={(e) =>
              onChange({
                ...advanced,
                cutMarks: e.target.value as CutMarksOption,
              })
            }
            className="w-full rounded-lg border border-[#CBDCEB] bg-white px-3 py-2 text-sm text-[#0F2438] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="edge-ticks">Subtle edge ticks</option>
            <option value="full-lines">Full dashed cut lines</option>
            <option value="none">No marks</option>
          </select>
        </div>
      </div>

      {/* Custom Cell Arrangement */}
      {pagesPerSide > 1 && (
        <div className="border-t border-[#E2EEF7] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <span className="text-xs font-semibold text-[#334E68]">
                Custom Cell Arrangement
              </span>
              <p className="text-xs text-[#5B7690]">
                Click two cells to swap which stack piece sits in each position on the printed sheet.
              </p>
            </div>
            {advanced.customCellOrder && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCellIdx(null);
                  onChange({ ...advanced, customCellOrder: null });
                }}
                className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
              >
                Restore default order
              </button>
            )}
          </div>

          <div
            className="grid gap-2 max-w-md"
            style={{
              gridTemplateColumns: `repeat(${plan.cols}, minmax(0, 1fr))`,
            }}
          >
            {activeOrder.map((slotIdx, visualIdx) => {
              const isSelected = selectedCellIdx === visualIdx;
              const letter = String.fromCharCode(65 + (slotIdx % 26));
              return (
                <button
                  key={visualIdx}
                  type="button"
                  onClick={() => handleCellClick(visualIdx)}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#0284C7] bg-[#E0F2FE] text-[#0C4A6E]'
                      : 'border-[#CBDCEB] bg-white text-[#0F2438] hover:border-[#7DD3FC]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">Stack {letter}</div>
                    <div className="text-[11px] text-[#5B7690] font-mono tabular-nums">
                      Slot {slotIdx + 1}
                    </div>
                  </div>
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[#5B7690]" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
