import React, { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { RotateCcw, Plus, Trash2, CheckCircle2, AlertTriangle, Activity } from "lucide-react";
import katex from "katex";
import { toast } from "./sonner.jsx";

function MathTex({ tex, block = false }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex || "", { displayMode: block, throwOnError: false });
    } catch {
      return tex || "";
    }
  }, [tex, block]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

const SYSTEM_PRESETS = {
  underdamped: {
    name: "Underdamped RLC (Stable)",
    desc: "Complex conjugate pole pair in LHP produces decaying sinusoidal ringing and a resonant Bode peak.",
    poles: [
      { id: "p1", re: -0.6, im: 2.0 },
      { id: "p2", re: -0.6, im: -2.0 }
    ],
    zeros: []
  },
  butterworth: {
    name: "2nd-Order Butterworth LPF",
    desc: "Maximally flat passband magnitude response (ζ = 0.707) with −40 dB/decade roll-off.",
    poles: [
      { id: "p1", re: -1.414, im: 1.414 },
      { id: "p2", re: -1.414, im: -1.414 }
    ],
    zeros: []
  },
  critically_damped: {
    name: "Critically Damped (ζ = 1)",
    desc: "Repeated real LHP pole yields fastest non-oscillatory settling without overshoot.",
    poles: [
      { id: "p1", re: -1.5, im: 0 },
      { id: "p2", re: -1.5, im: 0 }
    ],
    zeros: []
  },
  notch: {
    name: "Notch / Bandstop Filter",
    desc: "Zeros on the jω axis completely cancel frequency ω = 2.0 rad/s.",
    poles: [
      { id: "p1", re: -0.5, im: 2.0 },
      { id: "p2", re: -0.5, im: -2.0 }
    ],
    zeros: [
      { id: "z1", re: 0.0, im: 2.0 },
      { id: "z2", re: 0.0, im: -2.0 }
    ]
  },
  marginal: {
    name: "Pure Oscillator (Marginal)",
    desc: "Poles directly on the imaginary axis oscillate forever with zero decay.",
    poles: [
      { id: "p1", re: 0.0, im: 2.2 },
      { id: "p2", re: 0.0, im: -2.2 }
    ],
    zeros: []
  },
  unstable: {
    name: "Unstable RHP Pole",
    desc: "A pole with Re(p) > 0 causes exponential blow-up — BIBO stability is violated.",
    poles: [
      { id: "p1", re: 0.45, im: 1.8 },
      { id: "p2", re: 0.45, im: -1.8 }
    ],
    zeros: []
  },
  highpass: {
    name: "High-Pass Filter (Zero at Origin)",
    desc: "Zero at s = 0 blocks DC gain (0 rad/s) and passes high frequencies.",
    poles: [{ id: "p1", re: -1.8, im: 0 }],
    zeros: [{ id: "z1", re: 0, im: 0 }]
  }
};

// Complex arithmetic helpers
function cMul(a, b) {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}
function cDiv(a, b) {
  const denom = b.re * b.re + b.im * b.im || 1e-12;
  return { re: (a.re * b.re + a.im * b.im) / denom, im: (a.im * b.re - a.re * b.im) / denom };
}
function cMag(a) {
  return Math.hypot(a.re, a.im);
}
function cArg(a) {
  return Math.atan2(a.im, a.re);
}

// Multiply linear factors (s - r) to build real polynomial coefficients [c_n, ..., c_0]
function rootsToPoly(roots) {
  let poly = [1]; // highest power first
  for (const r of roots) {
    const next = new Array(poly.length + 1).fill(0);
    for (let i = 0; i < poly.length; i++) {
      next[i] += poly[i];
      next[i + 1] -= poly[i] * r.re;
    }
    poly = next;
  }
  return poly;
}

// Full complex polynomial multiplication to preserve exact imaginary cancellation
function rootsToRealPoly(roots) {
  let poly = [{ re: 1, im: 0 }];
  for (const r of roots) {
    const next = Array.from({ length: poly.length + 1 }, () => ({ re: 0, im: 0 }));
    for (let i = 0; i < poly.length; i++) {
      next[i].re += poly[i].re;
      next[i].im += poly[i].im;
      const prod = cMul(poly[i], r);
      next[i + 1].re -= prod.re;
      next[i + 1].im -= prod.im;
    }
    poly = next;
  }
  return poly.map((c) => (Math.abs(c.re) < 1e-6 ? 0 : c.re));
}

