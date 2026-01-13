# TSA Plot Generator - Agentic Skill Architecture

## Overview

This document defines the architecture for an agentic TSA (Trial Sequential Analysis) plot generator skill that can be used in Claude Code to create publication-quality TSA graphs.

## TSA Background

Trial Sequential Analysis combines:
1. **Cumulative Meta-Analysis** - Pooling results as trials are added
2. **Sequential Monitoring Boundaries** - Similar to interim analyses in RCTs
3. **Information Size Calculation** - Determining when enough evidence exists

### Key Visual Components

```
┌─────────────────────────────────────────────────────────┐
│                    TSA Graph Title                       │
├─────────────────────────────────────────────────────────┤
│ Cumulative                                               │
│ Z-Score ↑                                               │
│    8 ─┼─────────────────────────────────────────────    │
│      │  ◆  RIS Line                                     │
│    6 ─┼──│◆─────────────────────────────────────────    │
│      │  │ ◆                                             │
│    4 ─┼──│──◆───────────────────────────────────────    │
│  F   │  │   ◆      TSA Boundary (curved)               │
│  a 2 ─┼──│────◆═══════════════════════════════════════  │ ← Upper boundary
│  v   │  │     ◆                                         │
│  o 0 ─┼──│──────◆──■──■──■──■──■──■──■──→ Patients      │
│  u   │  │            Z-curve (blue squares)             │
│  r-2 ─┼══│════════════════════════════════════════════  │ ← Lower boundary
│  s   │  │                ■                              │
│   -4 ─┼──│────────────────■──────────────────────────   │
│  C   │  │                  ■                            │
│  o-6 ─┼──│───────────────────■───────────────────────   │
│  n   │  │                                               │
│  t-8 ─┼──│◆──────────────────────────────────────────   │
│  r   │  ↑                                               │
│  o   │ RIS                                              │
│  l   │                                                  │
└─────────────────────────────────────────────────────────┘
```

## Parameter Schema

### Required Parameters

```typescript
interface TSAParameters {
  // Meta-analysis identification
  title: string;                    // Graph title
  analysisType: 'two-sided' | 'one-sided';

  // Statistical parameters
  alpha: number;                    // Type I error (default: 0.05)
  beta: number;                     // Type II error (default: 0.20)
  power: number;                    // 1 - beta (default: 0.80)

  // Effect size parameters
  rrr: number;                      // Relative Risk Reduction (e.g., 0.20 = 20%)
  controlEventRate: number;         // Baseline event rate in control group

  // Heterogeneity
  heterogeneityCorrection: 'none' | 'D2' | 'I2';
  heterogeneityValue?: number;      // D² or I² value (0-100%)

  // Information Size
  ris: number;                      // Required Information Size (patients)
  risAdjusted?: number;             // RIS adjusted for heterogeneity

  // Boundary type
  boundaryType: 'OBrien-Fleming' | 'Pocock' | 'Haybittle-Peto';
}
```

### Z-Curve Data

```typescript
interface ZCurveData {
  // Each point represents a trial added to meta-analysis
  trials: TrialPoint[];
}

interface TrialPoint {
  cumulativePatients: number;       // X-axis: total patients so far
  cumulativeZScore: number;         // Y-axis: cumulative Z statistic
  trialName?: string;               // Optional: trial identifier
  year?: number;                    // Optional: publication year
}
```

### Boundary Curves

```typescript
interface BoundaryCurves {
  // O'Brien-Fleming boundaries (curved)
  upperTSABoundary: Point[];        // α-spending benefit boundary
  lowerTSABoundary: Point[];        // α-spending harm boundary

  // Futility boundaries (inner wedge)
  upperFutility?: Point[];
  lowerFutility?: Point[];

  // Conventional boundaries (straight lines at Z = ±1.96)
  conventionalUpper: number;        // Default: 1.96 for α=0.05
  conventionalLower: number;        // Default: -1.96
}
```

## Calculation Formulas

### 1. Required Information Size (RIS)

For a two-sided test with continuous outcome:

```
RIS = 4 × (Z_α/2 + Z_β)² / δ²

Where:
- Z_α/2 = Z-score for Type I error (1.96 for α=0.05)
- Z_β = Z-score for Type II error (0.84 for β=0.20)
- δ = standardized effect size
```

For binary outcomes:

```
RIS = 2 × (Z_α/2 + Z_β)² × (p₁(1-p₁) + p₂(1-p₂)) / (p₁ - p₂)²

Where:
- p₁ = event rate in experimental group
- p₂ = event rate in control group (baseline)
```

### 2. Heterogeneity-Adjusted RIS (HARIS)

