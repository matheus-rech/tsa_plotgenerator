import React, { useState } from 'react';
import { Copy, Check, Plus, Trash2, Settings, Code, Eye } from 'lucide-react';

const POINT_STYLES = [
  { value: 0, label: 'Filled circle', symbol: '●' },
  { value: 1, label: 'Open circle', symbol: '○' },
  { value: 2, label: 'Filled square', symbol: '■' },
  { value: 3, label: 'Open square', symbol: '□' },
  { value: 4, label: 'Filled diamond', symbol: '◆' },
  { value: 5, label: 'Open diamond', symbol: '◇' },
  { value: 6, label: 'X cross', symbol: '✕' },
  { value: 7, label: '+ cross', symbol: '+' },
  { value: 8, label: 'No point', symbol: '—' },
];

const LINE_STYLES = [
  { value: 0, label: 'No line', desc: 'Points only' },
  { value: 1, label: 'Cubic spline (continuous)', desc: 'Smooth interpolation' },
  { value: 2, label: 'Cubic spline (dashed)', desc: 'Smooth dashed line' },
  { value: 3, label: 'Point-to-point (solid)', desc: 'Direct connections' },
  { value: 4, label: 'Point-to-point (dashed)', desc: 'Direct dashed' },
];

const COLORS = [
  'black', 'blue', 'red', 'green', 'magenta', 'cyan', 'orange', 'gray'
];

