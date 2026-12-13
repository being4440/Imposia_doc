import React, { useState } from 'react';
import { Bug, ChevronDown, ChevronUp } from 'lucide-react';
import type { ComputedPlan } from '../types/imposition';
import { PT_TO_MM } from '../utils/impositionEngine';

interface PageMappingDebuggerProps {
  plan: ComputedPlan;
}

export const PageMappingDebugger: React.FC<PageMappingDebuggerProps> = ({ plan }) => {
  const [open, setOpen] = useState(true);

  if (!import.meta.env.DEV) {
    return null;
  }

  return (
    <section
      aria-label="Development Page Mapping Debugger"
      className="rounded-2xl border border-[#CBDCEB] bg-[#F8FBFE] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F2438] text-white">
            <Bug className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-[#0F2438]">
              Page Mapping Debugger (Development Only)
            </h3>
            <p className="text-xs text-[#47647E] font-mono tabular-nums">
              Sheet: {plan.sheetWidthMm}×{plan.sheetHeightMm}mm ({plan.sheetWidthPt}×{plan.sheetHeightPt}pt) ·
              Duplex: {plan.duplexTransformSummary}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBDCEB] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F2438] hover:bg-[#F0F7FC] cursor-pointer"
        >
          <span>{open ? 'Hide Details' : 'Show Details'}</span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {open && (
        <div className="mt-5 space-y-5">
          {plan.sheets.map((sheet) => (
            <div key={sheet.sheetNumber} className="space-y-3">
              {[
                { label: `Output Sheet ${sheet.sheetNumber} — Front`, cells: sheet.frontCells },
                ...(sheet.backCells
                  ? [{ label: `Output Sheet ${sheet.sheetNumber} — Back`, cells: sheet.backCells }]
                  : []),
              ].map((side) => (
                <div
                  key={side.label}
                  className="overflow-x-auto rounded-xl border border-[#DCEAF5] bg-white"
                >
                  <div className="border-b border-[#E8F1F8] bg-[#F2F7FC] px-4 py-2 font-display text-xs font-bold text-[#0F2438]">
                    {side.label}
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E8F1F8] text-[#5B7690]">
                        <th className="px-4 py-2 font-semibold">Grid Position</th>
                        <th className="px-4 py-2 font-semibold">Source Page</th>
                        <th className="px-4 py-2 font-semibold">Rotation</th>
                        <th className="px-4 py-2 font-semibold">X, Y Placement</th>
                        <th className="px-4 py-2 font-semibold">Scaled Size</th>
                        <th className="px-4 py-2 font-semibold">Duplex Transform</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F6FB] font-mono text-[11px] tabular-nums">
                      {side.cells.map((cell) => {
                        const xMm = (cell.placementPt.x * PT_TO_MM).toFixed(1);
                        const yMm = (cell.placementPt.y * PT_TO_MM).toFixed(1);
                        const wMm = (cell.placementPt.width * PT_TO_MM).toFixed(1);
                        const hMm = (cell.placementPt.height * PT_TO_MM).toFixed(1);
                        return (
                          <tr key={`${cell.row}-${cell.col}`} className="text-[#0F2438]">
                            <td className="px-4 py-2 font-sans font-semibold">
                              {cell.positionLabel} (r{cell.row}, c{cell.col})
                            </td>
                            <td className="px-4 py-2 font-semibold text-[#0284C7]">
                              {cell.sourcePageNumber !== null
                                ? `Source Page ${cell.sourcePageNumber}`
                                : 'Blank'}
                            </td>
                            <td className="px-4 py-2">
                              {cell.totalRotateCCW}° CCW (layout {cell.rotationDeg}°, src /{cell.sourceRotationCW}°)
                            </td>
                            <td className="px-4 py-2">
                              ({cell.placementPt.x}, {cell.placementPt.y}) pt · ({xMm}, {yMm}) mm
                            </td>
                            <td className="px-4 py-2">
                              {cell.placementPt.width}×{cell.placementPt.height} pt · {wMm}×{hMm} mm
                            </td>
                            <td className="px-4 py-2 font-sans text-[#47647E]">
                              {cell.duplexTransform}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
