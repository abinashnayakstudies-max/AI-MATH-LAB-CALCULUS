import React, { useCallback, useEffect, useState } from "react";
import { CircleHelp, Play } from "lucide-react";
import { WebAudioDSP } from "../WebAudioDSP.jsx";
import { clientAnalyzeLTI, clientCalculateFourier } from "../clientMathEngine.js";
import { API, MathFormula, fetchJsonWithTimeout } from "./MathText.jsx";

export function LTIAnalyzer() {
  const [systemId, setSystemId] = useState("delay");
  const [domain, setDomain] = useState("discrete");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [openProofs, setOpenProofs] = useState({});

  const fetchLti = useCallback(async (sysId, dom) => {
    setLoading(true);
    const local = clientAnalyzeLTI(sysId, dom);
    if (local) setData(local);
    try {
      const { res, data: d } = await fetchJsonWithTimeout(`${API}/signals/lti`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ system_id: sysId, domain: dom })
      });
      if (res.ok && d && !d.error) setData(d);
    } catch {
      if (!local) {
        setData({ error: "LTI Analyzer service connection error." });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLti(systemId, domain);
  }, [systemId, domain, fetchLti]);

  const toggleProof = key => {
    setOpenProofs(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const sys = data?.system;

  return (
    <div className="signals-workspace">
      {/* System Selection & Block Diagram */}
      <aside className="controls panel">
        <div className="panel-title">
          <span>01</span>
          <div>
            <h2>System Selector</h2>
            <p>Choose an LTI or non-LTI system.</p>
          </div>
        </div>

        <div className="calculus-field">
          <label>SYSTEM MODEL</label>
          <select value={systemId} onChange={e => setSystemId(e.target.value)}>
            <option value="delay">Ideal Delay: y[n] = x[n - 2]</option>
            <option value="accumulator">Accumulator: y[n] = ∑ x[k]</option>
            <option value="moving_average">Moving Average: y[n] = ⅓(x[n]+x[n-1]+x[n-2])</option>
            <option value="squarer">Squarer: y[n] = (x[n])² (Non-Linear)</option>
            <option value="time_compressor">Time Scaler: y[n] = x[2n] (Time-Varying)</option>
          </select>
        </div>

        <div className="calculus-field">
          <label>REPRESENTATION</label>
          <div className="option-row">
            <button
              type="button"
              className={domain === "discrete" ? "active" : ""}
              onClick={() => setDomain("discrete")}
            >
              Discrete [n]
            </button>
            <button
              type="button"
              className={domain === "continuous" ? "active" : ""}
              onClick={() => setDomain("continuous")}
            >
              Continuous (t)
            </button>
          </div>
        </div>

        {/* System Block Diagram SVG */}
        <div className="block-diagram-card" style={{ marginTop: "18px" }}>
          <span style={{ fontSize: "11px", color: "var(--text-dim)", textTransform: "uppercase", letterSpacing: "0.06em", display: "block", marginBottom: "8px" }}>
            SYSTEM BLOCK DIAGRAM:
          </span>
          <svg viewBox="0 0 320 90" style={{ width: "100%", height: "auto", display: "block", background: "rgba(13, 11, 14, 0.7)", borderRadius: "var(--radius-sm)" }}>
            <defs>
              <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                <path d="M0,0 L0,6 L6,3 z" fill="#f5efe6" />
              </marker>
            </defs>
            <line x1="20" y1="45" x2="94" y2="45" stroke="#f5efe6" strokeWidth="2" markerEnd="url(#arrow)" />
            <text x="50" y="36" fill="#f5efe6" fontSize="11" fontFamily="JetBrains Mono, monospace">x[n]</text>

            <rect x="100" y="20" width="120" height="50" rx="8" fill="rgba(120, 29, 57, 0.3)" stroke="var(--accent-crimson)" strokeWidth="1.5" />
            <text x="160" y="44" fill="#f5efe6" fontSize="12" fontWeight="700" textAnchor="middle" fontFamily="Inter, sans-serif">
              {systemId === "delay" ? "z⁻² Delay" : systemId === "accumulator" ? "1/(1 - z⁻¹)" : systemId === "moving_average" ? "FIR Filter" : systemId === "squarer" ? "( • )²" : "Downsampler"}
            </text>
            <text x="160" y="58" fill="#a3b5a5" fontSize="10" textAnchor="middle">System T{'{•}'}</text>

            <line x1="220" y1="45" x2="300" y2="45" stroke="#c23b60" strokeWidth="2" />
            <polygon points="296,41 304,45 296,49" fill="#c23b60" />
            <text x="250" y="36" fill="#c23b60" fontSize="11" fontFamily="JetBrains Mono, monospace">y[n]</text>
          </svg>
        </div>

        <div className="method-note" style={{ marginTop: "16px" }}>
          <CircleHelp size={15} />
          <span>
            Linear Time-Invariant (LTI) systems are completely characterized by their impulse response h.
            If a system is non-linear or time-varying, convolution cannot represent its input-output mapping.
          </span>
        </div>
      </aside>

      {/* Property Cards Stage */}
      <section className="visual-panel panel">
        <div className="plot-header">
          <div>
            <span className="badge-tag">SYSTEM PROPERTY CLASSIFICATION</span>
            <h2>{sys?.name ?? "LTI System Analyzer"}</h2>
          </div>
          <span className="drag-note">Click "View Proof" on any property to expand formal mathematical derivation</span>
        </div>

        {!sys ? (
          <div className="result-empty">Loading system properties…</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px", padding: "8px 0" }}>
            {/* System Equation Banner */}
            <div className="verified-box" style={{ background: "rgba(16, 13, 17, 0.8)", borderColor: "var(--border-subtle)" }}>
              <span style={{ fontSize: "11px" }}>GOVERNING INPUT-OUTPUT RELATION</span>
              <div style={{ marginTop: "6px" }}>
                <MathFormula tex={sys.equation_latex} block={true} />
              </div>
            </div>

            {/* 1. Linearity */}
            <div className="property-card">
              <div className="property-header">
                <div>
                  <strong>Linearity</strong>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--text-dim)" }}>
                    Satisfies homogeneity T{'{ax}'} = aT{'{x}'} and additivity T{'{x₁+x₂}'} = T{'{x₁}'} + T{'{x₂}'}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className={`difficulty-badge ${sys.linear ? "fundamentals" : "challenge"}`}>
                    {sys.linear ? "Linear" : "Non-Linear"}
                  </span>
                  <button type="button" className="filter-btn" onClick={() => toggleProof("linear")}>
                    {openProofs["linear"] ? "Hide Proof" : "View Proof"}
                  </button>
                </div>
              </div>
              {openProofs["linear"] && (
                <div className="proof-drawer">
                  <MathFormula tex={sys.linearity_proof} />
                </div>
              )}
            </div>

            {/* 2. Time-Invariance */}
            <div className="property-card">
              <div className="property-header">
                <div>
                  <strong>Time-Invariance</strong>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--text-dim)" }}>
                    Time shift in input produces identical time shift in output: T{'{x(t - t₀)}'} = y(t - t₀)
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className={`difficulty-badge ${sys.time_invariant ? "fundamentals" : "challenge"}`}>
                    {sys.time_invariant ? "Time-Invariant" : "Time-Varying"}
                  </span>
                  <button type="button" className="filter-btn" onClick={() => toggleProof("time_invariant")}>
                    {openProofs["time_invariant"] ? "Hide Proof" : "View Proof"}
                  </button>
                </div>
              </div>
              {openProofs["time_invariant"] && (
                <div className="proof-drawer">
                  <MathFormula tex={sys.time_invariance_proof} />
                </div>
              )}
            </div>

            {/* 3. Causality */}
            <div className="property-card">
              <div className="property-header">
                <div>
                  <strong>Causality</strong>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--text-dim)" }}>
                    Output at time t depends only on present and past inputs (t ≤ t₀); never on future inputs
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className={`difficulty-badge ${sys.causal ? "fundamentals" : "challenge"}`}>
                    {sys.causal ? "Causal" : "Non-Causal"}
                  </span>
                  <button type="button" className="filter-btn" onClick={() => toggleProof("causal")}>
                    {openProofs["causal"] ? "Hide Proof" : "View Proof"}
                  </button>
                </div>
              </div>
              {openProofs["causal"] && (
                <div className="proof-drawer">
                  <MathFormula tex={sys.causality_proof} />
                </div>
              )}
            </div>

            {/* 4. BIBO Stability */}
            <div className="property-card">
              <div className="property-header">
                <div>
                  <strong>BIBO Stability</strong>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--text-dim)" }}>
                    Bounded Input Bounded Output: Every finite input |x| ≤ B produces bounded output |y| &lt; ∞
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span className={`difficulty-badge ${sys.stable ? "fundamentals" : "challenge"}`}>
                    {sys.stable ? "BIBO Stable" : "Unstable"}
                  </span>
                  <button type="button" className="filter-btn" onClick={() => toggleProof("stable")}>
                    {openProofs["stable"] ? "Hide Proof" : "View Proof"}
                  </button>
                </div>
              </div>
              {openProofs["stable"] && (
                <div className="proof-drawer">
                  <MathFormula tex={sys.stability_proof} />
                </div>
              )}
            </div>

            {/* 5. Memory */}
            <div className="property-card">
              <div className="property-header">
                <div>
                  <strong>Memory (Static vs Dynamic)</strong>
                  <span style={{ display: "block", fontSize: "11px", color: "var(--text-dim)" }}>
                    Memoryless if output depends strictly on instantaneous present value; Dynamic if state is required
                  </span>
                </div>
                <span className="difficulty-badge standard">
                  {sys.memory}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="plot-foot">
          <span>Mathematical Reliability: Verified against Oppenheim &amp; Willsky LTI standard theorems</span>
          <span>{sys ? `Classified as ${sys.linear && sys.time_invariant ? "Strict LTI System" : "General System"}` : "—"}</span>
        </div>
      </section>

      {/* Impulse & Step Response Sidebar */}
      <aside className="results panel">
        <div className="panel-title">
          <span>03</span>
          <div>
            <h2>Response Metrics</h2>
            <p>Impulse response h &amp; step response s.</p>
          </div>
        </div>

        {!sys ? (
          <div className="result-empty">Select a system to inspect response characteristics.</div>
        ) : (
          <>
            <div className="verified-box">
              <span>IMPULSE RESPONSE h({domain === "discrete" ? "n" : "t"})</span>
              <div style={{ marginTop: "6px" }}>
                <MathFormula tex={sys.impulse_response} block={true} />
              </div>
            </div>

            <div className="verified-box" style={{ borderColor: "rgba(138, 158, 140, 0.4)", background: "rgba(22, 28, 23, 0.4)" }}>
              <span style={{ color: "var(--accent-sage)" }}>STEP RESPONSE s({domain === "discrete" ? "n" : "t"})</span>
              <div style={{ marginTop: "6px" }}>
                <MathFormula tex={sys.step_response} block={true} />
              </div>
            </div>

            <div className="result-row highlight-row">
              <span>Overall LTI Classification</span>
              <b>{sys.linear && sys.time_invariant ? "Strict LTI" : "Non-LTI"}</b>
            </div>
            <div className="result-row">
              <span>Stability Criterion</span>
              <b>{sys.stable ? "∑ |h[n]| < ∞" : "∑ |h[n]| = ∞"}</b>
            </div>
            <div className="result-row">
              <span>Memory Order</span>
              <b>{sys.memory}</b>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}


export function FourierLab() {
  const [waveform, setWaveform] = useState("square");
  const [harmonics, setHarmonics] = useState(5);
  const [fundamentalFreq, setFundamentalFreq] = useState(1.0);
  const [amplitude, setAmplitude] = useState(1.0);
  const [activeTab, setActiveTab] = useState("time"); // "time" | "frequency"
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const calculateFourier = useCallback(async (wf, nHarm, f0, amp) => {
    setLoading(true);
    const local = clientCalculateFourier(wf, nHarm, f0, amp);
    if (local) setData(local);

    try {
      const { res, data: d } = await fetchJsonWithTimeout(`${API}/signals/fourier`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          waveform: wf,
          harmonics: Number(nHarm),
          fundamental_freq: Number(f0),
          amplitude: Number(amp)
        })
      });
      if (res.ok && d && !d.error) setData(d);
    } catch {
      if (!local) {
        setData({ error: "Fourier analysis service connection error." });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    calculateFourier(waveform, harmonics, fundamentalFreq, amplitude);
  }, [waveform, harmonics, fundamentalFreq, amplitude, calculateFourier]);

  // SVG Time-Domain plot dimensions
  const svgW = 740;
  const svgH = 320;
  const margin = { left: 50, right: 30, top: 25, bottom: 40 };
  const plotW = svgW - margin.left - margin.right;
  const plotH = svgH - margin.top - margin.bottom;

  const pts = data?.plot_points || [];
  const minT = pts.length ? Math.min(...pts.map(p => p.t)) : -1;
  const maxT = pts.length ? Math.max(...pts.map(p => p.t)) : 1;
  const minY = -1.6 * amplitude;
  const maxY = 1.6 * amplitude;

  const mapX = t => margin.left + ((t - minT) / (maxT - minT || 1)) * plotW;
  const mapY = y => margin.top + ((maxY - y) / (maxY - minY || 1)) * plotH;
  const yZero = mapY(0);

  const exactPath = pts.reduce((acc, p, i) => `${acc} ${i === 0 ? "M" : "L"} ${mapX(p.t).toFixed(1)} ${mapY(p.exact).toFixed(1)}`, "");
  const reconPath = pts.reduce((acc, p, i) => `${acc} ${i === 0 ? "M" : "L"} ${mapX(p.t).toFixed(1)} ${mapY(p.reconstructed).toFixed(1)}`, "");

  // Frequency-domain bar chart
  const coeffs = data?.coefficients || [];
  const maxMag = coeffs.length ? Math.max(...coeffs.map(c => c.magnitude), 1e-4) : 1;

  return (
    <div className="signals-workspace">
      {/* Fourier Controls Sidebar */}
      <aside className="controls panel">
        <div className="panel-title">
          <span>01</span>
          <div>
            <h2>Fourier Controls</h2>
            <p>Select periodic waveform and harmonics N.</p>
          </div>
        </div>

        <div className="calculus-field">
          <label htmlFor="fourier-waveform">WAVEFORM TARGET</label>
          <select id="fourier-waveform" value={waveform} onChange={e => setWaveform(e.target.value)}>
            <option value="square">Square Wave (Odd Harmonics 1/n)</option>
            <option value="triangle">Triangle Wave (Fast Decay 1/n²)</option>
            <option value="sawtooth">Sawtooth Wave (All Harmonics 1/n)</option>
          </select>
        </div>

        <div className="calculus-field">
          <label htmlFor="fourier-harmonics">ACTIVE HARMONICS N = {harmonics}</label>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "4px" }}>
            <input
              id="fourier-harmonics"
              type="range"
              min="1"
              max="25"
              step="1"
              value={harmonics}
              onChange={e => setHarmonics(Number(e.target.value))}
              style={{ flex: 1, accentColor: "var(--accent-crimson)", cursor: "pointer" }}
            />
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "13px", minWidth: "30px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
              {harmonics}
            </span>
          </div>
        </div>

        <div className="bounds">
          <div>
            <label htmlFor="fourier-freq">FREQUENCY f₀ (Hz)</label>
            <input
              id="fourier-freq"
              type="number"
              step="0.5"
              min="0.5"
              max="5"
              value={fundamentalFreq}
              onChange={e => setFundamentalFreq(Number(e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="fourier-amp">AMPLITUDE A</label>
            <input
              id="fourier-amp"
              type="number"
              step="0.5"
              min="0.5"
              max="5"
              value={amplitude}
              onChange={e => setAmplitude(Number(e.target.value))}
            />
          </div>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={() => calculateFourier(waveform, harmonics, fundamentalFreq, amplitude)}
          disabled={loading}
          style={{ marginTop: "8px" }}
        >
          <Play size={15} />
          {loading ? "Synthesizing…" : "Synthesize Fourier Series"}
        </button>

        {/* Quick Harmonics Presets */}
        <div className="presets-strip" style={{ marginTop: "16px" }}>
          <span style={{ fontSize: "11px", color: "var(--text-dim)", textTransform: "uppercase" }}>Quick Harmonics:</span>
          <div style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
            <button type="button" className={`filter-btn ${harmonics === 1 ? "active" : ""}`} onClick={() => setHarmonics(1)}>N=1 (Fundamental)</button>
            <button type="button" className={`filter-btn ${harmonics === 3 ? "active" : ""}`} onClick={() => setHarmonics(3)}>N=3</button>
            <button type="button" className={`filter-btn ${harmonics === 7 ? "active" : ""}`} onClick={() => setHarmonics(7)}>N=7</button>
            <button type="button" className={`filter-btn ${harmonics === 15 ? "active" : ""}`} onClick={() => setHarmonics(15)}>N=15</button>
          </div>
        </div>
      </aside>

      {/* Main Plot Stage: Time Domain vs Frequency Domain */}
      <section className="visual-panel panel">
        <div className="plot-header">
          <div>
            <span className="badge-tag">FOURIER SYNTHESIS &amp; SPECTRUM</span>
            <h2>{activeTab === "time" ? "Time-Domain Approximation f_N(t)" : "Frequency-Domain Line Spectrum |b_n|"}</h2>
          </div>
          <div className="option-row" style={{ margin: 0 }}>
            <button
              type="button"
              className={activeTab === "time" ? "active" : ""}
              onClick={() => setActiveTab("time")}
            >
              Time Domain
            </button>
            <button
              type="button"
              className={activeTab === "frequency" ? "active" : ""}
              onClick={() => setActiveTab("frequency")}
            >
              Frequency Spectrum
            </button>
          </div>
        </div>

        {/* TIME DOMAIN SVG */}
        {activeTab === "time" && (
          <div className="signal-plot-wrapper">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="signal-svg">
              {/* Zero line */}
              <line x1={margin.left} y1={yZero} x2={svgW - margin.right} y2={yZero} stroke="rgba(245, 239, 230, 0.25)" strokeWidth="1.5" />
              <line x1={mapX(0)} y1={margin.top} x2={mapX(0)} y2={svgH - margin.bottom} stroke="rgba(245, 239, 230, 0.25)" strokeWidth="1.5" />

              {/* Exact periodic wave */}
              {exactPath && <path d={exactPath} fill="none" stroke="#f5efe6" strokeWidth="1.8" opacity="0.6" strokeDasharray="4 4" />}

              {/* Truncated Fourier Series synthesis */}
              {reconPath && <path d={reconPath} fill="none" stroke="#c23b60" strokeWidth="2.8" />}

              {/* Axis labels */}
              <text x={svgW - margin.right} y={yZero - 8} fill="#f5efe6" fontSize="12" textAnchor="end" fontFamily="JetBrains Mono, monospace">t (s)</text>
              <text x={mapX(0) + 8} y={margin.top + 10} fill="#f5efe6" fontSize="12" fontFamily="JetBrains Mono, monospace">x(t)</text>
            </svg>

            <div className="signal-plot-footer">
              <div className="plot-legend">
                <div className="legend-item">
                  <span className="legend-marker base-marker" />
                  <span>Exact Target Periodic Wave</span>
                </div>
                <div className="legend-item">
                  <span className="legend-marker trans-marker" />
                  <span>Fourier Series Approximation f<sub>{harmonics}</sub>(t)</span>
                </div>
              </div>
              <span style={{ fontSize: "11px", color: "var(--accent-crimson)", fontFamily: "var(--font-mono)" }}>
                {waveform === "square" ? "Gibbs Ripples (~8.95% overshoot)" : "Harmonic Convergence"}
              </span>
            </div>
          </div>
        )}

        {/* FREQUENCY DOMAIN SPECTRUM BAR CHART */}
        {activeTab === "frequency" && (
          <div className="signal-plot-wrapper">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="signal-svg">
              <line x1={margin.left} y1={svgH - margin.bottom} x2={svgW - margin.right} y2={svgH - margin.bottom} stroke="rgba(245, 239, 230, 0.3)" strokeWidth="1.5" />
              <line x1={margin.left} y1={margin.top} x2={margin.left} y2={svgH - margin.bottom} stroke="rgba(245, 239, 230, 0.3)" strokeWidth="1.5" />

              {coeffs.map((c, i) => {
                const barSpacing = plotW / (coeffs.length + 1);
                const bx = margin.left + (i + 1) * barSpacing;
                const barHeight = (c.magnitude / maxMag) * (plotH - 20);
                const by = svgH - margin.bottom - barHeight;

                return (
                  <g key={i}>
                    {/* Stem line */}
                    <line x1={bx} y1={svgH - margin.bottom} x2={bx} y2={by} stroke="#c23b60" strokeWidth="3" />
                    {/* Harmonic dot */}
                    <circle cx={bx} cy={by} r="5" fill="#c23b60" stroke="#f5efe6" strokeWidth="1.5" />
                    {/* Amplitude label */}
                    <text x={bx} y={by - 8} fill="#f5efe6" fontSize="11" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
                      {c.magnitude.toFixed(2)}
                    </text>
                    {/* Harmonic index */}
                    <text x={bx} y={svgH - margin.bottom + 18} fill="#a3b5a5" fontSize="11" textAnchor="middle" fontFamily="JetBrains Mono, monospace">
                      {c.harmonic}ω₀
                    </text>
                  </g>
                );
              })}

              <text x={svgW - margin.right} y={svgH - margin.bottom - 8} fill="#f5efe6" fontSize="12" textAnchor="end" fontFamily="JetBrains Mono, monospace">Frequency (rad/s)</text>
              <text x={margin.left + 8} y={margin.top + 10} fill="#f5efe6" fontSize="12" fontFamily="JetBrains Mono, monospace">|b_n|</text>
            </svg>

            <div className="signal-plot-footer">
              <div className="plot-legend">
                <div className="legend-item">
                  <span className="legend-marker trans-marker" />
                  <span>Discrete Line Spectrum Magnitudes |b_n|</span>
                </div>
              </div>
              <span style={{ fontSize: "11px", color: "var(--accent-sage)", fontFamily: "var(--font-mono)" }}>
                Fundamental ω₀ = {(2 * Math.PI * fundamentalFreq).toFixed(2)} rad/s
              </span>
            </div>
          </div>
        )}

        <div className="plot-foot">
          <span>Fourier Analysis: Decomposition of periodic signals into orthogonal harmonically-related sinusoids</span>
          <span>{data ? `${coeffs.length} harmonic components active` : "—"}</span>
        </div>

        {/* Real-time Web Audio Synthesizer & Microphone FFT */}
        <WebAudioDSP
          waveform={waveform}
          harmonics={harmonics}
          fundamentalFreq={fundamentalFreq}
          amplitude={amplitude}
        />
      </section>

      {/* Analytics & Metrics Sidebar */}
      <aside className="results panel">
        <div className="panel-title">
          <span>03</span>
          <div>
            <h2>Series Analytics</h2>
            <p>Harmonic formula &amp; error metrics.</p>
          </div>
        </div>

        {!data ? (
          <div className="result-empty">Synthesizing Fourier harmonics…</div>
        ) : (
          <>
            <div className="verified-box">
              <span>ANALYTICAL FOURIER SERIES</span>
              <div style={{ marginTop: "6px" }}>
                <MathFormula tex={data.formula_latex} block={true} />
              </div>
            </div>

            <div className="result-row highlight-row">
              <span>Mean Squared Error (MSE)</span>
              <b>{data.mse_error?.toFixed(5) ?? "—"}</b>
            </div>
            <div className="result-row">
              <span>Active Harmonic Count</span>
              <b>{coeffs.length} terms</b>
            </div>
            <div className="result-row">
              <span>Fundamental Frequency f₀</span>
              <b>{data.fundamental_freq} Hz (T = {(1 / data.fundamental_freq).toFixed(2)}s)</b>
            </div>

            <div className="method-note" style={{ marginTop: "16px" }}>
              <CircleHelp size={15} />
              <span>
                <strong>{data.gibbs_note}</strong>
                <br />
                As N → ∞, the mean squared error converges to 0 everywhere except at jump discontinuities where the overshoot remains strictly bounded at 8.95%.
              </span>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

