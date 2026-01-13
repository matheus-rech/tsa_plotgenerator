/*
 * TSAGraph.java
 * Trial Sequential Analysis Graph - Improved Version
 */

import javax.swing.*;
import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.io.File;

public class TSAGraph extends JPanel {
    
    // Graph dimensions
    private static final int WIDTH = 750;
    private static final int HEIGHT = 700;
    private static final int MARGIN_LEFT = 100;
    private static final int MARGIN_RIGHT = 100;
    private static final int MARGIN_TOP = 80;
    private static final int MARGIN_BOTTOM = 80;
    
    // Data ranges
    private static final double X_MIN = 0;
    private static final double X_MAX = 600;
    private static final double Y_MIN = -8;
    private static final double Y_MAX = 8;
    
    // Red Z-curve data (experimental - goes up sharply then down)
    private double[] redX = {0, 25, 50, 75, 100, 115, 130, 145};
    private double[] redY = {-8, 4.0, 2.5, 1.0, 0.5, 2.0, 8.0, -8.0};
    
    // Blue Z-curve data (trends downward)
    private double[] blueX = {0, 40, 100, 200, 300, 400, 500, 580};
    private double[] blueY = {-0.5, -0.5, -2.5, -2.6, -2.7, -2.7, -4.0, -5.0};
    
    // Required Information Size vertical line position
    private static final double RIS = 130;
    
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
        g2.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        
        // White background
        g2.setColor(Color.WHITE);
        g2.fillRect(0, 0, WIDTH, HEIGHT);
        
        // Draw title
        g2.setColor(Color.BLACK);
        g2.setFont(new Font("SansSerif", Font.PLAIN, 14));
        String title = "TSA RRR 20% D2 adjusted is a Two-sided graph";
        FontMetrics fm = g2.getFontMetrics();
        int titleWidth = fm.stringWidth(title);
        g2.drawString(title, (WIDTH - titleWidth) / 2, 25);
        
        // Y-axis label at top left
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        g2.drawString("Cumulative", 20, MARGIN_TOP - 20);
        g2.drawString("Z-Score", 20, MARGIN_TOP - 5);
        
        // Draw Y-axis with upward arrow
        g2.setColor(Color.BLACK);
        g2.setStroke(new BasicStroke(1.0f));
        int yAxisTop = MARGIN_TOP;
        int yAxisBottom = HEIGHT - MARGIN_BOTTOM;
        g2.drawLine(MARGIN_LEFT, yAxisTop, MARGIN_LEFT, yAxisBottom);
        
        // Upward arrow on Y-axis
        g2.drawLine(MARGIN_LEFT, yAxisTop, MARGIN_LEFT - 5, yAxisTop + 10);
        g2.drawLine(MARGIN_LEFT, yAxisTop, MARGIN_LEFT + 5, yAxisTop + 10);
        
        // X-axis (at y=0) with arrow
        int yZero = toScreenY(0);
        g2.drawLine(MARGIN_LEFT, yZero, WIDTH - MARGIN_RIGHT + 20, yZero);
        // Arrow on X-axis
        int arrowX = WIDTH - MARGIN_RIGHT + 20;
        g2.drawLine(arrowX, yZero, arrowX - 10, yZero - 5);
        g2.drawLine(arrowX, yZero, arrowX - 10, yZero + 5);
        
        // Y-axis tick marks and labels
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        for (int y = -8; y <= 8; y++) {
            int screenY = toScreenY(y);
            g2.drawLine(MARGIN_LEFT - 5, screenY, MARGIN_LEFT, screenY);
            String label = String.valueOf(y);
            int labelWidth = g2.getFontMetrics().stringWidth(label);
            g2.drawString(label, MARGIN_LEFT - 10 - labelWidth, screenY + 4);
        }
        
        // X-axis label on right
        g2.drawString("Number of", WIDTH - 85, yZero - 25);
        g2.drawString("patients", WIDTH - 85, yZero - 10);
        g2.drawString("(Linear scaled)", WIDTH - 85, yZero + 5);
        
        // "242" label near the x-axis intersection
        g2.drawString("242", toScreenX(95), yZero + 18);
        