```
HARIS = RIS / (1 - D²)

Where:
- D² = diversity (related to I² heterogeneity)
- D² = (Q - df) / Q × 100%  (if Q > df, else D² = 0)
```

### 3. O'Brien-Fleming Boundaries

The α-spending function for O'Brien-Fleming:

```
α(t) = 2 - 2Φ(Z_α/2 / √t)

Where:
- t = information fraction (current patients / RIS)
- Φ = standard normal CDF
- Z_α/2 = critical value for nominal α
```

The monitoring boundary at information fraction t:

```
Z_boundary(t) = Z_α/2 / √t
```

### 4. Cumulative Z-Score Calculation

```
Z_cumulative = (θ̂ - θ₀) / SE(θ̂)

Where:
- θ̂ = pooled effect estimate
- θ₀ = null hypothesis value (usually 0)
- SE(θ̂) = standard error of pooled estimate
```

## Output Formats

### 1. Java Code (Pure Java2D)
- No external dependencies
- Direct PNG export
- Full color support
- Publication quality

### 2. Java Code (Flanagan Library)
- Uses PlotGraph class
- Cubic spline interpolation
- Built-in axis handling
- Window display + file export

### 3. JSON Data Export
- All calculated values
- Boundary coordinates
- For use in other tools (R, Python, etc.)

## Skill Interface

```yaml
name: tsa-plot-generator
description: Generate Trial Sequential Analysis plots from meta-analysis parameters
triggers:
  - "create TSA plot"
  - "generate TSA graph"
  - "trial sequential analysis"
  - "/tsa"

inputs:
  - name: parameters
    type: TSAParameters
    required: true
    description: Statistical parameters for TSA

  - name: zCurveData
    type: ZCurveData
    required: true
    description: Cumulative Z-score data points

  - name: outputFormat
    type: enum[java2d, flanagan, json, png]
    default: java2d
    description: Output format for the plot

outputs:
  - type: file
    format: java | json | png
    description: Generated plot code or image
```

## Workflow

```mermaid
graph TD
    A[User provides TSA parameters] --> B{Validate inputs}
    B -->|Valid| C[Calculate RIS]
    B -->|Invalid| Z[Show error]
    C --> D[Calculate HARIS if heterogeneity]
    D --> E[Compute O'Brien-Fleming boundaries]
    E --> F[Process Z-curve data]
    F --> G{Output format?}
    G -->|Java2D| H[Generate Java2D code]
    G -->|Flanagan| I[Generate Flanagan code]
    G -->|JSON| J[Export JSON data]
    G -->|PNG| K[Generate & render PNG]
    H --> L[Return code file]
    I --> L
    J --> L
    K --> L
```

## Example Usage

### Input
```json
{
  "title": "TSA RRR 20% D2 adjusted is a Two-sided graph",
  "analysisType": "two-sided",
  "alpha": 0.05,
  "beta": 0.20,
  "rrr": 0.20,
  "heterogeneityCorrection": "D2",
  "heterogeneityValue": 50,
  "ris": 384,
  "zCurveData": {
    "trials": [
      {"cumulativePatients": 0, "cumulativeZScore": -0.5},
      {"cumulativePatients": 40, "cumulativeZScore": -0.5},
      {"cumulativePatients": 100, "cumulativeZScore": -2.5},
      {"cumulativePatients": 200, "cumulativeZScore": -2.6},
      {"cumulativePatients": 300, "cumulativeZScore": -2.7},
      {"cumulativePatients": 400, "cumulativeZScore": -2.7},
      {"cumulativePatients": 500, "cumulativeZScore": -4.0},
      {"cumulativePatients": 580, "cumulativeZScore": -5.0}
    ]
  }
}
```

### Output
Generated Java code or PNG file matching the TSA software output.

## Implementation Phases

### Phase 1: Core Engine
- [ ] Parameter validation
- [ ] RIS calculation
- [ ] O'Brien-Fleming boundary computation
- [ ] Z-score data processing

### Phase 2: Plot Generation
- [ ] Java2D renderer (from scientific-plot-generator)
- [ ] Flanagan adapter (from plotgraph-generator)
- [ ] Coordinate transformation system

### Phase 3: Skill Integration
- [ ] Claude Code skill definition
- [ ] Input/output handlers
- [ ] Error handling and validation messages

### Phase 4: Advanced Features
- [ ] Import from TSA software XML/JSON exports
- [ ] Multiple analysis overlays
- [ ] Interactive parameter exploration

## References

- [TSA Software - Copenhagen Trial Unit](https://ctu.dk/tsa/)
- [Understanding TSA Graphs (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10833018/)
- [RTSA R Package](https://cran.r-project.org/web/packages/RTSA/)
- [Flanagan Java Library](https://www.ee.ucl.ac.uk/mflanaga/java/PlotGraph.html)
