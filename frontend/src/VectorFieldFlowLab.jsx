import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { compile2DFunction } from "./clientMathEngine.js";

const FIELD_PRESETS = {
  vortex: {
    title: "Rotational Vortex (Pure Curl)",
    P: "-y",
    Q: "x",
    desc: "Incompressible swirl: zero divergence everywhere, constant positive curl (∇×F = +2)."
  },
  source: {
    title: "Radial Source (Pure Divergence)",
    P: "x",
    Q: "y",
    desc: "Particles expand radially outward: zero curl, constant positive divergence (∇·F = +2)."
  },
  sink: {
    title: "Radial Sink",
    P: "-x",
    Q: "-y",
    desc: "Particles converge toward the origin: negative divergence (∇·F = −2)."
  },
  saddle: {
    title: "Hyperbolic Saddle Flow",
    P: "x",
    Q: "-y",
    desc: "Area-preserving stagnation point: zero divergence and zero curl."
  },
  spiral_in: {
    title: "Damped Spiral Attractor",
    P: "-0.4*x - y",
    Q: "x - 0.4*y",
    desc: "Combined negative divergence and positive rotation — classic stable focus."
  },
  waves: {
    title: "Periodic Shear Eddies",
    P: "sin(y)",
    Q: "cos(x)",
    desc: "Alternating vortices and stagnation saddles illustrating Green's Theorem circulation."
  }
};

