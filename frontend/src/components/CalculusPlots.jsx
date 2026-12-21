import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Crosshair, RotateCcw, Activity, Compass, Maximize2, X } from "lucide-react";
import { safeNum } from "./MathText.jsx";

export function MVTScene({ result, inspectX, inspectValue, onInspectPoint }) {
  const mountRef = useRef(null);
  const onInspectPointRef = useRef(onInspectPoint);
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [viewMode, setViewMode] = useState("3d");
  const [autoRotate, setAutoRotate] = useState(false);
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);

  useEffect(() => {
    onInspectPointRef.current = onInspectPoint;
  }, [onInspectPoint]);

  const plot = useMemo(() => {
    if (!result?.plot_points?.length) return null;
    const pts = result.plot_points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (!pts.length) return null;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const rawMinX = Math.min(...xs), rawMaxX = Math.max(...xs);
    const rawMinY = Math.min(...ys), rawMaxY = Math.max(...ys);
    const xSpan = Math.max(rawMaxX - rawMinX, 1e-9);
    const ySpan = Math.max(rawMaxY - rawMinY, Math.abs(rawMaxY) * 1e-9, 1e-9);

    const minX = Math.min(rawMinX, 0) - xSpan * 0.08;
    const maxX = Math.max(rawMaxX, 0) + xSpan * 0.08;
    const minY = Math.min(rawMinY, 0) - ySpan * 0.1;
    const maxY = Math.max(rawMaxY, 0) + ySpan * 0.1;
    return { pts, minX, maxX, minY, maxY };
  }, [result]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer, scene, camera, controls, animFrame = 0;
    try {
      while (mount.firstChild) mount.removeChild(mount.firstChild);

      scene = new THREE.Scene();
      scene.background = new THREE.Color("#0a080c");

      const width = Math.max(mount.clientWidth, 320);
      const height = Math.max(mount.clientHeight, 360);

      camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 2000);
      camera.position.set(0.6, 3.2, 11.0);
      cameraRef.current = camera;

      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      mount.appendChild(renderer.domElement);

      controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0, 0);
    controls.minDistance = 3.5;
    controls.maxDistance = 30;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.0;
    controlsRef.current = controls;

    const group = new THREE.Group();
    scene.add(group);

    // Subtle background ambient particle starfield (organic sage-grey stardust)
    const particleCount = 200;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount * 3; i += 3) {
      particlePositions[i] = (Math.random() - 0.5) * 32;
      particlePositions[i + 1] = (Math.random() - 0.5) * 24;
      particlePositions[i + 2] = (Math.random() - 0.5) * 20 - 5;
    }
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: 0x8a9e8c,
      size: 0.06,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending
    });
    scene.add(new THREE.Points(particleGeometry, particleMaterial));

    let curveLine = null;
    const addLine = (points, color, opacity = 1) => {
      if (points.length < 2) return null;
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
      const line = new THREE.Line(geometry, material);
      group.add(line);
      return line;
    };

    const addText = (text, position, color = "#94a3b8", size = 0.28) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = "600 40px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "rgba(8, 9, 13, 0.95)";
      ctx.lineWidth = 8;
      ctx.strokeText(String(text), 256, 64);
      ctx.fillStyle = color;
      ctx.fillText(String(text), 256, 64);

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(material);
      sprite.position.copy(position);
      sprite.scale.set(size * 3.4, size * 0.85, 1);
      group.add(sprite);
      return sprite;
    };

    const fmt = val => {
      if (!Number.isFinite(val)) return "—";
      const abs = Math.abs(val);
      if (abs !== 0 && (abs >= 1e4 || abs < 1e-3)) return val.toExponential(1);
      return Number(val.toPrecision(3)).toString();
    };

    const worldW = 8.6, worldH = 5.2;
    const xRange = plot ? plot.maxX - plot.minX : 6;
    const yRange = plot ? plot.maxY - plot.minY : 4;
    const xMin = plot?.minX ?? -3, xMax = plot?.maxX ?? 3;
    const yMin = plot?.minY ?? -2, yMax = plot?.maxY ?? 2;
    const mapX = val => ((val - xMin) / Math.max(xRange, 1e-12) - 0.5) * worldW;
    const mapY = val => ((val - yMin) / Math.max(yRange, 1e-12) - 0.5) * worldH;
    const x0 = mapX(0), y0 = mapY(0);

    // Grid (subtle warm dark noir)
    const gridColor = 0x221a22;
    for (let i = 0; i <= 8; i++) {
      const gx = -worldW / 2 + (worldW * i) / 8;
      addLine([new THREE.Vector3(gx, -worldH / 2, -0.06), new THREE.Vector3(gx, worldH / 2, -0.06)], gridColor, 0.5);
    }
    for (let i = 0; i <= 6; i++) {
      const gy = -worldH / 2 + (worldH * i) / 6;
      addLine([new THREE.Vector3(-worldW / 2, gy, -0.06), new THREE.Vector3(worldW / 2, gy, -0.06)], gridColor, 0.5);
    }

    // Axes: Burgundy X, Sage Y, Cream Z
    const xAxisColor = 0x942646;
    const yAxisColor = 0x8a9e8c;
    const zAxisColor = 0xd4c7b5;
    addLine([new THREE.Vector3(-worldW / 2, y0, 0), new THREE.Vector3(worldW / 2, y0, 0)], xAxisColor, 0.9);
    addLine([new THREE.Vector3(x0, -worldH / 2, 0), new THREE.Vector3(x0, worldH / 2, 0)], yAxisColor, 0.9);
    addLine([new THREE.Vector3(x0, y0, -2.4), new THREE.Vector3(x0, y0, 2.4)], zAxisColor, 0.65);

    addText("X Axis", new THREE.Vector3(worldW / 2 - 0.4, y0 - 0.36, 0.08), "#e07a93", 0.3);
    addText("Y [f(x)]", new THREE.Vector3(x0 + 0.65, worldH / 2 - 0.12, 0.08), "#a3b5a5", 0.3);

    // Ticks
    const tickCount = 6;
    for (let i = 0; i <= tickCount; i++) {
      const t = i / tickCount;
      const xv = xMin + t * xRange, xp = mapX(xv);
      addLine([new THREE.Vector3(xp, y0 - 0.07, 0.02), new THREE.Vector3(xp, y0 + 0.07, 0.02)], xAxisColor, 0.8);
      addText(fmt(xv), new THREE.Vector3(xp, y0 - 0.26, 0.04), "#a3b5a5", 0.25);

      const yv = yMin + t * yRange, yp = mapY(yv);
      addLine([new THREE.Vector3(x0 - 0.07, yp, 0.02), new THREE.Vector3(x0 + 0.07, yp, 0.02)], yAxisColor, 0.8);
      if (i !== Math.round(tickCount / 2)) {
        addText(fmt(yv), new THREE.Vector3(x0 - 0.52, yp, 0.04), "#a3b5a5", 0.25);
      }
    }

    if (plot) {
      const valid = plot.pts.filter(p => Number.isFinite(p.y));
      // Main function curve in luminous warm cream
      curveLine = addLine(valid.map(p => new THREE.Vector3(mapX(p.x), mapY(p.y), 0.12)), 0xf5efe6, 1);

      const nearest = target =>
        plot.pts.reduce((best, p) => (Math.abs(p.x - target) < Math.abs(best.x - target) ? p : best), plot.pts[0]);
      const pa = nearest(result.a), pb = nearest(result.b);

      // Secant line in refined sage-grey
      addLine(
        [new THREE.Vector3(mapX(result.a), mapY(pa.y), 0.16), new THREE.Vector3(mapX(result.b), mapY(pb.y), 0.16)],
        0x8a9e8c,
        0.95
      );

      const c = result.hybrid_c ?? result.canonical_c;
      const pc = nearest(c);

      // Tangent line at verified c in radiant deep burgundy
      const tangentSpan = Math.min((plot.maxX - plot.minX) * 0.16, Math.max(result.b - result.a, 0.1) * 0.22);
      const t1 = Math.max(plot.minX, c - tangentSpan);
      const t2 = Math.min(plot.maxX, c + tangentSpan);
      addLine(
        [
          new THREE.Vector3(mapX(t1), mapY(pc.y + result.secant_slope * (t1 - c)), 0.2),
          new THREE.Vector3(mapX(t2), mapY(pc.y + result.secant_slope * (t2 - c)), 0.2)
        ],
        0xc23b60,
        1
      );

      // Verified MVT Point in glowing burgundy
      const verifiedSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 24, 24),
        new THREE.MeshStandardMaterial({ color: 0x942646, emissive: 0x781d39, emissiveIntensity: 1.5 })
      );
      verifiedSphere.position.set(mapX(c), mapY(pc.y), 0.24);
      group.add(verifiedSphere);

      addLine([new THREE.Vector3(mapX(c), y0, 0.18), new THREE.Vector3(mapX(c), mapY(pc.y), 0.18)], 0xc23b60, 0.7);
      addText(`Verified c = ${fmt(c)}`, new THREE.Vector3(mapX(c), mapY(pc.y) + 0.36, 0.28), "#f5efe6", 0.28);

      // Other roots in sage-grey
      (result.mvt_points || []).forEach(root => {
        if (Math.abs(root - c) < 1e-5) return;
        const rp = nearest(root);
        const marker = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 16, 16),
          new THREE.MeshBasicMaterial({ color: 0xa3b5a5 })
        );
        marker.position.set(mapX(root), mapY(rp.y), 0.22);
        group.add(marker);
      });

      // AI predicted point in caramel amber
      if (Number.isFinite(result.ml_c)) {
        const mp = nearest(result.ml_c);
        const aiMarker = new THREE.Mesh(
          new THREE.SphereGeometry(0.1, 20, 20),
          new THREE.MeshBasicMaterial({ color: 0xd4a373 })
        );
        aiMarker.position.set(mapX(result.ml_c), mapY(mp.y), 0.26);
        group.add(aiMarker);
        addText(`AI c = ${fmt(result.ml_c)}`, new THREE.Vector3(mapX(result.ml_c), mapY(mp.y) + 0.34, 0.3), "#f5efe6", 0.25);
      }

      // Pinned coordinate in sage-grey
      if (inspectX != null && inspectValue != null && Number.isFinite(inspectX) && Number.isFinite(inspectValue)) {
        const pinMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 20, 20),
          new THREE.MeshStandardMaterial({ color: 0x8a9e8c, emissive: 0x5a6d5c, emissiveIntensity: 1.0 })
        );
        pinMesh.position.set(mapX(inspectX), mapY(inspectValue), 0.28);
        group.add(pinMesh);
        addLine([new THREE.Vector3(mapX(inspectX), y0, 0.2), new THREE.Vector3(mapX(inspectX), mapY(inspectValue), 0.2)], 0x8a9e8c, 0.7);
        addText(`(${fmt(inspectX)}, ${fmt(inspectValue)})`, new THREE.Vector3(mapX(inspectX), mapY(inspectValue) + 0.32, 0.32), "#f5efe6", 0.26);
      }
    }

    scene.add(new THREE.AmbientLight(0xffffff, 1.2));

    const raycaster = new THREE.Raycaster();
    raycaster.params.Line.threshold = 0.2;
    const pointer = new THREE.Vector2();

    const onPointerMove = event => {
      if (!curveLine || !plot) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(curveLine, false)[0];
      if (!hit || hit.index == null) {
        setHoveredPoint(null);
        renderer.domElement.style.cursor = "grab";
        return;
      }
      const pts = plot.pts.filter(p => Number.isFinite(p.y));
      const idx = Math.max(0, Math.min(pts.length - 1, hit.index));
      const sample = pts[idx];
      setHoveredPoint(sample);
      renderer.domElement.style.cursor = "crosshair";
    };

    const onPointerClick = event => {
      if (!curveLine || !plot) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObject(curveLine, false)[0];
      if (!hit || hit.index == null) return;
      const pts = plot.pts.filter(p => Number.isFinite(p.y));
      const sample = pts[Math.max(0, Math.min(pts.length - 1, hit.index))];
      if (sample) onInspectPointRef.current?.(sample.x, sample.y);
    };

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("click", onPointerClick);

    const resize = () => {
      const w = mount.clientWidth, h = Math.max(mount.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", resize);

    let animFrame = 0;
    const animate = () => {
      animFrame = requestAnimationFrame(animate);
      try {
        if (controls) controls.update();
        if (renderer && scene && camera) renderer.render(scene, camera);
      } catch (_) {}
    };
    animate();

    return () => {
      cancelAnimationFrame(animFrame);
      window.removeEventListener("resize", resize);
      try {
        if (renderer?.domElement) {
          renderer.domElement.removeEventListener("pointermove", onPointerMove);
          renderer.domElement.removeEventListener("click", onPointerClick);
        }
        if (controls) controls.dispose();
        if (renderer) renderer.dispose();
        if (scene) {
          scene.traverse(obj => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) {
              (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => {
                if (m.map) m.map.dispose();
                m.dispose();
              });
            }
          });
        }
        if (renderer?.domElement?.parentNode === mount) {
          mount.removeChild(renderer.domElement);
        }
      } catch (_) {}
    };
  } catch (webglErr) {
    console.warn("MVTScene WebGL setup warning:", webglErr);
    return () => {
      cancelAnimationFrame(animFrame);
    };
  }
  }, [plot, result, inspectX, inspectValue, autoRotate]);

  const setCameraView = mode => {
    setViewMode(mode);
    if (!cameraRef.current || !controlsRef.current) return;
    if (mode === "2d") {
      cameraRef.current.position.set(0, 0, 10.5);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.enableRotate = false;
    } else {
      cameraRef.current.position.set(0.6, 3.2, 11.0);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.enableRotate = true;
    }
  };

  return (
    <div className="scene-wrap">
      <div ref={mountRef} className="three-canvas" />

      {/* Floating Toolbar */}
      <div className="canvas-toolbar">
        <button
          type="button"
          className={viewMode === "3d" ? "active" : ""}
          onClick={() => setCameraView("3d")}
        >
          <Compass size={13} /> 3D View
        </button>
        <button
          type="button"
          className={viewMode === "2d" ? "active" : ""}
          onClick={() => setCameraView("2d")}
        >
          <Maximize2 size={13} /> 2D Planar
        </button>
        <button
          type="button"
          className={autoRotate ? "active" : ""}
          onClick={() => setAutoRotate(!autoRotate)}
        >
          <Activity size={13} /> Rotate
        </button>
        <button type="button" onClick={() => setCameraView("3d")}>
          <RotateCcw size={13} /> Reset
        </button>
      </div>

      <div className="axis-key">
        <span><i className="axis-x" />X = input</span>
        <span><i className="axis-y" />Y = f(x)</span>
        <span><i className="axis-z" />Z = depth</span>
      </div>

      <div className="scene-labels">
        <span><i className="line-key curve-key" />f(x)</span>
        <span><i className="line-key secant-key" />Secant</span>
        <span><i className="line-key tangent-key" />Tangent</span>
        <span><i className="point-key" />Verified c</span>
        <span><i className="ai-key" />AI c</span>
        {inspectX != null && <span><i className="inspect-key" />Pinned</span>}
      </div>

      {hoveredPoint && (
        <div className="coordinate-readout">
          <span>COORDINATE HUD</span>
          <strong>({Number(hoveredPoint.x).toFixed(4)}, {Number(hoveredPoint.y).toFixed(4)})</strong>
          <small>Click curve to pin this coordinate</small>
        </div>
      )}

      {!result && (
        <div className="scene-empty">
          <Crosshair size={20} />
          <span>Enter a function and interval to view the 3D MVT scene.</span>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------
// 2D Calculus Mini Plot
// ----------------------------------------------------
export function CalculusMiniPlot({ points, derivativePoints }) {
  const width = 640, height = 220, pad = 28;
  const all = [...(points || []), ...(derivativePoints || [])].filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!all.length) {
    return <div className="calculus-plot-empty">Run a calculation to preview curve and derivative.</div>;
  }
  const minX = Math.min(...all.map(p => p.x)), maxX = Math.max(...all.map(p => p.x));
  const rawMinY = Math.min(...all.map(p => p.y)), rawMaxY = Math.max(...all.map(p => p.y));
  const spanY = Math.max(rawMaxY - rawMinY, 1e-6);
  const minY = rawMinY - spanY * 0.08, maxY = rawMaxY + spanY * 0.08;

  const xy = p =>
    `${pad + ((p.x - minX) / Math.max(maxX - minX, 1e-9)) * (width - 2 * pad)},${
      height - pad - ((p.y - minY) / Math.max(maxY - minY, 1e-9)) * (height - 2 * pad)
    }`;
  const line = arr => (arr || []).map(xy).join(" ");
  const zeroY = minY <= 0 && maxY >= 0 ? height - pad - ((0 - minY) / (maxY - minY)) * (height - 2 * pad) : null;
  const zeroX = minX <= 0 && maxX >= 0 ? pad + ((0 - minX) / (maxX - minX)) * (width - 2 * pad) : null;

  return (
    <svg className="calculus-plot" viewBox={`0 0 ${width} ${height}`} role="img">
      {zeroY !== null && <line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} className="plot-axis" />}
      {zeroX !== null && <line x1={zeroX} y1={pad} x2={zeroX} y2={height - pad} className="plot-axis" />}
      <polyline points={line(points)} className="plot-original" />
      <polyline points={line(derivativePoints)} className="plot-derivative" />
    </svg>
  );
}

// ----------------------------------------------------
// Riemann Sums Geometric Area Plot Component
// ----------------------------------------------------
export function RiemannAreaPlot({ rectangles, plotPoints, a, b }) {
  const width = 640, height = 240, pad = 30;
  if (!rectangles?.length || !plotPoints?.length) {
    return <div className="calculus-plot-empty">Select bounds and partitions to render area slices.</div>;
  }

  const allX = plotPoints.map(p => p.x);
  const allY = [...plotPoints.map(p => p.y), ...rectangles.map(r => r.height), 0];
  const minX = Math.min(...allX, a);
  const maxX = Math.max(...allX, b);
  const rawMinY = Math.min(...allY);
  const rawMaxY = Math.max(...allY);
  const spanY = Math.max(rawMaxY - rawMinY, 1e-6);
  const minY = Math.min(rawMinY - spanY * 0.08, 0);
  const maxY = Math.max(rawMaxY + spanY * 0.08, 0.1);

  const scaleX = xVal => pad + ((xVal - minX) / Math.max(maxX - minX, 1e-9)) * (width - 2 * pad);
  const scaleY = yVal => height - pad - ((yVal - minY) / Math.max(maxY - minY, 1e-9)) * (height - 2 * pad);
  const zeroY = scaleY(0);

  const curvePath = plotPoints
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${scaleX(p.x)} ${scaleY(p.y)}`)
    .join(" ");

  return (
    <svg className="calculus-plot riemann-svg" viewBox={`0 0 ${width} ${height}`}>
      <line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} className="plot-axis" />
      {rectangles.map((rect, idx) => {
        const x1 = scaleX(rect.x_left);
        const x2 = scaleX(rect.x_right);
        const rectW = Math.max(x2 - x1, 1);
        const yTop = scaleY(Math.max(rect.height, 0));
        const rectH = Math.abs(scaleY(rect.height) - zeroY);
        const yPos = rect.height >= 0 ? yTop : zeroY;

        return (
          <g key={idx} className="riemann-bar-group">
            <rect x={x1} y={yPos} width={rectW} height={Math.max(rectH, 1)} className="riemann-rect" />
            <line x1={x1} y1={zeroY} x2={x1} y2={scaleY(rect.height)} stroke="rgba(194, 59, 96, 0.4)" strokeWidth="1" />
            <line x1={x2} y1={zeroY} x2={x2} y2={scaleY(rect.height)} stroke="rgba(194, 59, 96, 0.4)" strokeWidth="1" />
            <line x1={x1} y1={scaleY(rect.height)} x2={x2} y2={scaleY(rect.height)} stroke="#c23b60" strokeWidth="1.5" />
          </g>
        );
      })}
      <path d={curvePath} fill="none" stroke="#f5efe6" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

// ----------------------------------------------------
// Taylor Series Visualizer Plot
// ----------------------------------------------------
export function TaylorPlot({ originalPoints, taylorPoints }) {
  const width = 640, height = 220, pad = 28;
  const all = [...(originalPoints || []), ...(taylorPoints || [])].filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!all.length) {
    return <div className="calculus-plot-empty">Calculate Taylor series to inspect polynomial approximation.</div>;
  }
  const minX = Math.min(...all.map(p => p.x)), maxX = Math.max(...all.map(p => p.x));
  const rawMinY = Math.min(...all.map(p => p.y)), rawMaxY = Math.max(...all.map(p => p.y));
  const spanY = Math.max(rawMaxY - rawMinY, 1e-6);
  const minY = rawMinY - spanY * 0.08, maxY = rawMaxY + spanY * 0.08;

  const xy = p =>
    `${pad + ((p.x - minX) / Math.max(maxX - minX, 1e-9)) * (width - 2 * pad)},${
      height - pad - ((p.y - minY) / Math.max(maxY - minY, 1e-9)) * (height - 2 * pad)
    }`;
  const line = arr => (arr || []).map(xy).join(" ");
  const zeroY = minY <= 0 && maxY >= 0 ? height - pad - ((0 - minY) / (maxY - minY)) * (height - 2 * pad) : null;
  const zeroX = minX <= 0 && maxX >= 0 ? pad + ((0 - minX) / (maxX - minX)) * (width - 2 * pad) : null;

  return (
    <svg className="calculus-plot" viewBox={`0 0 ${width} ${height}`}>
      {zeroY !== null && <line x1={pad} y1={zeroY} x2={width - pad} y2={zeroY} className="plot-axis" />}
      {zeroX !== null && <line x1={zeroX} y1={pad} x2={zeroX} y2={height - pad} className="plot-axis" />}
      <polyline points={line(originalPoints)} stroke="#f5efe6" strokeWidth="2.5" fill="none" />
      <polyline points={line(taylorPoints)} stroke="#c23b60" strokeWidth="2.5" strokeDasharray="6 4" fill="none" />
    </svg>
  );
}

// ----------------------------------------------------
// Math Quick-Pad Chips Toolbar
// ----------------------------------------------------
export function MathKeypad({ onInsert }) {
  const tokens = [
    { label: "x²", val: "x^2" },
    { label: "x³", val: "x^3" },
    { label: "√x", val: "sqrt(x)" },
    { label: "sin", val: "sin(" },
    { label: "cos", val: "cos(" },
    { label: "tan", val: "tan(" },
    { label: "eˣ", val: "exp(x)" },
    { label: "ln", val: "ln(" },
    { label: "π", val: "pi" },
    { label: "+", val: " + " },
    { label: "−", val: " - " },
    { label: "×", val: "*" },
    { label: "÷", val: "/" },
    { label: "^", val: "^" },
    { label: "( )", val: "()" }
  ];

  return (
    <div className="math-keypad" role="toolbar" aria-label="Math quick keypad">
      <span className="keypad-title">QUICK INPUT:</span>
      <div className="keypad-chips">
        {tokens.map((tok, i) => (
          <button key={i} type="button" onClick={() => onInsert(tok.val)}>
            {tok.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ----------------------------------------------------

// ====================================================
// SIGNALS & SYSTEMS: SIGNAL PLOT (CONTINUOUS & STEM)
// ====================================================
