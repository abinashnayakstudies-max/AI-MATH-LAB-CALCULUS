import React from "react";
import { CircleHelp, FlaskConical, RotateCcw, Sparkles, Layers, Activity, Compass, Cpu, BarChart3, TrendingUp, Infinity as InfinityIcon, Maximize2, BookOpen, Radio, CheckCircle2, PanelLeftClose, PanelLeftOpen, Menu, Home, Waves, Bot, Copy } from "lucide-react";

export function AppSidebar({
  domainMode,
  activePage,
  signalsTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  apiStatus
}) {
  const calculusItems = [
    { id: "mvt", label: "3D MVT Explorer", code: "01", icon: Compass },
    { id: "calculus", label: "Calculus Engine", code: "02", icon: Cpu },
    { id: "taylor", label: "Taylor Series", code: "03", icon: Sparkles },
    { id: "riemann", label: "Riemann Sums", code: "04", icon: BarChart3 },
    { id: "critical", label: "Critical Points", code: "05", icon: TrendingUp },
    { id: "limits", label: "Limits & Continuity", code: "06", icon: InfinityIcon },
    { id: "multivariable", label: "3D Vector Calculus", code: "11", icon: Layers }
  ];

  const signalsItems = [
    { id: "explorer", label: "Signal Explorer", code: "07", icon: Activity },
    { id: "convolution", label: "Convolution Lab", code: "08", icon: RotateCcw },
    { id: "lti", label: "LTI System Analyzer", code: "09", icon: CheckCircle2 },
    { id: "fourier", label: "Fourier Analysis", code: "10", icon: Waves },
    { id: "polezero", label: "Pole-Zero & Bode", code: "12", icon: Radio }
  ];

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside className={`app-sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}>
        <div className="sidebar-header">
          <div
            className="sidebar-brand"
            role="button"
            tabIndex={0}
            aria-label="AI Math Lab Home"
            onClick={() => onNavigate("home")}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onNavigate("home"); } }}
          >
            <div className="brand-icon-box">
              <FlaskConical size={18} />
            </div>
            {!collapsed && (
              <div className="brand-text">
                <strong>AI MATH LAB</strong>
                <span>Calculus &amp; Signals</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="sidebar-toggle-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav-scroll" aria-label="Primary navigation">
          {/* Section: Overview */}
          <div className="sidebar-section">
            {!collapsed && <div className="sidebar-section-title">OVERVIEW</div>}
            <button
              type="button"
              className={`sidebar-nav-item ${domainMode === "home" ? "active" : ""}`}
              onClick={() => onNavigate("home")}
              title="Dashboard & Overview"
            >
              <Home size={16} />
              {!collapsed && <span>Interactive Overview</span>}
            </button>
          </div>

          {/* Section: Pillar 01 - Calculus */}
          <div className="sidebar-section">
            {!collapsed && <div className="sidebar-section-title">CALCULUS CORE</div>}
            {calculusItems.map((item) => {
              const Icon = item.icon;
              const isActive = domainMode === "calculus" && activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-nav-item ${isActive ? "active" : ""}`}
                  onClick={() => onNavigate("calculus", item.id)}
                  title={item.label}
                >
                  <Icon size={16} />
                  {!collapsed && (
                    <>
                      <span className="item-label">{item.label}</span>
                      <span className="item-code">{item.code}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {/* Section: Pillar 02 - Signals */}
          <div className="sidebar-section">
            {!collapsed && <div className="sidebar-section-title">SIGNALS &amp; SYSTEMS</div>}
            {signalsItems.map((item) => {
              const Icon = item.icon;
              const isActive = domainMode === "signals" && signalsTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-nav-item ${isActive ? "active" : ""}`}
                  onClick={() => onNavigate("signals", item.id)}
                  title={item.label}
                >
                  <Icon size={16} />
                  {!collapsed && (
                    <>
                      <span className="item-label">{item.label}</span>
                      <span className="item-code">{item.code}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {/* Section: Math Assistant */}
          <div className="sidebar-section">
            {!collapsed && <div className="sidebar-section-title">INTELLIGENCE</div>}
            <button
              type="button"
              className={`sidebar-nav-item ${domainMode === "copilot" ? "active" : ""}`}
              onClick={() => onNavigate("copilot")}
              title="Math Assistant & Analyzer"
            >
              <Bot size={16} />
              {!collapsed && (
                <>
                  <span className="item-label">Math Assistant</span>
                  <span className="item-badge-pill" style={{ background: "rgba(80, 227, 194, 0.18)", borderColor: "rgba(80, 227, 194, 0.45)", color: "#50e3c2" }}>AI</span>
                </>
              )}
            </button>
          </div>

          {/* Section: Practice & Solver */}
          <div className="sidebar-section">
            {!collapsed && <div className="sidebar-section-title">PRACTICE ARENA</div>}
            <button
              type="button"
              className={`sidebar-nav-item ${domainMode === "practice" ? "active" : ""}`}
              onClick={() => onNavigate("practice")}
              title="Problem Bank & Step-by-Step Solver"
            >
              <BookOpen size={16} />
              {!collapsed && (
                <>
                  <span className="item-label">Problem Solver</span>
                  <span className="item-badge-pill">SOLVER</span>
                </>
              )}
            </button>
          </div>

          {/* Section: Architecture */}
          <div className="sidebar-section">
            {!collapsed && <div className="sidebar-section-title">SYSTEM</div>}
            <button
              type="button"
              className={`sidebar-nav-item ${domainMode === "about" ? "active" : ""}`}
              onClick={() => onNavigate("about")}
              title="Architecture Specifications"
            >
              <CircleHelp size={16} />
              {!collapsed && <span className="item-label">Architecture</span>}
            </button>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status-pill">
            <i className={apiStatus === "online" ? "online" : "pulse"} />
            {!collapsed && (
              <span>{apiStatus === "online" ? "API ONLINE" : "CONNECTING…"}</span>
            )}
          </div>
          {!collapsed && <span className="sidebar-version">v2.5 · Rich Noir</span>}
        </div>
      </aside>
    </>
  );
}

export function AppNavbar({
  onOpenExport,
  onTogglePresentation,
  onShareLink,
  domainMode,
  activePage,
  signalsTab,
  apiStatus,
  onOpenMobile,
  onNavigate
}) {
  const getBreadcrumbs = () => {
    if (domainMode === "home") {
      return { pillar: "Dashboard", module: "Interactive Overview" };
    }
    if (domainMode === "copilot") {
      return { pillar: "Guided Assistant", module: "Rule-Based + SymPy Math Assistant" };
    }
    if (domainMode === "practice") {
      return { pillar: "Practice Arena", module: "Problem Bank & Step-by-Step Solver" };
    }
    if (domainMode === "about") {
      return { pillar: "System Architecture", module: "Engine Specifications" };
    }
    if (domainMode === "signals") {
      const names = {
        explorer: "Module 07 · Waveform Dynamics",
        convolution: "Module 08 · Convolution Visualizer",
        lti: "Module 09 · LTI System Analyzer",
        fourier: "Module 10 · Fourier Analysis Lab",
        polezero: "Module 12 · Pole-Zero & Bode Lab"
      };
      return { pillar: "Signals & Systems", module: names[signalsTab] || "Lab" };
    }
    const names = {
      mvt: "Module 01 · 3D Mean Value Theorem",
      calculus: "Module 02 · Symbolic Calculus Engine",
      taylor: "Module 03 · Taylor Series Approximator",
      riemann: "Module 04 · Riemann Sums Visualizer",
      critical: "Module 05 · Critical Points & Extrema",
      limits: "Module 06 · Limits & Continuity",
      multivariable: "Module 11 · 3D Vector Calculus"
    };
    return { pillar: "Calculus Core", module: names[activePage] || "Lab" };
  };

  const breadcrumbs = getBreadcrumbs();

  return (
    <header className="app-navbar">
      <div className="navbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMobile}
          aria-label="Open menu"
          title="Open Menu"
        >
          <Menu size={18} />
        </button>

        <div className="navbar-breadcrumbs">
          <span
            className="crumb-pillar"
            role="button"
            tabIndex={0}
            onClick={() => onNavigate("home")}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onNavigate("home"); } }}
          >
            AI Math Lab
          </span>
          <span className="crumb-sep">/</span>
          <span className="crumb-section">{breadcrumbs.pillar}</span>
          <span className="crumb-sep">/</span>
          <strong className="crumb-module">{breadcrumbs.module}</strong>
        </div>
      </div>

      <div className="navbar-right">
        <button
          type="button"
          className="navbar-quick-btn"
          onClick={onShareLink}
          title="Copy shareable link with active formula and bounds"
        >
          <Copy size={14} />
          <span>Share</span>
        </button>

        <button
          type="button"
          className="navbar-quick-btn"
          onClick={onOpenExport}
          title="Export Academic Lab Report or Jupyter Notebook"
          style={{ borderColor: "rgba(138, 158, 140, 0.4)", color: "var(--accent-sage)" }}
        >
          <BookOpen size={14} />
          <span>Export Report</span>
        </button>

        <button
          type="button"
          className="navbar-quick-btn"
          onClick={onTogglePresentation}
          title="Toggle Presentation / Classroom Projector Mode"
        >
          <Maximize2 size={14} />
          <span>Lecture Mode</span>
        </button>

        <button
          type="button"
          className="navbar-quick-btn"
          onClick={() => onNavigate("copilot")}
          title="Open Math Assistant"
        >
          <Bot size={14} />
          <span>Math Assistant</span>
        </button>
        <button
          type="button"
          className="navbar-quick-btn"
          onClick={() => onNavigate("home")}
          title="Return to Overview"
        >
          <Home size={14} />
          <span>Overview</span>
        </button>

        <button
          type="button"
          className="navbar-quick-btn"
          onClick={() => onNavigate("practice")}
          title="Open Problem Solver"
        >
          <BookOpen size={14} />
          <span>Solver</span>
        </button>

        <div className="navbar-status-badge">
          <i className={apiStatus === "online" ? "online" : "pulse"} />
          <span>{apiStatus === "online" ? "API ONLINE" : "CONNECTING"}</span>
        </div>
      </div>
    </header>
  );
}



// ----------------------------------------------------
// PERSONALIZED AI MATH ANALYZER & COPILOT COMPONENT
// ----------------------------------------------------

