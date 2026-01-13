/*
 *   Class Plot
 *   Base class for PlotGraph
 *
 *   Reverse-engineered from PlotGraph.java usage patterns
 *   Original by: Dr Michael Thomas Flanagan
 *   This reconstruction for TSA plotting purposes
 */

package flanagan.plot;

import java.awt.*;
import javax.swing.*;
import java.awt.geom.*;

public class Plot extends Canvas {

    // Data arrays
    protected double[][] data = null;
    protected int nCurves = 0;
    protected int[] nPoints = null;
    protected int maxPoints = 0;

    // Graph dimensions (pixels)
    protected int xLen = 560;
    protected int xBot = 100;
    protected int xTop = 660;
    protected int yLen = 400;
    protected int yTop = 80;
    protected int yBot = 480;

    // Data ranges
    protected double xMin = 0.0;
    protected double xMax = 1.0;
    protected double yMin = 0.0;
    protected double yMax = 1.0;

    // Titles and legends
    protected String graphTitle = "";
    protected String graphTitle2 = "";
    protected String xAxisLegend = "x";
    protected String xAxisUnits = "";
    protected String yAxisLegend = "y";
    protected String yAxisUnits = "";

    // Line and point styles
    protected int[] lineOpt = null;      // 0=no line, 1=line, 2=dashed, 3=point-to-point
    protected int[] pointOpt = null;     // 0=none, 1=circle, 2=square, 3=triangle, 4=diamond, 5=cross, 6=plus, 7=X
    protected int[] pointSize = null;
    protected Color[] lineColor = null;

    // Options
    protected boolean[] trimOpt = null;
    protected boolean[] minMaxOpt = null;
    protected double xLowFac = 0.05;
    protected double yLowFac = 0.05;
    protected boolean noOffset = false;
    protected boolean xLog = false;
    protected boolean yLog = false;

    // Colors
    protected static final Color[] defaultColors = {
        Color.RED, Color.BLUE, Color.GREEN, Color.MAGENTA,
        Color.CYAN, Color.ORANGE, Color.PINK, Color.YELLOW
    };

    // Default constructor
    public Plot() {
    }

    // Constructor with 2D data array
    public Plot(double[][] data) {
        this.data = data;
        if (data != null && data.length >= 2) {
            this.nCurves = data.length / 2;
            this.nPoints = new int[nCurves];
            this.maxPoints = 0;
            for (int i = 0; i < nCurves; i++) {
                this.nPoints[i] = data[2 * i].length;
                if (this.nPoints[i] > this.maxPoints) {
                    this.maxPoints = this.nPoints[i];
                }
            }
            initializeArrays();
            calculateDataRanges();
        }
    }

    // Constructor with 1D arrays
    public Plot(double[] xData, double[] yData) {
        this.nCurves = 1;
        this.data = new double[2][xData.length];
        System.arraycopy(xData, 0, this.data[0], 0, xData.length);
        System.arraycopy(yData, 0, this.data[1], 0, yData.length);
        this.nPoints = new int[]{xData.length};
        this.maxPoints = xData.length;
        initializeArrays();
        calculateDataRanges();
    }

    // Static method to create data array (matching Flanagan API)
    public static double[][] data(int nCurves, int nPoints) {
        return new double[2 * nCurves][nPoints];
    }

    private void initializeArrays() {
        lineOpt = new int[nCurves];
        pointOpt = new int[nCurves];
        pointSize = new int[nCurves];
        lineColor = new Color[nCurves];
        trimOpt = new boolean[nCurves];
        minMaxOpt = new boolean[nCurves];

        for (int i = 0; i < nCurves; i++) {
            lineOpt[i] = 3;  // point-to-point by default
            pointOpt[i] = 1; // circles by default
            pointSize[i] = 4;
            lineColor[i] = defaultColors[i % defaultColors.length];
            trimOpt[i] = false;
            minMaxOpt[i] = true;
        }
    }

    private void calculateDataRanges() {
        if (data == null || nCurves == 0) return;

        xMin = Double.MAX_VALUE;
        xMax = -Double.MAX_VALUE;
        yMin = Double.MAX_VALUE;
        yMax = -Double.MAX_VALUE;

        for (int i = 0; i < nCurves; i++) {
            if (!minMaxOpt[i]) continue;
            for (int j = 0; j < nPoints[i]; j++) {
                double x = data[2 * i][j];
                double y = data[2 * i + 1][j];
                if (!Double.isNaN(x) && !Double.isInfinite(x)) {
                    if (x < xMin) xMin = x;
                    if (x > xMax) xMax = x;
                }
                if (!Double.isNaN(y) && !Double.isInfinite(y)) {
                    if (y < yMin) yMin = y;
                    if (y > yMax) yMax = y;
                }
            }
        }

        // Add some padding
        double xPad = (xMax - xMin) * xLowFac;
        double yPad = (yMax - yMin) * yLowFac;
        if (!noOffset) {
            xMin -= xPad;
            xMax += xPad;
            yMin -= yPad;
            yMax += yPad;
        }
    }

