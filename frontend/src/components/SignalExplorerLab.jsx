import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleHelp, Crosshair, Play, Pause, Sparkles, Activity, User, Volume2, VolumeX } from "lucide-react";
import { toast } from "../sonner.jsx";
import { clientGenerateSignal, clientCalculateConvolution, RANDOM_SIGNAL_PRESETS } from "../clientMathEngine.js";
import { API, MathFormula } from "./MathText.jsx";

export function SignalPlot({ originalSamples, transformedSamples, domain, signalType, isAnimating }) {
  const [hoverPt, setHoverPt] = useState(null);
  const isDiscrete = domain === "discrete";

  const allPts = useMemo(() => {
    return [...(originalSamples || []), ...(transformedSamples || [])];
  }, [originalSamples, transformedSamples]);

  if (!originalSamples?.length) {
    return <div className="result-empty">Configure parameters and click "Generate & Transform" to render signal.</div>;
  }

  const xs = allPts.map(p => p.t);
  const ys = allPts.map(p => p.y);
  const minX = Math.min(...xs, 0);
  const maxX = Math.max(...xs, 0);
  let minY = Math.min(...ys, 0);
  let maxY = Math.max(...ys, 0);

  if (Math.abs(maxY - minY) < 0.1) {
    minY -= 1;
    maxY += 1;
  } else {
    const pad = (maxY - minY) * 0.18;
    minY -= pad;
    maxY += pad;
  }

  const svgW = 760;
  const svgH = 340;
  const margin = { left: 55, right: 35, top: 25, bottom: 45 };
  const plotW = svgW - margin.left - margin.right;
  const plotH = svgH - margin.top - margin.bottom;

  const mapX = val => margin.left + ((val - minX) / (maxX - minX || 1)) * plotW;
  const mapY = val => margin.top + ((maxY - val) / (maxY - minY || 1)) * plotH;

  const yZero = mapY(0);
  const xZero = mapX(0);

  const xTicks = [];
  const xStep = Math.max(1, Math.round((maxX - minX) / 8));
  for (let xVal = Math.ceil(minX); xVal <= Math.floor(maxX); xVal += xStep) {
    xTicks.push(xVal);
  }

  const yTicks = [
    minY + (maxY - minY) * 0.1,
    minY + (maxY - minY) * 0.35,
    0,
    minY + (maxY - minY) * 0.65,
    minY + (maxY - minY) * 0.9
  ].filter((v, i, self) => self.findIndex(t => Math.abs(t - v) < 0.05) === i);

  const buildPath = samples => {
    if (!samples?.length) return "";
    return samples.reduce(
      (acc, pt, i) => `${acc} ${i === 0 ? "M" : "L"} ${mapX(pt.t).toFixed(1)} ${mapY(pt.y).toFixed(1)}`,
      ""
    );
  };

  const origPath = !isDiscrete ? buildPath(originalSamples) : "";
  const transPath = !isDiscrete ? buildPath(transformedSamples) : "";

  return (
    <div className="signal-plot-wrapper">
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="signal-svg"
        onMouseMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          const mouseX = e.clientX - rect.left;
          const svgX = (mouseX / rect.width) * svgW;
          const tVal = minX + ((svgX - margin.left) / plotW) * (maxX - minX);
          if (originalSamples?.length) {
            let closest = originalSamples[0];
            let closestDist = Math.abs(closest.t - tVal);
            for (const pt of originalSamples) {
              const d = Math.abs(pt.t - tVal);
              if (d < closestDist) {
                closest = pt;
                closestDist = d;
              }
            }
            const transMatch = transformedSamples?.find(tp => Math.abs(tp.t - closest.t) < 0.001);
            setHoverPt({ t: closest.t, yOrig: closest.y, yTrans: transMatch?.y ?? null });
          }
        }}
        onMouseLeave={() => setHoverPt(null)}
      >
        {/* Horizontal grid lines & ticks */}
        {yTicks.map((yVal, i) => {
          const py = mapY(yVal);
          return (
            <g key={`ygrid-${i}`}>
              <line
                x1={margin.left}
                y1={py}
                x2={svgW - margin.right}
                y2={py}
                stroke="rgba(245, 239, 230, 0.06)"
                strokeDasharray="3 3"
              />
              <text
                x={margin.left - 10}
                y={py + 4}
                fill="#a3b5a5"
                fontSize="11"
                textAnchor="end"
                fontFamily="JetBrains Mono, monospace"
              >
                {yVal.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Vertical grid lines & ticks */}
        {xTicks.map((xVal, i) => {
          const px = mapX(xVal);
          return (
            <g key={`xgrid-${i}`}>
              <line
                x1={px}
                y1={margin.top}
                x2={px}
                y2={svgH - margin.bottom}
                stroke="rgba(245, 239, 230, 0.06)"
                strokeDasharray="3 3"
              />
              <text
                x={px}
                y={svgH - margin.bottom + 20}
                fill="#a3b5a5"
                fontSize="11"
                textAnchor="middle"
                fontFamily="JetBrains Mono, monospace"
              >
                {xVal}
              </text>
            </g>
          );
        })}

        {/* Zero Axes */}
        {yZero >= margin.top && yZero <= svgH - margin.bottom && (
          <line
            x1={margin.left}
            y1={yZero}
            x2={svgW - margin.right}
            y2={yZero}
            stroke="rgba(245, 239, 230, 0.3)"
            strokeWidth="1.5"
          />
        )}
        {xZero >= margin.left && xZero <= svgW - margin.right && (
          <line
            x1={xZero}
            y1={margin.top}
            x2={xZero}
            y2={svgH - margin.bottom}
            stroke="rgba(245, 239, 230, 0.3)"
            strokeWidth="1.5"
          />
        )}

        {/* Axis Labels */}
        <text
          x={svgW - margin.right}
          y={yZero - 8}
          fill="#f5efe6"
          fontSize="12"
          textAnchor="end"
          fontFamily="JetBrains Mono, monospace"
        >
          {isDiscrete ? "n" : "t"}
        </text>
        <text
          x={xZero + 8}
          y={margin.top + 10}
          fill="#f5efe6"
          fontSize="12"
          fontFamily="JetBrains Mono, monospace"
        >
          Amplitude
        </text>

        {/* CONTINUOUS CURVES */}
        {!isDiscrete && (
          <>
            {origPath && (
              <path
                d={origPath}
                fill="none"
                stroke="#f5efe6"
                strokeWidth="2.0"
                opacity="0.75"
                strokeDasharray="5 3"
              />
            )}
            {transPath && (
              <path
                d={transPath}
                fill="none"
                stroke="#c23b60"
                strokeWidth="2.8"
              />
            )}
          </>
        )}

        {/* DISCRETE STEM PLOT */}
        {isDiscrete && (
          <>
            {/* Original Signal Stems */}
            {originalSamples.map((pt, i) => {
              const cx = mapX(pt.t);
              const cy = mapY(pt.y);
              return (
                <g key={`orig-stem-${i}`} opacity="0.6">
                  <line
                    x1={cx}
                    y1={yZero}
                    x2={cx}
                    y2={cy}
                    stroke="#f5efe6"
                    strokeWidth="1.8"
                    strokeDasharray="3 2"
                  />
                  <circle cx={cx} cy={cy} r="3.5" fill="#f5efe6" />
                </g>
              );
            })}
            {/* Transformed Signal Stems */}
            {transformedSamples.map((pt, i) => {
              const cx = mapX(pt.t);
              const cy = mapY(pt.y);
              return (
                <g key={`trans-stem-${i}`}>
                  <line
                    x1={cx}
                    y1={yZero}
                    x2={cx}
                    y2={cy}
                    stroke="#c23b60"
                    strokeWidth="2.4"
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r="4.5"
                    fill="#c23b60"
                    stroke="#781d39"
                    strokeWidth="1.2"
                  />
                </g>
              );
            })}
          </>
        )}

        {/* Hover Crosshair */}
        {hoverPt && (
          <g>
            <line
              x1={mapX(hoverPt.t)}
              y1={margin.top}
              x2={mapX(hoverPt.t)}
              y2={svgH - margin.bottom}
              stroke="rgba(194, 59, 96, 0.6)"
              strokeDasharray="3 3"
            />
            <circle
              cx={mapX(hoverPt.t)}
              cy={mapY(hoverPt.yOrig)}
              r="5"
              fill="#f5efe6"
              stroke="#0d0b0e"
              strokeWidth="2"
            />
            {hoverPt.yTrans != null && (
              <circle
                cx={mapX(hoverPt.t)}
                cy={mapY(hoverPt.yTrans)}
                r="6"
                fill="#c23b60"
                stroke="#f5efe6"
                strokeWidth="2"
              />
            )}
          </g>
        )}
      </svg>

      {/* Legend & Hover Info */}
      <div className="signal-plot-footer">
        <div className="plot-legend">
          <div className="legend-item">
            <span className="legend-marker base-marker" />
            <span>Base Signal x({isDiscrete ? "n" : "t"})</span>
          </div>
          <div className="legend-item">
            <span className="legend-marker trans-marker" />
            <span>Transformed Signal y({isDiscrete ? "n" : "t"})</span>
          </div>
        </div>

        {hoverPt && (
          <div className="hover-badge">
            <span>{isDiscrete ? `n = ${hoverPt.t}` : `t = ${hoverPt.t.toFixed(2)}`}</span>
            <span>x = {hoverPt.yOrig.toFixed(3)}</span>
            {hoverPt.yTrans != null && <span>y = {hoverPt.yTrans.toFixed(3)}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

// ====================================================
// CONVOLUTION SUB-TRACK SVG COMPONENT
// ====================================================
export function ConvTrackSvg({ points, domain, strokeColor, fillColor, showArea = false, activePoint = null }) {
  if (!points?.length) return <div className="result-empty">No data points.</div>;
  const isDisc = domain === "discrete";
  const xs = points.map(p => (isDisc ? (p.k ?? p.n) : p.t));
  const ys = points.map(p => p.y);
  const minX = Math.min(...xs, 0);
  const maxX = Math.max(...xs, 0);
  let minY = Math.min(...ys, 0);
  let maxY = Math.max(...ys, 0);

  if (Math.abs(maxY - minY) < 0.1) {
    minY -= 1;
    maxY += 1;
  } else {
    const pad = (maxY - minY) * 0.2;
    minY -= pad;
    maxY += pad;
  }

  const svgW = 440;
  const svgH = 140;
  const margin = { left: 40, right: 25, top: 15, bottom: 25 };
  const plotW = svgW - margin.left - margin.right;
  const plotH = svgH - margin.top - margin.bottom;

  const mapX = val => margin.left + ((val - minX) / (maxX - minX || 1)) * plotW;
  const mapY = val => margin.top + ((maxY - val) / (maxY - minY || 1)) * plotH;
  const yZero = mapY(0);
  const xZero = mapX(0);

  let pathD = "";
  let areaD = "";
  if (!isDisc) {
    pathD = points.reduce((acc, p, i) => `${acc} ${i === 0 ? "M" : "L"} ${mapX(p.t).toFixed(1)} ${mapY(p.y).toFixed(1)}`, "");
    if (showArea && points.length > 1) {
      areaD = `${pathD} L ${mapX(points[points.length - 1].t).toFixed(1)} ${yZero} L ${mapX(points[0].t).toFixed(1)} ${yZero} Z`;
    }
  }

  return (
    <svg viewBox={`0 0 ${svgW} ${svgH}`} className="conv-track-svg">
      <line x1={margin.left} y1={yZero} x2={svgW - margin.right} y2={yZero} stroke="rgba(245, 239, 230, 0.2)" strokeWidth="1" />
      <line x1={xZero} y1={margin.top} x2={xZero} y2={svgH - margin.bottom} stroke="rgba(245, 239, 230, 0.2)" strokeWidth="1" />

      {showArea && areaD && <path d={areaD} fill={fillColor || "rgba(194, 59, 96, 0.25)"} />}
      {!isDisc && pathD && <path d={pathD} fill="none" stroke={strokeColor || "#f5efe6"} strokeWidth="2" />}

      {isDisc && points.map((p, i) => {
        const valX = p.k ?? p.n;
        const cx = mapX(valX);
        const cy = mapY(p.y);
        return (
          <g key={i}>
            <line x1={cx} y1={yZero} x2={cx} y2={cy} stroke={strokeColor || "#c23b60"} strokeWidth="1.8" />
            <circle cx={cx} cy={cy} r="3.5" fill={strokeColor || "#c23b60"} />
          </g>
        );
      })}

      {activePoint != null && (
        <g>
          <line
            x1={mapX(activePoint.x)}
            y1={margin.top}
            x2={mapX(activePoint.x)}
            y2={svgH - margin.bottom}
            stroke="rgba(194, 59, 96, 0.8)"
            strokeDasharray="3 3"
          />
          <circle cx={mapX(activePoint.x)} cy={mapY(activePoint.y)} r="5.5" fill="#c23b60" stroke="#f5efe6" strokeWidth="2" />
        </g>
      )}
    </svg>
  );
}

// ====================================================
// MODULE 07: SIGNAL EXPLORER COMPONENT
// ====================================================
export function SignalExplorer() {
  const [signalType, setSignalType] = useState("sine");
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioCtxRef = useRef(null);
  const audioOscRef = useRef(null);

  const toggleSignalAudio = () => {
    if (isPlayingAudio) {
      if (audioOscRef.current) {
        try { audioOscRef.current.stop(); } catch (_) {}
        audioOscRef.current = null;
      }
      setIsPlayingAudio(false);
      toast.info("Audio Synthesis Muted");
      return;
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (signalType === "sine" || signalType === "cosine") osc.type = "sine";
      else if (signalType === "step" || signalType === "rect") osc.type = "square";
      else if (signalType === "ramp") osc.type = "sawtooth";
      else osc.type = "triangle";

      const pitchFreq = Math.min(Math.max((Number(frequency) || 2) * 110, 110), 880);
      osc.frequency.setValueAtTime(pitchFreq, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      audioOscRef.current = osc;
      setIsPlayingAudio(true);
      toast.success("Synthesizing Signal Audio", {
        description: `Playing ${signalType} tone at ${pitchFreq.toFixed(0)} Hz.`
      });
    } catch (_) {
      toast.error("Web Audio Synthesis Unavailable");
    }
  };

  // Stop oscillator & close AudioContext on unmount
  useEffect(() => {
    return () => {
      if (audioOscRef.current) {
        try { audioOscRef.current.stop(); } catch (_) {}
        audioOscRef.current = null;
      }
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch (_) {}
        audioCtxRef.current = null;
      }
    };
  }, []);
  const [customExpression, setCustomExpression] = useState("sin(3*t) * exp(-0.35*abs(t))");
  const [domain, setDomain] = useState("continuous");
  const [timeStart, setTimeStart] = useState("-5");
  const [timeEnd, setTimeEnd] = useState("5");
  const [amplitude, setAmplitude] = useState("1");
  const [frequency, setFrequency] = useState("2");
  const [phase, setPhase] = useState("0");
  const [decay, setDecay] = useState("-0.5");
  const [pulseWidth, setPulseWidth] = useState("2");
  const [timeShift, setTimeShift] = useState("0");
  const [timeScaling, setTimeScaling] = useState("1");
  const [timeReversal, setTimeReversal] = useState(false);
  const [ampScale, setAmpScale] = useState("1");

  const [isAnimating, setIsAnimating] = useState(false);
  const [animPhase, setAnimPhase] = useState(0);

  const [signalResult, setSignalResult] = useState(null);
  const [signalLoading, setSignalLoading] = useState(false);

  const generateSignal = useCallback(async (overrides = {}) => {
    const curType = overrides.typeOverride || signalType;
    const curExpr = overrides.exprOverride !== undefined ? overrides.exprOverride : customExpression;
    const curDomain = overrides.domainOverride || domain;
    const curPhase = overrides.phaseOffset !== undefined ? overrides.phaseOffset : animPhase;

    // Fast client-side instant evaluation
    const clientRes = clientGenerateSignal({
      signalType: curType,
      customExpression: curExpr,
      domain: curDomain,
      timeStart: Number(timeStart),
      timeEnd: Number(timeEnd),
      amplitude: Number(amplitude),
      frequency: Number(frequency),
      phase: Number(phase),
      decay: Number(decay),
      pulseWidth: Number(pulseWidth),
      timeShift: Number(timeShift),
      timeScaling: Number(timeScaling),
      timeReversal: Boolean(timeReversal),
      ampScale: Number(ampScale),
      animPhase: curPhase
    });

    if (clientRes) {
      setSignalResult(prev => ({
        ...clientRes,
        base_latex: curType === "custom" ? (curExpr || `x(${curDomain === "discrete" ? "n" : "t"})`) : (prev?.base_latex || curType),
        transformed_latex: `y(${curDomain === "discrete" ? "n" : "t"}) = ${ampScale} \\cdot x(${timeReversal ? "-" : ""}${timeScaling}(${curDomain === "discrete" ? "n" : "t"} - ${timeShift}))`,
        energy: clientRes.energy_original
      }));
    }

    if (!isAnimating) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const response = await fetch(`${API}/signals/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            signal_type: curType,
            custom_expression: curExpr,
            domain: curDomain,
            time_start: Number(timeStart),
            time_end: Number(timeEnd),
            amplitude: Number(amplitude),
            frequency: Number(frequency),
            phase: Number(phase),
            decay: Number(decay),
            pulse_width: Number(pulseWidth),
            time_shift: Number(timeShift),
            time_scaling: Number(timeScaling),
            time_reversal: Boolean(timeReversal),
            amp_scale: Number(ampScale)
          }),
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (response.ok) {
          const data = await response.json();
          if (data && data.original_samples) {
            setSignalResult(data);
          }
        }
      } catch {
        // Fallback already active
      }
    }
  }, [signalType, customExpression, domain, timeStart, timeEnd, amplitude, frequency, phase, decay, pulseWidth, timeShift, timeScaling, timeReversal, ampScale, animPhase, isAnimating]);

  useEffect(() => {
    generateSignal();
  }, []);

  // Animation loop for Oscilloscope wave traveling
  useEffect(() => {
    let reqId;
    if (isAnimating) {
      const step = () => {
        setAnimPhase(prev => (prev + 0.08) % (2 * Math.PI * 10));
        reqId = requestAnimationFrame(step);
      };
      reqId = requestAnimationFrame(step);
    }
    return () => {
      if (reqId) cancelAnimationFrame(reqId);
    };
  }, [isAnimating]);

  useEffect(() => {
    if (isAnimating) {
      generateSignal({ phaseOffset: animPhase });
    }
  }, [animPhase, isAnimating]);

  const pickRandomSignal = () => {
    const idx = Math.floor(Math.random() * RANDOM_SIGNAL_PRESETS.length);
    const item = RANDOM_SIGNAL_PRESETS[idx];
    setSignalType("custom");
    setCustomExpression(item.formula);
    if (item.domain) setDomain(item.domain);
    generateSignal({
      typeOverride: "custom",
      exprOverride: item.formula,
      domainOverride: item.domain
    });
    toast.info("Waveform Loaded", { description: `${item.name}: ${item.formula}` });
  };

  return (
    <div className="signals-workspace">
      {/* Parameter Controls Panel */}
      <aside className="controls panel">
        <div className="panel-title">
          <span>01</span>
          <div>
            <h2>Signal Generator</h2>
            <p>Select waveform and transformations.</p>
          </div>
        </div>

        {/* Quick Action Buttons: Random Signal, Oscilloscope Animation & Audio Synthesis */}
        <div style={{ display: "flex", gap: "6px", marginBottom: "14px" }}>
          <button
            type="button"
            className="primary-button random-btn"
            onClick={pickRandomSignal}
            title="Pick a random function from our 20+ preset library"
            style={{ flex: 1, padding: "8px 10px", fontSize: "11px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" }}
          >
            <Sparkles size={13} />
            <span>🎲 Random</span>
          </button>

          <button
            type="button"
            className={`primary-button anim-toggle-btn ${isAnimating ? "active" : ""}`}
            onClick={() => setIsAnimating(!isAnimating)}
            title="Toggle live traveling waveform oscillation"
            style={{ padding: "8px 10px", fontSize: "11px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px" }}
          >
            {isAnimating ? <Pause size={13} /> : <Play size={13} />}
            <span>{isAnimating ? "Pause" : "Animate"}</span>
          </button>

          <button
            type="button"
            className={`primary-button ${isPlayingAudio ? "active" : ""}`}
            onClick={toggleSignalAudio}
            title="Listen to the continuous audio tone synthesized via Web Audio API"
            style={{
              padding: "8px 10px",
              fontSize: "11px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "4px",
              background: isPlayingAudio ? "rgba(80, 227, 194, 0.3)" : "rgba(255, 255, 255, 0.05)",
              borderColor: isPlayingAudio ? "#50e3c2" : "var(--border-subtle)",
              color: isPlayingAudio ? "#50e3c2" : "#f5efe6"
            }}
          >
            {isPlayingAudio ? <VolumeX size={13} /> : <Volume2 size={13} />}
            <span>{isPlayingAudio ? "Mute" : "Listen"}</span>
          </button>
        </div>

        <div className="calculus-field">
          <label>SIGNAL FAMILY</label>
          <select value={signalType} onChange={e => {
            const val = e.target.value;
            setSignalType(val);
            if (val === "custom" && !customExpression) {
              setCustomExpression("sin(3*t) * exp(-0.35*abs(t))");
            }
          }}>
            <optgroup label="Standard Singularity Signals">
              <option value="step">Unit Step u(t) / u[n]</option>
              <option value="impulse">Unit Impulse δ(t) / δ[n]</option>
              <option value="ramp">Unit Ramp r(t) / r[n]</option>
              <option value="rect">Rectangular Pulse rect(t/τ)</option>
            </optgroup>
            <optgroup label="Oscillations & Harmonics">
              <option value="sine">Sinusoid sin(ωt)</option>
              <option value="cosine">Cosine cos(ωt)</option>
              <option value="chirp">Linear Chirp sin(0.7 t²)</option>
              <option value="damped_sine">Damped Harmonic Oscillator</option>
            </optgroup>
            <optgroup label="Exponential & Pulses">
              <option value="exponential">Decaying Exponential exp(-at)</option>
              <option value="sinc">Sinc Pulse sinc(t)</option>
              <option value="gaussian">Gaussian Wave Packet</option>
            </optgroup>
            <optgroup label="Arbitrary / User Function">
              <option value="custom">✍️ Custom Mathematical Formula f(t)</option>
            </optgroup>
          </select>
        </div>

        {signalType === "custom" && (
          <div className="calculus-field" style={{ animation: "fadeInUp 0.25s ease-out" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
              <label style={{ margin: 0 }}>FORMULA f({domain === "discrete" ? "n" : "t"})</label>
              <span style={{ fontSize: "10px", color: "var(--accent-sage)" }}>JS / Math notation</span>
            </div>
            <input
              value={customExpression}
              onChange={e => setCustomExpression(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
              placeholder="e.g. sin(3*t)*exp(-0.35*abs(t))"
              style={{ fontFamily: "var(--font-mono)" }}
            />
            {/* Quick Chips */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "6px" }}>
              {["sinc(t)", "rect(t)", "step(t)", "sin(3*t)", "cos(4*t)", "exp(-0.5*abs(t))", "t^2", "1/(1+t^2)"].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="formula-chip-btn"
                  onClick={() => {
                    setCustomExpression(chip);
                    generateSignal({ exprOverride: chip });
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="calculus-field">
          <label>DOMAIN</label>
          <div className="option-row">
            <button
              type="button"
              className={domain === "continuous" ? "active" : ""}
              onClick={() => {
                setDomain("continuous");
                generateSignal({ domainOverride: "continuous" });
              }}
            >
              Continuous (t)
            </button>
            <button
              type="button"
              className={domain === "discrete" ? "active" : ""}
              onClick={() => {
                setDomain("discrete");
                generateSignal({ domainOverride: "discrete" });
              }}
            >
              Discrete [n] Stem
            </button>
          </div>
        </div>

        <div className="bounds">
          <div>
            <label>TIME START</label>
            <input
              value={timeStart}
              onChange={e => setTimeStart(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
            />
          </div>
          <div>
            <label>TIME END</label>
            <input
              value={timeEnd}
              onChange={e => setTimeEnd(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
            />
          </div>
        </div>

        <div className="bounds">
          <div>
            <label>AMPLITUDE A</label>
            <input
              value={amplitude}
              onChange={e => setAmplitude(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
            />
          </div>
          {(signalType === "sine" || signalType === "cosine") && (
            <div>
              <label>FREQUENCY ω</label>
              <input
                value={frequency}
                onChange={e => setFrequency(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
              />
            </div>
          )}
          {signalType === "rect" && (
            <div>
              <label>PULSE WIDTH τ</label>
              <input
                value={pulseWidth}
                onChange={e => setPulseWidth(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
              />
            </div>
          )}
          {signalType === "exponential" && (
            <div>
              <label>DECAY RATE α</label>
              <input
                value={decay}
                onChange={e => setDecay(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
              />
            </div>
          )}
        </div>

        <div className="panel-title" style={{ marginTop: "16px" }}>
          <span>02</span>
          <div>
            <h2>Transformations y(t) = A·x(a(t - t₀))</h2>
            <p>Shift, time scaling, reversal, amplitude.</p>
          </div>
        </div>

        <div className="bounds">
          <div>
            <label>TIME SHIFT t₀ (Delay &gt; 0, Advance &lt; 0)</label>
            <input
              value={timeShift}
              onChange={e => setTimeShift(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
            />
          </div>
          <div>
            <label>TIME SCALE a (Compress &gt; 1, Expand &lt; 1)</label>
            <input
              value={timeScaling}
              onChange={e => setTimeScaling(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
            />
          </div>
        </div>

        <div className="bounds">
          <div>
            <label>AMP SCALE (Gain)</label>
            <input
              value={ampScale}
              onChange={e => setAmpScale(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") generateSignal(); }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: "4px" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "13px" }}>
              <input
                type="checkbox"
                checked={timeReversal}
                onChange={e => {
                  setTimeReversal(e.target.checked);
                  generateSignal();
                }}
                style={{ accentColor: "var(--accent-crimson)" }}
              />
              <span>Time Reversal x(-t)</span>
            </label>
          </div>
        </div>

        <button className="primary-button calculus-run" onClick={() => generateSignal()} disabled={signalLoading}>
          <Play size={15} />
          {signalLoading ? "Rendering Waveform…" : "Generate & Transform"}
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={toggleSignalAudio}
          style={{
            marginTop: "8px",
            width: "100%",
            borderColor: isPlayingAudio ? "var(--accent-crimson)" : undefined,
            color: isPlayingAudio ? "var(--accent-crimson)" : undefined
          }}
        >
          <Volume2 size={15} />
          <span>{isPlayingAudio ? "Stop Signal Audio" : "Listen to Waveform (Web Audio)"}</span>
        </button>
      </aside>

      {/* SVG Plot Center Stage */}
      <section className="visual-panel panel">
        <div className="plot-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="badge-tag">INTERACTIVE SIGNAL VISUALIZER</span>
              {isAnimating && (
                <span className="oscilloscope-active-badge">
                  <Activity size={12} /> LIVE OSCILLOSCOPE ACTIVE
                </span>
              )}
            </div>
            <h2>{domain === "discrete" ? "Discrete Stem Plot [n]" : "Continuous Waveform (t)"}</h2>
          </div>
          <span className="drag-note">Hover over waveform to inspect sample coordinates</span>
        </div>

        <SignalPlot
          originalSamples={signalResult?.original_samples}
          transformedSamples={signalResult?.transformed_samples}
          domain={domain}
          signalType={signalType}
          isAnimating={isAnimating}
        />

        <div className="plot-foot">
          <span>Dual overlay: Base x({domain === "discrete" ? "n" : "t"}) vs Transformed y({domain === "discrete" ? "n" : "t"})</span>
          <span>{signalResult?.original_samples ? `${signalResult.original_samples.length} points sampled` : "Awaiting run"}</span>
        </div>
      </section>

      {/* Analytics & Metrics Sidebar */}
      <aside className="results panel">
        <div className="panel-title">
          <span>03</span>
          <div>
            <h2>Analytical Properties</h2>
            <p>Signal metrics &amp; KaTeX definitions.</p>
          </div>
        </div>

        {!signalResult ? (
          <div className="result-empty">Run signal generation to evaluate energy and transformation formulas.</div>
        ) : signalResult.error ? (
          <div className="error">{signalResult.error}</div>
        ) : (
          <>
            <div className="verified-box">
              <span>BASE SIGNAL x({domain === "discrete" ? "n" : "t"})</span>
              <div style={{ marginTop: "6px" }}>
                <MathFormula tex={signalResult.base_latex || "x(t)"} block={true} />
              </div>
            </div>

            <div className="verified-box" style={{ borderColor: "rgba(194, 59, 96, 0.4)", background: "rgba(120, 29, 57, 0.12)" }}>
              <span style={{ color: "var(--accent-crimson)" }}>TRANSFORMED SIGNAL y({domain === "discrete" ? "n" : "t"})</span>
              <div style={{ marginTop: "6px" }}>
                <MathFormula tex={signalResult.transformed_latex || "y(t)"} block={true} />
              </div>
            </div>

            <div className="result-row highlight-row">
              <span>Signal Energy E</span>
              <b>{signalResult.energy != null ? signalResult.energy.toFixed(4) : "—"}</b>
            </div>
            <div className="result-row">
              <span>Domain Classification</span>
              <b>{domain === "discrete" ? "Discrete-Time [n]" : "Continuous-Time (t)"}</b>
            </div>
            <div className="result-row">
              <span>Waveform Family</span>
              <b style={{ textTransform: "capitalize" }}>{signalType}</b>
            </div>

            <div className="method-note" style={{ marginTop: "14px" }}>
              <CircleHelp size={15} />
              <span>
                Energy is defined as {domain === "discrete" ? "E = ∑ |x[n]|²" : "E = ∫ |x(t)|² dt"}.
                A signal is classified as an Energy Signal if 0 &lt; E &lt; ∞.
              </span>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

// MODULE 08: CONVOLUTION VISUALIZER COMPONENT
// ====================================================
export function ConvolutionVisualizer() {
  const [presetX, setPresetX] = useState("rect");
  const [presetH, setPresetH] = useState("rect");
  const [customX, setCustomX] = useState("rect(t/2)");
  const [customH, setCustomH] = useState("exp(-abs(t))");
  const [domain, setDomain] = useState("continuous");
  const [currentShift, setCurrentShift] = useState(0.0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [convResult, setConvResult] = useState(null);
  const [convLoading, setConvLoading] = useState(false);

  const computeConv = useCallback(async (shiftVal) => {
    setConvLoading(true);
    const local = clientCalculateConvolution(presetX, presetH, domain, shiftVal, customX, customH);
    if (local) setConvResult(local);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`${API}/signals/convolution`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset_x: presetX,
          preset_h: presetH,
          custom_x: presetX === "custom" ? customX : "",
          custom_h: presetH === "custom" ? customH : "",
          domain: domain,
          current_shift: Number(shiftVal)
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        if (data && !data.error) setConvResult(data);
      }
    } catch {
      if (!local) setConvResult({ error: "Convolution service connection error." });
    } finally {
      setConvLoading(false);
    }
  }, [presetX, presetH, domain, customX, customH]);

  useEffect(() => {
    computeConv(currentShift);
  }, [presetX, presetH, domain, customX, customH]);

  // Animation player (keep side-effects outside setState updater)
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setCurrentShift(prev => {
        const step = domain === "discrete" ? 1 : 0.25;
        let next = prev + step;
        if (next > 4.5) next = -4.5;
        return Math.round(next * 10) / 10;
      });
    }, 180);
    return () => clearInterval(interval);
  }, [isPlaying, domain]);

  useEffect(() => {
    if (isPlaying) {
      const local = clientCalculateConvolution(presetX, presetH, domain, currentShift, customX, customH);
      if (local) setConvResult(local);
    }
  }, [isPlaying, currentShift, presetX, presetH, domain, customX, customH]);

  return (
    <div className="convolution-container">
      {/* Control bar */}
      <div className="conv-control-bar">
        <div className="calculus-field" style={{ minWidth: "150px" }}>
          <label>INPUT SIGNAL x</label>
          <select value={presetX} onChange={e => setPresetX(e.target.value)}>
            <option value="rect">Rectangular Pulse</option>
            <option value="step">Unit Step</option>
            <option value="exponential">Decaying Exponential</option>
            <option value="ramp">Ramp</option>
            <option value="impulse">Unit Impulse</option>
            <option value="custom">Custom AST Expression</option>
          </select>
          {presetX === "custom" && (
            <input
              type="text"
              value={customX}
              onChange={e => setCustomX(e.target.value)}
              placeholder="e.g. rect(t/2) or exp(-abs(t))"
              style={{ marginTop: "6px" }}
            />
          )}
        </div>

        <div className="calculus-field" style={{ minWidth: "150px" }}>
          <label>IMPULSE RESPONSE h</label>
          <select value={presetH} onChange={e => setPresetH(e.target.value)}>
            <option value="rect">Rectangular Pulse</option>
            <option value="step">Unit Step</option>
            <option value="exponential">Decaying Exponential</option>
            <option value="ramp">Ramp</option>
            <option value="impulse">Unit Impulse</option>
            <option value="custom">Custom AST Expression</option>
          </select>
          {presetH === "custom" && (
            <input
              type="text"
              value={customH}
              onChange={e => setCustomH(e.target.value)}
              placeholder="e.g. exp(-t)*step(t)"
              style={{ marginTop: "6px" }}
            />
          )}
        </div>

        <div className="calculus-field" style={{ minWidth: "140px" }}>
          <label>DOMAIN</label>
          <select value={domain} onChange={e => { setDomain(e.target.value); setCurrentShift(0); }}>
            <option value="continuous">Continuous (t)</option>
            <option value="discrete">Discrete [n]</option>
          </select>
        </div>

        {/* Shift Slider */}
        <div className="conv-slider-group">
          <label>
            SHIFT PARAMETER {domain === "discrete" ? "n" : "t"} = {currentShift.toFixed(2)}
          </label>
          <div className="conv-slider-row">
            <input
              type="range"
              min="-5"
              max="5"
              step={domain === "discrete" ? "1" : "0.1"}
              value={currentShift}
              onChange={e => {
                const val = Number(e.target.value);
                setCurrentShift(val);
                computeConv(val);
              }}
            />
            <button
              type="button"
              className="filter-btn"
              onClick={() => {
                const step = domain === "discrete" ? 1 : 0.25;
                const next = Math.max(-5, Math.round((currentShift - step) * 10) / 10);
                setCurrentShift(next);
                computeConv(next);
              }}
            >
              - Step
            </button>
            <button
              type="button"
              className="filter-btn"
              onClick={() => {
                const step = domain === "discrete" ? 1 : 0.25;
                const next = Math.min(5, Math.round((currentShift + step) * 10) / 10);
                setCurrentShift(next);
                computeConv(next);
              }}
            >
              + Step
            </button>
            <button
              type="button"
              className="primary-button"
              style={{ padding: "6px 14px", height: "auto" }}
              onClick={() => setIsPlaying(p => !p)}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
              {isPlaying ? "Pause" : "Play Sweep"}
            </button>
          </div>
        </div>

        {/* Readout metric */}
        <div className="verified-box" style={{ padding: "10px 18px", minWidth: "200px" }}>
          <span style={{ fontSize: "11px" }}>INSTANT CONVOLUTION y({domain === "discrete" ? currentShift : currentShift.toFixed(2)})</span>
          <strong style={{ fontSize: "20px" }}>{convResult?.instant_value?.toFixed(4) ?? "—"}</strong>
        </div>
      </div>

      {/* 2x2 Synchronized Visualization Grid */}
      <div className="conv-tracks">
        {/* Track 1: Stationary x */}
        <div className="conv-track-card">
          <div className="conv-track-header">
            <span>1. Stationary Input x({domain === "discrete" ? "k" : "τ"})</span>
            <span style={{ color: "var(--accent-cream)", fontSize: "11px" }}>Reference Signal</span>
          </div>
          <ConvTrackSvg
            points={convResult?.x_points}
            domain={domain}
            strokeColor="#f5efe6"
          />
        </div>

        {/* Track 2: Folded and Shifted h */}
        <div className="conv-track-card">
          <div className="conv-track-header">
            <span>2. Folded &amp; Shifted h({domain === "discrete" ? `${currentShift} - k` : `${currentShift.toFixed(1)} - τ`})</span>
            <span style={{ color: "var(--accent-sage)", fontSize: "11px" }}>Sliding Kernel</span>
          </div>
          <ConvTrackSvg
            points={convResult?.h_folded_points}
            domain={domain}
            strokeColor="#8a9e8c"
          />
        </div>

        {/* Track 3: Product of Overlap */}
        <div className="conv-track-card">
          <div className="conv-track-header">
            <span>3. Product x({domain === "discrete" ? "k" : "τ"}) · h({domain === "discrete" ? `${currentShift} - k` : `${currentShift.toFixed(1)} - τ`})</span>
            <span style={{ color: "var(--accent-crimson)", fontSize: "11px" }}>Overlap Area = y({currentShift})</span>
          </div>
          <ConvTrackSvg
            points={convResult?.product_points}
            domain={domain}
            strokeColor="#c23b60"
            fillColor="rgba(194, 59, 96, 0.35)"
            showArea={true}
          />
        </div>

        {/* Track 4: Accumulated Output y */}
        <div className="conv-track-card">
          <div className="conv-track-header">
            <span>4. Convolved Output y({domain === "discrete" ? "n" : "t"}) = (x * h)</span>
            <span style={{ color: "var(--accent-crimson)", fontSize: "11px" }}>Full Trajectory</span>
          </div>
          <ConvTrackSvg
            points={convResult?.output_points}
            domain={domain}
            strokeColor="#f5efe6"
            activePoint={{ x: currentShift, y: convResult?.instant_value ?? 0 }}
          />
        </div>
      </div>
    </div>
  );
}

// ====================================================
// MODULE 09: STEP-BY-STEP SOLVER & PRACTICE MODE
// ====================================================
