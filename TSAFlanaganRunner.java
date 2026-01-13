/*
 * TSAFlanaganRunner.java
 * Backend Java application that uses Flanagan PlotGraph to generate TSA plots
 *
 * Usage: java TSAFlanaganRunner params.json output.png
 *
 * Input JSON format:
 * {
 *   "title": "TSA Plot Title",
 *   "boundaryType": "OBrien-Fleming",
 *   "alpha": 0.05,
 *   "analysisType": "two-sided",
 *   "ris": 5000,
 *   "upperBoundary": [[n1,z1], [n2,z2], ...],
 *   "trials": [[n1,z1], [n2,z2], ...]
 * }
 */

import flanagan.plot.PlotGraph;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import javax.imageio.ImageIO;

public class TSAFlanaganRunner {

    public static void main(String[] args) throws Exception {
        if (args.length < 1) {
            System.out.println("Usage: java TSAFlanaganRunner <params.json> [output.png]");
            System.out.println("\nExample JSON:");
            System.out.println("{");
            System.out.println("  \"title\": \"TSA RRR 20% D2 adjusted\",");
            System.out.println("  \"boundaryType\": \"OBrien-Fleming\",");
            System.out.println("  \"alpha\": 0.05,");
            System.out.println("  \"ris\": 5000,");
            System.out.println("  \"boundary\": [[100, 5.16], [500, 2.31], [1000, 1.96]],");
            System.out.println("  \"trials\": [[0, -0.5], [100, -2.5], [300, -4.0]]");
            System.out.println("}");
            return;
        }

        String jsonPath = args[0];
        String outputPath = args.length > 1 ? args[1] : "tsa_flanagan_output.png";

        // Read JSON file
        String json = new String(Files.readAllBytes(Paths.get(jsonPath)));

        // Parse JSON (simple manual parsing for independence from external libs)
        String title = extractString(json, "title", "TSA Plot");
        String boundaryType = extractString(json, "boundaryType", "OBrien-Fleming");
        double alpha = extractDouble(json, "alpha", 0.05);
        int ris = extractInt(json, "ris", 5000);
        double[][] boundary = extractArray(json, "boundary");
        double[][] trials = extractArray(json, "trials");

        System.out.println("TSA Flanagan Plot Generator");
        System.out.println("==========================");
        System.out.println("Title: " + title);
        System.out.println("Boundary: " + boundaryType);
        System.out.println("RIS: " + ris);
        System.out.println("Boundary points: " + (boundary != null ? boundary.length : 0));
        System.out.println("Trial points: " + (trials != null ? trials.length : 0));

        // Create data array for PlotGraph
        // 3 curves: upper boundary, lower boundary, z-curve
        int nCurves = 3;
        int nPoints = Math.max(boundary != null ? boundary.length : 0,
                               trials != null ? trials.length : 0);

        double[][] data = PlotGraph.data(nCurves, nPoints);

        // Fill upper boundary (curve 0)
        if (boundary != null) {
            for (int i = 0; i < boundary.length; i++) {
                data[0][i] = boundary[i][0];  // n (patients)
                data[1][i] = boundary[i][1];  // z (upper)
            }
        }

        // Fill lower boundary (curve 1)
        if (boundary != null) {
            for (int i = 0; i < boundary.length; i++) {
                data[2][i] = boundary[i][0];   // n
                data[3][i] = -boundary[i][1];  // -z (lower)
            }
        }

        // Fill z-curve (curve 2)
        if (trials != null) {
            for (int i = 0; i < trials.length; i++) {
                data[4][i] = trials[i][0];  // n
                data[5][i] = trials[i][1];  // z
            }
        }

        // Create PlotGraph
        PlotGraph pg = new PlotGraph(data);

        pg.setGraphTitle(title);
        pg.setGraphTitle2(boundaryType + " boundaries, α=" + alpha + ", RIS=" + ris);
        pg.setXaxisLegend("Number of patients");
        pg.setYaxisLegend("Cumulative Z-Score");

        // Configure line and point styles
        int[] lineStyles = {3, 3, 3};  // point-to-point
        int[] pointStyles = {4, 4, 2}; // diamonds for boundary, squares for z-curve
        pg.setLine(lineStyles);
        pg.setPoint(pointStyles);

        // Set axis ranges
        pg.setYmin(-8.0);
        pg.setYmax(8.0);
        pg.setXmin(0.0);
        pg.setXmax(ris * 1.2);

        // Generate the plot
        pg.plot();

        System.out.println("\nPlot window opened!");
        System.out.println("The Flanagan PlotGraph window is now displaying the TSA plot.");

        // Note: PlotGraph opens a window - to save as PNG, we'd need additional code
        // For batch processing, use TSABatchGenerator instead
    }

    // Simple JSON parsing helpers
    private static String extractString(String json, String key, String defaultVal) {
        int idx = json.indexOf("\"" + key + "\"");
        if (idx < 0) return defaultVal;
        int start = json.indexOf("\"", idx + key.length() + 2) + 1;
        int end = json.indexOf("\"", start);
        return json.substring(start, end);
    }

    private static double extractDouble(String json, String key, double defaultVal) {
        int idx = json.indexOf("\"" + key + "\"");
        if (idx < 0) return defaultVal;
        int start = json.indexOf(":", idx) + 1;
        int end = start;
        while (end < json.length() && (Character.isDigit(json.charAt(end)) ||
               json.charAt(end) == '.' || json.charAt(end) == '-' || json.charAt(end) == ' ')) {
            end++;
        }
        return Double.parseDouble(json.substring(start, end).trim());
    }

    private static int extractInt(String json, String key, int defaultVal) {
        return (int) extractDouble(json, key, defaultVal);
    }

    private static double[][] extractArray(String json, String key) {
        int idx = json.indexOf("\"" + key + "\"");
        if (idx < 0) return null;
        int start = json.indexOf("[", idx);
        if (start < 0) return null;

        // Find matching ]
        int depth = 0;
        int end = start;
        for (int i = start; i < json.length(); i++) {
            if (json.charAt(i) == '[') depth++;
            if (json.charAt(i) == ']') depth--;
            if (depth == 0) {
                end = i + 1;
                break;
            }
        }

        String arrayStr = json.substring(start, end);
        // Parse [[n,z], [n,z], ...]
        java.util.List<double[]> points = new java.util.ArrayList<>();

        int i = 0;
        while (i < arrayStr.length()) {
            int pairStart = arrayStr.indexOf("[", i + 1);
            if (pairStart < 0) break;
            int pairEnd = arrayStr.indexOf("]", pairStart);
            if (pairEnd < 0) break;

            String pair = arrayStr.substring(pairStart + 1, pairEnd);
            String[] parts = pair.split(",");
            if (parts.length >= 2) {
                points.add(new double[]{
                    Double.parseDouble(parts[0].trim()),
                    Double.parseDouble(parts[1].trim())
                });
            }
            i = pairEnd + 1;
        }

        return points.toArray(new double[0][]);
    }
}
