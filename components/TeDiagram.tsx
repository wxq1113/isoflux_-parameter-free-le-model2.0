import React, { useMemo, useState } from 'react';
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceDot,
  ReferenceLine,
  Label
} from 'recharts';
import { SimulationParams, SimulationResult } from '../types';
import { generateIsenthalp, generateSaturationCurve, es, GAMMA } from '../utils/physics';

interface Props {
  params: SimulationParams;
  result: SimulationResult;
  onParamChange?: (key: keyof SimulationParams, value: number) => void;
}

const TeDiagram: React.FC<Props> = ({ params, result, onParamChange }) => {
  const { Ta, Ts } = params;
  const { Tr, es_Tr, es_Ts, isCondensation } = result;

  // State for drag interaction
  const [isDragging, setIsDragging] = useState(false);
  const [activeParam, setActiveParam] = useState<'Ta' | 'Ts' | null>(null);
  
  // Store initial drag state for 2D movement of Air point
  const [dragStart, setDragStart] = useState<{
    chartY: number; // Pixel Y coordinate at start
    initialEa: number; // Vapor pressure at start
  } | null>(null);

  // Chart bounds with fixed padding to ensure stability during interaction
  const minT = Math.floor(Math.min(Ta, Ts, Tr, 0) - 10);
  const maxT = Math.ceil(Math.max(Ta, Ts, Tr, 45, 55) + 10);
  
  // Y-Axis Domain fixed for stability
  const yMin = -6;
  const yMax = 10;
  
  // Generate data series
  const saturationCurve = useMemo(() => generateSaturationCurve(minT, maxT), [minT, maxT]);
  
  // Use result.ea because it is calculated from RH in App.tsx
  const currentEa = result.ea;

  // 1. Actual Air Isenthalp (through Ta, ea) -> "Actual air isenthalp" (Solid Green)
  const airIsenthalp = useMemo(() => generateIsenthalp(Ta, currentEa, minT, maxT), [Ta, currentEa, minT, maxT]);
  
  // 2. Actual Surface Isenthalp (through Ts, es(Ts)) -> "Actual Surface isenthalp" (Solid Brown)
  const surfaceIsenthalp = useMemo(() => generateIsenthalp(Ts, result.es_Ts, minT, maxT), [Ts, result.es_Ts, minT, maxT]);

  // 3. Equilibrium Surface Isenthalp (through Tr, es(Tr)) -> "Equilibrium surface isenthalp" (Dashed Orange)
  const equilibriumIsenthalp = useMemo(() => generateIsenthalp(Tr, es_Tr, minT, maxT), [Tr, es_Tr, minT, maxT]);

  // 4. Equilibrium Air Isenthalp (Through Tr, ea) -> "Equilibrium air isenthalp" (Dashed Green)
  // Logic: Through (Tr, ea). If ea > es(Tr) [condensation], it physically merges with saturation, 
  // but for visualization we keep it passing through the anchor point.
  const anchorY = isCondensation ? es_Tr : currentEa;
  const dynamicAnchorIsenthalp = useMemo(() => generateIsenthalp(Tr, anchorY, minT, maxT), [Tr, anchorY, minT, maxT]);

  // Helpers to calculate Y at specific X for annotations
  const getLinearY = (x: number, x0: number, y0: number) => y0 - GAMMA * (x - x0);

  // Annotation Positions
  const xQn = minT + 3; // Left side
  const xLE = Math.min(maxT - 2, Math.max(minT + 2, Tr + 5)); // Near Equilibrium
  const xDh1 = maxT - 2; // Far Right
  const xDh2 = maxT - 6; // Far Right, slightly offset
  const xLabels = maxT - 1; // Position for h labels

  // Calculation for label Y positions
  const y_hs1 = getLinearY(xLabels, Ts, es_Ts); 
  const y_hs2 = getLinearY(xLabels, Tr, es_Tr);
  const y_ha1 = getLinearY(xLabels, Ta, currentEa);
  const y_ha2 = getLinearY(xLabels, Tr, anchorY);

  // Helper to shorten segments for arrows (create gaps)
  const shortenSegment = (p1: {x: number, y: number}, p2: {x: number, y: number}, gapFactor: number = 0.1) => {
    // Simple linear interpolation to back off from endpoints
    // Note: Since x and y axes have different scales, this is an approximation in data space
    // We strictly shorten based on X distance for simplicity as lines are mostly horizontal-ish
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    
    // Gap of ~1.5 degree C in X projection
    const gapX = (dx > 0 ? 1 : -1) * 1.5;
    
    // Check if segment is long enough
    if (Math.abs(dx) < 3) return [p1, p2]; // Don't shorten short segments

    const ratio = 1.5 / Math.abs(dx);
    
    return [
        { x: p1.x + dx * ratio, y: p1.y + dy * ratio },
        { x: p2.x - dx * ratio, y: p2.y - dy * ratio }
    ];
  };
  
  const arrow1 = shortenSegment({ x: Ts, y: es_Ts }, { x: Tr, y: es_Tr });
  const arrow2 = shortenSegment({ x: Ta, y: currentEa }, { x: Tr, y: currentEa });

  // Drag Handlers
  const handleMouseDown = (e: any) => {
    if (!e || e.activeLabel == null) return;
    const clickX = Number(e.activeLabel);

    const distTa = Math.abs(clickX - Ta);
    const distTs = Math.abs(clickX - Ts);

    // Determine target based on proximity
    const target = distTs < distTa ? 'Ts' : 'Ta';
    
    setActiveParam(target);
    setIsDragging(true);

    if (target === 'Ta') {
        if (e.chartY !== undefined) {
             setDragStart({
                 chartY: e.chartY,
                 initialEa: result.ea
             });
        }
        if (onParamChange) onParamChange('Ta', Math.min(45, Math.max(0, clickX)));
    } else {
        if (onParamChange) onParamChange('Ts', Math.min(55, Math.max(0, clickX)));
    }
  };

  const handleMouseMove = (e: any) => {
    if (!isDragging || !activeParam || !e || e.activeLabel == null || !onParamChange) return;
    
    const currentX = Number(e.activeLabel);

    if (activeParam === 'Ta') {
        const newTa = Math.min(45, Math.max(0, currentX));
        onParamChange('Ta', Number(newTa.toFixed(1)));

        if (dragStart && e.chartY !== undefined) {
            const currentPixelY = e.chartY;
            const deltaPixelY = dragStart.chartY - currentPixelY; 
            const scaleFactor = 0.038; 
            
            let newEa = dragStart.initialEa + (deltaPixelY * scaleFactor);
            newEa = Math.max(yMin, Math.min(yMax, newEa));
            
            const satVp = es(newTa);
            let newRH = (newEa / satVp) * 100;
            newRH = Math.max(0, Math.min(100, newRH));
            
            onParamChange('RH', Number(newRH.toFixed(1)));
        }

    } else {
        const newTs = Math.min(55, Math.max(0, currentX));
        onParamChange('Ts', Number(newTs.toFixed(1)));
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    setActiveParam(null);
    setDragStart(null);
  };

  return (
    <div className="w-full h-[500px] bg-white rounded-lg shadow-sm border border-slate-200 p-4" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
      <div className="flex justify-between items-center mb-2">
        <h3 className="text-lg font-bold text-slate-800">Thermodynamic Phase Space (T-e)</h3>
        <span className="text-xs text-slate-400 italic font-sans">
          Drag <strong>Air</strong> point (Red) or <strong>Surface</strong> point (Red).
        </span>
      </div>
      
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          margin={{ top: 20, right: 30, bottom: 20, left: 20 }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          <defs>
            {/* Arrowhead marker definition */}
            <marker id="arrowhead" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
            </marker>
          </defs>

          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis 
            dataKey="x" 
            type="number" 
            domain={[minT, maxT]} 
            allowDataOverflow={false}
            name="Temperature" 
            unit="°C"
            label={{ value: 'Temperature (T)', position: 'bottom', offset: 0, style: { fontFamily: '"Times New Roman", Times, serif' } }}
            tick={{ fontFamily: '"Times New Roman", Times, serif' }}
          />
          <YAxis 
            dataKey="y" 
            type="number" 
            domain={[yMin, yMax]} 
            allowDataOverflow={true}
            name="Vapor Pressure" 
            unit="kPa"
            label={{ value: 'Vapor Pressure (e)', angle: -90, position: 'insideLeft', style: { fontFamily: '"Times New Roman", Times, serif' } }}
            tick={{ fontFamily: '"Times New Roman", Times, serif' }}
          />
          <Tooltip 
            cursor={{ strokeDasharray: '3 3' }}
            wrapperStyle={{ fontFamily: '"Times New Roman", Times, serif' }}
            content={({ active, payload, label }) => {
              if (active && payload && payload.length) {
                return (
                  <div className="bg-white p-2 border border-slate-200 shadow-md rounded text-xs z-50">
                    <p className="font-bold">{`T: ${Number(label).toFixed(2)} °C`}</p>
                    {payload.map((entry: any, index: number) => (
                      <p key={index} style={{ color: entry.color }}>
                        {`${entry.name}: ${Number(entry.value).toFixed(3)} kPa`}
                      </p>
                    ))}
                  </div>
                );
              }
              return null;
            }}
          />

          {/* 1. Saturation Curve (Blue) */}
          <Line 
            data={saturationCurve} 
            type="monotone" 
            dataKey="y" 
            stroke="#3b82f6" 
            strokeWidth={3} 
            dot={false} 
            name="Saturation vapor pressure curve"
            isAnimationActive={false}
          />

          {/* 2. Actual Surface Isenthalp (Solid Brown) */}
          <Line 
            data={surfaceIsenthalp} 
            dataKey="y" 
            stroke="#c2410c" 
            strokeWidth={3} 
            dot={false} 
            name="Actual Surface isenthalp"
            isAnimationActive={false}
          />

          {/* 3. Equilibrium Surface Isenthalp (Dashed Light Orange) */}
          <Line 
            data={equilibriumIsenthalp} 
            dataKey="y" 
            stroke="#fb923c" 
            strokeWidth={2} 
            strokeDasharray="5 5"
            dot={false} 
            name="Equilibrium surface isenthalp"
            isAnimationActive={false}
          />

          {/* 4. Actual Air Isenthalp (Solid Dark Green) */}
          <Line 
            data={airIsenthalp} 
            dataKey="y" 
            stroke="#15803d" 
            strokeWidth={3} 
            dot={false} 
            name="Actual air isenthalp"
            isAnimationActive={false}
          />

          {/* 5. Equilibrium Air Isenthalp (Dashed Light Green) */}
          <Line 
            data={dynamicAnchorIsenthalp} 
            dataKey="y" 
            stroke="#86efac" 
            strokeWidth={2} 
            strokeDasharray="5 5"
            dot={false} 
            name="Equilibrium air isenthalp"
            isAnimationActive={false}
          />

          {/* === ANNOTATION ARROWS & LABELS === */}

          {/* Arrow 1: Actual Surface -> Equilibrium Surface (Path Direction) - Shortened */}
          <ReferenceLine 
            segment={arrow1} 
            stroke="#64748b"
            strokeWidth={2}
            markerEnd="url(#arrowhead)"
            isFront={true}
          />
           {/* Arrow 2: Actual Air -> Equilibrium Air (Path Direction) - Shortened */}
          <ReferenceLine 
            segment={arrow2} 
            stroke="#64748b" 
            strokeWidth={2}
            markerEnd="url(#arrowhead)"
            isFront={true}
          />

          {/* Labels for Isenthalps (h_s1, h_s2, h_a1, h_a2) */}
          <ReferenceDot x={xLabels} y={y_hs1} r={0} fill="none">
             <Label value="hs1" position="top" fill="#c2410c" fontSize={16} fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>
          <ReferenceDot x={xLabels} y={y_hs2} r={0} fill="none">
             <Label value="hs2" position="bottom" fill="#fb923c" fontSize={16} fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>
          <ReferenceDot x={xLabels} y={y_ha1} r={0} fill="none">
             <Label value="ha1" position="bottom" fill="#15803d" fontSize={16} fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>
          <ReferenceDot x={xLabels} y={y_ha2} r={0} fill="none">
             <Label value="ha2" position="top" fill="#86efac" fontSize={16} fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>


          {/* Dimension: Proportional to Qn (Between Actual Surface and Actual Air) */}
          <ReferenceLine 
            segment={[
                { x: xQn, y: getLinearY(xQn, Ts, es_Ts) }, 
                { x: xQn, y: getLinearY(xQn, Ta, currentEa) }
            ]} 
            stroke="#000"
            strokeWidth={1}
            markerEnd="url(#arrowhead)"
            markerStart="url(#arrowhead)"
            label={{ value: '∝ Qn', position: 'left', fill: 'black', fontSize: 14, fontFamily: '"Times New Roman", serif' }}
            isFront={true}
          />

          {/* Dimension: Proportional to LE_I (Between Eq Surface and Eq Air) */}
          <ReferenceLine 
            segment={[
                { x: xLE, y: getLinearY(xLE, Tr, es_Tr) }, 
                { x: xLE, y: getLinearY(xLE, Tr, anchorY) }
            ]} 
            stroke="#000"
            strokeWidth={1}
            markerEnd="url(#arrowhead)"
            markerStart="url(#arrowhead)"
            label={{ value: '∝ LE_I', position: 'right', fill: 'black', fontSize: 14, fontFamily: '"Times New Roman", serif' }}
            isFront={true}
          />

          {/* Dimension: Delta h (Surface: Actual vs Eq) */}
          <ReferenceLine 
            segment={[
                { x: xDh2, y: getLinearY(xDh2, Ts, es_Ts) }, 
                { x: xDh2, y: getLinearY(xDh2, Tr, es_Tr) }
            ]} 
            stroke="#666"
            strokeWidth={1}
            strokeDasharray="3 3"
            markerEnd="url(#arrowhead)"
            markerStart="url(#arrowhead)"
            label={{ value: 'Δh', position: 'right', fill: '#666', fontSize: 12, fontFamily: '"Times New Roman", serif' }}
            isFront={true}
          />

          {/* Dimension: Delta h (Air: Actual vs Eq) */}
          <ReferenceLine 
            segment={[
                { x: xDh1, y: getLinearY(xDh1, Ta, currentEa) }, 
                { x: xDh1, y: getLinearY(xDh1, Tr, anchorY) }
            ]} 
            stroke="#666"
            strokeWidth={1}
            strokeDasharray="3 3"
            markerEnd="url(#arrowhead)"
            markerStart="url(#arrowhead)"
            label={{ value: 'Δh', position: 'right', fill: '#666', fontSize: 12, fontFamily: '"Times New Roman", serif' }}
            isFront={true}
          />


          {/* === POINTS === */}
          {/* (Ta, ea) - Actual Air - RED */}
          <ReferenceDot x={Ta} y={currentEa} r={5} fill="#ef4444" stroke="white" strokeWidth={2}>
             <Label value="(Ta, ea)" position="bottom" offset={10} fill="#ef4444" fontSize={14} fontWeight="bold" fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>

          {/* (Ts, es*) - Actual Surface - RED */}
          <ReferenceDot x={Ts} y={es_Ts} r={5} fill="#ef4444" stroke="white" strokeWidth={2}>
             <Label value="(Ts, es*)" position="top" offset={10} fill="#ef4444" fontSize={14} fontWeight="bold" fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>

          {/* (Tr, er*) - Equilibrium Surface - BLUE */}
          <ReferenceDot x={Tr} y={es_Tr} r={5} fill="#3b82f6" stroke="white" strokeWidth={2}>
             <Label value="(Tr, er*)" position="top" offset={10} fill="#3b82f6" fontSize={14} fontWeight="bold" fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>

          {/* (Tr, ea) - Equilibrium Air - BLUE */}
          <ReferenceDot x={Tr} y={currentEa} r={5} fill="#3b82f6" stroke="white" strokeWidth={2}>
             <Label value="(Tr, ea)" position="bottom" offset={10} fill="#3b82f6" fontSize={14} fontWeight="bold" fontFamily='"Times New Roman", Times, serif' />
          </ReferenceDot>
          
          {/* EQUATION LABEL AT BOTTOM BLANK SPACE */}
          <ReferenceDot x={minT + (maxT - minT)/2} y={yMin + 2} r={0} fill="none">
             <Label 
               value="(hs2 - hs1) + (ha2 - ha1) = 0" 
               position="center" 
               fill="#1e293b" 
               fontSize={20} 
               fontWeight="bold" 
               fontFamily='"Times New Roman", Times, serif' 
             />
          </ReferenceDot>

          {/* Annotations */}
          {isCondensation && (
             <ReferenceDot x={Tr} y={es_Tr} r={0} fill="none">
                 <Label 
                    value="CONDENSATION" 
                    position="insideBottomRight" 
                    fill="#ef4444" 
                    fontWeight="bold"
                    fontFamily='"Times New Roman", Times, serif'
                    offset={20}
                 />
             </ReferenceDot>
          )}

        </ComposedChart>
      </ResponsiveContainer>
      
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm mt-2 justify-center font-serif text-slate-700">
        <div className="flex items-center"><span className="w-4 h-1 bg-blue-500 mr-2"></span>Saturation Curve</div>
        <div className="flex items-center"><span className="w-4 h-1 bg-orange-700 mr-2"></span>Actual Surface Isenthalp</div>
        <div className="flex items-center"><span className="w-4 h-1 border-t-2 border-dashed border-orange-400 mr-2"></span>Eq. Surface Isenthalp</div>
        <div className="flex items-center"><span className="w-4 h-1 bg-green-700 mr-2"></span>Actual Air Isenthalp</div>
        <div className="flex items-center"><span className="w-4 h-1 border-t-2 border-dashed border-green-300 mr-2"></span>Eq. Air Isenthalp</div>
      </div>
    </div>
  );
};

export default TeDiagram;