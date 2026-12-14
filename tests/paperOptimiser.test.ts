import test from 'node:test';
import assert from 'node:assert/strict';
import type { AdvancedConfig, SimpleConfig } from '../src/types/imposition';
import {
  DEFAULT_ADVANCED_CONFIG,
  computeImpositionPlan,
} from '../src/utils/impositionEngine';
import {
  buildAppliedConfigFromRecommendation,
  evaluatePaperOptimisation,
} from '../src/utils/paperOptimiser';

const BASE_SIMPLE: SimpleConfig = {
  finalPageSize: 'A5',
  customPageSizeMm: { width: 148, height: 210 },
  printingPaper: 'A4',
  customPaperSizeMm: { width: 210, height: 297 },
  sidedness: 'double',
};

test('Phase 5: Recommends A4 Landscape for A5 upright on A4 Portrait and applies cleanly only when requested', () => {
  const lockedPortraitNoRot: AdvancedConfig = {
    ...DEFAULT_ADVANCED_CONFIG,
    orientation: 'portrait',
    rotation: 0,
  };
  const beforeConfig = structuredClone(BASE_SIMPLE);
  const report = evaluatePaperOptimisation({
    sourcePageCount: 16,
    simpleConfig: BASE_SIMPLE,
    advancedConfig: lockedPortraitNoRot,
  });

  // Never mutates caller configs
  assert.deepEqual(BASE_SIMPLE, beforeConfig);
  assert.equal(report.currentIsOptimal, false);
  assert.ok(report.recommendedOption);
  assert.equal(report.recommendedOption.id, 'A4-landscape');
  assert.equal(report.recommendedOption.physicalSheets, 4);
  assert.equal(report.recommendedOption.sheetsSavedVsCurrent, 4);
  assert.ok(report.recommendedOption.paperAreaSavedPercentVsCurrent >= 49);

  const { nextSimple, nextAdvanced } = buildAppliedConfigFromRecommendation(
    report.recommendedOption,
    BASE_SIMPLE,
    lockedPortraitNoRot
  );
  const appliedPlan = computeImpositionPlan(16, nextSimple, nextAdvanced);
  assert.equal(appliedPlan.physicalSheets, 4);
  assert.equal(appliedPlan.sheetOrientation, 'landscape');
  assert.equal(appliedPlan.cols, 2);
  assert.equal(appliedPlan.rows, 1);
});

test('Phase 5: Reports current setup as optimal for 16-page A6 on A4 Portrait without forcing A3 switch', () => {
  const report = evaluatePaperOptimisation({
    sourcePageCount: 16,
    simpleConfig: { ...BASE_SIMPLE, finalPageSize: 'A6' },
    advancedConfig: { ...DEFAULT_ADVANCED_CONFIG, orientation: 'portrait' },
  });

  assert.equal(report.currentIsOptimal, true);
  assert.equal(report.recommendedOption, null);
  assert.ok(report.summaryHeadline.toLowerCase().includes('optimal'));

  // Verify A3 is still listed transparently with its trade-off note
  const a3Opt = report.options.find((o) => o.id === 'A3-portrait');
  assert.ok(a3Opt && a3Opt.isValid);
  assert.equal(a3Opt.physicalSheets, 1);
  assert.ok(a3Opt.notes.some((n) => n.includes('A3-capable printer')));
});

test('Phase 5: Recommends A3 Landscape when custom finished size (139x215mm) fits 3-up on A3 vs 1-up on A4', () => {
  const custom139x215: SimpleConfig = {
    ...BASE_SIMPLE,
    finalPageSize: 'custom',
    customPageSizeMm: { width: 139, height: 215 },
    printingPaper: 'A4',
  };
  const report = evaluatePaperOptimisation({
    sourcePageCount: 12,
    simpleConfig: custom139x215,
    advancedConfig: { ...DEFAULT_ADVANCED_CONFIG, orientation: 'portrait' },
  });

  assert.equal(report.currentIsOptimal, false);
  assert.ok(report.recommendedOption);
  assert.equal(report.recommendedOption.id, 'A3-landscape');
  assert.equal(report.recommendedOption.cols, 3);
  assert.equal(report.recommendedOption.rows, 1);
  assert.equal(report.recommendedOption.physicalSheets, 2); // 12 pages / 6 per duplex sheet
  assert.ok(report.recommendedOption.paperAreaSavedPercentVsCurrent >= 30);
  assert.equal(report.recommendedOption.scalePercent, 100);
});

