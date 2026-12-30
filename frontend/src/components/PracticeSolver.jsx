import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Sparkles, Zap, ChevronDown, ChevronUp, BookOpen, CheckCircle2, XCircle, Lightbulb, GraduationCap, X, Search, PenTool, Copy } from "lucide-react";
import { toast } from "../sonner.jsx";
import { SpeedTangentsArena } from "../SpeedTangentsArena.jsx";
import { CURATED_PROBLEMS, generateDynamicProblem } from "../curatedProblems.js";
import { API, MathFormula, RichMathText, fetchJsonWithTimeout } from "./MathText.jsx";

export function PracticeSolver() {
  const [practiceTab, setPracticeTab] = useState("bank"); // "bank" | "arena"
  const [problems, setProblems] = useState(CURATED_PROBLEMS);
  const [loading, setLoading] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [scratchNotes, setScratchNotes] = useState(() => {
    try {
      return localStorage.getItem("ai_math_scratchpad") || "";
    } catch {
      return "";
    }
  });

  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [verifications, setVerifications] = useState({});
  const [showHints, setShowHints] = useState({});
  const [showSolutions, setShowSolutions] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const [verifyingId, setVerifyingId] = useState(null);
  const [completedIds, setCompletedIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("ai_math_completed_problems") || "[]");
    } catch {
      return [];
    }
  });

  const fetchProblems = useCallback(async () => {
    setLoading(true);
    try {
      const { res: response, data } = await fetchJsonWithTimeout(`${API}/practice/problems`);
      if (response.ok && data?.problems && Array.isArray(data.problems) && data.problems.length > 0) {
        const byId = new Map(CURATED_PROBLEMS.map(p => [p.id, p]));
        for (const prob of data.problems) {
          if (prob?.id) byId.set(prob.id, prob);
        }
        setProblems(Array.from(byId.values()));
      }
    } catch {
      // Instant offline fallback with master problem bank
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProblems();
  }, [fetchProblems]);

  const selectOption = (problemId, optIndex) => {
    setSelectedAnswers(prev => ({ ...prev, [problemId]: optIndex }));
  };

  const toggleHint = problemId => {
    setShowHints(prev => ({ ...prev, [problemId]: !prev[problemId] }));
  };

  const toggleSolution = problemId => {
    setShowSolutions(prev => ({ ...prev, [problemId]: !prev[problemId] }));
  };

  const copyProblem = (prob) => {
    try {
      navigator.clipboard.writeText(`${prob.question}\nOptions:\n${prob.options.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`).join("\n")}`);
      setCopiedId(prob.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (_) {}
  };

  const handleNotesChange = (text) => {
    setScratchNotes(text);
    try {
      localStorage.setItem("ai_math_scratchpad", text);
    } catch (_) {}
  };

  const clearProgress = () => {
    if (window.confirm("Reset all solved problems and practice history?")) {
      setCompletedIds([]);
      setVerifications({});
      setSelectedAnswers({});
      try {
        localStorage.removeItem("ai_math_completed_problems");
      } catch (_) {}
    }
  };

  const verifyProblem = async (problemId) => {
    const selectedIdx = selectedAnswers[problemId];
    if (selectedIdx === undefined) return;
    setVerifyingId(problemId);

    const prob = problems.find(p => p.id === problemId);
    const verifyLocally = () => {
      if (!prob) return;
      const isCorrect = selectedIdx === prob.correct_index;
      const localData = {
        problem_id: problemId,
        is_correct: isCorrect,
        correct_index: prob.correct_index,
        steps: prob.steps || [],
        explanation: prob.explanation || prob.hint || ""
      };
      setVerifications(prev => ({ ...prev, [problemId]: localData }));
      if (isCorrect) {
        toast.success("Correct Answer Verified! (+100 XP)", { description: "Analytical proof steps unlocked." });
        if (!completedIds.includes(problemId)) {
          const next = [...completedIds, problemId];
          setCompletedIds(next);
          try {
            localStorage.setItem("ai_math_completed_problems", JSON.stringify(next));
          } catch (_) {}
        }
      } else {
        toast.error("Incorrect Choice", { description: "Inspect the pedagogical hint & step-by-step derivation." });
      }
      setVerifyingId(null);
    };

    // Procedural/local curated problems (not stored on backend) verify directly in-browser
    if (prob && (typeof prob.id === "number" || String(prob.id).startsWith("dyn_"))) {
      verifyLocally();
      return;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`${API}/practice/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problem_id: problemId, selected_index: selectedIdx }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const data = await response.json();
      if (!response.ok || data?.error) {
        verifyLocally();
        return;
      }
      setVerifications(prev => ({ ...prev, [problemId]: data }));
      if (data?.is_correct) {
        toast.success("Correct Answer Verified! (+100 XP)", { description: "Analytical proof steps unlocked." });
      } else {
        toast.error("Incorrect Choice", { description: "Inspect the pedagogical hint & step-by-step derivation." });
      }
      if (data?.is_correct && !completedIds.includes(problemId)) {
        const next = [...completedIds, problemId];
        setCompletedIds(next);
        try {
          localStorage.setItem("ai_math_completed_problems", JSON.stringify(next));
        } catch (_) {}
      }
    } catch {
      // Instant Client-Side Verification Fallback
      if (prob) {
        const isCorrect = selectedIdx === prob.correct_index;
        const localData = {
          is_correct: isCorrect,
          correct_index: prob.correct_index,
          steps: prob.solution_steps || []
        };
        setVerifications(prev => ({ ...prev, [problemId]: localData }));
        if (isCorrect && !completedIds.includes(problemId)) {
          const next = [...completedIds, problemId];
          setCompletedIds(next);
          try {
            localStorage.setItem("ai_math_completed_problems", JSON.stringify(next));
          } catch (_) {}
        }
      }
    } finally {
      setVerifyingId(null);
    }
  };

  const filteredProblems = useMemo(() => {
    return problems.filter(p => {
      const matchCat = categoryFilter === "all" || p.category.toLowerCase() === categoryFilter.toLowerCase();
      const matchDiff = difficultyFilter === "all" || p.difficulty.toLowerCase() === difficultyFilter.toLowerCase();
      const q = searchQuery.toLowerCase().trim();
      const matchSearch = !q || p.topic.toLowerCase().includes(q) || p.question.toLowerCase().includes(q);
      return matchCat && matchDiff && matchSearch;
    });
  }, [problems, categoryFilter, difficultyFilter, searchQuery]);

  const completionPct = Math.round((completedIds.length / Math.max(problems.length, 1)) * 100);

  return (
    <div className="practice-layout">
      {/* Tab Switcher: Problem Bank vs Speed Tangents Arena & Infinite Generator */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "20px" }}>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`filter-btn ${practiceTab === "bank" ? "active" : ""}`}
            onClick={() => setPracticeTab("bank")}
            style={{ padding: "9px 18px", fontSize: "13px", display: "flex", alignItems: "center", gap: "6px" }}
          >
            <BookOpen size={14} aria-hidden="true" />
            <span>Curated Problem Bank &amp; Step-by-Step Solver</span>
          </button>
          <button
            type="button"
            className={`filter-btn ${practiceTab === "arena" ? "active" : ""}`}
            onClick={() => setPracticeTab("arena")}
            style={{ padding: "9px 18px", fontSize: "13px", display: "flex", alignItems: "center", gap: "6px" }}
          >
            <Zap size={14} style={{ color: "var(--accent-crimson)" }} aria-hidden="true" />
            <span>Calculus Arena: Speed Tangents &amp; Extrema Duel</span>
          </button>

          <button
            type="button"
            className="primary-button"
            onClick={() => {
              const dyn = generateDynamicProblem();
              setProblems(prev => [dyn, ...prev]);
              toast.success("Fresh Procedural Problem Generated!", {
                description: `${dyn.topic} (${dyn.difficulty}): Added to the top of your list.`
              });
            }}
            title="Generate an infinite, never-before-seen math challenge with randomized coefficients"
            style={{
              padding: "9px 16px",
              fontSize: "12px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              background: "linear-gradient(135deg, rgba(80, 227, 194, 0.22), rgba(120, 29, 57, 0.35))",
              border: "1px solid #50e3c2",
              color: "#50e3c2"
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Generate Fresh Problem</span>
          </button>
        </div>

        {/* Global Progress & Scratchpad Action */}
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="filter-btn"
            onClick={() => setScratchpadOpen(!scratchpadOpen)}
            style={{
              padding: "6px 12px",
              fontSize: "12px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              background: scratchpadOpen ? "rgba(194, 59, 96, 0.2)" : "transparent",
              borderColor: scratchpadOpen ? "var(--accent-crimson)" : "var(--border-subtle)"
            }}
          >
            <PenTool size={13} style={{ color: "var(--accent-crimson)" }} />
            <span>{scratchpadOpen ? "Hide Scratchpad" : "Open Scratchpad"}</span>
          </button>

          {completedIds.length > 0 && (
            <button
              type="button"
              onClick={clearProgress}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-dim)",
                fontSize: "11px",
                cursor: "pointer",
                textDecoration: "underline"
              }}
            >
              Reset Progress
            </button>
          )}
        </div>
      </div>

      {practiceTab === "arena" ? (
        <SpeedTangentsArena MathFormula={MathFormula} />
      ) : (
        <>
          {/* Progress Tracker Banner */}
          <div
            className="panel"
            style={{
              padding: "16px 20px",
              marginBottom: "20px",
              borderRadius: "var(--radius-md)",
              background: "linear-gradient(90deg, rgba(20, 16, 22, 0.95) 0%, rgba(120, 29, 57, 0.18) 100%)",
              border: "1px solid var(--border-subtle)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <GraduationCap size={18} style={{ color: "var(--accent-sage)" }} />
                <span style={{ fontSize: "13px", fontWeight: "600", color: "#f5efe6" }}>
                  Curriculum Mastery: {completedIds.length} of {problems.length} Problems Solved
                </span>
              </div>
              <span style={{ fontSize: "12px", color: "#50e3c2", fontFamily: "var(--font-mono)", fontWeight: "700" }}>
                {completionPct}% Complete
              </span>
            </div>

            {/* Visual Progress Bar */}
            <div style={{ width: "100%", height: "6px", background: "rgba(255,255,255,0.08)", borderRadius: "3px", overflow: "hidden" }}>
              <div
                style={{
                  width: `${completionPct}%`,
                  height: "100%",
                  background: "linear-gradient(90deg, #8a9e8c 0%, #50e3c2 50%, #c23b60 100%)",
                  transition: "width 0.4s ease"
                }}
              />
            </div>
          </div>

          {/* Interactive Scratchpad Drawer */}
          {scratchpadOpen && (
            <div
              className="panel"
              style={{
                padding: "18px 20px",
                marginBottom: "20px",
                borderRadius: "var(--radius-md)",
                background: "rgba(10, 8, 12, 0.95)",
                border: "1px solid rgba(194, 59, 96, 0.4)"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <span style={{ fontSize: "12px", color: "var(--accent-sage)", fontWeight: "600", display: "flex", alignItems: "center", gap: "6px" }}>
                  <PenTool size={13} />
                  <span>Interactive Scratchpad &amp; Working Space</span>
                </span>
                <span style={{ fontSize: "11px", color: "var(--text-dim)" }}>
                  Auto-saved to local browser storage
                </span>
              </div>
              <textarea
                value={scratchNotes}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="Jot down formulas, integration limits, or rough derivations here..."
                style={{
                  width: "100%",
                  height: "80px",
                  background: "rgba(0,0,0,0.4)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "6px",
                  color: "#f5efe6",
                  padding: "10px",
                  fontFamily: "var(--font-mono)",
                  fontSize: "12px",
                  resize: "vertical"
                }}
              />
            </div>
          )}

          {/* Category & Difficulty Filter Bar with Live Search */}
          <div className="practice-filters" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px" }}>
            <div style={{ display: "flex", gap: "14px", flexWrap: "wrap" }}>
              <div className="filter-group">
                <span className="filter-label">DISCIPLINE:</span>
                <button
                  type="button"
                  className={`filter-btn ${categoryFilter === "all" ? "active" : ""}`}
                  onClick={() => setCategoryFilter("all")}
                >
                  All ({problems.length})
                </button>
                <button
                  type="button"
                  className={`filter-btn ${categoryFilter === "calculus" ? "active" : ""}`}
                  onClick={() => setCategoryFilter("calculus")}
                >
                  Calculus ({problems.filter(p => p.category === "calculus").length})
                </button>
                <button
                  type="button"
                  className={`filter-btn ${categoryFilter === "signals" ? "active" : ""}`}
                  onClick={() => setCategoryFilter("signals")}
                >
                  Signals ({problems.filter(p => p.category === "signals").length})
                </button>
              </div>

              <div className="filter-group">
                <span className="filter-label">DIFFICULTY:</span>
                <button
                  type="button"
                  className={`filter-btn ${difficultyFilter === "all" ? "active" : ""}`}
                  onClick={() => setDifficultyFilter("all")}
                >
                  All Tiers
                </button>
                <button
                  type="button"
                  className={`filter-btn ${difficultyFilter === "fundamentals" ? "active" : ""}`}
                  onClick={() => setDifficultyFilter("fundamentals")}
                >
                  Fundamentals
                </button>
                <button
                  type="button"
                  className={`filter-btn ${difficultyFilter === "standard" ? "active" : ""}`}
                  onClick={() => setDifficultyFilter("standard")}
                >
                  Standard
                </button>
                <button
                  type="button"
                  className={`filter-btn ${difficultyFilter === "challenge" ? "active" : ""}`}
                  onClick={() => setDifficultyFilter("challenge")}
                >
                  Challenge
                </button>
              </div>
            </div>

            {/* Search Input */}
            <div style={{ position: "relative", minWidth: "240px", flex: 1, maxWidth: "340px" }}>
              <Search size={14} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-dim)" }} />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search topic or equation..."
                style={{
                  width: "100%",
                  padding: "7px 10px 7px 32px",
                  fontSize: "12px",
                  background: "rgba(20, 16, 22, 0.7)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "6px",
                  color: "#f5efe6"
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  style={{
                    position: "absolute",
                    right: "8px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "transparent",
                    border: "none",
                    color: "var(--text-dim)",
                    cursor: "pointer"
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Problem Cards List */}
          <div className="practice-cards-list">
            {loading ? (
              <div className="result-empty">Loading curated mathematical problem sets…</div>
            ) : filteredProblems.length === 0 ? (
              <div className="result-empty">No problems found matching active search or filters.</div>
            ) : (
              filteredProblems.map(prob => {
                const verification = verifications[prob.id];
                const isCorrect = verification?.is_correct;
                const hasVerified = verification != null;
                const isSolutionOpen = showSolutions[prob.id];
                const isHintOpen = showHints[prob.id];
                const selectedIdx = selectedAnswers[prob.id];
                const isCompleted = completedIds.includes(prob.id);

                return (
                  <div
                    key={prob.id}
                    className={`practice-card ${hasVerified ? (isCorrect ? "is-correct" : "is-incorrect") : ""}`}
                    style={{
                      borderColor: isCompleted ? "rgba(80, 227, 194, 0.45)" : undefined,
                      boxShadow: isCompleted ? "0 4px 20px rgba(80, 227, 194, 0.08)" : undefined
                    }}
                  >
                    {/* Header */}
                    <div className="practice-card-header">
                      <div className="practice-meta" style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span className="badge-tag">{prob.topic}</span>
                        <span className={`difficulty-badge ${prob.difficulty.toLowerCase()}`}>
                          {prob.difficulty}
                        </span>
                        {isCompleted && (
                          <span
                            style={{
                              background: "rgba(80, 227, 194, 0.2)",
                              color: "#50e3c2",
                              border: "1px solid #50e3c2",
                              borderRadius: "4px",
                              padding: "2px 8px",
                              fontSize: "11px",
                              fontWeight: "700"
                            }}
                          >
                            <Check size={12} aria-hidden="true" style={{ verticalAlign: "-1px", marginRight: "3px" }} />
                            Solved
                          </span>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <button
                          type="button"
                          onClick={() => copyProblem(prob)}
                          title="Copy problem statement as LaTeX"
                          style={{
                            background: "transparent",
                            border: "none",
                            color: copiedId === prob.id ? "#50e3c2" : "var(--text-dim)",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "11px"
                          }}
                        >
                          <Copy size={13} />
                          <span>{copiedId === prob.id ? "Copied!" : "Copy"}</span>
                        </button>
                        <span style={{ fontSize: "11px", color: "var(--text-dim)", textTransform: "uppercase" }}>
                          {prob.category === "calculus" ? "Calculus Core" : "Signal Theory"}
                        </span>
                      </div>
                    </div>

                    {/* Question */}
                    <div className="practice-question">
                      <MathFormula tex={prob.question} />
                    </div>

                    {/* Multiple Choice Options */}
                    <div className="practice-options">
                      {prob.options.map((opt, optIdx) => {
                        const isSelected = selectedIdx === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            className={`practice-option-btn ${isSelected ? "selected" : ""}`}
                            onClick={() => selectOption(prob.id, optIdx)}
                          >
                            <span className="option-circle">{String.fromCharCode(65 + optIdx)}</span>
                            <span><MathFormula tex={opt} /></span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Actions & Verification Bar */}
                    <div className="practice-actions">
                      <button
                        type="button"
                        className="primary-button"
                        style={{ padding: "8px 18px", height: "auto" }}
                        onClick={() => verifyProblem(prob.id)}
                        disabled={selectedIdx === undefined || verifyingId === prob.id}
                      >
                        <Check size={14} />
                        <span>{verifyingId === prob.id ? "Verifying…" : "Verify Answer"}</span>
                      </button>

                      <button
                        type="button"
                        className="filter-btn"
                        onClick={() => toggleHint(prob.id)}
                      >
                        <Lightbulb size={13} />
                        <span>{isHintOpen ? "Hide Hint" : "Need a Hint?"}</span>
                      </button>

                      {hasVerified && (
                        <button
                          type="button"
                          className="filter-btn"
                          onClick={() => toggleSolution(prob.id)}
                          style={{ marginLeft: "auto", borderColor: "rgba(194, 59, 96, 0.4)" }}
                        >
                          <BookOpen size={13} />
                          <span>{isSolutionOpen ? "Collapse Steps" : "View Step-by-Step Proof"}</span>
                          {isSolutionOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                      )}
                    </div>

                    {/* Hint Drawer */}
                    {isHintOpen && (
                      <div className="hint-box">
                        <strong>Pedagogical Hint:</strong> <MathFormula tex={prob.hint} />
                      </div>
                    )}

                    {/* Verification Result Banner */}
                    {hasVerified && (
                      <div
                        style={{
                          marginTop: "14px",
                          padding: "10px 14px",
                          borderRadius: "var(--radius-sm)",
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          background: isCorrect ? "rgba(80, 227, 194, 0.15)" : "rgba(194, 59, 96, 0.15)",
                          border: `1px solid ${isCorrect ? "rgba(80, 227, 194, 0.4)" : "rgba(194, 59, 96, 0.4)"}`,
                          color: isCorrect ? "#50e3c2" : "#ff7b94",
                          fontSize: "13px"
                        }}
                      >
                        {isCorrect ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                        <span>
                          {isCorrect
                            ? "Correct! Excellent mathematical deduction. Problem marked as solved."
                            : "Not quite — review the pedagogical hint or expand the full derivation steps below."}
                        </span>
                      </div>
                    )}

                    {/* Step-by-Step Solution Breakdown */}
                    {isSolutionOpen && (verification?.steps || prob.solution_steps) && (
                      <div className="solution-steps">
                        <span style={{ fontSize: "11px", color: "var(--text-dim)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                          VERIFIED STEP-BY-STEP DERIVATION:
                        </span>
                        {(verification?.steps || prob.solution_steps).map((st, sIdx) => (
                          <div key={sIdx} className="step-item">
                            <div className="step-item-title">Step {sIdx + 1}: {st.title}</div>
                            <div className="step-item-content">
                              <MathFormula tex={st.content} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}