    // Coordinate transformations
    protected int toScreenX(double dataX) {
        return (int) (xBot + (dataX - xMin) / (xMax - xMin) * xLen);
    }

    protected int toScreenY(double dataY) {
        return (int) (yBot - (dataY - yMin) / (yMax - yMin) * yLen);
    }

    // Main graph drawing method
    public void graph(Graphics g) {
        Graphics2D g2 = (Graphics2D) g;
        g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

        // Background
        g2.setColor(Color.WHITE);
        g2.fillRect(0, 0, getWidth(), getHeight());

        // Title
        g2.setColor(Color.BLACK);
        g2.setFont(new Font("SansSerif", Font.BOLD, 14));
        FontMetrics fm = g2.getFontMetrics();
        if (graphTitle != null && !graphTitle.isEmpty()) {
            g2.drawString(graphTitle, (getWidth() - fm.stringWidth(graphTitle)) / 2, 25);
        }
        if (graphTitle2 != null && !graphTitle2.isEmpty()) {
            g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
            g2.drawString(graphTitle2, (getWidth() - fm.stringWidth(graphTitle2)) / 2, 45);
        }

        // Draw axes
        g2.setColor(Color.BLACK);
        g2.setStroke(new BasicStroke(1.5f));
        // Y-axis
        g2.drawLine(xBot, yTop, xBot, yBot);
        // X-axis
        g2.drawLine(xBot, yBot, xTop, yBot);

        // Y-axis arrow
        g2.drawLine(xBot, yTop, xBot - 5, yTop + 10);
        g2.drawLine(xBot, yTop, xBot + 5, yTop + 10);
        // X-axis arrow
        g2.drawLine(xTop, yBot, xTop - 10, yBot - 5);
        g2.drawLine(xTop, yBot, xTop - 10, yBot + 5);

        // Axis labels
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        String xLabel = xAxisLegend;
        if (xAxisUnits != null && !xAxisUnits.isEmpty()) {
            xLabel += " (" + xAxisUnits + ")";
        }
        g2.drawString(xLabel, (xBot + xTop) / 2 - fm.stringWidth(xLabel) / 2, yBot + 50);

        // Y-axis label (rotated)
        AffineTransform original = g2.getTransform();
        String yLabel = yAxisLegend;
        if (yAxisUnits != null && !yAxisUnits.isEmpty()) {
            yLabel += " (" + yAxisUnits + ")";
        }
        g2.rotate(-Math.PI / 2, 30, (yTop + yBot) / 2);
        g2.drawString(yLabel, 30 - fm.stringWidth(yLabel) / 2, (yTop + yBot) / 2);
        g2.setTransform(original);

        // Draw tick marks and labels
        g2.setFont(new Font("SansSerif", Font.PLAIN, 9));
        drawTicks(g2);

        // Draw data curves
        for (int curve = 0; curve < nCurves; curve++) {
            drawCurve(g2, curve);
        }
    }

    private void drawTicks(Graphics2D g2) {
        // X-axis ticks
        double xStep = niceNumber((xMax - xMin) / 5);
        double xStart = Math.ceil(xMin / xStep) * xStep;
        for (double x = xStart; x <= xMax; x += xStep) {
            int sx = toScreenX(x);
            g2.drawLine(sx, yBot, sx, yBot + 5);
            String label = formatNumber(x);
            FontMetrics fm = g2.getFontMetrics();
            g2.drawString(label, sx - fm.stringWidth(label) / 2, yBot + 18);
        }

        // Y-axis ticks
        double yStep = niceNumber((yMax - yMin) / 5);
        double yStart = Math.ceil(yMin / yStep) * yStep;
        for (double y = yStart; y <= yMax; y += yStep) {
            int sy = toScreenY(y);
            g2.drawLine(xBot - 5, sy, xBot, sy);
            String label = formatNumber(y);
            g2.drawString(label, xBot - 10 - g2.getFontMetrics().stringWidth(label), sy + 4);
        }
    }

