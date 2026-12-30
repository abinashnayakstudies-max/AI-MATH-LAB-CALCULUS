import React, { Suspense, lazy, useEffect, useState, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { Check, CircleHelp, Play, Zap, ChevronDown, ChevronUp, BookOpen, Copy } from "lucide-react";
import "katex/dist/katex.min.css";
import "./style.css";
import { ErrorBoundary } from "./ErrorBoundary.jsx";
import { Toaster, toast } from "./sonner.jsx";
import {
  clientEvaluateMVT,
  clientCalculateRiemann,
  clientCalculateCalculus,
  clientCalculateTaylor,
  clientCalculateLimit,
  clientCalculateCriticalPoints,
  clientEvaluateFunctionValue
} from "./clientMathEngine.js";
import { API, safeNum, MathFormula } from "./components/MathText.jsx";
import { MVTScene, CalculusMiniPlot, RiemannAreaPlot, TaylorPlot, MathKeypad } from "./components/CalculusPlots.jsx";
import { AboutView, InteractiveHome } from "./components/HomeAndAbout.jsx";
import { AppSidebar, AppNavbar } from "./components/AppChrome.jsx";
import { AICopilotView, FloatingAICopilot } from "./components/MathAssistant.jsx";

// Code-split heavy labs into on-demand Vite chunks
const MultivariableVisualizer = lazy(() =>
  import("./MultivariableVisualizer.jsx").then((m) => ({ default: m.MultivariableVisualizer }))
);
const ExportReportModal = lazy(() =>
  import("./ExportReportModal.jsx").then((m) => ({ default: m.ExportReportModal }))
);
const PoleZeroBodeLab = lazy(() =>
  import("./PoleZeroBodeLab.jsx").then((m) => ({ default: m.PoleZeroBodeLab }))
);
const SignalExplorer = lazy(() =>
  import("./components/SignalExplorerLab.jsx").then((m) => ({ default: m.SignalExplorer }))
);
const ConvolutionVisualizer = lazy(() =>
  import("./components/SignalExplorerLab.jsx").then((m) => ({ default: m.ConvolutionVisualizer }))
);
const PracticeSolver = lazy(() =>
  import("./components/PracticeSolver.jsx").then((m) => ({ default: m.PracticeSolver }))
);
const LTIAnalyzer = lazy(() =>
  import("./components/LtiFourierLabs.jsx").then((m) => ({ default: m.LTIAnalyzer }))
);
const FourierLab = lazy(() =>
  import("./components/LtiFourierLabs.jsx").then((m) => ({ default: m.FourierLab }))
);

function ModuleLoadingFallback() {
  return (
    <div className="panel" style={{ padding: "32px", textAlign: "center", color: "var(--text-dim)" }}>
      Loading module…
    </div>
  );
}

function parseHash() {
  if (typeof window === "undefined") return { domain: "home", params: {} };
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [pathPart, queryPart] = raw.split("?");
  const hash = (pathPart || "").toLowerCase();
  const params = {};
  if (queryPart) {
    try {
      const sp = new URLSearchParams(queryPart);
      if (sp.has("expr")) params.expr = sp.get("expr");
      if (sp.has("a")) params.a = sp.get("a");
      if (sp.has("b")) params.b = sp.get("b");
      if (sp.has("op")) params.op = sp.get("op");
      if (sp.has("order")) params.order = sp.get("order");
      if (sp.has("n")) params.n = sp.get("n");
      if (sp.has("method")) params.method = sp.get("method");
      if (sp.has("point")) params.point = sp.get("point");
      if (sp.has("dir")) params.dir = sp.get("dir");
    } catch {}
  }
  if (!hash || hash === "home") return { domain: "home", params };
  if (hash.startsWith("signals/convolution")) return { domain: "signals", signalsTab: "convolution", params };
  if (hash.startsWith("signals/lti")) return { domain: "signals", signalsTab: "lti", params };
  if (hash.startsWith("signals/fourier")) return { domain: "signals", signalsTab: "fourier", params };
  if (hash.startsWith("signals/polezero")) return { domain: "signals", signalsTab: "polezero", params };
  if (hash.startsWith("signals")) return { domain: "signals", signalsTab: "explorer", params };
  if (hash.startsWith("copilot") || hash.startsWith("chat") || hash.startsWith("ai")) return { domain: "copilot", params };
  if (hash.startsWith("practice") || hash.startsWith("solver")) return { domain: "practice", params };
  if (hash.startsWith("about")) return { domain: "about", params };
  if (hash.startsWith("mvt")) return { domain: "calculus", page: "mvt", params };
  if (hash.startsWith("calculus")) return { domain: "calculus", page: "calculus", params };
  if (hash.startsWith("taylor")) return { domain: "calculus", page: "taylor", params };
  if (hash.startsWith("riemann")) return { domain: "calculus", page: "riemann", params };
  if (hash.startsWith("critical")) return { domain: "calculus", page: "critical", params };
  if (hash.startsWith("multivariable") || hash.startsWith("vector")) return { domain: "calculus", page: "multivariable", params };
  if (hash.startsWith("limits")) return { domain: "calculus", page: "limits", params };
  return { domain: "home", params };
}

function App() {
  const [apiStatus, setApiStatus] = useState("checking");
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const initialRoute = parseHash();
  const [domainMode, setDomainMode] = useState(initialRoute.domain || "home");
  const [signalsTab, setSignalsTab] = useState(initialRoute.signalsTab || "explorer");
  const [activePage, setActivePage] = useState(initialRoute.page || "mvt");
  const [showSteps, setShowSteps] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigateTo = (domain, sub = null, formula = null) => {
    setDomainMode(domain);
    if (domain === "calculus" && sub) setActivePage(sub);
    if (domain === "signals" && sub) setSignalsTab(sub);
    if (formula) {
      if (sub === "calculus") setCalculusExpression(formula);
      else if (sub === "taylor") setTaylorExpression(formula);
      else if (sub === "riemann") setRiemannExpression(formula);
      else if (sub === "critical") setCriticalExpression(formula);
      else if (sub === "limits") setLimitExpression(formula);
      else setExpression(formula);
      toast.info(`Pre-loaded formula: ${formula}`);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Sync URL hash with active mode and tab (preserving query params on initial deep link)
  useEffect(() => {
    let target = "";
    if (domainMode === "home") target = `#/home`;
    else if (domainMode === "signals") target = `#/signals/${signalsTab}`;
    else if (domainMode === "copilot") target = `#/copilot`;
    else if (domainMode === "practice") target = `#/practice`;
    else if (domainMode === "about") target = `#/about`;
    else target = `#/${activePage}`;
    const currentPath = window.location.hash.split("?")[0];
    if (currentPath !== target) {
      window.history.replaceState(null, "", target);
    }
  }, [domainMode, signalsTab, activePage]);

  // Handle browser Back / Forward history navigation
  useEffect(() => {
    const handleHash = () => {
      const r = parseHash();
      setDomainMode(r.domain);
      if (r.signalsTab) setSignalsTab(r.signalsTab);
      if (r.page) setActivePage(r.page);
    };
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  // MVT Explorer state (hydrated from URL deep-link params when present)
  const ip = initialRoute.params || {};
  const [expression, setExpression] = useState(initialRoute.page === "mvt" && ip.expr ? ip.expr : "x^2");
  const [a, setA] = useState(initialRoute.page === "mvt" && ip.a ? ip.a : "-2");
  const [b, setB] = useState(initialRoute.page === "mvt" && ip.b ? ip.b : "3");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [valueX, setValueX] = useState("1");
  const [valueResult, setValueResult] = useState(null);
  const [valueLoading, setValueLoading] = useState(false);

  // Calculus Engine state
  const [calculusExpression, setCalculusExpression] = useState(initialRoute.page === "calculus" && ip.expr ? ip.expr : "3x^3 - 2x + 1");
  const [calculusOperation, setCalculusOperation] = useState(
    initialRoute.page === "calculus" && ["differentiate", "integrate", "definite_integral"].includes(ip.op) ? ip.op : "differentiate"
  );
  const [calculusOrder, setCalculusOrder] = useState(
    initialRoute.page === "calculus" && ip.order && Number(ip.order) >= 1 && Number(ip.order) <= 5 ? String(Math.round(Number(ip.order))) : "1"
  );
  const [calculusA, setCalculusA] = useState(initialRoute.page === "calculus" && ip.a ? ip.a : "0");
  const [calculusB, setCalculusB] = useState(initialRoute.page === "calculus" && ip.b ? ip.b : "3");
  const [calculusResult, setCalculusResult] = useState(null);
  const [calculusLoading, setCalculusLoading] = useState(false);

  // Taylor Series state
  const [taylorExpression, setTaylorExpression] = useState(initialRoute.page === "taylor" && ip.expr ? ip.expr : "sin(x)");
  const [taylorPoint, setTaylorPoint] = useState(initialRoute.page === "taylor" && (ip.point || ip.a) ? (ip.point || ip.a) : "0");
  const [taylorOrder, setTaylorOrder] = useState(
    initialRoute.page === "taylor" && ip.order && Number(ip.order) >= 1 && Number(ip.order) <= 12 ? Math.round(Number(ip.order)) : 5
  );
  const [taylorResult, setTaylorResult] = useState(null);
  const [taylorLoading, setTaylorLoading] = useState(false);

  // Riemann Sums state
  const [riemannExpression, setRiemannExpression] = useState(initialRoute.page === "riemann" && ip.expr ? ip.expr : "x^2");
  const [riemannA, setRiemannA] = useState(initialRoute.page === "riemann" && ip.a ? ip.a : "0");
  const [riemannB, setRiemannB] = useState(initialRoute.page === "riemann" && ip.b ? ip.b : "3");
  const [riemannN, setRiemannN] = useState(
    initialRoute.page === "riemann" && ip.n && Number(ip.n) >= 2 && Number(ip.n) <= 100 ? Math.round(Number(ip.n)) : 8
  );
  const [riemannMethod, setRiemannMethod] = useState(
    initialRoute.page === "riemann" && ["left", "right", "midpoint", "trapezoid"].includes(ip.method) ? ip.method : "midpoint"
  );
  const [riemannResult, setRiemannResult] = useState(null);
  const [riemannLoading, setRiemannLoading] = useState(false);

  // Limits & Continuity state
  const [limitExpression, setLimitExpression] = useState(initialRoute.page === "limits" && ip.expr ? ip.expr : "sin(x)/x");
  const [limitPoint, setLimitPoint] = useState(initialRoute.page === "limits" && (ip.point || ip.a) ? (ip.point || ip.a) : "0");
  const [limitOperation, setLimitOperation] = useState(
    initialRoute.page === "limits" && ["limit", "continuity"].includes(ip.op) ? ip.op : "limit"
  );
  const [limitDirection, setLimitDirection] = useState(
    initialRoute.page === "limits" && ["both", "left", "right"].includes(ip.dir) ? ip.dir : "both"
  );
  const [limitResult, setLimitResult] = useState(null);
  const [limitLoading, setLimitLoading] = useState(false);

  // Critical Points state
  const [criticalExpression, setCriticalExpression] = useState(initialRoute.page === "critical" && ip.expr ? ip.expr : "x^3 - 3x");
  const [criticalA, setCriticalA] = useState(initialRoute.page === "critical" && ip.a ? ip.a : "-2");
  const [criticalB, setCriticalB] = useState(initialRoute.page === "critical" && ip.b ? ip.b : "2");
  const [criticalResult, setCriticalResult] = useState(null);
  const [criticalLoading, setCriticalLoading] = useState(false);

  // Check backend health on mount with automatic retry polling
  useEffect(() => {
    let timer;
    let isMounted = true;

    async function checkHealth() {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`${API}/health`, { method: "GET", signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
          if (isMounted) setApiStatus("online");
          return;
        } else {
          if (isMounted) setApiStatus("error");
        }
      } catch {
        if (isMounted) setApiStatus("sleeping");
      }
      if (isMounted) {
        timer = setTimeout(checkHealth, 4000);
      }
    }

    checkHealth();
    return () => {
      isMounted = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const insertToken = val => {
    if (activePage === "mvt") setExpression(prev => prev + val);
    else if (activePage === "calculus") setCalculusExpression(prev => prev + val);
    else if (activePage === "taylor") setTaylorExpression(prev => prev + val);
    else if (activePage === "riemann") setRiemannExpression(prev => prev + val);
    else if (activePage === "critical") setCriticalExpression(prev => prev + val);
    else if (activePage === "limits") setLimitExpression(prev => prev + val);
  };

  // API Call Handlers
  const calculateMVT = useCallback(async () => {
    if (!expression.trim() || isNaN(Number(a)) || isNaN(Number(b)) || Number(a) >= Number(b)) return;
    setLoading(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000);
      const r = await fetch(`${API}/mvt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression, a: Number(a), b: Number(b) }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const data = await r.json();
      setResult(data);
      if (data && !data.error) {
        setApiStatus("online");
        if (data.canonical_c != null) {
          toast.success("MVT Solved", { description: `Verified c = ${safeNum(data.canonical_c, 5)} on [${a}, ${b}].` });
        }
      }
    } catch {
      const fallbackResult = clientEvaluateMVT(expression, Number(a), Number(b));
      if (fallbackResult) {
        setResult(fallbackResult);
      } else {
        setResult({ error: "Could not connect to backend. The free-tier cloud instance might be waking up (~30-45s). Please wait a moment and click Recalculate." });
      }
    } finally {
      setLoading(false);
    }
  }, [expression, a, b]);

  const calculateCalculus = useCallback(async () => {
    if (!calculusExpression.trim()) return;
    setCalculusLoading(true);
    const local = clientCalculateCalculus(calculusExpression, calculusOperation, calculusOrder, calculusA, calculusB);
    if (local && !local.error) setCalculusResult(local);
    const payload = { expression: calculusExpression, operation: calculusOperation, order: Number(calculusOrder) };
    if (calculusOperation === "definite_integral") {
      payload.a = Number(calculusA);
      payload.b = Number(calculusB);
    }
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(`${API}/calculus`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        if (data && !data.error) {
          setCalculusResult(data);
          toast.success("Calculus Computed", { description: `Derived exact expressions for ${calculusExpression}.` });
        } else if (!local || local.error) {
          setCalculusResult(data);
        }
      }
    } catch {
      if (!local || local.error) {
        setCalculusResult({ error: "Calculus service connection error." });
      }
    } finally {
      setCalculusLoading(false);
    }
  }, [calculusExpression, calculusOperation, calculusOrder, calculusA, calculusB]);

  const calculateTaylor = useCallback(async () => {
    if (!taylorExpression.trim()) return;
    setTaylorLoading(true);
    const local = clientCalculateTaylor(taylorExpression, taylorPoint, taylorOrder);
    if (local && !local.error) setTaylorResult(local);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(`${API}/taylor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expression: taylorExpression,
          point: Number(taylorPoint),
          order: Number(taylorOrder)
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        if (data && !data.error) {
          setTaylorResult(data);
          toast.success("Taylor Series Generated", { description: `Order ${taylorOrder} polynomial expansion centered at a=${taylorPoint}.` });
        }
      }
    } catch {
      if (!local || local.error) {
        setTaylorResult({ error: "Taylor expansion service connection error." });
      }
    } finally {
      setTaylorLoading(false);
    }
  }, [taylorExpression, taylorPoint, taylorOrder]);

  const calculateRiemann = useCallback(async () => {
    if (!riemannExpression.trim() || Number(riemannA) >= Number(riemannB)) return;
    setRiemannLoading(true);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(`${API}/riemann-sum`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expression: riemannExpression,
          a: Number(riemannA),
          b: Number(riemannB),
          n: Number(riemannN),
          method: riemannMethod
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        setRiemannResult(data);
        setRiemannLoading(false);
        if (data && !data.error) {
          toast.success("Riemann Sum Calculated", { description: `${riemannN} partitions using ${riemannMethod} rule.` });
        }
        return;
      }
    } catch {
      // Fallback seamlessly to instant in-browser computation
    }

    const fallback = clientCalculateRiemann(
      riemannExpression,
      riemannA,
      riemannB,
      riemannN,
      riemannMethod
    );
    if (fallback) {
      setRiemannResult(fallback);
    } else {
      setRiemannResult({ error: "Unable to evaluate Riemann sum with current bounds." });
    }
    setRiemannLoading(false);
  }, [riemannExpression, riemannA, riemannB, riemannN, riemannMethod]);

  const calculateLimit = useCallback(async () => {
    if (!limitExpression.trim()) return;
    setLimitLoading(true);
    const local = clientCalculateLimit(limitExpression, limitPoint, limitOperation, limitDirection);
    if (local && !local.error) setLimitResult(local);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(`${API}/limits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expression: limitExpression,
          point: limitPoint,
          operation: limitOperation,
          direction: limitDirection
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        if (data && !data.error) {
          setLimitResult(data);
          toast.success("Limit Computed", { description: `Approaching x → ${limitPoint} (${limitOperation}).` });
        }
      }
    } catch {
      if (!local || local.error) {
        setLimitResult({ error: "Limits calculation connection error." });
      }
    } finally {
      setLimitLoading(false);
    }
  }, [limitExpression, limitPoint, limitOperation, limitDirection]);

  const calculateCriticalPoints = useCallback(async () => {
    const lower = Number(criticalA);
    const upper = Number(criticalB);
    if (!criticalExpression.trim() || lower >= upper) return;
    setCriticalLoading(true);
    const local = clientCalculateCriticalPoints(criticalExpression, lower, upper);
    if (local && !local.error) setCriticalResult(local);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const response = await fetch(`${API}/critical-points`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression: criticalExpression, a: lower, b: upper }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        if (data && !data.error) {
          setCriticalResult(data);
          toast.success("Extrema Analyzed", { description: `Found ${data.critical_points?.length || 0} critical points on [${criticalA}, ${criticalB}].` });
        }
      }
    } catch {
      if (!local || local.error) {
        setCriticalResult({ error: "Critical points service connection error." });
      }
    } finally {
      setCriticalLoading(false);
    }
  }, [criticalExpression, criticalA, criticalB]);

  // Initial default calculations on mount
  useEffect(() => {
    calculateMVT();
  }, []);

  // Compute tab default once when opening an uncalculated tab
  useEffect(() => {
    if (activePage === "mvt" && !result) calculateMVT();
    else if (activePage === "calculus" && !calculusResult) calculateCalculus();
    else if (activePage === "taylor" && !taylorResult) calculateTaylor();
    else if (activePage === "riemann" && !riemannResult) calculateRiemann();
    else if (activePage === "critical" && !criticalResult) calculateCriticalPoints();
    else if (activePage === "limits" && !limitResult) calculateLimit();
  }, [activePage]);

  async function findValue() {
    setValueLoading(true);
    const local = clientEvaluateFunctionValue(expression, valueX);
    if (local && !local.error) setValueResult(local);
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const r = await fetch(`${API}/function-value`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expression, x: Number(valueX) }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (r.ok) {
        const data = await r.json();
        if (data && !data.error) setValueResult(data);
      }
    } catch {
      if (!local || local.error) {
        setValueResult({ error: "Function Value Finder is currently unavailable." });
      }
    } finally {
      setValueLoading(false);
    }
  }

  const pinPoint = (px, pval) => {
    setValueX(String(px));
    setValueResult({ x: px, value: pval });
  };

  const numerical = result?.canonical_c;
  const ml = result?.ml_c;
  const hybrid = result?.hybrid_c;
  const predictionError = numerical != null && ml != null ? Math.abs(ml - numerical) : null;

  const copyShareLink = useCallback(() => {
    const base = window.location.href.split("#")[0];
    let hash = "#/home";
    const qs = new URLSearchParams();
    if (domainMode === "signals") hash = `#/signals/${signalsTab}`;
    else if (domainMode === "copilot") hash = "#/copilot";
    else if (domainMode === "practice") hash = "#/practice";
    else if (domainMode === "about") hash = "#/about";
    else if (domainMode === "calculus") {
      hash = `#/${activePage}`;
      if (activePage === "mvt") { qs.set("expr", expression); qs.set("a", a); qs.set("b", b); }
      else if (activePage === "calculus") {
        qs.set("expr", calculusExpression);
        qs.set("op", calculusOperation);
        qs.set("order", calculusOrder);
        if (calculusOperation === "definite_integral") { qs.set("a", calculusA); qs.set("b", calculusB); }
      }
      else if (activePage === "taylor") {
        qs.set("expr", taylorExpression);
        qs.set("point", taylorPoint);
        qs.set("order", String(taylorOrder));
      }
      else if (activePage === "riemann") {
        qs.set("expr", riemannExpression);
        qs.set("a", riemannA);
        qs.set("b", riemannB);
        qs.set("n", String(riemannN));
        qs.set("method", riemannMethod);
      }
      else if (activePage === "critical") { qs.set("expr", criticalExpression); qs.set("a", criticalA); qs.set("b", criticalB); }
      else if (activePage === "limits") {
        qs.set("expr", limitExpression);
        qs.set("point", limitPoint);
        qs.set("op", limitOperation);
        qs.set("dir", limitDirection);
      }
    }
    const qStr = qs.toString();
    const url = `${base}${hash}${qStr ? `?${qStr}` : ""}`;
    window.history.replaceState(null, "", `${hash}${qStr ? `?${qStr}` : ""}`);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => toast.success("Share Link Copied", { description: "Formula, bounds, and lab parameters encoded in URL." }),
        () => toast.info("Share URL Ready", { description: "Copy the link from your browser address bar." })
      );
    } else {
      toast.info("Share URL Ready", { description: "Copy the link from your browser address bar." });
    }
  }, [domainMode, signalsTab, activePage, expression, a, b, calculusExpression, calculusOperation, calculusOrder, calculusA, calculusB, taylorExpression, taylorPoint, taylorOrder, riemannExpression, riemannA, riemannB, riemannN, riemannMethod, criticalExpression, criticalA, criticalB, limitExpression, limitPoint, limitOperation, limitDirection]);

  const getExportContext = () => {
    if (domainMode === "signals") {
      const titles = {
        explorer: "Signals & Systems · Signal Explorer",
        convolution: "Signals & Systems · Convolution Lab",
        lti: "Signals & Systems · LTI System Analyzer",
        fourier: "Signals & Systems · Fourier Series Lab",
        polezero: "Signals & Systems · Pole-Zero & Bode Lab"
      };
      return { module: titles[signalsTab] || "Signals & Systems", formula: "sin(t)", data: null };
    }
    if (domainMode === "calculus") {
      if (activePage === "calculus") return { module: `Calculus Engine (${calculusOperation})`, formula: calculusExpression, data: calculusResult };
      if (activePage === "taylor") return { module: `Taylor Series (Order ${taylorOrder})`, formula: taylorExpression, data: taylorResult };
      if (activePage === "riemann") return { module: `Riemann Sums (${riemannMethod}, n=${riemannN})`, formula: riemannExpression, data: riemannResult };
      if (activePage === "critical") return { module: "Critical Points & Extrema", formula: criticalExpression, data: criticalResult };
      if (activePage === "limits") return { module: "Limits & Continuity", formula: limitExpression, data: limitResult };
      if (activePage === "multivariable") return { module: "3D Vector Calculus", formula: "sin(x)*cos(y)", data: null };
      return { module: "Mean Value Theorem Explorer", formula: expression, data: result };
    }
    if (domainMode === "copilot") return { module: "Guided Math Assistant", formula: expression, data: result };
    if (domainMode === "practice") return { module: "Practice Arena & Solver", formula: expression, data: null };
    return { module: "AI Math Lab Overview", formula: expression, data: result };
  };
  const exportContext = getExportContext();

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${presentationMode ? "presentation-mode" : ""}`}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className="ambient-glow ambient-glow-one" aria-hidden="true" />
      <div className="ambient-glow ambient-glow-two" aria-hidden="true" />
      <div className="background-grid" aria-hidden="true" />



      {/* Modern Collapsible Left Sidebar */}
      <AppSidebar
        domainMode={domainMode}
        activePage={activePage}
        signalsTab={signalsTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={navigateTo}
        apiStatus={apiStatus}
      />

      {/* Main Content Area */}
      <div className="app-main-content">
        <AppNavbar
          onOpenExport={() => setExportModalOpen(true)}
          onTogglePresentation={() => setPresentationMode(!presentationMode)}
          onShareLink={copyShareLink}
          domainMode={domainMode}
          activePage={activePage}
          signalsTab={signalsTab}
          apiStatus={apiStatus}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onNavigate={navigateTo}
        />

        {apiStatus === "sleeping" && (
          <div className="cloud-wake-banner">
            <Zap size={14} className="banner-icon-pulse" />
            <span>
              <strong>Cloud Instance Waking:</strong> Free tier Render instance is waking up (~30–45s). In-browser solvers and client-side models are actively computing.
            </span>
          </div>
        )}

        <main id="main-content" className="app-content-body" tabIndex={-1}>
          {/* 0. Interactive Homepage */}
          {domainMode === "home" && (
            <ErrorBoundary componentName="Interactive Overview">
              <InteractiveHome onNavigate={navigateTo} apiStatus={apiStatus} />
            </ErrorBoundary>
          )}

          {/* Rule-Based + SymPy Guided Math Assistant */}
          {domainMode === "copilot" && (
            <ErrorBoundary componentName="Guided Math Assistant">
              <AICopilotView onNavigate={navigateTo} />
            </ErrorBoundary>
          )}

          {/* 11. MULTIVARIABLE 3D VECTOR CALCULUS MODULE */}
          {domainMode === "calculus" && activePage === "multivariable" && (
            <ErrorBoundary componentName="3D Vector Calculus">
              <Suspense fallback={<ModuleLoadingFallback />}>
                <MultivariableVisualizer MathFormula={MathFormula} />
              </Suspense>
            </ErrorBoundary>
          )}

      {domainMode === "calculus" && activePage !== "multivariable" && (
        <ErrorBoundary componentName="Calculus Core Lab">
      {/* Hero Section with KaTeX Header Formula */}
      <section className="title-row">
        <div>
          <span className="section-code">
            {activePage === "mvt" && "MODULE 01 · 3D DYNAMICS"}
            {activePage === "calculus" && "MODULE 02 · SYMBOLIC COMPUTATION"}
            {activePage === "taylor" && "MODULE 03 · POLYNOMIAL APPROXIMATION"}
            {activePage === "riemann" && "MODULE 04 · NUMERICAL INTEGRATION"}
            {activePage === "critical" && "MODULE 05 · EXTREMA & INFLECTION"}
            {activePage === "limits" && "MODULE 06 · ASYMPTOTIC ANALYSIS"}
          </span>
          <h1>
            {activePage === "mvt" && "Generalized Mean Value Theorem"}
            {activePage === "calculus" && "Symbolic Calculus Engine"}
            {activePage === "taylor" && "Taylor & Maclaurin Series"}
            {activePage === "riemann" && "Riemann Sums Area Visualizer"}
            {activePage === "critical" && "Critical Points & Extrema"}
            {activePage === "limits" && "Limits & Continuity"}
          </h1>
          <p>
            {activePage === "mvt" && "Explore 3D curves, tangent/secant slope alignment, and AI candidate verification on [a, b]."}
            {activePage === "calculus" && "Exact symbolic differentiation (1st–5th order), indefinite integration, and definite integrals."}
            {activePage === "taylor" && "Compute polynomial expansions around center point a, observe term convergence, and inspect plots."}
            {activePage === "riemann" && "Approximate definite integrals with left, right, midpoint, and trapezoidal geometric partitions."}
            {activePage === "critical" && "Detect stationary points, local extrema, global extrema on [a, b], and inflection points."}
            {activePage === "limits" && "Examine one-sided limits, limits at infinity, and test function continuity with L'Hôpital insights."}
          </p>
        </div>

        <div className="formula">
          {activePage === "mvt" && (
            <MathFormula tex="f'(c) = \frac{f(b) - f(a)}{b - a}" />
          )}
          {activePage === "calculus" && (
            <MathFormula tex="\frac{d}{dx} \left[ \int f(x)\,dx \right] = f(x)" />
          )}
          {activePage === "taylor" && (
            <MathFormula tex="P_n(x) = \sum_{k=0}^n \frac{f^{(k)}(a)}{k!} (x - a)^k" />
          )}
          {activePage === "riemann" && (
            <MathFormula tex="\int_a^b f(x)\,dx \approx \sum_{i=1}^n f(x_i^*)\,\Delta x" />
          )}
          {activePage === "critical" && (
            <MathFormula tex="f'(x) = 0 \quad \text{and} \quad f''(x) \neq 0" />
          )}
          {activePage === "limits" && (
            <MathFormula tex="\lim_{x \to a} f(x) = L" />
          )}
        </div>
      </section>

      {/* Universal Math Quick-Pad */}
      <MathKeypad onInsert={insertToken} />

      {/* ======================================================== */}
      {/* 1. MVT EXPLORER MODULE                                   */}
      {/* ======================================================== */}
      {activePage === "mvt" && (
        <>
          <section className="workspace" id="mvt-workspace">
            <aside className="controls panel">
              <div className="panel-title">
                <span>01</span>
                <div>
                  <h2>Problem Input</h2>
                  <p>Function and interval bounds.</p>
                </div>
              </div>

              <label>FUNCTION f(x)</label>
              <input
                className="function-input"
                value={expression}
                onChange={e => setExpression(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") calculateMVT(); }}
                placeholder="x^2 + sin(x)"
              />

              <div className="bounds">
                <div>
                  <label>LOWER a</label>
                  <input value={a} onChange={e => setA(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateMVT(); }} />
                </div>
                <div>
                  <label>UPPER b</label>
                  <input value={b} onChange={e => setB(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateMVT(); }} />
                </div>
              </div>

              <button className="primary-button" onClick={calculateMVT} disabled={loading}>
                <Play size={15} />
                {loading ? "Computing Solution…" : "Recalculate MVT"}
              </button>

              <div className="examples">
                <span>PRESET EXAMPLES</span>
                <button onClick={() => { setExpression("x^2"); setA("-2"); setB("3"); }}>x²</button>
                <button onClick={() => { setExpression("sin(x)"); setA("-2"); setB("2"); }}>sin(x)</button>
                <button onClick={() => { setExpression("x^3 - 3x"); setA("-2"); setB("2"); }}>x³ − 3x</button>
                <button onClick={() => { setExpression("exp(-x^2)"); setA("-2"); setB("2"); }}>e⁻ˣ²</button>
                <button onClick={() => { setExpression("2x^3 - 4x + 1"); setA("-1"); setB("2"); }}>2x³ − 4x</button>
              </div>

              <div className="method-note">
                <CircleHelp size={15} />
                <span>AI model predicts candidate root. Hybrid refinement guarantees verified precision.</span>
              </div>
            </aside>

            <section className="visual-panel panel">
              <div className="plot-header">
                <div>
                  <span className="badge-tag">THREE.JS 3D CANVAS</span>
                  <h2>Function Curve, Secant &amp; Tangents</h2>
                </div>
                <span className="drag-note">Drag to orbit · Scroll to zoom · Click curve to pin</span>
              </div>

              <ErrorBoundary componentName="3D MVT Three.js Scene">
                <MVTScene
                  result={result}
                  inspectX={valueResult?.x}
                  inspectValue={valueResult?.value}
                  onInspectPoint={pinPoint}
                />
              </ErrorBoundary>

              <div className="plot-foot">
                <span>Interactive 3D WebGL render</span>
                <span>{result ? `${result.mvt_points?.length ?? 0} MVT root(s) found` : "Awaiting calculation"}</span>
              </div>
            </section>

            <aside className="results panel">
              <div className="panel-title">
                <span>02</span>
                <div>
                  <h2>MVT Analytics</h2>
                  <p>AI vs Brent verification.</p>
                </div>
              </div>

              {!result ? (
                <div className="result-empty">
                  Run an MVT calculation to inspect canonical root, secant slope, and AI predictions.
                </div>
              ) : result.error ? (
                <div className="error">{result.error}</div>
              ) : (
                <>
                  <div className="verified-box">
                    <span>FINAL VERIFIED MVT POINT</span>
                    <strong>{safeNum(hybrid, 6)}</strong>
                    <small>
                      <Check size={12} /> Derivative matches secant slope
                    </small>
                  </div>

                  <div className="result-row">
                    <span>Numerical Canonical c</span>
                    <b>{safeNum(numerical, 6)}</b>
                  </div>
                  <div className="result-row">
                    <span>AI Predicted c</span>
                    <b>{safeNum(ml, 6)}</b>
                  </div>
                  <div className="result-row">
                    <span>AI Prediction Error</span>
                    <b>{safeNum(predictionError, 6)}</b>
                  </div>
                  <div className="result-row">
                    <span>Secant Slope</span>
                    <b>{safeNum(result?.secant_slope, 6)}</b>
                  </div>
                  <div className="result-row">
                    <span>Hybrid Residual</span>
                    <b>{safeNum(result?.hybrid_residual, 2, true)}</b>
                  </div>

                  <div className="detected">
                    <span>DETECTED ROOTS · CLICK TO PIN</span>
                    <div className="coordinate-list">
                      {(result.mvt_points || []).map((cVal, i) => {
                        const pts = result.plot_points || [];
                        const p = pts.reduce(
                          (best, pt) => (Math.abs(pt.x - cVal) < Math.abs(best.x - cVal) ? pt : best),
                          pts[0] || { x: cVal, y: NaN }
                        );
                        return (
                          <button
                            type="button"
                            key={i}
                            title="Click to pin this coordinate"
                            onClick={() => pinPoint(cVal, p.y)}
                          >
                            <b>c = {safeNum(cVal, 5)}</b>
                            <span>f(c) ≈ {safeNum(p.y, 5)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </aside>
          </section>

          {/* Coordinate Pinner */}
          <section className="finder panel">
            <div className="finder-copy">
              <span>03 / COORDINATE PINNER</span>
              <h2>Evaluate Any Point on the Curve</h2>
              <p>Type an x coordinate or click directly on the 3D curve above.</p>
            </div>
            <div className="finder-form">
              <label>INPUT x</label>
              <input value={valueX} onChange={e => setValueX(e.target.value)} onKeyDown={e => { if (e.key === "Enter") findValue(); }} />
              <button className="secondary-button" onClick={findValue} disabled={valueLoading}>
                {valueLoading ? "Evaluating…" : "Evaluate f(x)"}
              </button>
            </div>
            <div className="finder-result">
              {valueResult?.error ? (
                <span className="error-inline">{valueResult.error}</span>
              ) : valueResult ? (
                <>
                  <span>EVALUATED COORDINATE</span>
                  <strong>({safeNum(valueResult?.x, 4)}, {safeNum(valueResult?.value, 4)})</strong>
                </>
              ) : (
                <span className="muted">No coordinate pinned yet.</span>
              )}
            </div>
          </section>
        </>
      )}

      {/* ======================================================== */}
      {/* 2. CALCULUS ENGINE MODULE WITH STEP-BY-STEP BREAKDOWN    */}
      {/* ======================================================== */}
      {activePage === "calculus" && (
        <section className="calculus-engine panel">
          <div className="calculus-heading">
            <div>
              <span>SYMBOLIC CALCULUS WORKSPACE</span>
              <h2>Derivatives &amp; Integrals</h2>
              <p>Exact closed-form mathematical solutions computed with SymPy and rendered in KaTeX.</p>
            </div>
            <div className="calculus-badge">EXACT ANALYTICAL ENGINE</div>
          </div>

          <div className="calculus-controls">
            <div className="calculus-field expression-field">
              <label>FUNCTION f(x)</label>
              <input
                value={calculusExpression}
                onChange={e => setCalculusExpression(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") calculateCalculus(); }}
                placeholder="3x^3 - 2x + 1"
              />
            </div>
            <div className="calculus-field">
              <label>OPERATION</label>
              <select value={calculusOperation} onChange={e => setCalculusOperation(e.target.value)}>
                <option value="differentiate">Differentiate (d/dx)</option>
                <option value="integrate">Indefinite Integral (∫)</option>
                <option value="definite_integral">Definite Integral (∫ a..b)</option>
              </select>
            </div>
            {calculusOperation === "differentiate" && (
              <div className="calculus-field order-field">
                <label>ORDER</label>
                <select value={calculusOrder} onChange={e => setCalculusOrder(e.target.value)}>
                  <option value="1">1st Derivative (f′)</option>
                  <option value="2">2nd Derivative (f″)</option>
                  <option value="3">3rd Derivative (f‴)</option>
                  <option value="4">4th Derivative (f⁽⁴⁾)</option>
                  <option value="5">5th Derivative (f⁽⁵⁾)</option>
                </select>
              </div>
            )}
            {calculusOperation === "definite_integral" && (
              <>
                <div className="calculus-field limit-field">
                  <label>LOWER LIMIT (a)</label>
                  <input type="number" value={calculusA} onChange={e => setCalculusA(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateCalculus(); }} />
                </div>
                <div className="calculus-field limit-field">
                  <label>UPPER LIMIT (b)</label>
                  <input type="number" value={calculusB} onChange={e => setCalculusB(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateCalculus(); }} />
                </div>
              </>
            )}
            <button className="primary-button calculus-run" onClick={calculateCalculus} disabled={calculusLoading}>
              <Play size={15} />
              {calculusLoading ? "Calculating…" : "Execute"}
            </button>
          </div>

          <div className="calculus-body">
            <div className="calculus-answer">
              {!calculusResult ? (
                <div className="result-empty">Enter a function expression to view the closed-form result.</div>
              ) : calculusResult.error ? (
                <div className="error">{calculusResult.error}</div>
              ) : (
                <>
                  <span className="answer-label">{String(calculusResult.operation).toUpperCase()}</span>
                  
                  {/* KaTeX Rendered Big Formula */}
                  <div className="answer-expression">
                    <MathFormula tex={calculusResult.latex + (calculusResult.integration_constant_note ? " + C" : "")} block={true} />
                  </div>

                  <div className="answer-source">
                    Input: <MathFormula tex={`f(x) = ${calculusResult.original_latex || calculusResult.expression}`} />
                  </div>
                  {calculusResult.derivative && (
                    <div className="answer-source">
                      First derivative: <MathFormula tex={`f'(x) = ${calculusResult.derivative}`} />
                    </div>
                  )}

                  {/* Step-by-Step Breakdown Accordion */}
                  {calculusResult.steps?.length > 0 && (
                    <div className="steps-container">
                      <div
                        className="steps-header"
                        role="button"
                        tabIndex={0}
                        aria-expanded={showSteps}
                        onClick={() => setShowSteps(!showSteps)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setShowSteps(!showSteps); } }}
                      >
                        <span className="steps-title">
                          <BookOpen size={14} /> STEP-BY-STEP SOLUTION BREAKDOWN ({calculusResult.steps.length} STEPS)
                        </span>
                        {showSteps ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </div>

                      {showSteps && (
                        <div className="steps-list">
                          {(calculusResult.steps || []).map((st, idx) => (
                            <div key={idx} className="step-card">
                              <div className="step-number">{idx + 1}</div>
                              <div className="step-content">
                                <strong>{st.title}</strong>
                                <p>{st.description}</p>
                                {st.latex && (
                                  <div className="step-formula">
                                    <MathFormula tex={st.latex} block={true} />
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="calculus-visual">
              <div className="calculus-visual-head">
                <span>GRAPH PREVIEW</span>
                <small>
                  <i className="original-dot" /> f(x) <i className="derivative-dot" /> f′(x)
                </small>
              </div>
              <CalculusMiniPlot
                points={calculusResult?.plot_points}
                derivativePoints={calculusResult?.derivative_plot_points}
              />
            </div>
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* 3. TAYLOR SERIES MODULE WITH DUAL PLOT                   */}
      {/* ======================================================== */}
      {activePage === "taylor" && (
        <section className="calculus-engine panel">
          <div className="calculus-heading">
            <div>
              <span>TAYLOR &amp; MACLAURIN EXPANSIONS</span>
              <h2>Polynomial Series Approximator</h2>
              <p>Approximate smooth functions around expansion center a with dynamic polynomial order.</p>
            </div>
            <div className="calculus-badge">SERIES ANALYSIS</div>
          </div>

          <div className="calculus-controls">
            <div className="calculus-field expression-field">
              <label>FUNCTION f(x)</label>
              <input
                value={taylorExpression}
                onChange={e => setTaylorExpression(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") calculateTaylor(); }}
                placeholder="sin(x)"
              />
            </div>
            <div className="calculus-field limit-field">
              <label>EXPANSION CENTER (a)</label>
              <input value={taylorPoint} onChange={e => setTaylorPoint(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateTaylor(); }} placeholder="0 for Maclaurin" />
            </div>
            <div className="calculus-field">
              <label>ORDER N ({taylorOrder})</label>
              <input
                type="range"
                min="1"
                max="10"
                value={taylorOrder}
                onChange={e => setTaylorOrder(Number(e.target.value))}
                className="range-slider"
              />
            </div>
            <button className="primary-button calculus-run" onClick={calculateTaylor} disabled={taylorLoading}>
              <Play size={15} />
              {taylorLoading ? "Expanding…" : "Expand Series"}
            </button>
          </div>

          <div className="calculus-body">
            <div className="calculus-answer">
              {!taylorResult ? (
                <div className="result-empty">
                  Enter an analytical function and order N to calculate its Taylor expansion.
                </div>
              ) : taylorResult.error ? (
                <div className="error">{taylorResult.error}</div>
              ) : (
                <>
                  <span className="answer-label">TAYLOR POLYNOMIAL P_{taylorResult.order}(x)</span>
                  <div className="answer-expression">
                    <MathFormula tex={`P_{${taylorResult.order}}(x) = ${taylorResult.latex}`} block={true} />
                  </div>
                  <div className="answer-source">Expansion Center: a = {taylorResult.point}</div>

                  <div className="detected">
                    <span>STEP-BY-STEP DERIVATIVE COEFFICIENTS</span>
                    <div className="taylor-terms-table">
                      <div className="taylor-table-header">
                        <span>Degree</span>
                        <span>Derivative Value</span>
                        <span style={{ textAlign: "right" }}>Polynomial Term</span>
                      </div>
                      {taylorResult.terms?.map((term, i) => (
                        <div key={i} className="taylor-table-row">
                          <div className="taylor-order-pill">n = {term.order}</div>
                          <div className="taylor-deriv-cell">
                            <MathFormula tex={`f^{(${term.order})}(${taylorResult.point}) = ${term.derivative_value}`} />
                          </div>
                          <div className="taylor-term-cell">
                            <MathFormula tex={term.latex.trim().startsWith('-') ? term.latex : `+ ${term.latex}`} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="calculus-visual">
              <div className="calculus-visual-head">
                <span>CONVERGENCE GRAPH</span>
                <small>
                  <i className="original-dot" /> Exact f(x) <i className="taylor-dot" /> Taylor P<sub>{taylorOrder}</sub>(x)
                </small>
              </div>
              <TaylorPlot
                originalPoints={taylorResult?.original_plot_points}
                taylorPoints={taylorResult?.taylor_plot_points}
              />
            </div>
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* 4. RIEMANN SUMS MODULE WITH INTERACTIVE PARTITIONS       */}
      {/* ======================================================== */}
      {activePage === "riemann" && (
        <section className="calculus-engine panel">
          <div className="calculus-heading">
            <div>
              <span>INTEGRAL AREA APPROXIMATION</span>
              <h2>Riemann Sums Visualizer</h2>
              <p>Simulate rectangular area partitions converging to the true definite integral.</p>
            </div>
            <div className="calculus-badge">GEOMETRIC INTEGRATION</div>
          </div>

          <div className="calculus-controls">
            <div className="calculus-field expression-field">
              <label>FUNCTION f(x)</label>
              <input
                value={riemannExpression}
                onChange={e => setRiemannExpression(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") calculateRiemann(); }}
                placeholder="x^2"
              />
            </div>
            <div className="calculus-field limit-field">
              <label>LOWER BOUND a</label>
              <input value={riemannA} onChange={e => setRiemannA(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateRiemann(); }} />
            </div>
            <div className="calculus-field limit-field">
              <label>UPPER BOUND b</label>
              <input value={riemannB} onChange={e => setRiemannB(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateRiemann(); }} />
            </div>
            <div className="calculus-field">
              <label>METHOD</label>
              <select value={riemannMethod} onChange={e => setRiemannMethod(e.target.value)}>
                <option value="midpoint">Midpoint Rule</option>
                <option value="left">Left Riemann Sum</option>
                <option value="right">Right Riemann Sum</option>
                <option value="trapezoid">Trapezoidal Rule</option>
              </select>
            </div>
            <div className="calculus-field">
              <label>PARTITIONS n = {riemannN}</label>
              <input
                type="range"
                min="4"
                max="50"
                value={riemannN}
                onChange={e => setRiemannN(Number(e.target.value))}
                className="range-slider"
              />
            </div>
            <button className="primary-button calculus-run" onClick={calculateRiemann} disabled={riemannLoading}>
              <Play size={15} />
              {riemannLoading ? "Partitioning…" : "Compute Sum"}
            </button>
          </div>

          <div className="calculus-body">
            <div className="calculus-answer">
              {!riemannResult ? (
                <div className="result-empty">Configure interval and partition count to compute the Riemann sum.</div>
              ) : riemannResult.error ? (
                <div className="error">{riemannResult.error}</div>
              ) : (
                <>
                  <span className="answer-label">SUM APPROXIMATION RESULT</span>
                  <div className="answer-expression">
                    <MathFormula tex={`\\sum_{i=1}^{${riemannResult.n}} f(x_i^*)\\,\\Delta x \\approx ${riemannResult.riemann_sum}`} block={true} />
                  </div>
                  <div className="result-row">
                    <span>Exact Definite Integral</span>
                    <b>{riemannResult.exact_integral ?? "—"}</b>
                  </div>
                  <div className="result-row">
                    <span>Absolute Error |Sum − Exact|</span>
                    <b>{riemannResult.error ?? "—"}</b>
                  </div>
                  <div className="result-row">
                    <span>Subinterval Width (Δx)</span>
                    <b>{riemannResult.dx}</b>
                  </div>
                  <div className="result-row">
                    <span>Number of Partitions (n)</span>
                    <b>{riemannResult.n}</b>
                  </div>
                </>
              )}
            </div>

            <div className="calculus-visual">
              <div className="calculus-visual-head">
                <span>AREA UNDER CURVE</span>
                <small>
                  <i className="secant-key" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2 }} /> f(x)
                  <i className="curve-key" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, marginLeft: 8 }} /> Rectangles
                </small>
              </div>
              <RiemannAreaPlot
                rectangles={riemannResult?.rectangles}
                plotPoints={riemannResult?.plot_points}
                a={Number(riemannA)}
                b={Number(riemannB)}
              />
            </div>
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* 5. CRITICAL POINTS & EXTREMA MODULE                      */}
      {/* ======================================================== */}
      {activePage === "critical" && (
        <section className="calculus-engine panel" id="critical-points">
          <div className="calculus-heading">
            <div>
              <span>APPLICATIONS OF DERIVATIVES</span>
              <h2>Critical Points, Extrema &amp; Inflections</h2>
              <p>Locate stationary points, classify local max/min, identify inflection points, and find global bounds.</p>
            </div>
            <div className="calculus-badge">OPTIMIZATION ENGINE</div>
          </div>

          <div className="calculus-controls">
            <div className="calculus-field expression-field">
              <label>FUNCTION f(x)</label>
              <input
                value={criticalExpression}
                onChange={e => setCriticalExpression(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") calculateCriticalPoints(); }}
                placeholder="x^3 - 3x"
              />
            </div>
            <div className="calculus-field limit-field">
              <label>INTERVAL LOWER BOUND</label>
              <input type="number" value={criticalA} onChange={e => setCriticalA(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateCriticalPoints(); }} />
            </div>
            <div className="calculus-field limit-field">
              <label>INTERVAL UPPER BOUND</label>
              <input type="number" value={criticalB} onChange={e => setCriticalB(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateCriticalPoints(); }} />
            </div>
            <button className="primary-button calculus-run" onClick={calculateCriticalPoints} disabled={criticalLoading}>
              <Play size={15} />
              {criticalLoading ? "Finding Extrema…" : "Locate Extrema"}
            </button>
          </div>

          <div className="calculus-body">
            <div className="calculus-answer">
              {!criticalResult ? (
                <div className="result-empty">Enter a function and bounds to locate critical points.</div>
              ) : criticalResult.error ? (
                <div className="error">{criticalResult.error}</div>
              ) : (
                <>
                  <span className="answer-label">EXTREMA ANALYSIS REPORT</span>
                  <div className="answer-source">
                    First derivative: <MathFormula tex={`f'(x) = ${criticalResult.first_derivative}`} />
                  </div>
                  <div className="answer-source">
                    Second derivative: <MathFormula tex={`f''(x) = ${criticalResult.second_derivative}`} />
                  </div>

                  {criticalResult.global_maximum && (
                    <div className="result-row highlight-row">
                      <span>Global Maximum on [{criticalA}, {criticalB}]</span>
                      <b>f({criticalResult.global_maximum.x}) = {criticalResult.global_maximum.y}</b>
                    </div>
                  )}

                  {criticalResult.global_minimum && (
                    <div className="result-row highlight-row">
                      <span>Global Minimum on [{criticalA}, {criticalB}]</span>
                      <b>f({criticalResult.global_minimum.x}) = {criticalResult.global_minimum.y}</b>
                    </div>
                  )}

                  <div className="detected">
                    <span>CRITICAL POINTS FOUND ({criticalResult.critical_points?.length || 0})</span>
                    <div className="critical-point-list">
                      {criticalResult.critical_points?.map((pt, idx) => (
                        <div key={idx} className="critical-point-card">
                          <span className="critical-point-kind">{pt.classification}</span>
                          <strong>x = {pt.x}, f(x) = {pt.y}</strong>
                          <small>f″({pt.x}) = {pt.second_derivative}</small>
                        </div>
                      ))}
                    </div>
                  </div>

                  {criticalResult.inflection_points?.length > 0 && (
                    <div className="detected">
                      <span>INFLECTION POINTS [f″(x) = 0]</span>
                      <div className="coordinate-list">
                        {(criticalResult.inflection_points || []).map((inf, i) => (
                          <div key={i} className="term-chip">
                            <b>Inflection Point:</b>
                            <span>({inf.x}, {inf.y})</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="calculus-visual">
              <div className="calculus-visual-head">
                <span>CURVE PREVIEW</span>
              </div>
              <CalculusMiniPlot points={criticalResult?.plot_points} />
            </div>
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* 6. LIMITS & CONTINUITY MODULE                            */}
      {/* ======================================================== */}
      {activePage === "limits" && (
        <section className="calculus-engine panel limits-module" id="limits-continuity">
          <div className="calculus-heading">
            <div>
              <span>ASYMPTOTIC BEHAVIOR &amp; LIMITS</span>
              <h2>Limits &amp; Continuity</h2>
              <p>Solve two-sided and one-sided limits, limits at infinity, and check point continuity.</p>
            </div>
            <div className="calculus-badge">LIMIT CALCULATOR</div>
          </div>

          <div className="calculus-controls">
            <div className="calculus-field expression-field">
              <label>FUNCTION f(x)</label>
              <input
                value={limitExpression}
                onChange={e => setLimitExpression(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") calculateLimit(); }}
                placeholder="sin(x)/x"
              />
            </div>
            <div className="calculus-field">
              <label>OPERATION</label>
              <select value={limitOperation} onChange={e => setLimitOperation(e.target.value)}>
                <option value="limit">Calculate Limit</option>
                <option value="continuity">Verify Continuity</option>
              </select>
            </div>
            <div className="calculus-field limit-field">
              <label>TARGET POINT x →</label>
              <input value={limitPoint} onChange={e => setLimitPoint(e.target.value)} onKeyDown={e => { if (e.key === "Enter") calculateLimit(); }} placeholder="0, oo, -oo" />
            </div>
            {limitOperation === "limit" && (
              <div className="calculus-field">
                <label>DIRECTION</label>
                <select value={limitDirection} onChange={e => setLimitDirection(e.target.value)}>
                  <option value="both">Two-sided (x → a)</option>
                  <option value="left">Left-hand (x → a⁻)</option>
                  <option value="right">Right-hand (x → a⁺)</option>
                </select>
              </div>
            )}
            <button className="primary-button calculus-run" onClick={calculateLimit} disabled={limitLoading}>
              <Play size={15} />
              {limitLoading ? "Calculating…" : "Evaluate Limit"}
            </button>
          </div>

          <div className="calculus-body">
            <div className="calculus-answer">
              {!limitResult ? (
                <div className="result-empty">Enter a function and approaching point to compute the limit.</div>
              ) : limitResult.error ? (
                <div className="error">{limitResult.error}</div>
              ) : (
                <>
                  <span className="answer-label">{String(limitResult.operation).toUpperCase()}</span>
                  <div className="answer-expression">
                    <MathFormula tex={`\\lim_{x \\to ${limitResult.point}} f(x) = ${limitResult.latex || limitResult.result}`} block={true} />
                  </div>
                  <div className="answer-source">Approaching: x → {String(limitResult.point)}</div>
                  {limitResult.left_limit != null && (
                    <div className="answer-source">
                      Left limit: <MathFormula tex={`\\lim_{x \\to ${limitResult.point}^-} = ${limitResult.left_limit}`} />
                    </div>
                  )}
                  {limitResult.right_limit != null && (
                    <div className="answer-source">
                      Right limit: <MathFormula tex={`\\lim_{x \\to ${limitResult.point}^+} = ${limitResult.right_limit}`} />
                    </div>
                  )}
                  {limitResult.continuous != null && (
                    <div className="result-row highlight-row">
                      <span>Continuity Status</span>
                      <b>{limitResult.continuous ? "Continuous" : "Discontinuous"}</b>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="calculus-visual">
              <div className="calculus-visual-head">
                <span>QUICK LIMIT PRESETS</span>
              </div>
              <div className="limit-examples">
                <button
                  type="button"
                  onClick={() => {
                    setLimitExpression("sin(x)/x");
                    setLimitPoint("0");
                    setLimitOperation("limit");
                    setLimitDirection("both");
                  }}
                >
                  <strong>sin(x)/x</strong>
                  <span>x → 0 (Standard trig limit = 1)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLimitExpression("(1 + 1/x)^x");
                    setLimitPoint("oo");
                    setLimitOperation("limit");
                    setLimitDirection("both");
                  }}
                >
                  <strong>(1 + 1/x)ˣ</strong>
                  <span>x → ∞ (Euler's e)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLimitExpression("abs(x)/x");
                    setLimitPoint("0");
                    setLimitOperation("limit");
                    setLimitDirection("both");
                  }}
                >
                  <strong>|x|/x</strong>
                  <span>x → 0 (Jump discontinuity)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLimitExpression("1/x");
                    setLimitPoint("0");
                    setLimitOperation("limit");
                    setLimitDirection("right");
                  }}
                >
                  <strong>1/x</strong>
                  <span>x → 0⁺ (Infinite asymptote)</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
        </ErrorBoundary>
      )}

      {/* ======================================================== */}
      {/* SIGNALS & SYSTEMS LAB                                    */}
      {/* ======================================================== */}
      {domainMode === "signals" && (
        <>
          <section className="title-row">
            <div>
              <span className="section-code">
                {signalsTab === "explorer" && "PILLAR 02 · MODULE 07 · WAVEFORMS"}
                {signalsTab === "convolution" && "PILLAR 02 · MODULE 08 · DYNAMICS"}
                {signalsTab === "lti" && "PILLAR 02 · MODULE 09 · LTI PROPERTIES"}
                {signalsTab === "fourier" && "PILLAR 02 · MODULE 10 · HARMONICS & DSP"}
                {signalsTab === "polezero" && "PILLAR 02 · MODULE 12 · s-PLANE & BODE"}
              </span>
              <h1>
                {signalsTab === "explorer" && "Signal Explorer & Continuous/Discrete Transformations"}
                {signalsTab === "convolution" && "Convolution Visualizer (Continuous & Discrete)"}
                {signalsTab === "lti" && "LTI System Analyzer & Formal Property Proofs"}
                {signalsTab === "fourier" && "Fourier Series Analysis & Real-Time Web Audio DSP"}
                {signalsTab === "polezero" && "Interactive Pole-Zero Map & Bode Analyzer"}
              </h1>
              <p>
                {signalsTab === "explorer" &&
                  "Explore standard continuous-time t and discrete-time n stem waveforms, energy metrics, and fundamental transformations y(t) = A·x(a(t - t₀))."}
                {signalsTab === "convolution" &&
                  "Step-by-step interactive folding, sliding kernel, overlap product area, and accumulated output for continuous integrals and discrete sums."}
                {signalsTab === "lti" &&
                  "Inspect canonical systems with formal proof cards for linearity, time-invariance, causality, and BIBO stability alongside impulse responses."}
                {signalsTab === "fourier" &&
                  "Synthesize square, triangle, and sawtooth harmonics, visualize Gibbs phenomenon overshoot, and audition filtered waveforms via Web Audio."}
                {signalsTab === "polezero" &&
                  "Drag poles and zeros across the complex s-plane to test BIBO stability, inspect Bode magnitude/phase curves, and view live impulse and step responses."}
              </p>
            </div>
            <div className="formula">
              {signalsTab === "explorer" && (
                <MathFormula tex="y(t) = A \cdot x(a(t - t_0)) \quad \text{or} \quad y[n] = A \cdot x[a(n - n_0)]" />
              )}
              {signalsTab === "convolution" && (
                <MathFormula tex="y(t) = \int_{-\infty}^{\infty} x(\tau) h(t - \tau) d\tau \quad \iff \quad y[n] = \sum_k x[k] h[n - k]" />
              )}
              {signalsTab === "lti" && (
                <MathFormula tex="T\{a x_1 + b x_2\} = a T\{x_1\} + b T\{x_2\}, \quad \sum |h[n]| < \infty" />
              )}
              {signalsTab === "fourier" && (
                <MathFormula tex="f_N(t) = \frac{a_0}{2} + \sum_{k=1}^{N} \left[ a_k \cos(k\omega_0 t) + b_k \sin(k\omega_0 t) \right]" />
              )}
              {signalsTab === "polezero" && (
                <MathFormula tex="H(s) = K \frac{\prod (s - z_m)}{\prod (s - p_k)} \quad (\text{Stable iff } \operatorname{Re}(p_k) < 0)" />
              )}
            </div>
          </section>

          <ErrorBoundary componentName="Signals & Systems Lab">
            <Suspense fallback={<ModuleLoadingFallback />}>
              {signalsTab === "explorer" && <SignalExplorer />}
              {signalsTab === "convolution" && <ConvolutionVisualizer />}
              {signalsTab === "lti" && <LTIAnalyzer />}
              {signalsTab === "fourier" && <FourierLab />}
              {signalsTab === "polezero" && <PoleZeroBodeLab />}
            </Suspense>
          </ErrorBoundary>
        </>
      )}

      {/* ======================================================== */}
      {/* ABOUT & ARCHITECTURE VIEW                                */}
      {/* ======================================================== */}
      {domainMode === "about" && (
        <ErrorBoundary componentName="System Architecture & Foundations">
          <AboutView />
        </ErrorBoundary>
      )}

      {/* ======================================================== */}
      {/* PRACTICE MODE & STEP-BY-STEP SOLVER                      */}
      {/* ======================================================== */}
      {domainMode === "practice" && (
        <>
          <section className="title-row">
            <div>
              <span className="section-code">PILLAR 03 · STEP-BY-STEP SOLVER</span>
              <h1>Curated Mathematical Problem Bank &amp; Step-by-Step Solver</h1>
              <p>
                Challenge yourself across Calculus and Signals &amp; Systems with tiered difficulty (Fundamentals, Standard, Challenge).
                Includes hints, instant verification, and detailed KaTeX worked solutions.
              </p>
            </div>
            <div className="formula">
              <MathFormula tex="\text{Select Answer} \implies \text{Instant Verify} \implies \text{KaTeX Step-by-Step Proof}" />
            </div>
          </section>

          <ErrorBoundary componentName="Practice Arena & Solver">
            <Suspense fallback={<ModuleLoadingFallback />}>
              <PracticeSolver />
            </Suspense>
          </ErrorBoundary>
        </>
      )}

        </main>

        {/* Floating Quick Assistant */}
        <FloatingAICopilot onNavigate={navigateTo} />

        {/* Academic Lab Report & Jupyter Exporter Modal */}
        <Toaster position="bottom-right" richColors />
        {exportModalOpen && (
          <Suspense fallback={null}>
            <ExportReportModal
              isOpen={exportModalOpen}
              onClose={() => setExportModalOpen(false)}
              activeModule={exportContext.module}
              currentFormula={exportContext.formula}
              mathData={exportContext.data}
            />
          </Suspense>
        )}

        {/* Global Minimal Footer */}
        <footer className="app-footer">
          <div className="footer-content">
            <span>AI MATH LAB · Next-Generation Computational Mathematics Platform</span>
            <span>FastAPI · PyTorch · SymPy · Three.js · React · KaTeX</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <ErrorBoundary componentName="AI Math Lab Platform">
    <App />
  </ErrorBoundary>
);
