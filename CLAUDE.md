# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TSA Plot Generator is a **React/TypeScript application** that creates **Trial Sequential Analysis (TSA) graphs** - statistical visualizations used in clinical research and meta-analysis studies. This project reverse-engineers the Copenhagen Trial Unit's TSA software to create identical plot outputs.

## Build & Run Commands

```bash
# Install dependencies
cd tsa-app && npm install

# Development server (http://localhost:5173)
npm run dev

# Production build
npm run build

# Type checking
npx tsc --noEmit
```

## Architecture

### Main React Component
**`tsa-app/src/TSAPlotGenerator.tsx`** (~1200 lines):

```
TSAPlotGenerator
├── Interfaces
│   ├── TSAParameters - Analysis configuration (alpha, beta, RRR, boundary type, etc.)
│   ├── TSAResults - Calculated values (RIS, Z-values, boundaries)
│   ├── TrialPoint - Individual trial data
│   └── DisplayOptions - 10 toggleable graph elements
├── State Management
│   ├── params: TSAParameters - User-configurable analysis settings
│   ├── results: TSAResults - Calculated statistical values
│   ├── trials: TrialPoint[] - Trial data with events/n
│   └── displayOptions: DisplayOptions - Visual customization
├── TSAPlotSVG Component - SVG rendering with Copenhagen-style visuals
│   ├── O'Brien-Fleming boundary curves (red)
│   ├── Conventional Z-lines (±1.96)
│   ├── RIS vertical line
│   ├── Cumulative Z-curve with trial markers
│   ├── Inconclusive zone shading
│   └── Favours labels & axis arrows
├── Calculation Functions
│   ├── calculateMIS() - Meta-analysis Information Size
│   ├── calculateRIS() - Required Information Size
│   ├── calculateBoundaries() - O'Brien-Fleming α-spending
│   └── recalculateTrials() - Risk Difference meta-analysis
└── Export Functions
    ├── exportToPNG() - Canvas-based PNG export
    └── generateFlanaganJavaCode() - Java code generator
```

### Key Interfaces

```typescript
interface TSAParameters {
  title: string;
  analysisType: 'one-sided' | 'two-sided';
  alpha: number;              // Type I error (default 0.05)
  beta: number;               // Type II error (default 0.20)
  rrr: number;                // Relative Risk Reduction
  controlEventRate: number;   // Control group event rate
  heterogeneityCorrection: 'none' | 'D2' | 'I2';
  heterogeneityValue: number;
  boundaryType: 'OBrien-Fleming' | 'Pocock' | 'Haybittle-Peto';
  xAxisScaling: 'sampleSize' | 'infoFraction' | 'zScore';
}

interface DisplayOptions {
  showTSABoundary: boolean;       // Red boundary curves
  showConventionalLines: boolean; // Z = ±1.96 lines
  showRISLine: boolean;           // Vertical RIS line
  showZCurve: boolean;            // Blue Z-curve with trial points
  showTrialLabels: boolean;       // Trial name labels (Print mode)
  showBoundaryMarkers: boolean;   // Diamond markers on boundary
  showTrialMarkers: boolean;      // Square markers on Z-curve
  showInconclusiveFill: boolean;  // Shaded inconclusive zones
  showFavoursLabels: boolean;     // "Favours Experimental/Control" labels
  showAxisArrows: boolean;        // Arrows on axes
}
```

### Statistical Formulas

**O'Brien-Fleming Boundary:**
```
Z(t) = Zα / √t   where t = cumulative_n / RIS
```

**Risk Difference (Effect Measure):**
```
RD = (events_exp/n_exp) - (events_ctrl/n_ctrl)
SE = √[(p_exp(1-p_exp)/n_exp) + (p_ctrl(1-p_ctrl)/n_ctrl)]
Weight = 1/SE²
```

**Cumulative Z-score:**
```
Z = Σ(weight_i × RD_i) / √Σ(weight_i)
```

**Required Information Size (RIS):**
```
MIS = 4 × (Zα + Zβ)² / δ²
RIS = MIS × (1 + D²)   // Heterogeneity-adjusted
```

## Copenhagen TSA Software Codes

X-Axis Scaling (timeAxisScaling):
- 301: Z-score based
- 302: Sample Size
- 303: Information Fraction

Boundary Types (testStatisticBoundary):
- 0: O'Brien-Fleming
- 1: Pocock
- 2: Haybittle-Peto

## Java Flanagan Library Notes

The project can generate Java code using the Flanagan PlotGraph library:

```java
// Data array format: double[2*nCurves][nPoints]
// Even indices (0, 2, 4) = X values
// Odd indices (1, 3, 5) = Y values

// Point sizes MUST be even numbers
int[] pointSizes = {6, 6, 8};

// Color assignment: Red for boundaries, Blue for Z-curve
Color[] colors = {Color.RED, Color.RED, Color.BLUE};
```

## File Structure

```
tsa_plotgenerator/
├── tsa-app/                    # React application
│   ├── src/
│   │   ├── TSAPlotGenerator.tsx   # Main component (THE CORE FILE)
│   │   ├── TSACalculator.ts       # Statistical calculations
│   │   ├── main.tsx
│   │   └── index.css
│   ├── package.json
│   └── vite.config.ts
├── src/                        # Legacy Java version
│   └── TSAGraph.java
├── flanagan/                   # Flanagan PlotGraph library
├── Report Generated/           # Sample TSA reports from Copenhagen software
├── extracted/                  # Extracted Copenhagen TSA source files
├── TSA_SKILL_ARCHITECTURE.md   # Detailed skill documentation
└── CLAUDE.md                   # This file
```

## Development Workflow

1. **Add trials** - Enter trial name, events/totals for experimental and control groups
2. **Configure parameters** - Set alpha, beta, RRR, control event rate
3. **Review calculations** - Check pooled RD, heterogeneity, cumulative Z
4. **Customize display** - Toggle graph elements via Display Options panel
5. **Export** - PNG image or Java code for Flanagan library

## Key Design Decisions

- **Calculated Z-scores**: Z-values computed from trial event data (not manual input)
- **Risk Difference**: Using RD as primary effect measure (matches Copenhagen default)
- **Inverse-variance weighting**: Standard meta-analysis weighting scheme
- **Copenhagen visual style**: Red boundaries, blue Z-curve, specific font/arrow styling
- **Conditional rendering**: All SVG elements toggleable via DisplayOptions

## Session Notes

### Implemented Features
- X-axis scaling options (sample size, info fraction, Z-score)
- Display customization with 10 toggleable elements
- Sketch/Print view modes
- Java Flanagan code generator with proper data format
- Cumulative meta-analysis with heterogeneity statistics
- Copenhagen-style visual elements

### Copenhagen Integration Status
- ✅ O'Brien-Fleming boundaries
- ✅ Risk Difference calculations
- ✅ Heterogeneity correction (D², I²)
- ✅ X-axis scaling modes
- ✅ Visual styling (fonts, colors, markers)
- ⬜ Futility boundaries
- ⬜ Lan-DeMets spending functions
- ⬜ Other effect measures (OR, RR)
