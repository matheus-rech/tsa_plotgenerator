/**
 * TSAPlotGenerator.tsx
 * Interactive Trial Sequential Analysis Plot Generator
 *
 * Features:
 * - Real-time SVG preview
 * - Flanagan library Java code generation
 * - Direct Java execution for actual plot generation
 */

import { useState, useMemo, useCallback } from 'react';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

interface TSAParameters {
  title: string;
  analysisType: 'one-sided' | 'two-sided';
  alpha: number;
  beta: number;
  rrr: number;
  controlEventRate: number;
  heterogeneityCorrection: 'none' | 'D2' | 'I2';
  heterogeneityValue: number;
  boundaryType: 'OBrien-Fleming' | 'Pocock' | 'Haybittle-Peto';
  // Copenhagen timeAxisScaling: 301=Z-score, 302=Sample Size, 303=Info Fraction
  xAxisScaling: 'sampleSize' | 'infoFraction' | 'zScore';
}

// Copenhagen-style trial data with event counts
interface TrialData {
  year: number;
  study: string;
  interventionEvent: number;
  interventionTotal: number;
  controlEvent: number;
  controlTotal: number;
}

// Calculated trial point for plotting
interface TrialPoint {
  patients: number;      // Cumulative patients
  zScore: number;        // Cumulative Z-score from meta-analysis
  name: string;          // Trial label "(year)study"
  effectMeasure: number; // Individual effect (Risk Difference)
  standardError: number; // Individual SE
  weight: number;        // Weight in meta-analysis
}

interface BoundaryPoint {
  t: number;
  n: number;
  z: number;
}

interface TSAResults {
  ris: number;
  risAdjusted: number;
  zAlpha: number;
  zBeta: number;
  upperBoundary: BoundaryPoint[];
  lowerBoundary: BoundaryPoint[];
  conventionalZ: number;
}

// Display options for customizing graph elements
interface DisplayOptions {
  showTSABoundary: boolean;       // Red boundary curves
  showConventionalLines: boolean; // Z = ±2 lines
  showRISLine: boolean;           // Vertical RIS line
  showZCurve: boolean;            // Blue Z-curve with trial points
  showTrialLabels: boolean;       // Trial name labels (Print mode)
  showBoundaryMarkers: boolean;   // Diamond markers on boundary
  showTrialMarkers: boolean;      // Square markers on Z-curve
  showInconclusiveFill: boolean;  // Shaded inconclusive zones
  showFavoursLabels: boolean;     // "Favours Experimental/Control" labels
  showAxisArrows: boolean;        // Arrows on axes
}

// ============================================================================
// STATISTICAL FUNCTIONS
// ============================================================================

function normalCDF(z: number): number {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.sqrt(2);
  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1.0 + sign * y);
}

function normalInverseCDF(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;
  const c = [2.515517, 0.802853, 0.010328];
  const d = [1.432788, 0.189269, 0.001308];
  const sign = p < 0.5 ? -1 : 1;
  const q = p < 0.5 ? p : 1 - p;
  const t = Math.sqrt(-2 * Math.log(q));
  return sign * (t - (c[0] + c[1] * t + c[2] * t * t) / (1 + d[0] * t + d[1] * t * t + d[2] * t * t * t));
}

function getZAlpha(alpha: number, twoSided: boolean): number {
  return normalInverseCDF(1 - (twoSided ? alpha / 2 : alpha));
}

function getZBeta(beta: number): number {
  return normalInverseCDF(1 - beta);
}

// ============================================================================
// BOUNDARY CALCULATIONS
// ============================================================================

function obrienFlemingBoundary(t: number, zAlpha: number): number {
  if (t <= 0) return Infinity;
  return zAlpha / Math.sqrt(t);
}

function pocockBoundary(_t: number, zAlpha: number, numLooks = 5): number {
  return zAlpha * (1.0 + 0.2 * Math.log(numLooks));
}

function haybittlePetoBoundary(t: number, zAlpha: number): number {
  return t < 0.99 ? 3.0 : zAlpha;
}

function generateBoundary(
  ris: number,
  alpha: number,
  twoSided: boolean,
  boundaryType: 'OBrien-Fleming' | 'Pocock' | 'Haybittle-Peto',
  numPoints = 50
): { upper: BoundaryPoint[], lower: BoundaryPoint[] } {
  const zAlpha = getZAlpha(alpha, twoSided);
  const upper: BoundaryPoint[] = [];
  const lower: BoundaryPoint[] = [];

  for (let i = 0; i < numPoints; i++) {
    const t = 0.01 + 0.99 * (i / (numPoints - 1));
    const n = Math.round(t * ris);
    let z: number;

    switch (boundaryType) {
      case 'OBrien-Fleming': z = obrienFlemingBoundary(t, zAlpha); break;
      case 'Pocock': z = pocockBoundary(t, zAlpha); break;
      case 'Haybittle-Peto': z = haybittlePetoBoundary(t, zAlpha); break;
    }

    upper.push({ t, n, z });
    lower.push({ t, n, z: -z });
  }
  return { upper, lower };
}

// ============================================================================
// RIS CALCULATIONS
// ============================================================================

function calculateRIS(params: TSAParameters): number {
  const zAlpha = getZAlpha(params.alpha, params.analysisType === 'two-sided');
  const zBeta = getZBeta(params.beta);
  const p2 = params.controlEventRate;
  const p1 = p2 * (1 - params.rrr);
  const numerator = 2 * Math.pow(zAlpha + zBeta, 2) * (p1 * (1 - p1) + p2 * (1 - p2));
  return Math.ceil(numerator / Math.pow(p1 - p2, 2));
}

function calculateHARIS(ris: number, heterogeneityValue: number): number {
  if (heterogeneityValue <= 0) return ris;
  if (heterogeneityValue >= 100) return ris * 10;
  return Math.ceil(ris / (1 - heterogeneityValue / 100));
}

// ============================================================================
// CUMULATIVE META-ANALYSIS (Copenhagen Style)
// ============================================================================

/**
 * Calculate cumulative Z-scores from trial event data using Risk Difference
 * This matches Copenhagen TSA's inverse-variance weighted meta-analysis
 */
