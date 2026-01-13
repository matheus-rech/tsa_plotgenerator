/**
 * TSACalculator.ts
 * Core calculation engine for Trial Sequential Analysis
 *
 * This module provides all the mathematical functions needed to:
 * 1. Calculate Required Information Size (RIS)
 * 2. Compute O'Brien-Fleming monitoring boundaries
 * 3. Generate heterogeneity-adjusted values
 * 4. Produce data for TSA plot generation
 */

// Standard normal distribution functions
const normalCDF = (z: number): number => {
  // Approximation of the cumulative distribution function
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
};

const normalInverseCDF = (p: number): number => {
  // Approximation using Abramowitz and Stegun formula 26.2.23
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const a = [
    -3.969683028665376e+01,
    2.209460984245205e+02,
    -2.759285104469687e+02,
    1.383577518672690e+02,
    -3.066479806614716e+01,
    2.506628277459239e+00
  ];
  const b = [
    -5.447609879822406e+01,
    1.615858368580409e+02,
    -1.556989798598866e+02,
    6.680131188771972e+01,
    -1.328068155288572e+01
  ];
  const c = [
    -7.784894002430293e-03,
    -3.223964580411365e-01,
    -2.400758277161838e+00,
    -2.549732539343734e+00,
    4.374664141464968e+00,
    2.938163982698783e+00
  ];
  const d = [
    7.784695709041462e-03,
    3.224671290700398e-01,
    2.445134137142996e+00,
    3.754408661907416e+00
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  let q: number, r: number;

  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
           ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= pHigh) {
    q = p - 0.5;
    r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
           (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
            ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
};

// Interfaces
export interface TSAParameters {
  title: string;
  analysisType: 'one-sided' | 'two-sided';
  alpha: number;
  beta: number;
  rrr: number;
  controlEventRate: number;
  heterogeneityCorrection: 'none' | 'D2' | 'I2';
  heterogeneityValue?: number;
}

export interface TrialPoint {
  cumulativePatients: number;
  cumulativeZScore: number;
  trialName?: string;
}

export interface BoundaryPoint {
  informationFraction: number;
  patients: number;
  zValue: number;
}

export interface TSAResults {
  ris: number;
  risAdjusted: number;
  zAlpha: number;
  zBeta: number;
  experimentalEventRate: number;
  upperBoundary: BoundaryPoint[];
  lowerBoundary: BoundaryPoint[];
  conventionalUpperZ: number;
  conventionalLowerZ: number;
}

/**
 * Calculate Z-score for a given alpha level
 */
export function getZAlpha(alpha: number, twoSided: boolean): number {
  const effectiveAlpha = twoSided ? alpha / 2 : alpha;
  return normalInverseCDF(1 - effectiveAlpha);
}

/**
 * Calculate Z-score for a given beta level (Type II error)
 */
export function getZBeta(beta: number): number {
  return normalInverseCDF(1 - beta);
}

/**
 * Calculate Required Information Size (RIS) for binary outcomes
 *
 * Formula: RIS = 2 × (Z_α/2 + Z_β)² × [p₁(1-p₁) + p₂(1-p₂)] / (p₁ - p₂)²
 */
export function calculateRIS(params: TSAParameters): number {
  const zAlpha = getZAlpha(params.alpha, params.analysisType === 'two-sided');
  const zBeta = getZBeta(params.beta);

  const p2 = params.controlEventRate; // Control event rate
  const p1 = p2 * (1 - params.rrr);   // Experimental event rate

  const numerator = 2 * Math.pow(zAlpha + zBeta, 2) * (p1 * (1 - p1) + p2 * (1 - p2));
  const denominator = Math.pow(p1 - p2, 2);

  return Math.ceil(numerator / denominator);
}

/**
 * Calculate Heterogeneity-Adjusted RIS (HARIS)
 *
 * Formula: HARIS = RIS / (1 - D²)
 */
export function calculateHARIS(ris: number, heterogeneityValue: number): number {
  if (heterogeneityValue <= 0) return ris;
  if (heterogeneityValue >= 100) return Infinity;

  const d2 = heterogeneityValue / 100; // Convert percentage to decimal
  return Math.ceil(ris / (1 - d2));
}

/**
 * Calculate O'Brien-Fleming boundary at a given information fraction
 *
 * The boundary widens at earlier looks and narrows toward the final analysis
 * Formula: Z(t) = Z_α/2 / √t
 */
export function obrienFlemingBoundary(informationFraction: number, alpha: number, twoSided: boolean): number {
  if (informationFraction <= 0) return Infinity;
  if (informationFraction > 1) informationFraction = 1;

  const zAlpha = getZAlpha(alpha, twoSided);
  return zAlpha / Math.sqrt(informationFraction);
}

/**
 * Generate O'Brien-Fleming boundary curve points
 */
export function generateBoundaryCurve(
  ris: number,
  alpha: number,
  twoSided: boolean,
  numPoints: number = 50
): { upper: BoundaryPoint[], lower: BoundaryPoint[] } {
  const upper: BoundaryPoint[] = [];
  const lower: BoundaryPoint[] = [];

  // Start from a small fraction (not 0 to avoid infinity)
  const startFraction = 0.01;

  for (let i = 0; i < numPoints; i++) {
    const t = startFraction + (1 - startFraction) * (i / (numPoints - 1));
    const zBoundary = obrienFlemingBoundary(t, alpha, twoSided);
    const patients = Math.round(t * ris);

    upper.push({
      informationFraction: t,
      patients,
      zValue: zBoundary
    });

    lower.push({
      informationFraction: t,
      patients,
      zValue: -zBoundary
    });
  }

  return { upper, lower };
}

/**
 * Main function to calculate all TSA values
 */
export function calculateTSA(params: TSAParameters, trials?: TrialPoint[]): TSAResults {
  const zAlpha = getZAlpha(params.alpha, params.analysisType === 'two-sided');
  const zBeta = getZBeta(params.beta);

  // Calculate RIS
  const ris = calculateRIS(params);

  // Calculate adjusted RIS if heterogeneity correction is applied
  let risAdjusted = ris;
  if (params.heterogeneityCorrection !== 'none' && params.heterogeneityValue) {
    risAdjusted = calculateHARIS(ris, params.heterogeneityValue);
  }

  // Generate boundary curves
  const boundaries = generateBoundaryCurve(risAdjusted, params.alpha, params.analysisType === 'two-sided');

  // Experimental event rate
  const experimentalEventRate = params.controlEventRate * (1 - params.rrr);

  // Conventional boundaries (straight lines)
  const conventionalZ = params.analysisType === 'two-sided' ? 1.96 : 1.645;

  return {
    ris,
    risAdjusted,
    zAlpha,
    zBeta,
    experimentalEventRate,
    upperBoundary: boundaries.upper,
    lowerBoundary: boundaries.lower,
    conventionalUpperZ: conventionalZ,
    conventionalLowerZ: -conventionalZ
  };
}

/**
 * Generate Java code for TSA plot
 */
export function generateJavaCode(
  params: TSAParameters,
  results: TSAResults,
  trials: TrialPoint[],
  boundaryTrials?: TrialPoint[]
): string {
  const className = 'TSAGraph';

  // Format trial data as Java arrays
  const trialXData = trials.map(t => t.cumulativePatients).join(', ');
  const trialYData = trials.map(t => t.cumulativeZScore.toFixed(1)).join(', ');

  // Use boundary data if provided, otherwise use O'Brien-Fleming curve
  let boundaryXData: string;
  let boundaryYData: string;

  if (boundaryTrials && boundaryTrials.length > 0) {
    boundaryXData = boundaryTrials.map(t => t.cumulativePatients).join(', ');
    boundaryYData = boundaryTrials.map(t => t.cumulativeZScore.toFixed(1)).join(', ');
  } else {
    // Sample points from O'Brien-Fleming boundary
    const boundaryPoints = results.upperBoundary.filter((_, i) => i % 5 === 0);
    boundaryXData = boundaryPoints.map(p => p.patients).join(', ');
    boundaryYData = boundaryPoints.map(p => p.zValue.toFixed(1)).join(', ');
  }

  const xMax = Math.max(...trials.map(t => t.cumulativePatients), results.risAdjusted) * 1.1;

  return `/*
 * ${className}.java
 * Trial Sequential Analysis Graph
 * Generated by TSA Calculator
 *
 * Parameters:
 * - Alpha: ${params.alpha}
 * - Beta: ${params.beta}
 * - RRR: ${(params.rrr * 100).toFixed(0)}%
 * - RIS: ${results.ris} patients
 * - RIS Adjusted: ${results.risAdjusted} patients
 */

import javax.swing.*;
import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.io.File;

public class ${className} extends JPanel {

    // Graph dimensions
    private static final int WIDTH = 750;
    private static final int HEIGHT = 700;
    private static final int MARGIN_LEFT = 100;
    private static final int MARGIN_RIGHT = 100;
    private static final int MARGIN_TOP = 80;
    private static final int MARGIN_BOTTOM = 80;

    // Data ranges
    private static final double X_MIN = 0;
    private static final double X_MAX = ${Math.ceil(xMax)};
    private static final double Y_MIN = -8;
    private static final double Y_MAX = 8;

    // Required Information Size
    private static final double RIS = ${results.risAdjusted};

    // Z-curve data (actual cumulative evidence)
    private double[] zCurveX = {${trialXData}};
    private double[] zCurveY = {${trialYData}};

    // TSA boundary curve (O'Brien-Fleming adjusted)
    private double[] boundaryX = {${boundaryXData}};
    private double[] boundaryY = {${boundaryYData}};

    public ${className}() {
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
        g2.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);

        // White background
        g2.setColor(Color.WHITE);
        g2.fillRect(0, 0, WIDTH, HEIGHT);

        // Draw title
        g2.setColor(Color.BLACK);
        g2.setFont(new Font("SansSerif", Font.PLAIN, 14));
        String title = "${params.title}";
        FontMetrics fm = g2.getFontMetrics();
        int titleWidth = fm.stringWidth(title);
        g2.drawString(title, (WIDTH - titleWidth) / 2, 25);

        // Y-axis label
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        g2.drawString("Cumulative", 20, MARGIN_TOP - 20);
        g2.drawString("Z-Score", 20, MARGIN_TOP - 5);

        // Draw axes
        g2.setColor(Color.BLACK);
        g2.setStroke(new BasicStroke(1.0f));

        // Y-axis
        g2.drawLine(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT, HEIGHT - MARGIN_BOTTOM);
        g2.drawLine(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT - 5, MARGIN_TOP + 10);
        g2.drawLine(MARGIN_LEFT, MARGIN_TOP, MARGIN_LEFT + 5, MARGIN_TOP + 10);

        // X-axis at y=0
        int yZero = toScreenY(0);
        g2.drawLine(MARGIN_LEFT, yZero, WIDTH - MARGIN_RIGHT + 20, yZero);
        g2.drawLine(WIDTH - MARGIN_RIGHT + 20, yZero, WIDTH - MARGIN_RIGHT + 10, yZero - 5);
        g2.drawLine(WIDTH - MARGIN_RIGHT + 20, yZero, WIDTH - MARGIN_RIGHT + 10, yZero + 5);

        // Y-axis ticks and labels
        for (int y = -8; y <= 8; y++) {
            int screenY = toScreenY(y);
            g2.drawLine(MARGIN_LEFT - 5, screenY, MARGIN_LEFT, screenY);
            String label = String.valueOf(y);
            int labelWidth = g2.getFontMetrics().stringWidth(label);
            g2.drawString(label, MARGIN_LEFT - 10 - labelWidth, screenY + 4);
        }

        // X-axis label
        g2.drawString("Number of", WIDTH - 85, yZero - 25);
        g2.drawString("patients", WIDTH - 85, yZero - 10);
        g2.drawString("(Linear scaled)", WIDTH - 85, yZero + 5);

        // Rotated labels
        AffineTransform original = g2.getTransform();
        g2.rotate(-Math.PI/2, 55, toScreenY(4));
        g2.drawString("Favours", 35, toScreenY(4));
        g2.setTransform(original);
        g2.rotate(-Math.PI/2, 55, toScreenY(5.5));
        g2.drawString("Experimental", 15, toScreenY(5.5));
        g2.setTransform(original);

        g2.rotate(-Math.PI/2, 55, toScreenY(-3));
        g2.drawString("Favours", 35, toScreenY(-3));
        g2.setTransform(original);
        g2.rotate(-Math.PI/2, 55, toScreenY(-4.5));
        g2.drawString("Control", 40, toScreenY(-4.5));
        g2.setTransform(original);

        // Conventional boundary lines at Z = ±${results.conventionalUpperZ.toFixed(0)}
        g2.setColor(Color.BLACK);
        g2.setStroke(new BasicStroke(1.0f));
        g2.drawLine(MARGIN_LEFT, toScreenY(${results.conventionalUpperZ}), WIDTH - MARGIN_RIGHT, toScreenY(${results.conventionalUpperZ}));
        g2.drawLine(MARGIN_LEFT, toScreenY(${results.conventionalLowerZ}), WIDTH - MARGIN_RIGHT, toScreenY(${results.conventionalLowerZ}));

        // RIS vertical line
        g2.setColor(Color.RED);
        int xRIS = toScreenX(RIS);
        g2.drawLine(xRIS, MARGIN_TOP, xRIS, HEIGHT - MARGIN_BOTTOM);
        g2.drawString("TSA RRR ${(params.rrr * 100).toFixed(0)}% = " + (int)RIS, toScreenX(RIS + 20), MARGIN_TOP + 25);

        // Draw TSA boundary curve (red diamonds)
        g2.setColor(Color.RED);
        g2.setStroke(new BasicStroke(1.2f));
        for (int i = 0; i < boundaryX.length - 1; i++) {
            g2.drawLine(toScreenX(boundaryX[i]), toScreenY(boundaryY[i]),
                       toScreenX(boundaryX[i+1]), toScreenY(boundaryY[i+1]));
        }
        for (int i = 0; i < boundaryX.length; i++) {
            drawDiamond(g2, toScreenX(boundaryX[i]), toScreenY(boundaryY[i]), 5);
        }

        // Draw Z-curve (blue squares)
        g2.setColor(Color.BLUE);
        for (int i = 0; i < zCurveX.length - 1; i++) {
            g2.drawLine(toScreenX(zCurveX[i]), toScreenY(zCurveY[i]),
                       toScreenX(zCurveX[i+1]), toScreenY(zCurveY[i+1]));
        }
        for (int i = 0; i < zCurveX.length; i++) {
            drawSquare(g2, toScreenX(zCurveX[i]), toScreenY(zCurveY[i]), 4);
        }
        g2.drawString("Z-curve", WIDTH - MARGIN_RIGHT - 55, toScreenY(zCurveY[zCurveY.length-1] - 0.5));
    }

    private void drawDiamond(Graphics2D g2, int x, int y, int size) {
        int[] xPoints = {x, x + size, x, x - size};
        int[] yPoints = {y - size, y, y + size, y};
        g2.fillPolygon(xPoints, yPoints, 4);
    }

    private void drawSquare(Graphics2D g2, int x, int y, int size) {
        g2.fillRect(x - size, y - size, size * 2, size * 2);
    }

    public static void main(String[] args) throws Exception {
        ${className} panel = new ${className}();
        BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g2 = image.createGraphics();
        panel.setSize(WIDTH, HEIGHT);
        panel.paint(g2);
        g2.dispose();

        ImageIO.write(image, "png", new File("tsa_plot.png"));
        System.out.println("TSA plot saved to tsa_plot.png (" + WIDTH + "x" + HEIGHT + ")");
    }
}
`;
}

// Export for use in other modules
export default {
  calculateRIS,
  calculateHARIS,
  obrienFlemingBoundary,
  generateBoundaryCurve,
  calculateTSA,
  generateJavaCode,
  getZAlpha,
  getZBeta
};