test('Phase 5: Rejects candidates that would shrink finished pages or violate margins', () => {
  // With 20mm margins and rotation locked to 0°, A4 Landscape has 170mm usable height < 210mm A5 height -> invalid!
  // A4 Portrait (170x257mm) still fits 1-up A5 (148x210mm) at 100%!
  const marginAdv: AdvancedConfig = {
    ...DEFAULT_ADVANCED_CONFIG,
    orientation: 'landscape',
    rotation: 0,
    marginsMm: { top: 20, right: 20, bottom: 20, left: 20 },
  };
  const report = evaluatePaperOptimisation({
    sourcePageCount: 8,
    simpleConfig: BASE_SIMPLE,
    advancedConfig: marginAdv,
  });

  const a4Land = report.options.find((o) => o.id === 'A4-landscape');
  const a4Port = report.options.find((o) => o.id === 'A4-portrait');
  assert.ok(a4Land && a4Land.isValid === false);
  assert.ok(a4Land.rejectionReason && a4Land.rejectionReason.includes('shrinking'));
  assert.ok(a4Port && a4Port.isValid === true && a4Port.scalePercent === 100);
  assert.equal(report.currentIsInvalid, true);
  assert.ok(report.recommendedOption && report.recommendedOption.isValid);

  // Forced manual 2x2 grid for A5 pages shrinks below 100% on A4, while valid on A3 Portrait
  const forcedGridReport = evaluatePaperOptimisation({
    sourcePageCount: 8,
    simpleConfig: BASE_SIMPLE,
    advancedConfig: { ...DEFAULT_ADVANCED_CONFIG, cols: 2, rows: 2, rotation: 0 },
  });
  const forcedA4Port = forcedGridReport.options.find((o) => o.id === 'A4-portrait');
  const forcedA3Port = forcedGridReport.options.find((o) => o.id === 'A3-portrait');
  assert.ok(forcedA4Port && forcedA4Port.isValid === false);
  assert.ok(forcedA3Port && forcedA3Port.isValid === true && forcedA3Port.scalePercent === 100);
});

test('Phase 5: Supports custom paper candidates (e.g. US Letter) and preserves excludedPages sequence', () => {
  const letterSimple: SimpleConfig = {
    ...BASE_SIMPLE,
    finalPageSize: 'A6',
    printingPaper: 'custom',
    customPaperSizeMm: { width: 216, height: 279 },
  };
  const fullReport = evaluatePaperOptimisation({
    sourcePageCount: 10,
    simpleConfig: letterSimple,
    advancedConfig: { ...DEFAULT_ADVANCED_CONFIG, orientation: 'portrait' },
  });
  const reducedReport = evaluatePaperOptimisation({
    sourcePageCount: 10,
    simpleConfig: letterSimple,
    advancedConfig: { ...DEFAULT_ADVANCED_CONFIG, orientation: 'portrait' },
    sequenceOptions: { excludedPages: [9, 10] },
  });

  const fullCustom = fullReport.options.find((o) => o.id === 'custom-portrait');
  const reducedCustom = reducedReport.options.find((o) => o.id === 'custom-portrait');
  assert.ok(fullCustom && fullCustom.isValid);
  assert.ok(reducedCustom && reducedCustom.isValid);
  // US Letter (216x279mm) fits 2x1 A6 (296mm height prevents 2x2): 10 pages = 3 sheets -> 8 pages = 2 sheets
  assert.equal(fullCustom.physicalSheets, 3);
  assert.equal(reducedCustom.physicalSheets, 2);
  assert.equal(reducedCustom.isCurrent, true);
});