function polyToLatex(coeffs, varName = "s") {
  const deg = coeffs.length - 1;
  const parts = [];
  coeffs.forEach((raw, idx) => {
    const c = Math.abs(raw) < 1e-3 ? 0 : raw;
    if (c === 0) return;
    const p = deg - idx;
    const absC = Math.abs(c);
    const numStr = Math.abs(absC - Math.round(absC)) < 1e-2 ? String(Math.round(absC)) : absC.toFixed(2);
    const termCore =
      p === 0 ? numStr
      : p === 1 ? (numStr === "1" ? varName : `${numStr}${varName}`)
      : numStr === "1" ? `${varName}^{${p}}` : `${numStr}${varName}^{${p}}`;
    if (parts.length === 0) parts.push(c < 0 ? `-${termCore}` : termCore);
    else parts.push(c < 0 ? ` - ${termCore}` : ` + ${termCore}`);
  });
  return parts.length ? parts.join("") : "1";
}

// Compute step/impulse response numerically via state-space / residue approximation for H(s)
function computeTimeResponse(poles, zeros, gain, tMax = 10, nPts = 200) {
  const dt = tMax / (nPts - 1);
  const tVals = Array.from({ length: nPts }, (_, i) => i * dt);

  if (poles.length === 0) {
    return tVals.map((t) => ({ t, h: t < dt ? gain : 0, step: gain }));
  }

  // Evaluate via Bromwich/cosine inverse approximation using real FFT-like quadrature on a shifted contour σ = maxRe + 0.35
  const maxRe = Math.max(...poles.map((p) => p.re));
  const sigma = Math.max(maxRe, -0.5) + 0.35;
  const evalH = (s) => {
    let num = { re: gain, im: 0 };
    for (const z of zeros) num = cMul(num, { re: s.re - z.re, im: s.im - z.im });
    let den = { re: 1, im: 0 };
    for (const p of poles) den = cMul(den, { re: s.re - p.re, im: s.im - p.im });
    return cDiv(num, den);
  };

  // Properness guard
  if (zeros.length >= poles.length) {
    return tVals.map((t) => ({ t, h: t === 0 ? gain : 0, step: gain }));
  }

  // Check if purely conjugate/real order <= 2 for exact closed-form (crispest plots!)
  if (poles.length === 1 && zeros.length === 0) {
    const p1 = poles[0].re;
    return tVals.map((t) => {
      const h = gain * Math.exp(p1 * t);
      const step = Math.abs(p1) < 1e-4 ? gain * t : (gain / -p1) * (1 - Math.exp(p1 * t));
      return { t, h: Math.max(-25, Math.min(25, h)), step: Math.max(-25, Math.min(25, step)) };
    });
  }

  // Numerical Bromwich integral (fast & works for arbitrary order!)
  const wMax = 45;
  const nW = 160;
  const dw = wMax / nW;
  const hSamples = [];
  for (let i = 0; i < nW; i++) {
    const w = (i + 0.5) * dw;
    hSamples.push({ w, val: evalH({ re: sigma, im: w }) });
  }

  let runningStep = 0;
  return tVals.map((t, idx) => {
    let sum = 0;
    for (let i = 0; i < nW; i++) {
      const { w, val } = hSamples[i];
      sum += val.re * Math.cos(w * t) - val.im * Math.sin(w * t);
    }
    const rawH = (Math.exp(sigma * t) / Math.PI) * sum * dw;
    const h = idx === 0 && poles.length - zeros.length >= 2 ? 0 : Math.max(-25, Math.min(25, rawH));
    runningStep += h * dt;
    return { t, h: Number.isFinite(h) ? h : 0, step: Math.max(-25, Math.min(25, runningStep)) };
  });
}