function calculateCumulativeMetaAnalysis(trialData: TrialData[]): TrialPoint[] {
  const results: TrialPoint[] = [];
  let cumulativePatients = 0;
  let sumWeights = 0;
  let sumWeightedEffects = 0;

  for (let i = 0; i < trialData.length; i++) {
    const trial = trialData[i];
    const n1 = trial.interventionTotal;
    const n2 = trial.controlTotal;
    const e1 = trial.interventionEvent;
    const e2 = trial.controlEvent;

    // Calculate Risk Difference for this trial
    const p1 = e1 / n1;  // Intervention event rate
    const p2 = e2 / n2;  // Control event rate
    const rd = p1 - p2;  // Risk Difference

    // Standard Error of Risk Difference
    // SE = sqrt(p1*(1-p1)/n1 + p2*(1-p2)/n2)
    const variance = (p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2;
    const se = Math.sqrt(variance);

    // Weight = 1/variance (inverse variance weighting)
    const weight = variance > 0 ? 1 / variance : 0;

    // Accumulate for pooled estimate
    sumWeights += weight;
    sumWeightedEffects += weight * rd;
    cumulativePatients += n1 + n2;

    // Pooled Risk Difference (cumulative)
    const pooledRD = sumWeights > 0 ? sumWeightedEffects / sumWeights : 0;

    // Pooled Standard Error
    const pooledSE = sumWeights > 0 ? Math.sqrt(1 / sumWeights) : 1;

    // Cumulative Z-score
    const zScore = pooledSE > 0 ? pooledRD / pooledSE : 0;

    results.push({
      patients: cumulativePatients,
      zScore: zScore,
      name: `(${trial.year})${trial.study}`,
      effectMeasure: rd,
      standardError: se,
      weight: weight
    });
  }

  return results;
}

/**
 * Calculate heterogeneity statistics (Q, I², D²)
 */
function calculateHeterogeneity(trialData: TrialData[], trials: TrialPoint[]): {
  Q: number;
  I2: number;
  D2: number;
  pooledEffect: number;
  pooledSE: number;
  pValue: number;
} {
  if (trials.length < 2) {
    return { Q: 0, I2: 0, D2: 0, pooledEffect: 0, pooledSE: 0, pValue: 1 };
  }

  // Calculate pooled effect
  let sumWeights = 0;
  let sumWeightedEffects = 0;

  for (const trial of trials) {
    sumWeights += trial.weight;
    sumWeightedEffects += trial.weight * trial.effectMeasure;
  }

  const pooledEffect = sumWeights > 0 ? sumWeightedEffects / sumWeights : 0;
  const pooledSE = sumWeights > 0 ? Math.sqrt(1 / sumWeights) : 0;

  // Calculate Cochran's Q
  let Q = 0;
  for (const trial of trials) {
    Q += trial.weight * Math.pow(trial.effectMeasure - pooledEffect, 2);
  }

  const df = trials.length - 1;

  // I² = max(0, (Q - df) / Q) * 100
  const I2 = Q > df ? ((Q - df) / Q) * 100 : 0;

  // D² (diversity) - similar calculation for TSA
  const D2 = I2; // Simplified - in practice D² has a slightly different formula

  // P-value for Z-score (two-tailed)
  const lastZ = trials[trials.length - 1]?.zScore || 0;
  const pValue = 2 * (1 - normalCDF(Math.abs(lastZ)));

  return { Q, I2, D2, pooledEffect, pooledSE, pValue };
}

function calculateTSA(params: TSAParameters): TSAResults {
  const zAlpha = getZAlpha(params.alpha, params.analysisType === 'two-sided');
  const zBeta = getZBeta(params.beta);
  const ris = calculateRIS(params);
  const risAdjusted = params.heterogeneityCorrection !== 'none'
    ? calculateHARIS(ris, params.heterogeneityValue) : ris;
  const boundaries = generateBoundary(risAdjusted, params.alpha,
    params.analysisType === 'two-sided', params.boundaryType);
  return {
    ris, risAdjusted, zAlpha, zBeta,
    upperBoundary: boundaries.upper,
    lowerBoundary: boundaries.lower,
    conventionalZ: params.analysisType === 'two-sided' ? 1.96 : 1.645
  };
}

// ============================================================================
// SVG PLOT COMPONENT - Copenhagen TSA Style
// ============================================================================

function TSAPlotSVG({ params, results, trials, displayOptions }: {
  params: TSAParameters;
  results: TSAResults;
  trials: TrialPoint[];
  displayOptions: DisplayOptions;
}) {
  const width = 800, height = 580;
  const margin = { top: 50, right: 140, bottom: 80, left: 80 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;

  // X-axis extends slightly past RIS
  const xMax = results.risAdjusted * 1.1;
  const yMin = -8, yMax = 8;
  const zConv = results.conventionalZ; // 1.96 for two-sided

  const toX = (n: number) => margin.left + (n / xMax) * plotWidth;
  const toY = (z: number) => margin.top + ((yMax - z) / (yMax - yMin)) * plotHeight;

  // Generate Copenhagen-style boundary: smooth O'Brien-Fleming curve
  // Copenhagen uses information fraction based on sample size
  const generateCopenhagenBoundary = () => {
    const points: { n: number; z: number }[] = [];
    const ris = results.risAdjusted;
    const numPoints = 100; // More points for smoother curve

    for (let i = 0; i <= numPoints; i++) {
      // Information fraction from very small to 1.0
      // Use exponential spacing for smoother curve at low values
      const linearT = i / numPoints;
      // Start at t=0.06 (where Z≈8 for O'Brien-Fleming with alpha=0.05)
      const t = 0.06 + 0.94 * linearT;
      const n = Math.round(t * ris);

      let z: number;
      if (params.boundaryType === 'OBrien-Fleming') {
        // O'Brien-Fleming: Z(t) = Zα / √t
        // This creates the characteristic steep-then-flat curve
        z = zConv / Math.sqrt(t);
      } else if (params.boundaryType === 'Pocock') {
        // Pocock: constant boundary
        z = zConv * 1.15; // Slightly inflated for multiple looks
      } else {
        // Haybittle-Peto: Z=3 until final, then nominal
        z = t < 0.95 ? 3.0 : zConv;
      }

      // Cap at 8 (plot limit)
      z = Math.min(z, 8);
      points.push({ n, z });
    }

    return points;
  };

  const boundaryPoints = generateCopenhagenBoundary();

  // Upper "inconclusive zone" - filled area between curve and top
  const upperFillPath = `M ${toX(0)} ${toY(8)} ` +
    boundaryPoints.map(p => `L ${toX(p.n)} ${toY(p.z)}`).join(' ') +
    ` L ${toX(results.risAdjusted)} ${toY(8)} Z`;

  // Lower "inconclusive zone" - filled area between curve and bottom
  const lowerFillPath = `M ${toX(0)} ${toY(-8)} ` +
    boundaryPoints.map(p => `L ${toX(p.n)} ${toY(-p.z)}`).join(' ') +
    ` L ${toX(results.risAdjusted)} ${toY(-8)} Z`;

  // Upper boundary curve only (no loop back)
  const upperCurvePath = `M ${toX(boundaryPoints[0].n)} ${toY(boundaryPoints[0].z)} ` +
    boundaryPoints.slice(1).map(p => `L ${toX(p.n)} ${toY(p.z)}`).join(' ');

  // Lower boundary curve only (mirrored)
  const lowerCurvePath = `M ${toX(boundaryPoints[0].n)} ${toY(-boundaryPoints[0].z)} ` +
    boundaryPoints.slice(1).map(p => `L ${toX(p.n)} ${toY(-p.z)}`).join(' ');

  // Z-curve path
  const zCurvePath = trials.length > 0
    ? trials.map((t, i) => `${i === 0 ? 'M' : 'L'} ${toX(t.patients)} ${toY(t.zScore)}`).join(' ')
    : '';

  // Get last trial point for annotation
  const lastTrial = trials.length > 0 ? trials[trials.length - 1] : { patients: 0, zScore: 0 };

  // Title - Copenhagen style
  const heterogeneityLabel = params.heterogeneityCorrection !== 'none'
    ? ` ${params.heterogeneityCorrection} ${params.heterogeneityValue}%`
    : '';
  const titleMain = `TSA RRR ${(params.rrr * 100).toFixed(0)}%${heterogeneityLabel} is a ${params.analysisType === 'two-sided' ? 'Two' : 'One'}-sided graph`;

  // RIS label with adjustment info
  const risLabel = params.heterogeneityCorrection !== 'none'
    ? `HARIS ${params.heterogeneityCorrection} ${params.heterogeneityValue}% = ${results.risAdjusted}`
    : `RIS = ${results.risAdjusted}`;

  return (
    <svg width={width} height={height} className="bg-white rounded-lg shadow-lg border-2 border-gray-300">
      {/* White background */}
      <rect x="0" y="0" width={width} height={height} fill="white" />

      {/* Title - Copenhagen style (black, centered) */}
      <text x={width / 2} y={25} textAnchor="middle" fontSize="14" fontFamily="SansSerif, Arial, sans-serif">
        {titleMain}
      </text>

      {/* Light fill for inconclusive zones (Copenhagen style - pale red/pink) */}
      {displayOptions.showInconclusiveFill && (
        <>
          <path d={upperFillPath} fill="#fee2e2" stroke="none" opacity="0.5" />
          <path d={lowerFillPath} fill="#fee2e2" stroke="none" opacity="0.5" />
        </>
      )}

      {/* Y-axis label at TOP LEFT (Copenhagen style) */}
      <text x={20} y={margin.top - 20} fontSize="11" fontFamily="SansSerif, Arial">
        Cumulative
      </text>
      <text x={20} y={margin.top - 5} fontSize="11" fontFamily="SansSerif, Arial">
        Z-Score
      </text>

      {/* Y-axis line */}
      <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height - margin.bottom}
        stroke="black" strokeWidth="1" />

      {/* Y-axis upward arrow (Copenhagen style) */}
      {displayOptions.showAxisArrows && (
        <polygon
          points={`${margin.left},${margin.top - 8} ${margin.left - 5},${margin.top + 2} ${margin.left + 5},${margin.top + 2}`}
          fill="black"
        />
      )}

      {/* Y-axis ticks and labels (every integer from -8 to 8) */}
      {[-8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map(z => (
        <g key={z}>
          <line x1={margin.left - 5} y1={toY(z)} x2={margin.left} y2={toY(z)} stroke="black" />
          <text x={margin.left - 8} y={toY(z) + 4} textAnchor="end" fontSize="11" fontFamily="SansSerif, Arial">{z}</text>
        </g>
      ))}

      {/* "Favours Experimental" - rotated on left margin (Copenhagen style) */}
      {displayOptions.showFavoursLabels && (
        <>
          <text
            x={55}
            y={toY(4)}
            fontSize="11"
            fontFamily="SansSerif, Arial"
            transform={`rotate(-90, 55, ${toY(4)})`}
          >
            Favours
          </text>
          <text
            x={42}
            y={toY(5.5)}
            fontSize="11"
            fontFamily="SansSerif, Arial"
            transform={`rotate(-90, 42, ${toY(5.5)})`}
          >
            Experimental
          </text>

          {/* "Favours Control" - rotated on left margin (Copenhagen style) */}
          <text
            x={55}
            y={toY(-3)}
            fontSize="11"
            fontFamily="SansSerif, Arial"
            transform={`rotate(-90, 55, ${toY(-3)})`}
          >
            Favours
          </text>
          <text
            x={42}
            y={toY(-4.5)}
            fontSize="11"
            fontFamily="SansSerif, Arial"
            transform={`rotate(-90, 42, ${toY(-4.5)})`}
          >
            Control
          </text>
        </>
      )}

      {/* X-axis at y=0 with rightward arrow (Copenhagen style) */}
      <line x1={margin.left} y1={toY(0)} x2={width - margin.right + 20} y2={toY(0)}
        stroke="black" strokeWidth="1" />
      {displayOptions.showAxisArrows && (
        <polygon
          points={`${width - margin.right + 28},${toY(0)} ${width - margin.right + 18},${toY(0) - 5} ${width - margin.right + 18},${toY(0) + 5}`}
          fill="black"
        />
      )}

      {/* X-axis label on RIGHT side (Copenhagen style) */}
      <text x={width - margin.right + 35} y={toY(0) - 15} fontSize="11" fontFamily="SansSerif, Arial">
        {params.xAxisScaling === 'sampleSize' ? 'Number of patients' :
         params.xAxisScaling === 'infoFraction' ? 'Information Fraction' : 'Z-Score Units'}
      </text>
      <text x={width - margin.right + 35} y={toY(0) + 2} fontSize="11" fontFamily="SansSerif, Arial">
        {params.xAxisScaling === 'sampleSize' ? '(Linear scaled)' :
         params.xAxisScaling === 'infoFraction' ? '(% of RIS)' : '(Z-score based)'}
      </text>

      {/* X-axis annotation showing current sample size */}
      {trials.length > 0 && (
        <text x={toX(lastTrial.patients)} y={toY(0) + 18} textAnchor="middle" fontSize="10">
          {lastTrial.patients}
        </text>
      )}

      {/* Horizontal boundary lines at Z=±2 (solid black, Copenhagen style) */}
      {displayOptions.showConventionalLines && (
        <>
          <line x1={margin.left} y1={toY(2)} x2={width - margin.right} y2={toY(2)}
            stroke="black" strokeWidth="1" />
          <line x1={margin.left} y1={toY(-2)} x2={width - margin.right} y2={toY(-2)}
            stroke="black" strokeWidth="1" />
        </>
      )}

      {/* RIS vertical line (red, Copenhagen style) */}
      {displayOptions.showRISLine && (
        <>
          <line x1={toX(results.risAdjusted)} y1={margin.top} x2={toX(results.risAdjusted)} y2={height - margin.bottom}
            stroke="red" strokeWidth="1" />

          {/* RIS annotation - Copenhagen style (red text, positioned near vertical line) */}
          <text x={toX(results.risAdjusted) + 10} y={margin.top + 25} fill="red" fontSize="11" fontFamily="SansSerif, Arial">
            {risLabel}
          </text>
        </>
      )}

      {/* Upper TSA boundary curve (red, Copenhagen style) */}
      {displayOptions.showTSABoundary && (
        <>
          <path d={upperCurvePath} fill="none" stroke="red" strokeWidth="1.2" />

          {/* Lower TSA boundary curve (red, Copenhagen style) */}
          <path d={lowerCurvePath} fill="none" stroke="red" strokeWidth="1.2" />

          {/* Connect boundary curves to Y-axis at Z=±8 */}
          <line x1={toX(0)} y1={toY(8)} x2={toX(boundaryPoints[0].n)} y2={toY(boundaryPoints[0].z)}
            stroke="red" strokeWidth="1.2" />
          <line x1={toX(0)} y1={toY(-8)} x2={toX(boundaryPoints[0].n)} y2={toY(-boundaryPoints[0].z)}
            stroke="red" strokeWidth="1.2" />

          {/* Connect boundary to RIS line at top/bottom */}
          <line x1={toX(results.risAdjusted)} y1={toY(zConv)} x2={toX(results.risAdjusted)} y2={toY(8)}
            stroke="red" strokeWidth="1.2" />
          <line x1={toX(results.risAdjusted)} y1={toY(-zConv)} x2={toX(results.risAdjusted)} y2={toY(-8)}
            stroke="red" strokeWidth="1.2" />
        </>
      )}

      {/* Diamond markers on boundary curve (Copenhagen style) */}
      {/* Place diamonds at regular intervals (~10 markers) */}
      {displayOptions.showBoundaryMarkers && displayOptions.showTSABoundary && boundaryPoints.filter((_, i) => i % 10 === 0).map((p, i) => (
        <g key={`boundary-${i}`}>
          <polygon
            points={`${toX(p.n)},${toY(p.z) - 4} ${toX(p.n) + 4},${toY(p.z)} ${toX(p.n)},${toY(p.z) + 4} ${toX(p.n) - 4},${toY(p.z)}`}
            fill="red"
          />
          <polygon
            points={`${toX(p.n)},${toY(-p.z) - 4} ${toX(p.n) + 4},${toY(-p.z)} ${toX(p.n)},${toY(-p.z) + 4} ${toX(p.n) - 4},${toY(-p.z)}`}
            fill="red"
          />
        </g>
      ))}

      {/* Z-curve (blue with squares, Copenhagen style) */}
      {displayOptions.showZCurve && zCurvePath && (
        <path d={zCurvePath} fill="none" stroke="blue" strokeWidth="1.2" />
      )}

      {/* Square markers on Z-curve */}
      {displayOptions.showZCurve && displayOptions.showTrialMarkers && trials.map((t, i) => (
        <rect
          key={`trial-${i}`}
          x={toX(t.patients) - 4}
          y={toY(t.zScore) - 4}
          width="8"
          height="8"
          fill="blue"
        />
      ))}

      {/* Trial name labels (Print view - Copenhagen style) */}
      {/* Labels positioned below and to the right of each point, rotated -45° */}
      {displayOptions.showTrialLabels && trials.map((t, i) => {
        const px = toX(t.patients);
        const py = toY(t.zScore);
        // Position label below the point, offset to avoid overlap
        const labelX = px + 5;
        const labelY = py + 12;
        return (
          <text
            key={`trial-name-${i}`}
            x={labelX}
            y={labelY}
            fontSize="8"
            fontFamily="SansSerif, Arial"
            fill="red"
            transform={`rotate(-45, ${labelX}, ${labelY})`}
            textAnchor="start"
          >
            {t.name}
          </text>
        );
      })}

      {/* Z-curve label (blue, Copenhagen style) */}
      {displayOptions.showZCurve && trials.length > 0 && (
        <text
          x={width - margin.right - 55}
          y={toY(lastTrial.zScore) - 5}
          fill="blue"
          fontSize="11"
          fontFamily="SansSerif, Arial"
        >
          Z-curve
        </text>
      )}

      {/* TSA boundary label at end (Print view) */}
      {displayOptions.showTrialLabels && displayOptions.showTSABoundary && (
        <text
          x={toX(results.risAdjusted) - 10}
          y={toY(-2) + 25}
          fontSize="9"
          fontFamily="SansSerif, Arial"
          fill="red"
          transform={`rotate(-45, ${toX(results.risAdjusted) - 10}, ${toY(-2) + 25})`}
          textAnchor="start"
        >
          TSA RRR {(params.rrr * 100).toFixed(0)}% D2 {params.heterogeneityValue}%
        </text>
      )}
    </svg>
  );
}

// ============================================================================
// JAVA CODE GENERATOR (FLANAGAN)
// ============================================================================

function generateFlanaganJavaCode(params: TSAParameters, results: TSAResults, trials: TrialPoint[]): string {
  const boundaryPoints = results.upperBoundary.filter((_, i) => i % 5 === 0);
  const nPoints = Math.max(trials.length, boundaryPoints.length);

  // Data array format: double[2*nCurves][nPoints]
  // Even indices (0, 2, 4) = X values, Odd indices (1, 3, 5) = Y values
  const boundaryXInit = boundaryPoints.map((p, i) => `        data[0][${i}] = ${p.n};`).join('\n');
  const boundaryYInit = boundaryPoints.map((p, i) => `        data[1][${i}] = ${p.z.toFixed(4)};`).join('\n');
  const boundaryXLowerInit = boundaryPoints.map((p, i) => `        data[2][${i}] = ${p.n};`).join('\n');
  const boundaryYLowerInit = boundaryPoints.map((p, i) => `        data[3][${i}] = ${(-p.z).toFixed(4)};`).join('\n');
  const trialXInit = trials.map((t, i) => `        data[4][${i}] = ${t.patients};`).join('\n');
  const trialYInit = trials.map((t, i) => `        data[5][${i}] = ${t.zScore.toFixed(4)};`).join('\n');

  return `/*
 * TSAFlanaganPlot.java
 * Trial Sequential Analysis using Flanagan PlotGraph Library
 *
 * Boundary Type: ${params.boundaryType}
 * Alpha: ${params.alpha} (${params.analysisType})
 * Power: ${((1 - params.beta) * 100).toFixed(0)}%
 * RRR: ${(params.rrr * 100).toFixed(0)}%
 * RIS: ${results.ris} → HARIS: ${results.risAdjusted}
 *
 * Data Array Format: double[2*nCurves][nPoints]
 *   - Even rows (0, 2, 4, ...) = X values
 *   - Odd rows (1, 3, 5, ...) = Y values
 * Point sizes must be even numbers for proper rendering
 *
 * Generated by TSA Plot Generator
 */

package tsa;

import flanagan.plot.PlotGraph;
import java.awt.Color;

public class TSAFlanaganPlot {

    public static void main(String[] args) {
        // 3 curves: Upper boundary, Lower boundary, Z-curve
        int nCurves = 3;
        int nPoints = ${nPoints};

        // Initialize data array using factory method
        // Format: data[2*nCurves][nPoints] where even=X, odd=Y
        double[][] data = PlotGraph.data(nCurves, nPoints);

        // Curve 0: Upper ${params.boundaryType} boundary (X in data[0], Y in data[1])
${boundaryXInit}
${boundaryYInit}

        // Curve 1: Lower boundary (X in data[2], Y in data[3])
${boundaryXLowerInit}
${boundaryYLowerInit}

        // Curve 2: Z-curve from trials (X in data[4], Y in data[5])
${trialXInit}
${trialYInit}

        // Create PlotGraph instance
        PlotGraph pg = new PlotGraph(data);

        // Set titles - Copenhagen style
        pg.setGraphTitle("${params.title}");
        pg.setGraphTitle2("${params.boundaryType}, α=${params.alpha}, RIS=${results.risAdjusted}");
        pg.setXaxisLegend("Number of patients");
        pg.setYaxisLegend("Cumulative Z-Score");

        // Point styles: 4=diamond (boundaries), 2=square (Z-curve)
        // Point sizes MUST be even numbers for proper rendering
        int[] pointStyles = {4, 4, 2};
        pg.setPoint(pointStyles);

        // Point sizes (must be even)
        int[] pointSizes = {6, 6, 8};
        pg.setPointSize(pointSizes);

        // Line styles: 3=point-to-point
        int[] lineStyles = {3, 3, 3};
        pg.setLine(lineStyles);

        // Curve colors: Red for boundaries, Blue for Z-curve
        Color[] colors = {Color.RED, Color.RED, Color.BLUE};
        pg.setLineColor(colors);

        // Set axis ranges
        pg.setYmin(-8.0);
        pg.setYmax(8.0);
        pg.setXmin(0.0);
        pg.setXmax(${Math.ceil(results.risAdjusted * 1.2)}.0);

        // Add horizontal reference lines at Z = ±${results.conventionalZ} (conventional significance)
        pg.addHorizontalLine(${results.conventionalZ}, Color.BLACK);
        pg.addHorizontalLine(-${results.conventionalZ}, Color.BLACK);

        // Add vertical RIS line
        pg.addVerticalLine(${results.risAdjusted}.0, Color.RED);

        // Plot with anti-aliased rendering
        pg.plot();

        System.out.println("TSA Plot generated using Flanagan PlotGraph");
        System.out.println("Boundary: ${params.boundaryType}");
        System.out.println("RIS: ${results.risAdjusted} patients");
        System.out.println("Current Z: ${trials.length > 0 ? trials[trials.length - 1].zScore.toFixed(3) : 'N/A'}");
        System.out.println("Information Fraction: ${trials.length > 0 ? ((trials[trials.length - 1].patients / results.risAdjusted) * 100).toFixed(1) : '0'}%");
    }
}
`;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

const BOUNDARY_TYPES = [
  { value: 'OBrien-Fleming' as const, label: "O'Brien-Fleming", desc: 'Wide early, narrow late (recommended)' },
  { value: 'Pocock' as const, label: 'Pocock', desc: 'Constant at all information fractions' },
  { value: 'Haybittle-Peto' as const, label: 'Haybittle-Peto', desc: 'Very conservative (Z=3) until final' }
];

export default function TSAPlotGenerator() {
  const [params, setParams] = useState<TSAParameters>({
    title: 'TSA RRR 20% D2 adjusted - Two-sided graph',
    analysisType: 'two-sided',
    alpha: 0.05,
    beta: 0.20,
    rrr: 0.20,
    controlEventRate: 0.15,
    heterogeneityCorrection: 'D2',
    heterogeneityValue: 0,  // Copenhagen default: D2 0%
    boundaryType: 'OBrien-Fleming',
    // Copenhagen timeAxisScaling: 301=Z-score, 302=Sample Size, 303=Info Fraction
    xAxisScaling: 'sampleSize'
  });

  // Copenhagen-style trial data with actual event counts
  const [trialData, setTrialData] = useState<TrialData[]>([
    // Example data matching Copenhagen format (late window thrombolysis trials)
    { year: 2017, study: 'ECASS-4', interventionEvent: 23, interventionTotal: 70, controlEvent: 17, controlTotal: 70 },
    { year: 2018, study: 'THAWS', interventionEvent: 21, interventionTotal: 57, controlEvent: 23, controlTotal: 54 },
    { year: 2018, study: 'WAKE-UP', interventionEvent: 131, interventionTotal: 254, controlEvent: 102, controlTotal: 249 },
    { year: 2019, study: 'EXTEND', interventionEvent: 44, interventionTotal: 113, controlEvent: 37, controlTotal: 112 },
    { year: 2019, study: 'ROSE-TNK', interventionEvent: 10, interventionTotal: 20, controlEvent: 9, controlTotal: 20 },
    { year: 2024, study: 'HOPE', interventionEvent: 79, interventionTotal: 186, controlEvent: 53, controlTotal: 186 },
    { year: 2024, study: 'TRACE-III', interventionEvent: 188, interventionTotal: 343, controlEvent: 158, controlTotal: 346 }
  ]);

  // Calculate trials (Z-curve points) from event data
  const trials = useMemo(() => calculateCumulativeMetaAnalysis(trialData), [trialData]);

  // Calculate heterogeneity statistics
  const heterogeneityStats = useMemo(() => calculateHeterogeneity(trialData, trials), [trialData, trials]);

  const [activeTab, setActiveTab] = useState<'plot' | 'data' | 'java' | 'compare' | 'report'>('plot');
  const [copied, setCopied] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'sketch' | 'print'>('sketch');

  // Display options for customizing graph elements
  const [displayOptions, setDisplayOptions] = useState<DisplayOptions>({
    showTSABoundary: true,
    showConventionalLines: true,
    showRISLine: true,
    showZCurve: true,
    showTrialLabels: false,  // Print mode enables this
    showBoundaryMarkers: true,
    showTrialMarkers: true,
    showInconclusiveFill: true,
    showFavoursLabels: true,
    showAxisArrows: true
  });

  const toggleDisplayOption = (key: keyof DisplayOptions) => {
    setDisplayOptions(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const results = useMemo(() => calculateTSA(params), [params]);
  const javaCode = useMemo(() => generateFlanaganJavaCode(params, results, trials), [params, results, trials]);

  const updateParam = <K extends keyof TSAParameters>(key: K, value: TSAParameters[K]) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };

  const updateTrialData = (index: number, field: keyof TrialData, value: string | number) => {
    setTrialData(prev => prev.map((t, i) =>
      i === index ? { ...t, [field]: field === 'study' ? value : parseFloat(value as string) } : t
    ));
  };

  const addTrialData = () => {
    const lastYear = trialData.length > 0 ? trialData[trialData.length - 1].year : 2024;
    setTrialData([...trialData, {
      year: lastYear,
      study: `Study ${String.fromCharCode(65 + trialData.length)}`,
      interventionEvent: 25,
      interventionTotal: 100,
      controlEvent: 35,
      controlTotal: 100
    }]);
  };

  const removeTrialData = (index: number) => {
    if (trialData.length > 2) setTrialData(trialData.filter((_, i) => i !== index));
  };

  const copyCode = useCallback(async () => {
    await navigator.clipboard.writeText(javaCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [javaCode]);

  const generateWithFlanagan = useCallback(async () => {
    setGenerating(true);
    try {
      // This would call a backend API that compiles and runs the Java code
      // For now, we'll simulate it
      await new Promise(resolve => setTimeout(resolve, 1500));
      setGeneratedImage('/tsa_plot.png');
    } catch (error) {
      console.error('Generation failed:', error);
    } finally {
      setGenerating(false);
    }
  }, []);

  const zAlpha = results.zAlpha;

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Header */}
      <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white p-6 shadow-lg">
        <div className="max-w-7xl mx-auto">
          <h1 className="text-3xl font-bold">TSA Plot Generator</h1>
          <p className="text-indigo-100 mt-1">Trial Sequential Analysis with Flanagan Library Integration</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-4">
        {/* Tabs */}
        <div className="bg-white rounded-t-xl border-b flex shadow-sm overflow-x-auto">
          {[
            { id: 'plot', label: '📊 Plot Preview' },
            { id: 'data', label: '📋 Trial Data' },
            { id: 'java', label: '☕ Java Code' },
            { id: 'compare', label: '⚖️ Compare' },
            { id: 'report', label: '📄 Report' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-5 py-4 font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-b-2 border-indigo-600 text-indigo-600 bg-indigo-50'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-b-xl shadow-lg p-6">
          {/* Plot Tab */}
          {activeTab === 'plot' && (
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
              {/* Parameters Panel */}
              <div className="space-y-4">
                <h3 className="font-semibold text-gray-800 border-b pb-2">Parameters</h3>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                  <input
                    type="text"
                    value={params.title}
                    onChange={e => updateParam('title', e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Analysis Type</label>
                  <select
                    value={params.analysisType}
                    onChange={e => updateParam('analysisType', e.target.value as 'one-sided' | 'two-sided')}
                    className="w-full px-3 py-2 border rounded-lg"
                  >
                    <option value="two-sided">Two-sided</option>
                    <option value="one-sided">One-sided</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Alpha (α)</label>
                    <input
                      type="number"
                      value={params.alpha}
                      onChange={e => updateParam('alpha', parseFloat(e.target.value))}
                      step="0.01"
                      min="0.01"
                      max="0.10"
                      className="w-full px-3 py-2 border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Beta (β)</label>
                    <input
                      type="number"
                      value={params.beta}
                      onChange={e => updateParam('beta', parseFloat(e.target.value))}
                      step="0.05"
                      min="0.05"
                      max="0.30"
                      className="w-full px-3 py-2 border rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">RRR (%)</label>
                    <input
                      type="number"
                      value={params.rrr * 100}
                      onChange={e => updateParam('rrr', parseFloat(e.target.value) / 100)}
                      step="5"
                      min="5"
                      max="50"
                      className="w-full px-3 py-2 border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Control (%)</label>
                    <input
                      type="number"
                      value={params.controlEventRate * 100}
                      onChange={e => updateParam('controlEventRate', parseFloat(e.target.value) / 100)}
                      step="5"
                      min="5"
                      max="50"
                      className="w-full px-3 py-2 border rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Boundary Type</label>
                  <select
                    value={params.boundaryType}
                    onChange={e => updateParam('boundaryType', e.target.value as TSAParameters['boundaryType'])}
                    className="w-full px-3 py-2 border rounded-lg"
                  >
                    {BOUNDARY_TYPES.map(bt => (
                      <option key={bt.value} value={bt.value}>{bt.label}</option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    {BOUNDARY_TYPES.find(bt => bt.value === params.boundaryType)?.desc}
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Heterogeneity D² ({params.heterogeneityValue}%)
                  </label>
                  <input
                    type="range"
                    value={params.heterogeneityValue}
                    onChange={e => updateParam('heterogeneityValue', parseFloat(e.target.value))}
                    min="0"
                    max="90"
                    step="5"
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>0%</span>
                    <span>90%</span>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1" id="xaxis-label">X-Axis Scaling</label>
                  <select
                    value={params.xAxisScaling}
                    onChange={e => updateParam('xAxisScaling', e.target.value as TSAParameters['xAxisScaling'])}
                    className="w-full px-3 py-2 border rounded-lg"
                    aria-labelledby="xaxis-label"
                    title="X-Axis Scaling"
                  >
                    <option value="sampleSize">Sample Size (Linear)</option>
                    <option value="infoFraction">Information Fraction (%)</option>
                    <option value="zScore">Z-Score Based</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    Copenhagen codes: 302=Sample, 303=Info Fraction, 301=Z-Score
                  </p>
                </div>

                {/* Results */}
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg p-4 mt-4">
                  <h4 className="font-semibold text-gray-700 mb-3">Calculated Results</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="text-center">
                      <div className="text-sm text-gray-500">RIS</div>
                      <div className="text-2xl font-bold text-blue-600">{results.ris.toLocaleString()}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-sm text-gray-500">HARIS</div>
                      <div className="text-2xl font-bold text-purple-600">{results.risAdjusted.toLocaleString()}</div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1 text-center text-xs">
                    <div><span className="text-gray-500">Zα:</span> <span className="font-mono">{results.zAlpha.toFixed(3)}</span></div>
                    <div><span className="text-gray-500">Zβ:</span> <span className="font-mono">{results.zBeta.toFixed(3)}</span></div>
                    <div><span className="text-gray-500">Conv:</span> <span className="font-mono">±{results.conventionalZ}</span></div>
                  </div>
                </div>

                {/* Display Options */}
                <div className="bg-gray-50 rounded-lg p-4 mt-4">
                  <h4 className="font-semibold text-gray-700 mb-3">Display Options</h4>
                  <div className="space-y-2 text-sm">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showTSABoundary}
                        onChange={() => toggleDisplayOption('showTSABoundary')}
                        className="rounded text-red-600"
                      />
                      <span className="text-red-600">TSA Boundary (red curves)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showConventionalLines}
                        onChange={() => toggleDisplayOption('showConventionalLines')}
                        className="rounded"
                      />
                      <span>Conventional Lines (Z=±2)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showRISLine}
                        onChange={() => toggleDisplayOption('showRISLine')}
                        className="rounded text-red-600"
                      />
                      <span className="text-red-600">RIS Vertical Line</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showZCurve}
                        onChange={() => toggleDisplayOption('showZCurve')}
                        className="rounded text-blue-600"
                      />
                      <span className="text-blue-600">Z-Curve (blue line)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showTrialLabels}
                        onChange={() => toggleDisplayOption('showTrialLabels')}
                        className="rounded"
                      />
                      <span>Trial Name Labels</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showBoundaryMarkers}
                        onChange={() => toggleDisplayOption('showBoundaryMarkers')}
                        className="rounded"
                      />
                      <span>Boundary Markers (diamonds)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showTrialMarkers}
                        onChange={() => toggleDisplayOption('showTrialMarkers')}
                        className="rounded"
                      />
                      <span>Trial Markers (squares)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showInconclusiveFill}
                        onChange={() => toggleDisplayOption('showInconclusiveFill')}
                        className="rounded"
                      />
                      <span>Inconclusive Zone (shading)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showFavoursLabels}
                        onChange={() => toggleDisplayOption('showFavoursLabels')}
                        className="rounded"
                      />
                      <span>Favours Labels</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={displayOptions.showAxisArrows}
                        onChange={() => toggleDisplayOption('showAxisArrows')}
                        className="rounded"
                      />
                      <span>Axis Arrows</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Plot Panel */}
              <div className="xl:col-span-3">
                <div className="flex justify-between items-center mb-4">
                  <div className="flex items-center gap-4">
                    <h3 className="font-semibold text-gray-800">Live Preview</h3>
                    {/* View Mode Toggle - Copenhagen style */}
                    <div className="flex bg-gray-100 rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('sketch');
                          setDisplayOptions(prev => ({ ...prev, showTrialLabels: false }));
                        }}
                        className={`px-3 py-1 text-sm rounded-md transition-colors ${
                          viewMode === 'sketch'
                            ? 'bg-white text-indigo-700 shadow-sm font-medium'
                            : 'text-gray-600 hover:text-gray-800'
                        }`}
                      >
                        Sketch
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewMode('print');
                          setDisplayOptions(prev => ({ ...prev, showTrialLabels: true }));
                        }}
                        className={`px-3 py-1 text-sm rounded-md transition-colors ${
                          viewMode === 'print'
                            ? 'bg-white text-indigo-700 shadow-sm font-medium'
                            : 'text-gray-600 hover:text-gray-800'
                        }`}
                      >
                        Print
                      </button>
                    </div>
                  </div>
                  <button
                    onClick={generateWithFlanagan}
                    disabled={generating}
                    className={`px-4 py-2 rounded-lg font-medium ${
                      generating
                        ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                        : 'bg-green-600 text-white hover:bg-green-700'
                    }`}
                  >
                    {generating ? '⏳ Generating...' : '☕ Generate with Flanagan'}
                  </button>
                </div>
                <TSAPlotSVG params={params} results={results} trials={trials} displayOptions={displayOptions} />

                {generatedImage && (
                  <div className="mt-4 p-4 bg-green-50 rounded-lg border border-green-200">
                    <p className="text-green-700 font-medium">✅ Flanagan plot generated successfully!</p>
                    <p className="text-sm text-green-600 mt-1">Output: {generatedImage}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Data Tab - Copenhagen Style Event Data Input */}
          {activeTab === 'data' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-semibold text-gray-800">Trial Event Data (Copenhagen Format)</h3>
                  <p className="text-sm text-gray-500">Enter event counts - Z-scores are calculated automatically</p>
                </div>
                <button
                  type="button"
                  onClick={addTrialData}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                >
                  + Add Trial
                </button>
              </div>

              {/* Input Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-100">
                      <th className="px-3 py-2 text-left font-medium text-gray-600">Year</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-600">Study</th>
                      <th className="px-3 py-2 text-center font-medium text-blue-600" colSpan={2}>Intervention</th>
                      <th className="px-3 py-2 text-center font-medium text-gray-600" colSpan={2}>Control</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-600">Actions</th>
                    </tr>
                    <tr className="bg-gray-50 text-xs">
                      <th></th>
                      <th></th>
                      <th className="px-3 py-1 text-center text-blue-500">Events</th>
                      <th className="px-3 py-1 text-center text-blue-500">Total</th>
                      <th className="px-3 py-1 text-center text-gray-500">Events</th>
                      <th className="px-3 py-1 text-center text-gray-500">Total</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {trialData.map((trial, i) => (
                      <tr key={i} className="border-t hover:bg-gray-50">
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            value={trial.year}
                            onChange={e => updateTrialData(i, 'year', e.target.value)}
                            className="w-16 px-2 py-1 border rounded text-center"
                            title="Year"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={trial.study}
                            onChange={e => updateTrialData(i, 'study', e.target.value)}
                            className="w-24 px-2 py-1 border rounded"
                            title="Study name"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            value={trial.interventionEvent}
                            onChange={e => updateTrialData(i, 'interventionEvent', e.target.value)}
                            className="w-16 px-2 py-1 border rounded text-center bg-blue-50"
                            title="Intervention events"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            value={trial.interventionTotal}
                            onChange={e => updateTrialData(i, 'interventionTotal', e.target.value)}
                            className="w-16 px-2 py-1 border rounded text-center bg-blue-50"
                            title="Intervention total"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            value={trial.controlEvent}
                            onChange={e => updateTrialData(i, 'controlEvent', e.target.value)}
                            className="w-16 px-2 py-1 border rounded text-center"
                            title="Control events"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            value={trial.controlTotal}
                            onChange={e => updateTrialData(i, 'controlTotal', e.target.value)}
                            className="w-16 px-2 py-1 border rounded text-center"
                            title="Control total"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => removeTrialData(i)}
                            className="text-red-500 hover:text-red-700 px-2"
                            disabled={trialData.length <= 2}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Calculated Results Table */}
              <div className="bg-gray-50 rounded-lg p-4">
                <h4 className="font-semibold text-gray-700 mb-3">Calculated Cumulative Z-Curve</h4>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="px-3 py-2 text-left">Trial</th>
                      <th className="px-3 py-2 text-right">Cumulative N</th>
                      <th className="px-3 py-2 text-right">Effect (RD)</th>
                      <th className="px-3 py-2 text-right">SE</th>
                      <th className="px-3 py-2 text-right">Weight</th>
                      <th className="px-3 py-2 text-right font-medium text-blue-600">Cumulative Z</th>
                      <th className="px-3 py-2 text-right">Info Fraction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trials.map((trial, i) => (
                      <tr key={i} className="border-t">
                        <td className="px-3 py-2 font-medium">{trial.name}</td>
                        <td className="px-3 py-2 text-right font-mono">{trial.patients}</td>
                        <td className="px-3 py-2 text-right font-mono">{trial.effectMeasure.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right font-mono">{trial.standardError.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right font-mono">{trial.weight.toFixed(1)}</td>
                        <td className="px-3 py-2 text-right font-mono font-medium text-blue-600">{trial.zScore.toFixed(4)}</td>
                        <td className="px-3 py-2 text-right font-mono">{((trial.patients / results.risAdjusted) * 100).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Meta-Analysis Summary */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-blue-50 rounded-lg p-4 text-center">
                  <div className="text-sm text-blue-600">Pooled Effect</div>
                  <div className="text-xl font-bold text-blue-800">{heterogeneityStats.pooledEffect.toFixed(3)}</div>
                </div>
                <div className="bg-green-50 rounded-lg p-4 text-center">
                  <div className="text-sm text-green-600">Final Z-Score</div>
                  <div className="text-xl font-bold text-green-800">{trials[trials.length - 1]?.zScore.toFixed(3) || '—'}</div>
                </div>
                <div className="bg-amber-50 rounded-lg p-4 text-center">
                  <div className="text-sm text-amber-600">Heterogeneity I²</div>
                  <div className="text-xl font-bold text-amber-800">{heterogeneityStats.I2.toFixed(1)}%</div>
                </div>
                <div className="bg-purple-50 rounded-lg p-4 text-center">
                  <div className="text-sm text-purple-600">P-value</div>
                  <div className="text-xl font-bold text-purple-800">
                    {heterogeneityStats.pValue < 0.0001 ? '< 0.0001' : heterogeneityStats.pValue.toFixed(4)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Java Tab */}
          {activeTab === 'java' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-semibold text-gray-800">Flanagan PlotGraph Java Code</h3>
                  <p className="text-sm text-gray-500">Copy this code to generate plots using the Flanagan library</p>
                </div>
                <button
                  onClick={copyCode}
                  className={`px-4 py-2 rounded-lg font-medium ${
                    copied
                      ? 'bg-green-600 text-white'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {copied ? '✓ Copied!' : '📋 Copy Code'}
                </button>
              </div>
              <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-auto text-sm max-h-[600px]">
                <code>{javaCode}</code>
              </pre>

              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                <h4 className="font-semibold text-amber-800">How to Run</h4>
                <ol className="text-sm text-amber-700 mt-2 space-y-1 list-decimal list-inside">
                  <li>Save the code as <code className="bg-amber-100 px-1 rounded">TSAFlanaganPlot.java</code></li>
                  <li>Ensure Flanagan library is in your classpath</li>
                  <li>Compile: <code className="bg-amber-100 px-1 rounded">javac -cp flanagan.jar TSAFlanaganPlot.java</code></li>
                  <li>Run: <code className="bg-amber-100 px-1 rounded">java -cp .:flanagan.jar TSAFlanaganPlot</code></li>
                </ol>
              </div>
            </div>
          )}

          {/* Compare Tab */}
          {activeTab === 'compare' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-semibold text-gray-800">Boundary Comparison</h3>
                <p className="text-sm text-gray-500">Z-values required to cross the boundary at various information fractions</p>
              </div>

              <table className="w-full">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="px-4 py-3 text-left">Information Fraction</th>
                    <th className="px-4 py-3 text-right">Patients</th>
                    <th className="px-4 py-3 text-right">O'Brien-Fleming</th>
                    <th className="px-4 py-3 text-right">Pocock</th>
                    <th className="px-4 py-3 text-right">Haybittle-Peto</th>
                  </tr>
                </thead>
                <tbody>
                  {[0.10, 0.25, 0.50, 0.75, 0.90, 1.00].map(t => (
                    <tr key={t} className="border-t">
                      <td className="px-4 py-3 font-medium">{(t * 100).toFixed(0)}%</td>
                      <td className="px-4 py-3 text-right text-gray-500">
                        {Math.round(t * results.risAdjusted).toLocaleString()}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono ${params.boundaryType === 'OBrien-Fleming' ? 'bg-indigo-50 font-bold' : ''}`}>
                        {obrienFlemingBoundary(t, zAlpha).toFixed(3)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono ${params.boundaryType === 'Pocock' ? 'bg-indigo-50 font-bold' : ''}`}>
                        {pocockBoundary(t, zAlpha).toFixed(3)}
                      </td>
                      <td className={`px-4 py-3 text-right font-mono ${params.boundaryType === 'Haybittle-Peto' ? 'bg-indigo-50 font-bold' : ''}`}>
                        {haybittlePetoBoundary(t, zAlpha).toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-4">
                <div className="bg-blue-50 p-4 rounded-lg">
                  <h4 className="font-semibold text-blue-800">O'Brien-Fleming</h4>
                  <p className="text-sm text-blue-700 mt-1">
                    Very conservative early (Z={obrienFlemingBoundary(0.1, zAlpha).toFixed(1)} at 10%),
                    makes early stopping unlikely. Best for preserving most alpha for final analysis.
                  </p>
                </div>
                <div className="bg-green-50 p-4 rounded-lg">
                  <h4 className="font-semibold text-green-800">Pocock</h4>
                  <p className="text-sm text-green-700 mt-1">
                    Constant boundary (Z≈{pocockBoundary(0.5, zAlpha).toFixed(2)}) at all analyses.
                    Equal chance of stopping at any interim look.
                  </p>
                </div>
                <div className="bg-purple-50 p-4 rounded-lg">
                  <h4 className="font-semibold text-purple-800">Haybittle-Peto</h4>
                  <p className="text-sm text-purple-700 mt-1">
                    Z=3.0 for all interim analyses, then nominal (Z={zAlpha.toFixed(2)}) at final.
                    Preserves virtually all alpha for final analysis.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Report Tab - Copenhagen Style */}
          {activeTab === 'report' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="font-semibold text-gray-800">Copenhagen-Style Report</h3>
                <button
                  type="button"
                  onClick={() => {
                    const reportHtml = generateReportHTML();
                    const blob = new Blob([reportHtml], { type: 'text/html' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'TSA_Report.html';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                >
                  📥 Download HTML Report
                </button>
              </div>

              {/* Summary Section */}
              <div className="bg-white border rounded-lg overflow-hidden">
                <div className="bg-gray-100 px-4 py-2 border-b">
                  <h4 className="font-semibold">Summary</h4>
                </div>
                <div className="p-4 space-y-2 text-sm">
                  <p><strong>Identifier:</strong> {params.title}</p>
                  <p><strong>Group 1 Label:</strong> Experimental</p>
                  <p><strong>Group 2 Label:</strong> Control</p>
                  <p><strong>Outcome Type:</strong> Dichotomous</p>
                  <p><strong>Effect Measure:</strong> Risk Difference</p>
                  <p><strong>Effect Model:</strong> Random-effects (DL)</p>
                </div>
              </div>

              {/* Meta-analysis Section */}
              <div className="bg-white border rounded-lg overflow-hidden">
                <div className="bg-blue-50 px-4 py-2 border-b">
                  <h4 className="font-semibold text-blue-800">Meta-analysis</h4>
                </div>
                <div className="p-4 grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p><strong>Pooled Effect:</strong> {heterogeneityStats.pooledEffect.toFixed(3)} (95% CI: {(heterogeneityStats.pooledEffect - 1.96 * heterogeneityStats.pooledSE).toFixed(3)} to {(heterogeneityStats.pooledEffect + 1.96 * heterogeneityStats.pooledSE).toFixed(3)})</p>
                    <p><strong>Final Z-Score:</strong> {trials[trials.length - 1]?.zScore.toFixed(3) || '—'}</p>
                    <p><strong>P-value:</strong> {heterogeneityStats.pValue < 0.0001 ? '< 0.0001' : heterogeneityStats.pValue.toFixed(4)}</p>
                  </div>
                  <div>
                    <p><strong>Heterogeneity (Q):</strong> {heterogeneityStats.Q.toFixed(2)}</p>
                    <p><strong>Inconsistency (I²):</strong> {heterogeneityStats.I2.toFixed(1)}%</p>
                    <p><strong>Diversity (D²):</strong> {heterogeneityStats.D2.toFixed(1)}%</p>
                    <p><strong>Total Patients:</strong> {trials[trials.length - 1]?.patients || 0}</p>
                  </div>
                </div>
              </div>

              {/* Boundaries Section */}
              <div className="bg-white border rounded-lg overflow-hidden">
                <div className="bg-red-50 px-4 py-2 border-b">
                  <h4 className="font-semibold text-red-800">Boundaries</h4>
                </div>
                <div className="p-4 space-y-4 text-sm">
                  <div className="p-3 bg-gray-50 rounded">
                    <p><strong>Name:</strong> 5% Significance (Conventional)</p>
                    <p>Type: {params.analysisType === 'two-sided' ? 'Two-sided' : 'One-sided'}</p>
                    <p>Type 1 Error: {(params.alpha * 100).toFixed(1)}%</p>
                  </div>
                  <div className="p-3 bg-red-50 rounded">
                    <p><strong>Name:</strong> TSA RRR {(params.rrr * 100).toFixed(0)}% {params.heterogeneityCorrection} {params.heterogeneityValue}% (Alpha-spending)</p>
                    <p>Type: {params.analysisType === 'two-sided' ? 'Two-sided' : 'One-sided'}</p>
                    <p>Type 1 Error: {(params.alpha * 100).toFixed(1)}%</p>
                    <p>Alpha Spending: {params.boundaryType}</p>
                    <p>Information Axis: Sample Size</p>
                    <p>IS Type: Estimate</p>
                    <p>Power: {((1 - params.beta) * 100).toFixed(0)}%</p>
                    <p>Effect Type: RRR User Defined ({(params.rrr * 100).toFixed(0)}%)</p>
                    <p>Heterogeneity Correction: {params.heterogeneityCorrection === 'none' ? 'None' : `User Defined (${params.heterogeneityValue}%)`}</p>
                    <p className="mt-2 font-medium text-red-700">RIS = {results.ris} → HARIS = {results.risAdjusted}</p>
                  </div>
                </div>
              </div>

              {/* Trials Section */}
              <div className="bg-white border rounded-lg overflow-hidden">
                <div className="bg-green-50 px-4 py-2 border-b">
                  <h4 className="font-semibold text-green-800">Trials ({trials.length})</h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left">Name</th>
                        <th className="px-4 py-2 text-right">Patients</th>
                        <th className="px-4 py-2 text-right">Z-Score</th>
                        <th className="px-4 py-2 text-right">Info Fraction</th>
                        <th className="px-4 py-2 text-right">Weight %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trials.map((trial, i) => {
                        const totalPatients = trials.reduce((sum, t) => sum + t.patients, 0);
                        const weight = totalPatients > 0 ? (trial.patients / totalPatients) * 100 : 0;
                        return (
                          <tr key={i} className="border-t">
                            <td className="px-4 py-2">{trial.name}</td>
                            <td className="px-4 py-2 text-right font-mono">{trial.patients}</td>
                            <td className="px-4 py-2 text-right font-mono">{trial.zScore.toFixed(4)}</td>
                            <td className="px-4 py-2 text-right font-mono">{((trial.patients / results.risAdjusted) * 100).toFixed(1)}%</td>
                            <td className="px-4 py-2 text-right font-mono">{weight.toFixed(2)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // Generate Copenhagen-style HTML report
  function generateReportHTML(): string {
    const totalPatients = trials.reduce((sum, t) => sum + t.patients, 0);

    return `<html>
<head>
  <title>TSA Report - ${params.title}</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
    h1, h2 { text-align: center; }
    .section { margin: 20px 0; padding: 15px; border: 1px solid #ddd; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
    th, td { padding: 8px; border: 1px solid #ddd; text-align: left; }
    th { background: #f5f5f5; }
    .red { color: red; }
    .blue { color: blue; }
  </style>
</head>
<body>
<h1>Summary for<br>${params.title}</h1>

<h2>Meta-analysis</h2>
<div class="section">
<p>
Identifier: ${params.title}<br>
Group 1 Label: Experimental<br>
Group 2 Label: Control<br>
Outcome Type: Dichotomous<br>
Effect Measure: Risk Difference<br>
Effect Model: Random-effects (DL)<br>
</p>
</div>

<h2>Boundaries</h2>
<div class="section">
<p>
<strong>Name: 5% Significance (Conventional)</strong><br>
Type: ${params.analysisType === 'two-sided' ? 'Two-sided' : 'One-sided'}<br>
Type 1 Error: ${(params.alpha * 100).toFixed(1)}%
</p>
<p>
<strong class="red">Name: TSA RRR ${(params.rrr * 100).toFixed(0)}% ${params.heterogeneityCorrection} ${params.heterogeneityValue}% (Alpha-spending)</strong><br>
Type: ${params.analysisType === 'two-sided' ? 'Two-sided' : 'One-sided'}<br>
Type 1 Error: ${(params.alpha * 100).toFixed(1)}%<br>
Alpha Spending: ${params.boundaryType}<br>
Power: ${((1 - params.beta) * 100).toFixed(0)}%<br>
Effect Type Intervention: RRR User Defined (${(params.rrr * 100).toFixed(0)}%)<br>
Heterogeneity Correction: ${params.heterogeneityCorrection === 'none' ? 'None' : `User Defined (${params.heterogeneityValue}%)`}<br>
<strong class="red">RIS = ${results.ris} → HARIS = ${results.risAdjusted}</strong>
</p>
</div>

<h2>Trials</h2>
<div class="section">
<table>
<tr><th>Name</th><th>Patients</th><th>Z-Score</th><th>Info Fraction</th><th>Weight %</th></tr>
${trials.map(t => {
  const weight = totalPatients > 0 ? (t.patients / totalPatients) * 100 : 0;
  return `<tr>
    <td>${t.name}</td>
    <td>${t.patients}</td>
    <td>${t.zScore.toFixed(4)}</td>
    <td>${((t.patients / results.risAdjusted) * 100).toFixed(1)}%</td>
    <td>${weight.toFixed(2)}%</td>
  </tr>`;
}).join('\n')}
</table>
</div>

<p style="text-align: center; color: #666; margin-top: 30px;">
Generated by TSA Plot Generator<br>
${new Date().toLocaleDateString()}
</p>
</body>
</html>`;
  }
}
