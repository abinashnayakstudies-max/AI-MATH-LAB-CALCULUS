import React, { useEffect, useRef, useState } from "react";
import { Sparkles, Maximize2, ArrowRight, X, Bot, Send, User, Lightbulb, GraduationCap, Zap, Rocket } from "lucide-react";
import { clientSolveCopilotQuery } from "../clientMathEngine.js";
import { API, MathFormula, RichMathText } from "./MathText.jsx";

export function AICopilotView({ onNavigate, initialFormula }) {
  const [persona, setPersona] = useState("ada");
  const [level, setLevel] = useState("undergraduate");
  const [inputMsg, setInputMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const personas = [
    {
      id: "ada",
      name: "Ada Lovelace",
      role: "Intuitive & Visual Tutor",
      desc: "Metaphors, visual curves, step-by-step encouragement.",
      icon: Lightbulb
    },
    {
      id: "gauss",
      name: "Carl Friedrich Gauss",
      role: "Formal Analytical Rigor",
      desc: "Delta-epsilon proofs, formal theorems, strict deduction.",
      icon: GraduationCap
    },
    {
      id: "fourier",
      name: "Joseph Fourier",
      role: "Signals & Transforms Physicist",
      desc: "Frequency response, harmonic synthesis, LTI theorems.",
      icon: Zap
    },
    {
      id: "concise",
      name: "Quick Solver",
      role: "Direct Closed-Form Engine",
      desc: "Instant formulas, bulleted derivation steps, zero fluff.",
      icon: Rocket
    }
  ];

  const levels = [
    { id: "foundational", label: "Foundational (AP / High School)" },
    { id: "undergraduate", label: "Undergraduate (STEM)" },
    { id: "advanced", label: "Advanced (Graduate / Pure Math)" }
  ];

  const starterPrompts = [
    "Differentiate sin(x)/x with quotient rule",
    "Explain why the Mean Value Theorem guarantees a parallel tangent",
    "Prove whether y(t) = t * x(t) is an LTI system",
    "Why does Gibbs phenomenon occur in Fourier square waves?",
    "Find critical points and inflection of x^3 - 3*x"
  ];

  const [messages, setMessages] = useState([
    {
      id: 1,
      sender: "ai",
      text: "Greetings! I am your personalized **Guided Math Assistant**, connected to the exact SymPy computational engine and 10 interactive mathematics laboratories.\n\nSelect a persona above, or ask me any question about derivatives, integrals, limits, critical points, LTI stability, or Fourier harmonics!",
      actions: [
        { label: "Launch 3D MVT Lab", domain: "calculus", page: "mvt" },
        { label: "Fourier Analysis Lab", domain: "signals", sub: "fourier" },
        { label: "Curated Problem Solver", domain: "practice" }
      ],
      suggested_prompts: starterPrompts.slice(0, 3)
    }
  ]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSend = async (queryText = inputMsg) => {
    const text = (queryText || inputMsg).trim();
    if (!text || loading) return;

    const userMsg = { id: Date.now(), sender: "user", text };
    setMessages(prev => [...prev, userMsg]);
    setInputMsg("");
    setLoading(true);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(`${API}/ai/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          persona,
          level,
          active_formula: initialFormula || null
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && data.reply && !data.error) {
          const aiMsg = {
            id: Date.now() + 1,
            sender: "ai",
            text: data.reply,
            steps: data.steps || [],
            actions: data.actions || [],
            suggested_prompts: data.suggested_prompts || []
          };
          setMessages(prev => [...prev, aiMsg]);
          setLoading(false);
          return;
        }
      }
    } catch {
      // Fallback seamlessly to universal client mathematical reasoning engine
    }

    // Universal AI Mathematical Reasoning Engine
    const solved = clientSolveCopilotQuery(text, persona, level);
    const aiMsg = {
      id: Date.now() + 1,
      sender: "ai",
      text: solved.reply,
      steps: solved.steps || [],
      actions: solved.actions || [],
      suggested_prompts: solved.suggested_prompts || []
    };
    setMessages(prev => [...prev, aiMsg]);
    setLoading(false);
  };

  return (
    <div className="copilot-container">
      {/* Header & Personalization Bar */}
      <div className="copilot-header panel">
        <div className="copilot-title-row">
          <div className="copilot-title">
            <div className="copilot-avatar">
              <Bot size={22} />
            </div>
            <div>
              <h1>Guided Math Assistant &amp; Analytical Advisor</h1>
              <p>Rule-based guided math assistant grounded in exact SymPy and client AST symbolic computation.</p>
            </div>
          </div>

          <div className="copilot-level-select">
            <label htmlFor="copilot-level" className="level-label">Level:</label>
            <select
              id="copilot-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="level-dropdown"
            >
              {levels.map(l => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Persona Selector Tabs */}
        <div className="copilot-persona-grid">
          {personas.map(p => (
            <button
              key={p.id}
              type="button"
              className={`persona-card ${persona === p.id ? "active" : ""}`}
              onClick={() => setPersona(p.id)}
            >
              <span className="persona-icon" aria-hidden="true">{React.createElement(p.icon, { size: 18 })}</span>
              <div className="persona-info">
                <strong>{p.name}</strong>
                <span className="persona-role">{p.role}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Chat Messages Log */}
      <div className="copilot-chat-log panel">
        {messages.map((m) => (
          <div key={m.id} className={`chat-bubble-row ${m.sender}`}>
            <div className="chat-avatar">
              {m.sender === "ai" ? <Bot size={16} /> : <User size={16} />}
            </div>

            <div className="chat-bubble-content">
              <div className="chat-text">
                <RichMathText content={m.text} />
              </div>

              {/* Step Breakdown Cards */}
              {m.steps && m.steps.length > 0 && (
                <div className="chat-steps-container">
                  {m.steps.map((st, sIdx) => (
                    <div key={sIdx} className="chat-step-card">
                      <div className="step-title">{st.title}</div>
                      <div className="step-formula">
                        <MathFormula tex={st.latex} block={true} />
                      </div>
                      {st.notes && <div className="step-notes">{st.notes}</div>}
                    </div>
                  ))}
                </div>
              )}

              {/* Action Bridge Links */}
              {m.actions && m.actions.length > 0 && (
                <div className="chat-actions-row">
                  {m.actions.map((act, aIdx) => (
                    <button
                      key={aIdx}
                      type="button"
                      className="chat-action-btn"
                      onClick={() => onNavigate(act.domain, act.page || act.sub, act.formula)}
                    >
                      <Sparkles size={13} />
                      <span>{act.label}</span>
                      <ArrowRight size={12} />
                    </button>
                  ))}
                </div>
              )}

              {/* Follow-up Prompts */}
              {m.suggested_prompts && m.suggested_prompts.length > 0 && (
                <div className="chat-suggestions">
                  <span className="suggestions-label">Explore next:</span>
                  <div className="suggestions-list">
                    {m.suggested_prompts.map((prm, pIdx) => (
                      <button
                        key={pIdx}
                        type="button"
                        className="suggestion-chip"
                        onClick={() => handleSend(prm)}
                      >
                        {prm}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="chat-bubble-row ai loading">
            <div className="chat-avatar"><Bot size={16} /></div>
            <div className="chat-loading-dots">
              <span /><span /><span />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <div className="copilot-input-bar panel">
        <input
          className="copilot-text-input"
          aria-label="Ask a math question or enter a formula"
          value={inputMsg}
          onChange={(e) => setInputMsg(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleSend(); }}
          placeholder="Ask a question, request a proof, or type a formula (e.g. sin(x)/x)..."
          disabled={loading}
        />
        <button
          type="button"
          className="copilot-send-btn"
          onClick={() => handleSend()}
          disabled={loading || !inputMsg.trim()}
        >
          <Send size={15} />
          <span>Send</span>
        </button>
      </div>
    </div>
  );
}

export function FloatingAICopilot({ onNavigate }) {
  const [isOpen, setIsOpen] = useState(false);
  const [quickInput, setQuickInput] = useState("");
  const [quickMessages, setQuickMessages] = useState([
    { sender: "ai", text: "Hi! Need a quick formula check, derivative, or proof? Ask below or open full workspace!" }
  ]);
  const [loading, setLoading] = useState(false);

  const handleQuickSend = async () => {
    const text = quickInput.trim();
    if (!text || loading) return;
    setQuickMessages(prev => [...prev, { sender: "user", text }]);
    setQuickInput("");
    setLoading(true);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${API}/ai/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, persona: "ada", level: "undergraduate" }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data && !data.error) {
          setQuickMessages(prev => [...prev, {
            sender: "ai",
            text: data.reply || "Computation completed.",
            actions: data.actions || []
          }]);
          return;
        }
      }
      throw new Error("Fallback to client AST assistant");
    } catch {
      const solved = clientSolveCopilotQuery(text, "ada", "undergraduate");
      setQuickMessages(prev => [...prev, {
        sender: "ai",
        text: solved.reply,
        actions: solved.actions || []
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="floating-copilot-container">
      {isOpen && (
        <div className="floating-copilot-card panel">
          <div className="floating-card-header">
            <div className="card-brand">
              <Bot size={16} />
              <strong>Guided Math Assistant</strong>
            </div>
            <div className="card-actions">
              <button
                type="button"
                className="card-action-icon"
                onClick={() => { setIsOpen(false); onNavigate("copilot"); }}
                title="Open Full Workspace"
              >
                <Maximize2 size={14} />
              </button>
              <button
                type="button"
                className="card-action-icon"
                onClick={() => setIsOpen(false)}
                title="Close"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="floating-card-body">
            {quickMessages.map((m, i) => (
              <div key={i} className={`floating-msg ${m.sender}`}>
                <RichMathText content={m.text} />
                {m.actions && (
                  <div className="floating-actions">
                    {m.actions.map((act, aIdx) => (
                      <button
                        key={aIdx}
                        type="button"
                        className="floating-act-btn"
                        onClick={() => { setIsOpen(false); onNavigate(act.domain, act.page || act.sub, act.formula); }}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && <div className="floating-msg ai">Analyzing...</div>}
          </div>

          <div className="floating-card-footer">
            <input
              aria-label="Quick math question"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleQuickSend(); }}
              placeholder="Ask formula question..."
              className="floating-input"
            />
            <button
              type="button"
              onClick={handleQuickSend}
              className="floating-send-btn"
              disabled={loading || !quickInput.trim()}
            >
              <Send size={13} />
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className={`floating-copilot-btn ${isOpen ? "open" : ""}`}
        onClick={() => setIsOpen(!isOpen)}
        title="Open AI Math Assistant"
      >
        <Bot size={20} />
        <span className="floating-btn-text">Math Assistant</span>
        <span className="floating-dot" />
      </button>
    </div>
  );
}