    private void drawCurve(Graphics2D g2, int curve) {
        g2.setColor(lineColor[curve]);

        // Draw lines
        if (lineOpt[curve] > 0) {
            if (lineOpt[curve] == 2) {
                g2.setStroke(new BasicStroke(1.5f, BasicStroke.CAP_BUTT,
                    BasicStroke.JOIN_MITER, 10.0f, new float[]{5.0f, 5.0f}, 0.0f));
            } else {
                g2.setStroke(new BasicStroke(1.5f));
            }

            for (int i = 0; i < nPoints[curve] - 1; i++) {
                double x1 = data[2 * curve][i];
                double y1 = data[2 * curve + 1][i];
                double x2 = data[2 * curve][i + 1];
                double y2 = data[2 * curve + 1][i + 1];

                if (!Double.isNaN(x1) && !Double.isNaN(y1) &&
                    !Double.isNaN(x2) && !Double.isNaN(y2) &&
                    !Double.isInfinite(y1) && !Double.isInfinite(y2)) {
                    g2.drawLine(toScreenX(x1), toScreenY(y1), toScreenX(x2), toScreenY(y2));
                }
            }
        }

        // Draw points
        if (pointOpt[curve] > 0) {
            g2.setStroke(new BasicStroke(1.0f));
            for (int i = 0; i < nPoints[curve]; i++) {
                double x = data[2 * curve][i];
                double y = data[2 * curve + 1][i];
                if (!Double.isNaN(x) && !Double.isNaN(y) && !Double.isInfinite(y)) {
                    drawPoint(g2, toScreenX(x), toScreenY(y), pointOpt[curve], pointSize[curve]);
                }
            }
        }
    }

    private void drawPoint(Graphics2D g2, int x, int y, int style, int size) {
        switch (style) {
            case 1: // Circle
                g2.fillOval(x - size, y - size, size * 2, size * 2);
                break;
            case 2: // Square
                g2.fillRect(x - size, y - size, size * 2, size * 2);
                break;
            case 3: // Triangle
                int[] tx = {x, x + size, x - size};
                int[] ty = {y - size, y + size, y + size};
                g2.fillPolygon(tx, ty, 3);
                break;
            case 4: // Diamond
                int[] dx = {x, x + size, x, x - size};
                int[] dy = {y - size, y, y + size, y};
                g2.fillPolygon(dx, dy, 4);
                break;
            case 5: // Cross
                g2.drawLine(x - size, y - size, x + size, y + size);
                g2.drawLine(x - size, y + size, x + size, y - size);
                break;
            case 6: // Plus
                g2.drawLine(x - size, y, x + size, y);
                g2.drawLine(x, y - size, x, y + size);
                break;
            case 7: // X (for poles)
                g2.setStroke(new BasicStroke(2.0f));
                g2.drawLine(x - size, y - size, x + size, y + size);
                g2.drawLine(x - size, y + size, x + size, y - size);
                break;
        }
    }

    // Utility for nice axis numbers
    private double niceNumber(double range) {
        double exponent = Math.floor(Math.log10(range));
        double fraction = range / Math.pow(10, exponent);
        double nice;
        if (fraction < 1.5) nice = 1;
        else if (fraction < 3) nice = 2;
        else if (fraction < 7) nice = 5;
        else nice = 10;
        return nice * Math.pow(10, exponent);
    }

    private String formatNumber(double n) {
        if (Math.abs(n) < 1e-10) return "0";
        if (Math.abs(n) >= 1000 || Math.abs(n) < 0.01) {
            return String.format("%.1e", n);
        }
        return String.format("%.2f", n);
    }

    // Setters
    public void setGraphTitle(String title) { this.graphTitle = title; }
    public void setGraphTitle2(String title) { this.graphTitle2 = title; }
    public void setXaxisLegend(String legend) { this.xAxisLegend = legend; }
    public void setYaxisLegend(String legend) { this.yAxisLegend = legend; }
    public void setXaxisUnitsName(String units) { this.xAxisUnits = units; }
    public void setYaxisUnitsName(String units) { this.yAxisUnits = units; }

    public void setLine(int[] lineOpt) { this.lineOpt = lineOpt; }
    public void setPoint(int[] pointOpt) { this.pointOpt = pointOpt; }
    public void setPointSize(int[] pointSize) { this.pointSize = pointSize; }

    public void setTrimOpt(boolean[] trimOpt) { this.trimOpt = trimOpt; }
    public void setMinMaxOpt(boolean[] minMaxOpt) {
        this.minMaxOpt = minMaxOpt;
        calculateDataRanges();
    }

    public void setXlowFac(double fac) { this.xLowFac = fac; }
    public void setYlowFac(double fac) { this.yLowFac = fac; }
    public void setNoOffset(boolean noOffset) { this.noOffset = noOffset; }

    public void setXmin(double min) { this.xMin = min; }
    public void setXmax(double max) { this.xMax = max; }
    public void setYmin(double min) { this.yMin = min; }
    public void setYmax(double max) { this.yMax = max; }

    public void setXlog(boolean log) { this.xLog = log; }
    public void setYlog(boolean log) { this.yLog = log; }
}