        // "Favours Experimental" - rotated on left side (upper half)
        AffineTransform originalTransform = g2.getTransform();
        g2.rotate(-Math.PI/2, 55, toScreenY(4));
        g2.drawString("Favours", 35, toScreenY(4));
        g2.setTransform(originalTransform);
        g2.rotate(-Math.PI/2, 55, toScreenY(5.5));
        g2.drawString("Experimental", 15, toScreenY(5.5));
        g2.setTransform(originalTransform);
        
        // "Favours Control" - rotated on left side (lower half)
        g2.rotate(-Math.PI/2, 55, toScreenY(-3));
        g2.drawString("Favours", 35, toScreenY(-3));
        g2.setTransform(originalTransform);
        g2.rotate(-Math.PI/2, 55, toScreenY(-4.5));
        g2.drawString("Control", 40, toScreenY(-4.5));
        g2.setTransform(originalTransform);
        
        // Draw horizontal boundary lines at Z = +2 and Z = -2
        g2.setColor(Color.BLACK);
        g2.setStroke(new BasicStroke(1.0f));
        int y2 = toScreenY(2);
        int yMinus2 = toScreenY(-2);
        g2.drawLine(MARGIN_LEFT, y2, WIDTH - MARGIN_RIGHT, y2);
        g2.drawLine(MARGIN_LEFT, yMinus2, WIDTH - MARGIN_RIGHT, yMinus2);
        
        // Draw vertical line at RIS (red)
        g2.setColor(Color.RED);
        g2.setStroke(new BasicStroke(1.0f));
        int xRIS = toScreenX(RIS);
        g2.drawLine(xRIS, MARGIN_TOP, xRIS, HEIGHT - MARGIN_BOTTOM);
        
        // RIS annotation in red
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        g2.setColor(Color.RED);
        g2.drawString("TSA RRR 20% D2 adjusted = 384", toScreenX(150), MARGIN_TOP + 25);
        
        // Draw red Z-curve with connecting lines
        g2.setColor(Color.RED);
        g2.setStroke(new BasicStroke(1.2f));
        for (int i = 0; i < redX.length - 1; i++) {
            g2.drawLine(toScreenX(redX[i]), toScreenY(redY[i]), 
                       toScreenX(redX[i+1]), toScreenY(redY[i+1]));
        }
        // Draw diamonds for red curve
        for (int i = 0; i < redX.length; i++) {
            drawDiamond(g2, toScreenX(redX[i]), toScreenY(redY[i]), 5, true);
        }
        
        // Draw blue Z-curve with connecting lines
        g2.setColor(Color.BLUE);
        g2.setStroke(new BasicStroke(1.2f));
        for (int i = 0; i < blueX.length - 1; i++) {
            g2.drawLine(toScreenX(blueX[i]), toScreenY(blueY[i]), 
                       toScreenX(blueX[i+1]), toScreenY(blueY[i+1]));
        }
        // Draw filled squares for blue curve
        for (int i = 0; i < blueX.length; i++) {
            drawSquare(g2, toScreenX(blueX[i]), toScreenY(blueY[i]), 4, true);
        }
        
        // "Z-curve" label in blue
        g2.setColor(Color.BLUE);
        g2.setFont(new Font("SansSerif", Font.PLAIN, 11));
        g2.drawString("Z-curve", WIDTH - MARGIN_RIGHT - 55, toScreenY(-5.3));
    }
    
    private void drawDiamond(Graphics2D g2, int x, int y, int size, boolean filled) {
        int[] xPoints = {x, x + size, x, x - size};
        int[] yPoints = {y - size, y, y + size, y};
        if (filled) {
            g2.fillPolygon(xPoints, yPoints, 4);
        }
        g2.drawPolygon(xPoints, yPoints, 4);
    }
    
    private void drawSquare(Graphics2D g2, int x, int y, int size, boolean filled) {
        if (filled) {
            g2.fillRect(x - size, y - size, size * 2, size * 2);
        }
        g2.drawRect(x - size, y - size, size * 2, size * 2);
    }
    
    public static void main(String[] args) throws Exception {
        // Create the panel
        TSAGraph panel = new TSAGraph();
        
        // Create buffered image
        BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g2 = image.createGraphics();
        
        // Paint to image
        panel.setSize(WIDTH, HEIGHT);
        panel.paint(g2);
        g2.dispose();
        
        // Save to file
        ImageIO.write(image, "png", new File("tsa_plot.png"));
        System.out.println("TSA plot saved to tsa_plot.png (" + WIDTH + "x" + HEIGHT + ")");
    }
}
