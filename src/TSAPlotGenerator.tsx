/**
 * TSAPlotGenerator.tsx
 * Interactive Trial Sequential Analysis Plot Generator
 *
 * Features:
 * - Real-time parameter adjustment
 * - Multiple boundary types (O'Brien-Fleming, Pocock, Haybittle-Peto)
 * - Live preview
 * - Java2D and Flanagan code generation
 * - JSON export
 */

import React, { useState, useMemo } from 'react';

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
}

interface TrialPoint {
  patients: number;
  zScore: number;
  name?: string;
}

interface BoundaryPoint {
  t: number;      // Information fraction
  n: number;      // Patients
  z: number;      // Z-value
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

// ============================================================================
// STATISTICAL FUNCTIONS
// ============================================================================

// Standard normal CDF approximation
function normalCDF(z: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.sqrt(2);
  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

  return 0.5 * (1.0 + sign * y);
}

// Standard normal inverse CDF (Abramowitz & Stegun 26.2.23)
function normalInverseCDF(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const c = [2.515517, 0.802853, 0.010328];
  const d = [1.432788, 0.189269, 0.001308];

  const sign = p < 0.5 ? -1 : 1;
  const q = p < 0.5 ? p : 1 - p;
  const t = Math.sqrt(-2 * Math.log(q));

  const numerator = c[0] + c[1] * t + c[2] * t * t;
  const denominator = 1 + d[0] * t + d[1] * t * t + d[2] * t * t * t;

  return sign * (t - numerator / denominator);
}

// Get Z-value for alpha
function getZAlpha(alpha: number, twoSided: boolean): number {
  const effectiveAlpha = twoSided ? alpha / 2 : alpha;
  return normalInverseCDF(1 - effectiveAlpha);
}

// Get Z-value for beta (power = 1 - beta)
function getZBeta(beta: number): number {
  return normalInverseCDF(1 - beta);
}

// ============================================================================
// BOUNDARY CALCULATIONS
// ============================================================================

/**
 * O'Brien-Fleming boundary
 * Wide at early looks, narrows toward final analysis
 * Z(t) = Z_α / √t
 */
function obrienFlemingBoundary(t: number, zAlpha: number): number {
  if (t <= 0) return Infinity;
  return zAlpha / Math.sqrt(t);
}

/**
 * Pocock boundary
 * Constant boundary at all information fractions
 * Z(t) = Z_α * √(ln(1 + (e-1)*t) / ln(e))
 * Simplified: constant value based on number of looks
 */
function pocockBoundary(t: number, zAlpha: number, numLooks: number = 5): number {
  // For continuous monitoring, use constant boundary
  // Pocock critical value ≈ 2.413 for 5 looks at α=0.05 two-sided
  const pocockMultiplier = 1.0 + 0.2 * Math.log(numLooks);
  return zAlpha * pocockMultiplier;
}

/**
 * Haybittle-Peto boundary
 * Very conservative early (Z=3), then nominal at final
 * Used when you want to preserve almost all alpha for final analysis
 */
function haybittlePetoBoundary(t: number, zAlpha: number): number {
  if (t < 0.99) {
    return 3.0; // Very conservative for all interim analyses
  }
  return zAlpha; // Nominal level at final analysis
}

/**
 * Generate boundary curve for any type
 */
function generateBoundary(
  ris: number,
  alpha: number,
  twoSided: boolean,
  boundaryType: 'OBrien-Fleming' | 'Pocock' | 'Haybittle-Peto',
  numPoints: number = 50
): { upper: BoundaryPoint[], lower: BoundaryPoint[] } {
  const zAlpha = getZAlpha(alpha, twoSided);
  const upper: BoundaryPoint[] = [];
  const lower: BoundaryPoint[] = [];

  for (let i = 0; i < numPoints; i++) {
    const t = 0.01 + 0.99 * (i / (numPoints - 1));
    const n = Math.round(t * ris);

    let z: number;
    switch (boundaryType) {
      case 'OBrien-Fleming':
        z = obrienFlemingBoundary(t, zAlpha);
        break;
      case 'Pocock':
        z = pocockBoundary(t, zAlpha);
        break;
      case 'Haybittle-Peto':
        z = haybittlePetoBoundary(t, zAlpha);
        break;
    }

    upper.push({ t, n, z });
    lower.push({ t, n, z: -z });
  }

  return { upper, lower };
}

// ============================================================================
// RIS CALCULATIONS
// ============================================================================

/**
 * Calculate Required Information Size for binary outcomes
 */
function calculateRIS(params: TSAParameters): number {
  const zAlpha = getZAlpha(params.alpha, params.analysisType === 'two-sided');
  const zBeta = getZBeta(params.beta);

  const p2 = params.controlEventRate;
  const p1 = p2 * (1 - params.rrr);

  const numerator = 2 * Math.pow(zAlpha + zBeta, 2) * (p1 * (1 - p1) + p2 * (1 - p2));
  const denominator = Math.pow(p1 - p2, 2);

  return Math.ceil(numerator / denominator);
}

/**
 * Calculate Heterogeneity-Adjusted RIS
 */
function calculateHARIS(ris: number, heterogeneityValue: number): number {
  if (heterogeneityValue <= 0) return ris;
  if (heterogeneityValue >= 100) return ris * 10; // Cap at 10x

  const d2 = heterogeneityValue / 100;
  return Math.ceil(ris / (1 - d2));
}

// ============================================================================
// MAIN TSA CALCULATOR
// ============================================================================

function calculateTSA(params: TSAParameters): TSAResults {
  const zAlpha = getZAlpha(params.alpha, params.analysisType === 'two-sided');
  const zBeta = getZBeta(params.beta);

  const ris = calculateRIS(params);
  const risAdjusted = params.heterogeneityCorrection !== 'none'
    ? calculateHARIS(ris, params.heterogeneityValue)
    : ris;

  const boundaries = generateBoundary(
    risAdjusted,
    params.alpha,
    params.analysisType === 'two-sided',
    params.boundaryType
  );

  const conventionalZ = params.analysisType === 'two-sided' ? 1.96 : 1.645;

  return {
    ris,
    risAdjusted,
    zAlpha,
    zBeta,
    upperBoundary: boundaries.upper,
    lowerBoundary: boundaries.lower,
    conventionalZ
  };
}

// ============================================================================
// CODE GENERATORS
// ============================================================================

function generateJava2DCode(
  params: TSAParameters,
  results: TSAResults,
  trials: TrialPoint[]
): string {
  const trialXData = trials.map(t => t.patients).join(', ');
  const trialYData = trials.map(t => t.zScore.toFixed(2)).join(', ');

  // Sample boundary points
  const boundaryPoints = results.upperBoundary.filter((_, i) => i % 5 === 0);
  const boundaryXData = boundaryPoints.map(p => p.n).join(', ');
  const boundaryYData = boundaryPoints.map(p => p.z.toFixed(2)).join(', ');

  const xMax = Math.max(
    ...trials.map(t => t.patients),
    results.risAdjusted
  ) * 1.2;

  return `/*
 * TSAGraph.java
 * Trial Sequential Analysis - ${params.boundaryType} Boundaries
 * Generated by TSA Plot Generator
 *
 * Parameters:
 *   Alpha: ${params.alpha} (${params.analysisType})
 *   Power: ${((1 - params.beta) * 100).toFixed(0)}%
 *   RRR: ${(params.rrr * 100).toFixed(0)}%
 *   Boundary: ${params.boundaryType}
 *   RIS: ${results.ris} → HARIS: ${results.risAdjusted}
 */

import javax.swing.*;
import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.io.File;

public class TSAGraph extends JPanel {

    private static final int WIDTH = 800;
    private static final int HEIGHT = 700;
    private static final int MARGIN_LEFT = 100;
    private static final int MARGIN_RIGHT = 120;
    private static final int MARGIN_TOP = 80;
    private static final int MARGIN_BOTTOM = 80;

    private static final double X_MIN = 0;
    private static final double X_MAX = ${Math.ceil(xMax)};
    private static final double Y_MIN = -8;
    private static final double Y_MAX = 8;

    private static final double RIS = ${results.risAdjusted};
    private static final double CONVENTIONAL_Z = ${results.conventionalZ};

    // Z-curve data (cumulative evidence from trials)
    private double[] zCurveX = {${trialXData}};
    private double[] zCurveY = {${trialYData}};

    // ${params.boundaryType} monitoring boundary
    private double[] boundaryX = {${boundaryXData}};
    private double[] boundaryY = {${boundaryYData}};

    public TSAGraph() {
        setPreferredSize(new Dimension(WIDTH, HEIGHT));
        setBackground(Color.WHITE);
    }

    private int toScreenX(double dataX) {
        double graphWidth = WIDTH - MARGIN_LEFT - MARGIN_RIGHT;
        return (int)(MARGIN_LEFT + (dataX - X_MIN) / (X_MAX - X_MIN) * graphWidth);
    }

    private int toScreenY(double dataY) {
        double graphHeight = HEIGHT - MARGIN_TOP - MARGIN_BOTTOM;
        return (int)(MARGIN_TOP + (Y_MAX - dataY) / (Y_MAX - Y_MIN) * graphHeight);
    }

    @Override
    protected void paintComponent(Graphics g) {
        super.paintComponent(g);
        Graphics2D g2 = (Graphics2D) g;
        g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

        // Background
        g2.setColor(Color.WHITE);
        g2.fillRect(0, 0, WIDTH, HEIGHT);

        // Title
        g2.setColor(Color.BLACK);
        g2.setFont(new Font("SansSerif", Font.BOLD, 14));
        String title = "${params.title}";
        FontMetrics fm = g2.getFontMetrics();
        g2.drawString(title, (WIDTH - fm.stringWidth(title)) / 2, 30);

        // Subtitle with boundary type
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        String subtitle = "${params.boundaryType} boundaries, α=${params.alpha}, Power=${((1-params.beta)*100).toFixed(0)}%";
        g2.drawString(subtitle, (WIDTH - fm.stringWidth(subtitle)) / 2 - 30, 50);

        // Y-axis
        g2.setColor(Color.BLACK);
        g2.setStroke(new BasicStroke(1.5f));
        g2.drawLine(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT, HEIGHT - MARGIN_BOTTOM);

        // Arrow on Y-axis
        g2.drawLine(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT - 5, MARGIN_TOP + 10);
        g2.drawLine(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT + 5, MARGIN_TOP + 10);

        // X-axis at y=0
        int yZero = toScreenY(0);
        g2.drawLine(MARGIN_LEFT, yZero, WIDTH - MARGIN_RIGHT + 30, yZero);
        g2.drawLine(WIDTH - MARGIN_RIGHT + 30, yZero, WIDTH - MARGIN_RIGHT + 20, yZero - 5);
        g2.drawLine(WIDTH - MARGIN_RIGHT + 30, yZero, WIDTH - MARGIN_RIGHT + 20, yZero + 5);

        // Y-axis ticks and labels
        g2.setFont(new Font("SansSerif", Font.PLAIN, 10));
        for (int y = -8; y <= 8; y++) {
            int screenY = toScreenY(y);
            g2.drawLine(MARGIN_LEFT - 5, screenY, MARGIN_LEFT, screenY);
            String label = String.valueOf(y);
            g2.drawString(label, MARGIN_LEFT - 25, screenY + 4);
        }

        // Y-axis label
        g2.drawString("Cumulative", 15, MARGIN_TOP - 25);
        g2.drawString("Z-Score", 15, MARGIN_TOP - 10);

        // X-axis label
        g2.drawString("Number of patients", WIDTH - 110, yZero - 15);

        // Rotated labels
        AffineTransform original = g2.getTransform();
        g2.setColor(new Color(0, 100, 0)); // Dark green
        g2.rotate(-Math.PI/2, 45, toScreenY(4));
        g2.drawString("Favours", 25, toScreenY(4));
        g2.setTransform(original);
        g2.rotate(-Math.PI/2, 45, toScreenY(5.5));
        g2.drawString("Experimental", 5, toScreenY(5.5));
        g2.setTransform(original);

        g2.setColor(new Color(139, 0, 0)); // Dark red
        g2.rotate(-Math.PI/2, 45, toScreenY(-3));
        g2.drawString("Favours", 25, toScreenY(-3));
        g2.setTransform(original);
        g2.rotate(-Math.PI/2, 45, toScreenY(-4.5));
        g2.drawString("Control", 30, toScreenY(-4.5));
        g2.setTransform(original);

        // Conventional boundaries (dashed gray lines)
        g2.setColor(Color.GRAY);
        float[] dash = {5.0f, 5.0f};
        g2.setStroke(new BasicStroke(1.0f, BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER, 10.0f, dash, 0.0f));
        g2.drawLine(MARGIN_LEFT, toScreenY(CONVENTIONAL_Z), WIDTH - MARGIN_RIGHT, toScreenY(CONVENTIONAL_Z));
        g2.drawLine(MARGIN_LEFT, toScreenY(-CONVENTIONAL_Z), WIDTH - MARGIN_RIGHT, toScreenY(-CONVENTIONAL_Z));
        g2.setFont(new Font("SansSerif", Font.PLAIN, 9));
        g2.drawString("Z=±" + String.format("%.2f", CONVENTIONAL_Z), WIDTH - MARGIN_RIGHT + 5, toScreenY(CONVENTIONAL_Z) + 4);

        // RIS vertical line (red)
        g2.setColor(Color.RED);
        g2.setStroke(new BasicStroke(2.0f));
        int xRIS = toScreenX(RIS);
        g2.drawLine(xRIS, MARGIN_TOP, xRIS, HEIGHT - MARGIN_BOTTOM);
        g2.setFont(new Font("SansSerif", Font.BOLD, 10));
        g2.drawString("RIS=" + (int)RIS, xRIS + 5, MARGIN_TOP + 15);

        // TSA monitoring boundary (red curve with diamonds)
        g2.setStroke(new BasicStroke(1.5f));
        for (int i = 0; i < boundaryX.length - 1; i++) {
            // Upper boundary
            g2.drawLine(toScreenX(boundaryX[i]), toScreenY(boundaryY[i]),
                       toScreenX(boundaryX[i+1]), toScreenY(boundaryY[i+1]));
            // Lower boundary (mirrored)
            g2.drawLine(toScreenX(boundaryX[i]), toScreenY(-boundaryY[i]),
                       toScreenX(boundaryX[i+1]), toScreenY(-boundaryY[i+1]));
        }
        for (int i = 0; i < boundaryX.length; i++) {
            drawDiamond(g2, toScreenX(boundaryX[i]), toScreenY(boundaryY[i]), 4);
            drawDiamond(g2, toScreenX(boundaryX[i]), toScreenY(-boundaryY[i]), 4);
        }

        // Z-curve (blue squares)
        g2.setColor(Color.BLUE);
        g2.setStroke(new BasicStroke(2.0f));
        for (int i = 0; i < zCurveX.length - 1; i++) {
            g2.drawLine(toScreenX(zCurveX[i]), toScreenY(zCurveY[i]),
                       toScreenX(zCurveX[i+1]), toScreenY(zCurveY[i+1]));
        }
        for (int i = 0; i < zCurveX.length; i++) {
            drawSquare(g2, toScreenX(zCurveX[i]), toScreenY(zCurveY[i]), 5);
        }

        // Legend
        g2.setFont(new Font("SansSerif", Font.PLAIN, 10));
        int legendY = HEIGHT - 30;
        g2.setColor(Color.RED);
        g2.drawString("◆ ${params.boundaryType} boundary", MARGIN_LEFT, legendY);
        g2.setColor(Color.BLUE);
        g2.drawString("■ Z-curve", MARGIN_LEFT + 180, legendY);
        g2.setColor(Color.GRAY);
        g2.drawString("--- Conventional (α=${params.alpha})", MARGIN_LEFT + 280, legendY);
    }

    private void drawDiamond(Graphics2D g2, int x, int y, int size) {
        int[] xp = {x, x + size, x, x - size};
        int[] yp = {y - size, y, y + size, y};
        g2.fillPolygon(xp, yp, 4);
    }

    private void drawSquare(Graphics2D g2, int x, int y, int size) {
        g2.fillRect(x - size, y - size, size * 2, size * 2);
    }

    public static void main(String[] args) throws Exception {
        TSAGraph panel = new TSAGraph();
        BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g2 = image.createGraphics();
        panel.setSize(WIDTH, HEIGHT);
        panel.paint(g2);
        g2.dispose();

        String filename = "tsa_${params.boundaryType.toLowerCase().replace('-', '_')}.png";
        ImageIO.write(image, "png", new File(filename));
        System.out.println("TSA plot saved: " + filename + " (" + WIDTH + "x" + HEIGHT + ")");
    }
}
`;
}

function generateFlanaganCode(
  params: TSAParameters,
  results: TSAResults,
  trials: TrialPoint[]
): string {
  const trialData = trials.map((t, i) => `        data[2][${i}] = ${t.patients};\n        data[3][${i}] = ${t.zScore};`).join('\n');
  const boundaryPoints = results.upperBoundary.filter((_, i) => i % 5 === 0);
  const boundaryData = boundaryPoints.map((p, i) => `        data[0][${i}] = ${p.n};\n        data[1][${i}] = ${p.z};`).join('\n');

  return `/*
 * TSAPlot.java - Using Flanagan PlotGraph Library
 * ${params.boundaryType} Boundaries
 */

package mypackage;

import flanagan.plot.PlotGraph;

public class TSAPlot {

    public static void main(String[] args) {
        int nCurves = 2;  // Boundary + Z-curve
        int nPoints = ${Math.max(trials.length, boundaryPoints.length)};

        double[][] data = PlotGraph.data(nCurves, nPoints);

        // ${params.boundaryType} boundary (curve 0)
${boundaryData}

        // Z-curve from trials (curve 1)
${trialData}

        PlotGraph pg = new PlotGraph(data);

        pg.setGraphTitle("${params.title}");
        pg.setGraphTitle2("${params.boundaryType}, α=${params.alpha}, RIS=${results.risAdjusted}");
        pg.setXaxisLegend("Number of patients");
        pg.setYaxisLegend("Cumulative Z-Score");

        // Point styles: 4=filled diamond, 2=filled square
        int[] pointStyles = {4, 2};
        pg.setPoint(pointStyles);

        // Line styles: 3=point-to-point solid
        int[] lineStyles = {3, 3};
        pg.setLine(lineStyles);

        pg.plot();
    }
}
`;
}

function generateJSON(
  params: TSAParameters,
  results: TSAResults,
  trials: TrialPoint[]
): string {
  return JSON.stringify({
    parameters: params,
    results: {
      ris: results.ris,
      risAdjusted: results.risAdjusted,
      zAlpha: results.zAlpha,
      zBeta: results.zBeta,
      conventionalZ: results.conventionalZ
    },
    boundaries: {
      type: params.boundaryType,
      upper: results.upperBoundary,
      lower: results.lowerBoundary
    },
    zCurve: trials
  }, null, 2);
}

// ============================================================================
// REACT COMPONENT
// ============================================================================

const BOUNDARY_TYPES = [
  { value: 'OBrien-Fleming', label: "O'Brien-Fleming", desc: 'Wide early, narrow late (recommended)' },
  { value: 'Pocock', label: 'Pocock', desc: 'Constant at all information fractions' },
  { value: 'Haybittle-Peto', label: 'Haybittle-Peto', desc: 'Very conservative (Z=3) until final' }
];

const HETEROGENEITY_TYPES = [
  { value: 'none', label: 'None' },
  { value: 'D2', label: 'D² (Diversity)' },
  { value: 'I2', label: 'I² (Inconsistency)' }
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
    heterogeneityValue: 50,
    boundaryType: 'OBrien-Fleming'
  });

  const [trials, setTrials] = useState<TrialPoint[]>([
    { patients: 0, zScore: -0.5, name: 'Baseline' },
    { patients: 40, zScore: -0.5, name: 'Trial 1' },
    { patients: 100, zScore: -2.5, name: 'Trial 2' },
    { patients: 200, zScore: -2.6, name: 'Trial 3' },
    { patients: 300, zScore: -2.7, name: 'Trial 4' },
    { patients: 400, zScore: -2.7, name: 'Trial 5' },
    { patients: 500, zScore: -4.0, name: 'Trial 6' },
    { patients: 580, zScore: -5.0, name: 'Trial 7' }
  ]);

  const [outputFormat, setOutputFormat] = useState<'java2d' | 'flanagan' | 'json'>('java2d');
  const [copied, setCopied] = useState(false);

  // Calculate results whenever parameters change
  const results = useMemo(() => calculateTSA(params), [params]);

  const updateParam = <K extends keyof TSAParameters>(key: K, value: TSAParameters[K]) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };

  const generatedCode = useMemo(() => {
    switch (outputFormat) {
      case 'java2d': return generateJava2DCode(params, results, trials);
      case 'flanagan': return generateFlanaganCode(params, results, trials);
      case 'json': return generateJSON(params, results, trials);
    }
  }, [params, results, trials, outputFormat]);

  const copyCode = async () => {
    await navigator.clipboard.writeText(generatedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 to-purple-700 text-white p-6 rounded-t-xl">
          <h1 className="text-2xl font-bold">TSA Plot Generator</h1>
          <p className="text-indigo-100">Trial Sequential Analysis with Multiple Boundary Types</p>
        </div>

        <div className="bg-white border-x border-b rounded-b-xl shadow-lg">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-6">

            {/* Parameters Panel */}
            <div className="space-y-6">
              <h3 className="font-semibold text-gray-800 border-b pb-2">Statistical Parameters</h3>

              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Graph Title</label>
                <input
                  type="text"
                  value={params.title}
                  onChange={e => updateParam('title', e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg"
                />
              </div>

              {/* Analysis Type */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Analysis Type</label>
                <select
                  value={params.analysisType}
                  onChange={e => updateParam('analysisType', e.target.value as any)}
                  className="w-full px-3 py-2 border rounded-lg"
                >
                  <option value="two-sided">Two-sided</option>
                  <option value="one-sided">One-sided</option>
                </select>
              </div>

              {/* Alpha & Beta */}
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

              {/* RRR & Control Rate */}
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
                  <label className="block text-sm font-medium text-gray-700 mb-1">Control Rate (%)</label>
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

              {/* Boundary Type */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Boundary Type</label>
                <select
                  value={params.boundaryType}
                  onChange={e => updateParam('boundaryType', e.target.value as any)}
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

              {/* Heterogeneity */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Heterogeneity Correction</label>
                <select
                  value={params.heterogeneityCorrection}
                  onChange={e => updateParam('heterogeneityCorrection', e.target.value as any)}
                  className="w-full px-3 py-2 border rounded-lg"
                >
                  {HETEROGENEITY_TYPES.map(ht => (
                    <option key={ht.value} value={ht.value}>{ht.label}</option>
                  ))}
                </select>
                {params.heterogeneityCorrection !== 'none' && (
                  <input
                    type="number"
                    value={params.heterogeneityValue}
                    onChange={e => updateParam('heterogeneityValue', parseFloat(e.target.value))}
                    placeholder="Heterogeneity %"
                    min="0"
                    max="99"
                    className="w-full px-3 py-2 border rounded-lg mt-2"
                  />
                )}
              </div>
            </div>

            {/* Results Panel */}
            <div className="space-y-6">
              <h3 className="font-semibold text-gray-800 border-b pb-2">Calculated Results</h3>

              {/* RIS Display */}
              <div className="bg-blue-50 rounded-lg p-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-sm text-gray-600">RIS</div>
                    <div className="text-2xl font-bold text-blue-600">{results.ris}</div>
                    <div className="text-xs text-gray-500">patients</div>
                  </div>
                  <div>
                    <div className="text-sm text-gray-600">HARIS</div>
                    <div className="text-2xl font-bold text-purple-600">{results.risAdjusted}</div>
                    <div className="text-xs text-gray-500">adjusted</div>
                  </div>
                </div>
              </div>

              {/* Z-values */}
              <div className="bg-gray-50 rounded-lg p-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-xs text-gray-500">Z_α</div>
                    <div className="font-mono">{results.zAlpha.toFixed(3)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Z_β</div>
                    <div className="font-mono">{results.zBeta.toFixed(3)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Conventional</div>
                    <div className="font-mono">±{results.conventionalZ.toFixed(2)}</div>
                  </div>
                </div>
              </div>

              {/* Boundary Comparison */}
              <div>
                <h4 className="text-sm font-medium text-gray-700 mb-2">Boundary at Different Information Fractions</h4>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-gray-500">
                      <th className="text-left">IF</th>
                      <th className="text-right">O'Brien-Fleming</th>
                      <th className="text-right">Pocock</th>
                      <th className="text-right">Haybittle-Peto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[0.25, 0.50, 0.75, 1.00].map(t => (
                      <tr key={t} className="border-t">
                        <td>{(t * 100).toFixed(0)}%</td>
                        <td className="text-right font-mono">
                          {obrienFlemingBoundary(t, results.zAlpha).toFixed(2)}
                        </td>
                        <td className="text-right font-mono">
                          {pocockBoundary(t, results.zAlpha).toFixed(2)}
                        </td>
                        <td className="text-right font-mono">
                          {haybittlePetoBoundary(t, results.zAlpha).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Code Output Panel */}
            <div className="space-y-4">
              <div className="flex justify-between items-center border-b pb-2">
                <h3 className="font-semibold text-gray-800">Generated Code</h3>
                <div className="flex gap-2">
                  <select
                    value={outputFormat}
                    onChange={e => setOutputFormat(e.target.value as any)}
                    className="px-2 py-1 border rounded text-sm"
                  >
                    <option value="java2d">Java2D</option>
                    <option value="flanagan">Flanagan</option>
                    <option value="json">JSON</option>
                  </select>
                  <button
                    onClick={copyCode}
                    className={`px-3 py-1 rounded text-sm ${
                      copied ? 'bg-green-600 text-white' : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {copied ? '✓ Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-auto text-xs max-h-[500px]">
                <code>{generatedCode}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