export function VectorFieldFlowLab() {
  const [preset, setPreset] = useState("vortex");
  const [exprP, setExprP] = useState(FIELD_PRESETS.vortex.P);
  const [exprQ, setExprQ] = useState(FIELD_PRESETS.vortex.Q);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showArrows, setShowArrows] = useState(true);
  const [probe, setProbe] = useState({ x: 1.0, y: 0.5 });

  const canvasRef = useRef(null);
  const particlesRef = useRef([]);
  const probeRef = useRef(probe);
  useEffect(() => {
    probeRef.current = probe;
  }, [probe]);

  const fnP = useMemo(() => compile2DFunction(exprP) || (() => 0), [exprP]);
  const fnQ = useMemo(() => compile2DFunction(exprQ) || (() => 0), [exprQ]);

  const metrics = useMemo(() => {
    const h = 1e-4;
    const { x, y } = probe;
    const P = fnP(x, y);
    const Q = fnQ(x, y);
    const Px = (fnP(x + h, y) - fnP(x - h, y)) / (2 * h);
    const Py = (fnP(x, y + h) - fnP(x, y - h)) / (2 * h);
    const Qx = (fnQ(x + h, y) - fnQ(x - h, y)) / (2 * h);
    const Qy = (fnQ(x, y + h) - fnQ(x, y - h)) / (2 * h);
    const div = Px + Qy;
    const curl = Qx - Py;
    const mag = Math.hypot(P, Q);
    return {
      P: Number.isFinite(P) ? P : 0,
      Q: Number.isFinite(Q) ? Q : 0,
      div: Number.isFinite(div) ? div : 0,
      curl: Number.isFinite(curl) ? curl : 0,
      mag: Number.isFinite(mag) ? mag : 0
    };
  }, [fnP, fnQ, probe]);

  const selectPreset = (k) => {
    const p = FIELD_PRESETS[k];
    if (!p) return;
    setPreset(k);
    setExprP(p.P);
    setExprQ(p.Q);
    seedParticles();
  };

  const seedParticles = () => {
    particlesRef.current = Array.from({ length: 240 }, () => ({
      x: (Math.random() - 0.5) * 6.4,
      y: (Math.random() - 0.5) * 6.4,
      age: Math.floor(Math.random() * 140),
      maxAge: 90 + Math.floor(Math.random() * 90)
    }));
  };

  useEffect(() => {
    seedParticles();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const span = 3.2;

    const toPx = (x, y) => [((x + span) / (2 * span)) * W, ((span - y) / (2 * span)) * H];
    let rafId;

    ctx.fillStyle = "#0a090d";
    ctx.fillRect(0, 0, W, H);

    const drawArrows = () => {
      const step = 0.7;
      ctx.strokeStyle = "rgba(138, 158, 140, 0.35)";
      ctx.fillStyle = "rgba(138, 158, 140, 0.4)";
      ctx.lineWidth = 1.2;
      for (let gx = -2.8; gx <= 2.81; gx += step) {
        for (let gy = -2.8; gy <= 2.81; gy += step) {
          const vx = fnP(gx, gy);
          const vy = fnQ(gx, gy);
          const m = Math.hypot(vx, vy);
          if (!Number.isFinite(m) || m < 1e-4) continue;
          const ux = vx / m;
          const uy = vy / m;
          const len = Math.min(0.45, 0.14 + m * 0.08);
          const [x1, y1] = toPx(gx, gy);
          const [x2, y2] = toPx(gx + ux * len, gy + uy * len);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          const angle = Math.atan2(y2 - y1, x2 - x1);
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - 5 * Math.cos(angle - 0.5), y2 - 5 * Math.sin(angle - 0.5));
          ctx.lineTo(x2 - 5 * Math.cos(angle + 0.5), y2 - 5 * Math.sin(angle + 0.5));
          ctx.closePath();
          ctx.fill();
        }
      }
    };

    const tick = () => {
      ctx.fillStyle = "rgba(10, 9, 13, 0.14)";
      ctx.fillRect(0, 0, W, H);

      // Faint axes
      ctx.strokeStyle = "rgba(245, 239, 230, 0.12)";
      ctx.lineWidth = 1;
      const [ox, oy] = toPx(0, 0);
      ctx.beginPath();
      ctx.moveTo(0, oy); ctx.lineTo(W, oy);
      ctx.moveTo(ox, 0); ctx.lineTo(ox, H);
      ctx.stroke();

      if (showArrows) drawArrows();

      const dt = 0.025;
      for (const pt of particlesRef.current) {
        const vx = fnP(pt.x, pt.y);
        const vy = fnQ(pt.x, pt.y);
        const m = Math.hypot(vx, vy);
        const speedCap = 2.6;
        const scale = m > speedCap ? speedCap / m : 1;

        const [x0, y0] = toPx(pt.x, pt.y);
        if (isPlaying && Number.isFinite(vx) && Number.isFinite(vy)) {
          pt.x += vx * scale * dt;
          pt.y += vy * scale * dt;
          pt.age += 1;
        }
        const [x1, y1] = toPx(pt.x, pt.y);

        const hue = Math.max(150, Math.min(340, 175 + m * 55));
        ctx.strokeStyle = `hsla(${hue}, 78%, 66%, 0.9)`;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        if (pt.age > pt.maxAge || Math.abs(pt.x) > span || Math.abs(pt.y) > span || !Number.isFinite(pt.x)) {
          pt.x = (Math.random() - 0.5) * 2 * span;
          pt.y = (Math.random() - 0.5) * 2 * span;
          pt.age = 0;
        }
      }

      // Probe marker (read via ref so moving probe never wipes particle trails)
      const [px, py] = toPx(probeRef.current.x, probeRef.current.y);
      ctx.strokeStyle = "#50e3c2";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.stroke();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [fnP, fnQ, isPlaying, showArrows]);

  const handleCanvasClick = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const span = 3.2;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 * span - span;
    const ny = span - ((e.clientY - rect.top) / rect.height) * 2 * span;
    setProbe({ x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
  };

  return (
    <div className="signals-workspace" style={{ gridTemplateColumns: "310px 1fr 290px" }}>
      <aside className="controls panel">
        <div className="panel-title">
          <span>01</span>
          <div>
            <h2>Vector Field F(x, y)</h2>
            <p>Edit components P and Q or pick a classic flow.</p>
          </div>
        </div>

        <div className="calculus-field">
          <label>FLOW PRESET</label>
          <select value={preset} onChange={(e) => selectPreset(e.target.value)}>
            {Object.entries(FIELD_PRESETS).map(([k, v]) => (
              <option key={k} value={k}>{v.title}</option>
            ))}
          </select>
          <p style={{ fontSize: "12px", color: "var(--text-dim)", marginTop: "6px", lineHeight: "1.45" }}>
            {FIELD_PRESETS[preset]?.desc}
          </p>
        </div>

        <div className="calculus-field">
          <label>P(x, y) — x-COMPONENT</label>
          <input value={exprP} onChange={(e) => setExprP(e.target.value)} placeholder="-y" />
        </div>

        <div className="calculus-field">
          <label>Q(x, y) — y-COMPONENT</label>
          <input value={exprQ} onChange={(e) => setExprQ(e.target.value)} placeholder="x" />
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: "var(--text-dim)", marginTop: "8px", cursor: "pointer" }}>
          <input type="checkbox" checked={showArrows} onChange={(e) => setShowArrows(e.target.checked)} />
          Show vector field arrows
        </label>

        <div style={{ display: "flex", gap: "8px", marginTop: "14px" }}>
          <button type="button" className="primary-button" style={{ flex: 1 }} onClick={() => setIsPlaying(!isPlaying)}>
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            {isPlaying ? "Pause Flow" : "Resume Flow"}
          </button>
          <button type="button" className="secondary-button" onClick={seedParticles}>
            <RotateCcw size={14} />
          </button>
        </div>
      </aside>

      <section className="visual-panel panel" style={{ padding: "16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
          <span className="badge-tag">LIVE PARTICLE FLOW SIMULATION</span>
          <span style={{ fontSize: "11px", color: "var(--text-dim)" }}>Click canvas to move probe</span>
        </div>
        <canvas
          ref={canvasRef}
          width={640}
          height={520}
          onClick={handleCanvasClick}
          style={{
            width: "100%",
            height: "auto",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.08)",
            cursor: "crosshair",
            display: "block"
          }}
        />
      </section>

      <aside className="results panel">
        <div className="panel-title">
          <span>02</span>
          <div>
            <h2>Flux &amp; Vorticity</h2>
            <p>Numerical Divergence &amp; Curl at probe.</p>
          </div>
        </div>

        <div className="result-row">
          <span>Probe (x, y)</span>
          <b>({probe.x.toFixed(2)}, {probe.y.toFixed(2)})</b>
        </div>
        <div className="result-row">
          <span>Field F(x, y)</span>
          <b>⟨{metrics.P.toFixed(2)}, {metrics.Q.toFixed(2)}⟩</b>
        </div>
        <div className="result-row">
          <span>Speed |F|</span>
          <b>{metrics.mag.toFixed(3)}</b>
        </div>

        <div className="verified-box" style={{ marginTop: "12px" }}>
          <span>DIVERGENCE (∇ · F = ∂P/∂x + ∂Q/∂y)</span>
          <b style={{ display: "block", fontSize: "20px", marginTop: "4px", color: metrics.div > 0.05 ? "#50e3c2" : metrics.div < -0.05 ? "#ff6b8b" : "#f5efe6" }}>
            {metrics.div.toFixed(3)}
          </b>
          <small style={{ color: "var(--text-dim)" }}>
            {metrics.div > 0.05 ? "Local Source (net outward flux)" : metrics.div < -0.05 ? "Local Sink (net inward flux)" : "Incompressible (divergence-free)"}
          </small>
        </div>

        <div className="verified-box" style={{ marginTop: "12px" }}>
          <span>SCALAR CURL (∂Q/∂x − ∂P/∂y)</span>
          <b style={{ display: "block", fontSize: "20px", marginTop: "4px", color: metrics.curl > 0.05 ? "#50e3c2" : metrics.curl < -0.05 ? "#ff6b8b" : "#f5efe6" }}>
            {metrics.curl.toFixed(3)}
          </b>
          <small style={{ color: "var(--text-dim)" }}>
            {metrics.curl > 0.05 ? "Counter-clockwise rotation" : metrics.curl < -0.05 ? "Clockwise rotation" : "Irrotational (conservative)"}
          </small>
        </div>
      </aside>
    </div>
  );
}