export default function PlotGraphGenerator() {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  
  const [config, setConfig] = useState({
    className: 'MyPlot',
    graphTitle: 'My Graph',
    graphTitle2: '',
    xAxisLegend: 'X Axis',
    yAxisLegend: 'Y Axis',
    xAxisUnits: '',
    yAxisUnits: '',
    graphWidth: 800,
    graphHeight: 600,
    xAxisLen: 560,
    yAxisLen: 400,
    fontSize: 14,
    closeChoice: 1,
    noXOffset: false,
    noYOffset: false,
    trimOpt: false,
    minMaxOpt: false,
    dataInputMethod: 'arrays',
    curves: [
      {
        id: 1,
        name: 'Curve 1',
        xData: '1.0, 2.0, 3.0, 4.0, 5.0',
        yData: '2.0, 4.0, 3.0, 5.0, 4.5',
        pointStyle: 0,
        lineStyle: 1,
        pointSize: 6,
        dashLength: 5,
        hasErrorBars: false,
        errorData: '0.2, 0.3, 0.2, 0.4, 0.3',
      }
    ],
    niPoints: 200,
  });

  const updateConfig = (key, value) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  const addCurve = () => {
    const newId = Math.max(...config.curves.map(c => c.id)) + 1;
    setConfig(prev => ({
      ...prev,
      curves: [...prev.curves, {
        id: newId,
        name: `Curve ${newId}`,
        xData: '1.0, 2.0, 3.0, 4.0, 5.0',
        yData: '1.0, 2.0, 3.0, 4.0, 5.0',
        pointStyle: (newId - 1) % 8,
        lineStyle: 1,
        pointSize: 6,
        dashLength: 5,
        hasErrorBars: false,
        errorData: '',
      }]
    }));
  };

  const removeCurve = (id) => {
    if (config.curves.length > 1) {
      setConfig(prev => ({
        ...prev,
        curves: prev.curves.filter(c => c.id !== id)
      }));
    }
  };

  const updateCurve = (id, key, value) => {
    setConfig(prev => ({
      ...prev,
      curves: prev.curves.map(c => c.id === id ? { ...c, [key]: value } : c)
    }));
  };

  const generateCode = () => {
    const nCurves = config.curves.length;
    const pointStyles = config.curves.map(c => c.pointStyle);
    const lineStyles = config.curves.map(c => c.lineStyle);
    const pointSizes = config.curves.map(c => c.pointSize);
    const dashLengths = config.curves.map(c => c.dashLength);
    
    let code = `/*
 * ${config.className}.java
 * Generated using PlotGraph Code Generator
 * Uses Michael Thomas Flanagan's Java Library
 */

package mypackage;

import flanagan.plot.PlotGraph;

public class ${config.className} {
    
    public static void main(String[] args) {
`;

    if (config.dataInputMethod === 'arrays') {
      // Find max points across all curves
      const maxPoints = Math.max(...config.curves.map(c => 
        c.xData.split(',').filter(x => x.trim()).length
      ));
      
      code += `        // Number of curves and data points
        int nCurves = ${nCurves};
        int nPoints = ${maxPoints};
        
        // Initialize data array using PlotGraph.data() helper
        // Returns double[2*nCurves][nPoints] filled with dataFill value
        double[][] data = PlotGraph.data(nCurves, nPoints);
        
`;
      
      config.curves.forEach((curve, idx) => {
        const xValues = curve.xData.split(',').map(x => x.trim()).filter(x => x);
        const yValues = curve.yData.split(',').map(y => y.trim()).filter(y => y);
        
        code += `        // ${curve.name} - X data (row ${idx * 2})\n`;
        xValues.forEach((val, i) => {
          code += `        data[${idx * 2}][${i}] = ${val};\n`;
        });
        
        code += `        // ${curve.name} - Y data (row ${idx * 2 + 1})\n`;
        yValues.forEach((val, i) => {
          code += `        data[${idx * 2 + 1}][${i}] = ${val};\n`;
        });
        code += '\n';
      });
    } else {
      code += `        // Alternative: Use separate X and Y arrays for single curve
        double[] xData = {${config.curves[0].xData}};
        double[] yData = {${config.curves[0].yData}};
        
`;
    }

    // Create PlotGraph instance
    if (config.dataInputMethod === 'arrays') {
      code += `        // Create PlotGraph instance with 2D data array
        PlotGraph pg = new PlotGraph(data);
`;
    } else {
      code += `        // Create PlotGraph instance with separate X/Y arrays
        PlotGraph pg = new PlotGraph(xData, yData);
`;
    }

    code += `
        // Set titles and labels
        pg.setGraphTitle("${config.graphTitle}");
`;
    
    if (config.graphTitle2) {
      code += `        pg.setGraphTitle2("${config.graphTitle2}");
`;
    }
    
    code += `        pg.setXaxisLegend("${config.xAxisLegend}");
        pg.setYaxisLegend("${config.yAxisLegend}");
`;
    
    if (config.xAxisUnits) {
      code += `        pg.setXaxisUnitsName("${config.xAxisUnits}");
`;
    }
    if (config.yAxisUnits) {
      code += `        pg.setYaxisUnitsName("${config.yAxisUnits}");
`;
    }

    // Window and graph dimensions
    if (config.graphWidth !== 800 || config.graphHeight !== 600) {
      code += `
        // Window dimensions
        pg.setGraphWidth(${config.graphWidth});
        pg.setGraphHeight(${config.graphHeight});
`;
    }

    if (config.xAxisLen !== 560 || config.yAxisLen !== 400) {
      code += `
        // Graph area dimensions
        pg.setXaxisLen(${config.xAxisLen});
        pg.setYaxisLen(${config.yAxisLen});
`;
    }

    if (config.fontSize !== 14) {
      code += `        pg.setFontSize(${config.fontSize});
`;
    }

    // Point and line styles
    code += `
        // Point styles: 0=filled circle, 1=open circle, 2=filled square,
        // 3=open square, 4=filled diamond, 5=open diamond, 6=x cross, 7=+ cross, 8=no point
        int[] pointStyles = {${pointStyles.join(', ')}};
        pg.setPoint(pointStyles);
        
        // Line styles: 0=no line, 1=cubic spline, 2=cubic spline dashed,
        // 3=point-to-point, 4=point-to-point dashed
        int[] lineStyles = {${lineStyles.join(', ')}};
        pg.setLine(lineStyles);
`;

    // Point sizes if not default
    if (pointSizes.some(s => s !== 6)) {
      code += `
        // Point sizes in pixels (must be even numbers)
        int[] pointSizes = {${pointSizes.join(', ')}};
        pg.setPointSize(pointSizes);
`;
    }

    // Dash lengths if using dashed lines
    if (lineStyles.some(l => l === 1 || l === 3)) {
      code += `
        // Dash lengths for dashed line styles
        int[] dashLengths = {${dashLengths.join(', ')}};
        pg.setDashLength(dashLengths);
`;
    }

    // Error bars
    const curvesWithErrors = config.curves.filter(c => c.hasErrorBars && c.errorData.trim());
    if (curvesWithErrors.length > 0) {
      code += `
        // Error bars
`;
      curvesWithErrors.forEach((curve, idx) => {
        const curveIndex = config.curves.indexOf(curve);
        code += `        double[] errorBars${curveIndex} = {${curve.errorData}};
        pg.setErrorBars(${curveIndex}, errorBars${curveIndex});
`;
      });
    }

    // Interpolation points
    if (config.niPoints !== 200 && lineStyles.some(l => l === 0 || l === 1)) {
      code += `
        // Number of interpolation points for cubic spline
        pg.setNiPoints(${config.niPoints});
`;
    }

    // Options
    if (config.noXOffset) {
      code += `        pg.setNoXoffset(true);  // Remove X axis offset
`;
    }
    if (config.noYOffset) {
      code += `        pg.setNoYoffset(true);  // Remove Y axis offset
`;
    }
    if (config.trimOpt) {
      code += `        pg.setTrimOpt(true);    // Trim axis to data range
`;
    }
    if (config.minMaxOpt) {
      code += `        pg.setMinMaxOpt(true);  // Show min/max values
`;
    }

    if (config.closeChoice !== 1) {
      code += `
        // Close behavior: 1=exit program, 2=hide window only
        pg.setCloseChoice(${config.closeChoice});
`;
    }

    code += `
        // Display the graph
        pg.plot();
    }
}
`;

    return code;
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(generateCode());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const TabButton = ({ id, label, icon: Icon }) => (
    <button
      onClick={() => setActiveTab(id)}
      className={`flex items-center gap-2 px-4 py-2 rounded-t-lg font-medium transition-colors ${
        activeTab === id
          ? 'bg-white text-blue-600 border-t border-l border-r border-gray-200'
          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
      }`}
    >
      <Icon size={16} />
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-6xl mx-auto">
        <div className="bg-gradient-to-r from-blue-600 to-blue-800 text-white p-6 rounded-t-xl">
          <h1 className="text-2xl font-bold">Flanagan PlotGraph Code Generator</h1>
          <p className="text-blue-100 mt-1">Generate Java code for Michael Thomas Flanagan's plotting library</p>
        </div>

        <div className="flex gap-1 bg-gray-100 px-4 pt-4">
          <TabButton id="basic" label="Basic Settings" icon={Settings} />
          <TabButton id="curves" label="Data & Curves" icon={Eye} />
          <TabButton id="code" label="Generated Code" icon={Code} />
        </div>

        <div className="bg-white border border-gray-200 rounded-b-xl shadow-lg p-6">
          {activeTab === 'basic' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-800 border-b pb-2">Class & Titles</h3>
                  
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Class Name</label>
                    <input
                      type="text"
                      value={config.className}
                      onChange={(e) => updateConfig('className', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Graph Title</label>
                    <input
                      type="text"
                      value={config.graphTitle}
                      onChange={(e) => updateConfig('graphTitle', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Graph Subtitle (optional)</label>
                    <input
                      type="text"
                      value={config.graphTitle2}
                      onChange={(e) => updateConfig('graphTitle2', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="Secondary title line"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-800 border-b pb-2">Axis Labels</h3>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">X Axis Legend</label>
                      <input
                        type="text"
                        value={config.xAxisLegend}
                        onChange={(e) => updateConfig('xAxisLegend', e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">X Units</label>
                      <input
                        type="text"
                        value={config.xAxisUnits}
                        onChange={(e) => updateConfig('xAxisUnits', e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g., seconds"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Y Axis Legend</label>
                      <input
                        type="text"
                        value={config.yAxisLegend}
                        onChange={(e) => updateConfig('yAxisLegend', e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Y Units</label>
                      <input
                        type="text"
                        value={config.yAxisUnits}
                        onChange={(e) => updateConfig('yAxisUnits', e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g., meters"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-800 border-b pb-2">Window Size</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Width (px)</label>
                      <input
                        type="number"
                        value={config.graphWidth}
                        onChange={(e) => updateConfig('graphWidth', parseInt(e.target.value) || 800)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Height (px)</label>
                      <input
                        type="number"
                        value={config.graphHeight}
                        onChange={(e) => updateConfig('graphHeight', parseInt(e.target.value) || 600)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">X Axis Length</label>
                      <input
                        type="number"
                        value={config.xAxisLen}
                        onChange={(e) => updateConfig('xAxisLen', parseInt(e.target.value) || 560)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Y Axis Length</label>
                      <input
                        type="number"
                        value={config.yAxisLen}
                        onChange={(e) => updateConfig('yAxisLen', parseInt(e.target.value) || 400)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-semibold text-gray-800 border-b pb-2">Options</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Font Size</label>
                      <input
                        type="number"
                        value={config.fontSize}
                        onChange={(e) => updateConfig('fontSize', parseInt(e.target.value) || 14)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Spline Points</label>
                      <input
                        type="number"
                        value={config.niPoints}
                        onChange={(e) => updateConfig('niPoints', parseInt(e.target.value) || 200)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.noXOffset}
                        onChange={(e) => updateConfig('noXOffset', e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm text-gray-700">No X axis offset</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.noYOffset}
                        onChange={(e) => updateConfig('noYOffset', e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm text-gray-700">No Y axis offset</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.trimOpt}
                        onChange={(e) => updateConfig('trimOpt', e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm text-gray-700">Trim axes to data range</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.minMaxOpt}
                        onChange={(e) => updateConfig('minMaxOpt', e.target.checked)}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm text-gray-700">Show min/max values</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Close Behavior</label>
                    <select
                      value={config.closeChoice}
                      onChange={(e) => updateConfig('closeChoice', parseInt(e.target.value))}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value={1}>Exit program on close</option>
                      <option value={2}>Hide window only</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'curves' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="font-semibold text-gray-800">Data Curves ({config.curves.length})</h3>
                <button
                  onClick={addCurve}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  <Plus size={16} />
                  Add Curve
                </button>
              </div>

              <div className="space-y-4">
                {config.curves.map((curve, idx) => (
                  <div key={curve.id} className="border rounded-lg p-4 bg-gray-50">
                    <div className="flex justify-between items-center mb-4">
                      <input
                        type="text"
                        value={curve.name}
                        onChange={(e) => updateCurve(curve.id, 'name', e.target.value)}
                        className="font-medium text-gray-800 bg-transparent border-b border-gray-300 focus:border-blue-500 focus:outline-none px-1"
                      />
                      {config.curves.length > 1 && (
                        <button
                          onClick={() => removeCurve(curve.id)}
                          className="text-red-500 hover:text-red-700 p-1"
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          X Data (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={curve.xData}
                          onChange={(e) => updateCurve(curve.id, 'xData', e.target.value)}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-sm"
                          placeholder="1.0, 2.0, 3.0, 4.0, 5.0"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Y Data (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={curve.yData}
                          onChange={(e) => updateCurve(curve.id, 'yData', e.target.value)}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-sm"
                          placeholder="1.0, 4.0, 9.0, 16.0, 25.0"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Point Style</label>
                        <select
                          value={curve.pointStyle}
                          onChange={(e) => updateCurve(curve.id, 'pointStyle', parseInt(e.target.value))}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        >
                          {POINT_STYLES.map(style => (
                            <option key={style.value} value={style.value}>
                              {style.symbol} {style.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Line Style</label>
                        <select
                          value={curve.lineStyle}
                          onChange={(e) => updateCurve(curve.id, 'lineStyle', parseInt(e.target.value))}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        >
                          {LINE_STYLES.map(style => (
                            <option key={style.value} value={style.value}>
                              {style.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Point Size</label>
                        <input
                          type="number"
                          value={curve.pointSize}
                          onChange={(e) => updateCurve(curve.id, 'pointSize', parseInt(e.target.value) || 6)}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          min="2"
                          step="2"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Dash Length</label>
                        <input
                          type="number"
                          value={curve.dashLength}
                          onChange={(e) => updateCurve(curve.id, 'dashLength', parseInt(e.target.value) || 5)}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          min="1"
                        />
                      </div>
                    </div>

                    <div className="mt-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={curve.hasErrorBars}
                          onChange={(e) => updateCurve(curve.id, 'hasErrorBars', e.target.checked)}
                          className="rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-sm text-gray-700">Include error bars</span>
                      </label>
                      {curve.hasErrorBars && (
                        <div className="mt-2">
                          <input
                            type="text"
                            value={curve.errorData}
                            onChange={(e) => updateCurve(curve.id, 'errorData', e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono text-sm"
                            placeholder="Error values (comma-separated, same length as data)"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <h4 className="font-medium text-blue-800 mb-2">Point Style Reference</h4>
                <div className="grid grid-cols-3 md:grid-cols-5 gap-2 text-sm">
                  {POINT_STYLES.map(style => (
                    <div key={style.value} className="flex items-center gap-2">
                      <span className="text-xl">{style.symbol}</span>
                      <span className="text-gray-600">{style.value}: {style.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'code' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="font-semibold text-gray-800">Generated Java Code</h3>
                <button
                  onClick={copyToClipboard}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                    copied
                      ? 'bg-green-600 text-white'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  {copied ? 'Copied!' : 'Copy Code'}
                </button>
              </div>

              <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg overflow-x-auto text-sm leading-relaxed">
                <code>{generateCode()}</code>
              </pre>

              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                <h4 className="font-medium text-yellow-800 mb-2">Usage Notes</h4>
                <ul className="text-sm text-yellow-700 space-y-1 list-disc list-inside">
                  <li>Requires Michael Thomas Flanagan's Java library (flanagan.jar)</li>
                  <li>Point sizes must be even numbers for proper rendering</li>
                  <li>Data arrays use format: double[2*nCurves][nPoints] where even rows are X, odd rows are Y</li>
                  <li>Cubic spline interpolation works best with monotonically increasing X values</li>
                  <li>Use PlotGraph.data(nCurves, nPoints) to initialize arrays with default fill value</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