export function PoleZeroBodeLab() {
  const [presetKey, setPresetKey] = useState("underdamped");
  const [poles, setPoles] = useState(SYSTEM_PRESETS.underdamped.poles);
  const [zeros, setZeros] = useState(SYSTEM_PRESETS.underdamped.zeros);
  const [gain, setGain] = useState(4.0);
  const [editMode, setEditMode] = useState("drag"); // "drag" | "add_pole" | "add_zero"
  const [conjugateLock, setConjugateLock] = useState(true);
  const [responseTab, setResponseTab] = useState("bode"); // "bode" | "time"
  const [dragging, setDragging] = useState(null); // { kind: "pole"|"zero", id }

  const svgRef = useRef(null);

  const S_W = 400;
  const S_H = 380;
  const reMin = -4.0;
  const reMax = 2.0;
  const imMin = -4.0;
  const imMax = 4.0;
  const pad = 34;

  const toX = (re) => pad + ((re - reMin) / (reMax - reMin)) * (S_W - 2 * pad);
  const toY = (im) => pad + ((imMax - im) / (imMax - imMin)) * (S_H - 2 * pad);
  const fromClient = (clientX, clientY) => {
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * S_W;
    const py = ((clientY - rect.top) / rect.height) * S_H;
    const re = reMin + ((px - pad) / (S_W - 2 * pad)) * (reMax - reMin);
    const im = imMax - ((py - pad) / (S_H - 2 * pad)) * (imMax - imMin);
    return {
      re: Math.max(reMin + 0.1, Math.min(reMax - 0.1, Math.round(re * 20) / 20)),
      im: Math.max(imMin + 0.1, Math.min(imMax - 0.1, Math.round(im * 20) / 20))
    };
  };

  const applyPreset = (key) => {
    const p = SYSTEM_PRESETS[key];
    if (!p) return;
    setPresetKey(key);
    setPoles(p.poles.map((x) => ({ ...x })));
    setZeros(p.zeros.map((x) => ({ ...x })));
    // Match DC gain near 1 when sensible
    const hasOriginZero = p.zeros.some((z) => Math.hypot(z.re, z.im) < 0.1);
    if (hasOriginZero) setGain(1.0);
    else {
      let denMag = 1;
      let numMag = 1;
      for (const pl of p.poles) denMag *= Math.max(0.25, cMag(pl));
      for (const zr of p.zeros) numMag *= Math.max(0.25, cMag(zr));
      setGain(Number((denMag / numMag).toFixed(2)));
    }
    toast.info(`Loaded ${p.name}`);
  };

  const handlePointerMove = useCallback(
    (e) => {
      if (!dragging || !svgRef.current) return;
      const { re, im } = fromClient(e.clientX, e.clientY);
      const snapIm = Math.abs(im) < 0.14 ? 0 : im;

      const updateList = (list) => {
        const target = list.find((item) => item.id === dragging.id);
        if (!target) return list;
        const oldRe = target.re;
        const oldIm = target.im;
        return list.map((item) => {
          if (item.id === dragging.id) return { ...item, re, im: snapIm };
          if (
            conjugateLock &&
            Math.abs(oldIm) > 0.1 &&
            Math.abs(item.re - oldRe) < 0.08 &&
            Math.abs(item.im + oldIm) < 0.08
          ) {
            return { ...item, re, im: -snapIm };
          }
          return item;
        });
      };

      if (dragging.kind === "pole") setPoles(updateList);
      else setZeros(updateList);
    },
    [dragging, conjugateLock]
  );

  useEffect(() => {
    if (!dragging) return;
    const up = () => setDragging(null);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging, handlePointerMove]);

  const handlePlaneClick = (e) => {
    if (editMode === "drag" || dragging) return;
    const { re, im } = fromClient(e.clientX, e.clientY);
    const snapIm = Math.abs(im) < 0.15 ? 0 : im;
    const stamp = Date.now().toString(36);
    if (editMode === "add_pole") {
      const additions = [{ id: `p_${stamp}`, re, im: snapIm }];
      if (conjugateLock && Math.abs(snapIm) > 0.15) {
        additions.push({ id: `pc_${stamp}`, re, im: -snapIm });
      }
      setPoles((prev) => [...prev.slice(0, 6), ...additions]);
      toast.success(`Added pole at ${re.toFixed(2)}${snapIm >= 0 ? "+" : ""}${snapIm.toFixed(2)}j`);
    } else if (editMode === "add_zero") {
      const additions = [{ id: `z_${stamp}`, re, im: snapIm }];
      if (conjugateLock && Math.abs(snapIm) > 0.15) {
        additions.push({ id: `zc_${stamp}`, re, im: -snapIm });
      }
      setZeros((prev) => [...prev.slice(0, 6), ...additions]);
      toast.success(`Added zero at ${re.toFixed(2)}${snapIm >= 0 ? "+" : ""}${snapIm.toFixed(2)}j`);
    }
    setEditMode("drag");
  };

  // Stability & system metrics
  const analysis = useMemo(() => {
    const maxRe = poles.length ? Math.max(...poles.map((p) => p.re)) : -Infinity;
    let status = "BIBO Stable";
    let statusTone = "stable";
    if (maxRe > 0.01) {
      status = "Unstable (RHP Pole)";
      statusTone = "unstable";
    } else if (maxRe >= -0.01) {
      status = "Marginally Stable (jω Axis)";
      statusTone = "marginal";
    }

    const numPoly = rootsToRealPoly(zeros);
    const denPoly = rootsToRealPoly(poles);
    const numTex = gain === 1 ? polyToLatex(numPoly) : `${gain.toFixed(2)}\\left(${polyToLatex(numPoly)}\\right)`;
    const denTex = polyToLatex(denPoly);
    const tfTex = poles.length ? `H(s) = \\frac{${numTex}}{${denTex}}` : `H(s) = ${numTex}`;

    // Dominant pole metrics
    let dom = null;
    if (poles.length) {
      dom = [...poles].sort((a, b) => b.re - a.re)[0];
    }
    const wn = dom ? cMag(dom) : 0;
    const zeta = dom && wn > 1e-4 ? -dom.re / wn : 0;

    return { maxRe, status, statusTone, tfTex, wn, zeta };
  }, [poles, zeros, gain]);

  // Bode Magnitude & Phase curve (log ω from 0.1 to 20 rad/s)
  const bodeData = useMemo(() => {
    const pts = [];
    const nPts = 140;
    const wMin = 0.1;
    const wMax = 20;
    let prevPhase = null;
    let offset = 0;

    for (let i = 0; i < nPts; i++) {
      const frac = i / (nPts - 1);
      const w = wMin * Math.pow(wMax / wMin, frac);
      let num = { re: gain, im: 0 };
      for (const z of zeros) num = cMul(num, { re: -z.re, im: w - z.im });
      let den = { re: 1, im: 0 };
      for (const p of poles) den = cMul(den, { re: -p.re, im: w - p.im });
      const H = cDiv(num, den);
      const mag = Math.max(1e-5, cMag(H));
      const magDb = Math.max(-60, Math.min(40, 20 * Math.log10(mag)));
      let phaseDeg = (cArg(H) * 180) / Math.PI;
      if (prevPhase !== null) {
        const diff = phaseDeg - prevPhase;
        if (diff > 180) offset -= 360;
        else if (diff < -180) offset += 360;
      }
      prevPhase = phaseDeg;
      pts.push({ w, logW: Math.log10(w), magDb, phaseDeg: phaseDeg + offset });
    }
    return pts;
  }, [poles, zeros, gain]);

  const timeData = useMemo(() => computeTimeResponse(poles, zeros, gain, 10, 180), [poles, zeros, gain]);

  // Bode SVG geometry
  const BW = 580;
  const BH = 185;
  const bPad = { l: 46, r: 18, t: 18, b: 28 };
  const logMin = Math.log10(0.1);
  const logMax = Math.log10(20);
  const bx = (logW) => bPad.l + ((logW - logMin) / (logMax - logMin)) * (BW - bPad.l - bPad.r);
  const byMag = (db) => bPad.t + ((40 - db) / 100) * (BH - bPad.t - bPad.b);

  const phVals = bodeData.map((d) => d.phaseDeg);
  const phMin = Math.min(-180, Math.floor(Math.min(...phVals) / 45) * 45);
  const phMax = Math.max(90, Math.ceil(Math.max(...phVals) / 45) * 45);
  const byPh = (deg) => bPad.t + ((phMax - deg) / (phMax - phMin || 1)) * (BH - bPad.t - bPad.b);

  const magPath = bodeData.map((d, i) => `${i === 0 ? "M" : "L"} ${bx(d.logW).toFixed(1)} ${byMag(d.magDb).toFixed(1)}`).join(" ");
  const phPath = bodeData.map((d, i) => `${i === 0 ? "M" : "L"} ${bx(d.logW).toFixed(1)} ${byPh(d.phaseDeg).toFixed(1)}`).join(" ");

  // Time response SVG geometry
  const hMaxAbs = Math.max(1.5, ...timeData.map((d) => Math.max(Math.abs(d.h), Math.abs(d.step))));
  const tx = (t) => bPad.l + (t / 10) * (BW - bPad.l - bPad.r);
  const ty = (y) => bPad.t + ((hMaxAbs - y) / (2 * hMaxAbs)) * (BH - bPad.t - bPad.b);
  const hPath = timeData.map((d, i) => `${i === 0 ? "M" : "L"} ${tx(d.t).toFixed(1)} ${ty(d.h).toFixed(1)}`).join(" ");
  const stepPath = timeData.map((d, i) => `${i === 0 ? "M" : "L"} ${tx(d.t).toFixed(1)} ${ty(d.step).toFixed(1)}`).join(" ");

  return (
    <div className="signals-workspace" style={{ gridTemplateColumns: "320px 1fr" }}>
      {/* Controls Sidebar */}
      <aside className="controls panel">
        <div className="panel-title">
          <span>01</span>
          <div>
            <h2>s-Plane Controls</h2>
            <p>Drag poles across the jω axis to test BIBO stability.</p>
          </div>
        </div>

        <div className="calculus-field">
          <label>SYSTEM PRESET</label>
          <select value={presetKey} onChange={(e) => applyPreset(e.target.value)}>
            {Object.entries(SYSTEM_PRESETS).map(([k, v]) => (
              <option key={k} value={k}>{v.name}</option>
            ))}
          </select>
          <p style={{ fontSize: "12px", color: "var(--text-dim)", marginTop: "6px", lineHeight: "1.45" }}>
            {SYSTEM_PRESETS[presetKey]?.desc}
          </p>
        </div>

        <div className="calculus-field">
          <label>DC / SYSTEM GAIN K = {gain.toFixed(2)}</label>
          <input
            type="range"
            min="0.2"
            max="10"
            step="0.1"
            value={gain}
            onChange={(e) => setGain(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--accent-crimson)" }}
          />
        </div>

        <div className="calculus-field">
          <label>INTERACTION TOOL</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px", marginTop: "6px" }}>
            <button
              type="button"
              className={`filter-btn ${editMode === "drag" ? "active" : ""}`}
              onClick={() => setEditMode("drag")}
            >
              Drag
            </button>
            <button
              type="button"
              className={`filter-btn ${editMode === "add_pole" ? "active" : ""}`}
              onClick={() => setEditMode("add_pole")}
            >
              <Plus size={12} /> Pole ×
            </button>
            <button
              type="button"
              className={`filter-btn ${editMode === "add_zero" ? "active" : ""}`}
              onClick={() => setEditMode("add_zero")}
            >
              <Plus size={12} /> Zero ○
            </button>
          </div>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "var(--text-dim)", marginTop: "10px", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={conjugateLock}
            onChange={(e) => setConjugateLock(e.target.checked)}
          />
          Mirror complex conjugate pairs
        </label>

        <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
          <button type="button" className="secondary-button" style={{ flex: 1 }} onClick={() => applyPreset(presetKey)}>
            <RotateCcw size={14} /> Reset
          </button>
          <button
            type="button"
            className="secondary-button"
            style={{ flex: 1 }}
            onClick={() => { setPoles([]); setZeros([]); toast.info("Cleared all poles & zeros"); }}
          >
            <Trash2 size={14} /> Clear
          </button>
        </div>

        {/* Status Card */}
        <div
          className="verified-box"
          style={{
            marginTop: "16px",
            borderColor:
              analysis.statusTone === "stable" ? "rgba(80,227,194,0.4)"
              : analysis.statusTone === "unstable" ? "rgba(194,59,96,0.55)"
              : "rgba(245,190,90,0.5)"
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            {analysis.statusTone === "stable" ? (
              <CheckCircle2 size={14} color="#50e3c2" />
            ) : (
              <AlertTriangle size={14} color={analysis.statusTone === "unstable" ? "#c23b60" : "#f5be5a"} />
            )}
            BIBO STABILITY
          </span>
          <b
            style={{
              display: "block",
              marginTop: "4px",
              fontSize: "14px",
              color:
                analysis.statusTone === "stable" ? "#50e3c2"
                : analysis.statusTone === "unstable" ? "#ff6b8b"
                : "#f5be5a"
            }}
          >
            {analysis.status}
          </b>
          <div className="result-row" style={{ marginTop: "8px", padding: "4px 0" }}>
            <span>Dominant ωₙ</span>
            <b>{analysis.wn.toFixed(2)} rad/s</b>
          </div>
          <div className="result-row" style={{ padding: "4px 0" }}>
            <span>Damping Ratio ζ</span>
            <b>{analysis.zeta.toFixed(3)}</b>
          </div>
          <div className="result-row" style={{ padding: "4px 0" }}>
            <span>Poles / Zeros</span>
            <b>{poles.length} / {zeros.length}</b>
          </div>
        </div>
      </aside>

      {/* Main Visual Stage */}
      <div style={{ display: "flex", flexDirection: "column", gap: "18px", minWidth: 0 }}>
        {/* Transfer Function Header */}
        <section className="panel" style={{ padding: "16px 20px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <div>
            <span className="badge-tag">TRANSFER FUNCTION H(s)</span>
            <div style={{ marginTop: "8px", fontSize: "16px", overflowX: "auto" }}>
              <MathTex tex={analysis.tfTex} />
            </div>
          </div>
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              className={`filter-btn ${responseTab === "bode" ? "active" : ""}`}
              onClick={() => setResponseTab("bode")}
            >
              <Activity size={13} /> Bode Plot
            </button>
            <button
              type="button"
              className={`filter-btn ${responseTab === "time" ? "active" : ""}`}
              onClick={() => setResponseTab("time")}
            >
              Time Response h(t)
            </button>
          </div>
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(300px, 410px) 1fr", gap: "18px", alignItems: "start" }}>
          {/* Interactive s-Plane */}
          <section className="visual-panel panel" style={{ padding: "16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
              <span className="badge-tag">COMPLEX s-PLANE (σ + jω)</span>
              <span style={{ fontSize: "11px", color: "var(--text-dim)" }}>
                {editMode === "drag" ? "Drag × / ○" : `Click to place ${editMode === "add_pole" ? "pole" : "zero"}`}
              </span>
            </div>

            <svg
              ref={svgRef}
              viewBox={`0 0 ${S_W} ${S_H}`}
              onClick={handlePlaneClick}
              style={{
                width: "100%",
                height: "auto",
                background: "#0a090d",
                borderRadius: "10px",
                border: "1px solid rgba(255,255,255,0.08)",
                cursor: editMode === "drag" ? "default" : "crosshair",
                touchAction: "none"
              }}
            >
              {/* Unstable Right-Half Plane Shading */}
              <rect
                x={toX(0)}
                y={pad}
                width={toX(reMax) - toX(0)}
                height={S_H - 2 * pad}
                fill="rgba(194, 59, 96, 0.10)"
              />
              <text x={toX(1.0)} y={pad + 16} fill="rgba(255,107,139,0.7)" fontSize="10" textAnchor="middle">
                UNSTABLE (Re &gt; 0)
              </text>
              <text x={toX(-2.0)} y={pad + 16} fill="rgba(80,227,194,0.65)" fontSize="10" textAnchor="middle">
                STABLE LHP (Re &lt; 0)
              </text>

              {/* Grid lines */}
              {[-3, -2, -1, 0, 1].map((re) => (
                <g key={`re-${re}`}>
                  <line
                    x1={toX(re)} y1={pad} x2={toX(re)} y2={S_H - pad}
                    stroke={re === 0 ? "rgba(245,239,230,0.55)" : "rgba(255,255,255,0.07)"}
                    strokeWidth={re === 0 ? 1.6 : 1}
                    strokeDasharray={re === 0 ? "5 4" : undefined}
                  />
                  <text x={toX(re)} y={S_H - pad + 14} fill="var(--text-dim)" fontSize="10" textAnchor="middle">
                    {re}
                  </text>
                </g>
              ))}
              {[-3, -2, -1, 0, 1, 2, 3].map((im) => (
                <g key={`im-${im}`}>
                  <line
                    x1={pad} y1={toY(im)} x2={S_W - pad} y2={toY(im)}
                    stroke={im === 0 ? "rgba(245,239,230,0.45)" : "rgba(255,255,255,0.07)"}
                    strokeWidth={im === 0 ? 1.4 : 1}
                  />
                  <text x={pad - 8} y={toY(im) + 3} fill="var(--text-dim)" fontSize="10" textAnchor="end">
                    {im === 0 ? "0" : `${im}j`}
                  </text>
                </g>
              ))}

              <text x={S_W - pad} y={toY(0) - 6} fill="#f5efe6" fontSize="10" textAnchor="end">σ = Re(s)</text>
              <text x={toX(0) + 6} y={pad - 8} fill="#f5efe6" fontSize="10">jω = Im(s)</text>

              {/* Zeros (○) */}
              {zeros.map((z) => (
                <g
                  key={z.id}
                  transform={`translate(${toX(z.re)}, ${toY(z.im)})`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragging({ kind: "zero", id: z.id });
                  }}
                  style={{ cursor: "grab" }}
                >
                  <circle r="13" fill="transparent" />
                  <circle r="7" fill="#0a090d" stroke="#50e3c2" strokeWidth="2.5" />
                </g>
              ))}

              {/* Poles (×) */}
              {poles.map((p) => (
                <g
                  key={p.id}
                  transform={`translate(${toX(p.re)}, ${toY(p.im)})`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragging({ kind: "pole", id: p.id });
                  }}
                  style={{ cursor: "grab" }}
                >
                  <circle r="14" fill="transparent" />
                  <line x1="-7" y1="-7" x2="7" y2="7" stroke={p.re > 0.01 ? "#ff6b8b" : "#c23b60"} strokeWidth="2.8" strokeLinecap="round" />
                  <line x1="7" y1="-7" x2="-7" y2="7" stroke={p.re > 0.01 ? "#ff6b8b" : "#c23b60"} strokeWidth="2.8" strokeLinecap="round" />
                </g>
              ))}
            </svg>

            <div style={{ display: "flex", gap: "16px", fontSize: "11px", color: "var(--text-dim)", marginTop: "8px" }}>
              <span><strong style={{ color: "#c23b60" }}>×</strong> Poles (denominator roots)</span>
              <span><strong style={{ color: "#50e3c2" }}>○</strong> Zeros (numerator roots)</span>
            </div>
          </section>

          {/* Bode / Time Response Plots */}
          <section className="visual-panel panel" style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px", minWidth: 0 }}>
            {responseTab === "bode" ? (
              <>
                <div>
                  <span className="badge-tag">BODE MAGNITUDE |H(jω)| (dB)</span>
                  <svg viewBox={`0 0 ${BW} ${BH}`} style={{ width: "100%", height: "auto", marginTop: "6px", background: "#0a090d", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.08)" }}>
                    {[-40, -20, -3, 0, 20].map((db) => (
                      <g key={db}>
                        <line
                          x1={bPad.l} y1={byMag(db)} x2={BW - bPad.r} y2={byMag(db)}
                          stroke={db === 0 ? "rgba(245,239,230,0.3)" : db === -3 ? "rgba(80,227,194,0.35)" : "rgba(255,255,255,0.06)"}
                          strokeDasharray={db === -3 ? "4 4" : undefined}
                        />
                        <text x={bPad.l - 6} y={byMag(db) + 3} fill={db === -3 ? "#50e3c2" : "var(--text-dim)"} fontSize="9.5" textAnchor="end">
                          {db}
                        </text>
                      </g>
                    ))}
                    {[0.1, 0.5, 1, 2, 5, 10, 20].map((w) => (
                      <g key={w}>
                        <line x1={bx(Math.log10(w))} y1={bPad.t} x2={bx(Math.log10(w))} y2={BH - bPad.b} stroke="rgba(255,255,255,0.05)" />
                        <text x={bx(Math.log10(w))} y={BH - bPad.b + 14} fill="var(--text-dim)" fontSize="9.5" textAnchor="middle">
                          {w}
                        </text>
                      </g>
                    ))}
                    <path d={magPath} fill="none" stroke="#c23b60" strokeWidth="2.4" />
                    <text x={BW - bPad.r} y={BH - 4} fill="var(--text-dim)" fontSize="9" textAnchor="end">ω (rad/s, log scale)</text>
                  </svg>
                </div>

                <div>
                  <span className="badge-tag">BODE PHASE ∠H(jω) (degrees)</span>
                  <svg viewBox={`0 0 ${BW} ${BH}`} style={{ width: "100%", height: "auto", marginTop: "6px", background: "#0a090d", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.08)" }}>
                    {[phMin, (phMin + phMax) / 2, 0, phMax].map((deg, idx) => (
                      <g key={idx}>
                        <line x1={bPad.l} y1={byPh(deg)} x2={BW - bPad.r} y2={byPh(deg)} stroke={deg === 0 ? "rgba(245,239,230,0.3)" : "rgba(255,255,255,0.06)"} />
                        <text x={bPad.l - 6} y={byPh(deg) + 3} fill="var(--text-dim)" fontSize="9.5" textAnchor="end">
                          {Math.round(deg)}°
                        </text>
                      </g>
                    ))}
                    {[0.1, 0.5, 1, 2, 5, 10, 20].map((w) => (
                      <g key={w}>
                        <line x1={bx(Math.log10(w))} y1={bPad.t} x2={bx(Math.log10(w))} y2={BH - bPad.b} stroke="rgba(255,255,255,0.05)" />
                        <text x={bx(Math.log10(w))} y={BH - bPad.b + 14} fill="var(--text-dim)" fontSize="9.5" textAnchor="middle">
                          {w}
                        </text>
                      </g>
                    ))}
                    <path d={phPath} fill="none" stroke="#50e3c2" strokeWidth="2.4" />
                  </svg>
                </div>
              </>
            ) : (
              <div>
                <span className="badge-tag">IMPULSE h(t) &amp; STEP s(t) RESPONSE</span>
                <svg viewBox={`0 0 ${BW} ${BH + 70}`} style={{ width: "100%", height: "auto", marginTop: "6px", background: "#0a090d", borderRadius: "10px", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <line x1={bPad.l} y1={ty(0)} x2={BW - bPad.r} y2={ty(0)} stroke="rgba(245,239,230,0.35)" />
                  <path d={hPath} fill="none" stroke="#c23b60" strokeWidth="2.2" />
                  <path d={stepPath} fill="none" stroke="#50e3c2" strokeWidth="2.2" strokeDasharray="6 3" />
                  {[0, 2, 4, 6, 8, 10].map((tv) => (
                    <text key={tv} x={tx(tv)} y={BH - bPad.b + 16} fill="var(--text-dim)" fontSize="9.5" textAnchor="middle">
                      {tv}s
                    </text>
                  ))}
                  <text x={bPad.l - 6} y={bPad.t + 8} fill="var(--text-dim)" fontSize="9.5" textAnchor="end">+{hMaxAbs.toFixed(1)}</text>
                  <text x={bPad.l - 6} y={BH - bPad.b} fill="var(--text-dim)" fontSize="9.5" textAnchor="end">-{hMaxAbs.toFixed(1)}</text>
                </svg>
                <div style={{ display: "flex", gap: "18px", fontSize: "12px", marginTop: "8px", color: "var(--text-dim)" }}>
                  <span><strong style={{ color: "#c23b60" }}>—</strong> Impulse response h(t)</span>
                  <span><strong style={{ color: "#50e3c2" }}>- -</strong> Step response s(t)</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
