"""Deterministic keyword-matching + SymPy guided math assistant (not an LLM)."""

import logging
import re
import numpy as np
import sympy as sp
from math_parser import parse_math_expression, x

logger = logging.getLogger("ai_math_lab.assistant")


def analyze_math_query(req):
    try:
        msg = req.message.strip()
        persona = req.persona.lower()
        level = req.level.lower()

        extracted_formula = None
        for q in ["'", '"', '`']:
            if q in msg:
                parts = msg.split(q)
                if len(parts) >= 3:
                    extracted_formula = parts[1].strip()
                    break

        if not extracted_formula:
            match_math = re.search(r"(?:of|for|function|f\(x\)\s*=|y\(t\)\s*=)\s*([a-zA-Z0-9\^_\+\-\*/\(\)\s\.\,]+)", msg, re.IGNORECASE)
            if match_math:
                extracted_formula = match_math.group(1).strip()
            elif req.active_formula:
                extracted_formula = req.active_formula

        if extracted_formula:
            extracted_formula = re.sub(r"[,\.\?!;]+$", "", extracted_formula).strip()

        sym_expr = None
        sym_derivative = None
        sym_integral = None
        sym_limit_0 = None

        if extracted_formula:
            try:
                sym_expr = parse_math_expression(extracted_formula)
                sym_derivative = sp.diff(sym_expr, x)
                try:
                    sym_integral = sp.integrate(sym_expr, x)
                except Exception:
                    sym_integral = None
                try:
                    sym_limit_0 = sp.limit(sym_expr, x, 0)
                except Exception:
                    sym_limit_0 = None
            except Exception:
                pass

        lower_msg = msg.lower()
        is_derivative = any(k in lower_msg for k in ["derivative", "differentiate", "slope", "tangent", "rate of change", "f'(x)"])
        is_integral = any(k in lower_msg for k in ["integral", "integrate", "antiderivative", "area under", "riemann"])
        is_limit = any(k in lower_msg for k in ["limit", "continuity", "asymptote", "l'hopital", "lhopital"])
        is_mvt = any(k in lower_msg for k in ["mean value theorem", "mvt", "secant", "rolle"])
        is_convolution = any(k in lower_msg for k in ["convolution", "convolve", "impulse response", "flip and slide"])
        is_lti = any(k in lower_msg for k in ["lti", "linear", "time-invariant", "causality", "bibo", "stability"])
        is_fourier = any(k in lower_msg for k in ["fourier", "harmonic", "square wave", "sawtooth", "gibbs", "frequency"])

        steps = []
        actions = []
        suggested_prompts = []

        if persona == "gauss":
            persona_name = "Carl Friedrich Gauss"
            tone_greeting = "By rigorous mathematical deduction, let us formalize the analytical structure."
        elif persona == "fourier":
            persona_name = "Joseph Fourier"
            tone_greeting = "Let us decompose this problem across its fundamental harmonic spectrum."
        elif persona == "concise":
            persona_name = "Quick Solver Copilot"
            tone_greeting = "Here is the exact analytical solution and core formulas:"
        else:
            persona_name = "Ada Lovelace"
            tone_greeting = "Let's explore the geometric intuition and analytical beauty behind this question!"

        if is_derivative and sym_expr is not None:
            f_latex = sp.latex(sym_expr)
            d_latex = sp.latex(sym_derivative)
            steps.append({
                "title": "Define Primitive Function",
                "latex": "f(x) = " + f_latex,
                "notes": "Original analytical function in domain of interest."
            })
            steps.append({
                "title": "Evaluate First Derivative",
                "latex": r"f'(x) = \frac{d}{dx}\left[" + f_latex + r"\right] = " + d_latex,
                "notes": "Instantaneous rate of change and tangent line slope gradient."
            })
            if persona == "gauss":
                reply = (
                    f"**{persona_name}:** {tone_greeting}\n\n"
                    f"For the function $f(x) = {f_latex}$, the first derivative is computed via exact calculus rules as:\n\n"
                    f"$$f'(x) = {d_latex}$$\n\n"
                    r"Geometrically, this represents the derivative map $f': \mathbb{R} \to \mathbb{R}$, defining the slope of the affine tangent space at every coordinate $x$ where $f$ is differentiable."
                )
            elif persona == "fourier":
                reply = (
                    f"**{persona_name}:** {tone_greeting}\n\n"
                    f"Differentiating in time corresponds to frequency scaling $j\\omega$. For your input signal $x(t) = {f_latex}$, the instantaneous differential is:\n\n"
                    f"$$x'(t) = {d_latex}$$\n\n"
                    "Notice how high-frequency oscillations receive amplified weighting under differentiation."
                )
            elif persona == "concise":
                reply = f"**Derivative:**\n- Function: $f(x) = {f_latex}$\n- Derivative: $f'(x) = {d_latex}$"
            else:
                reply = (
                    f"**{persona_name}:** {tone_greeting}\n\n"
                    f"When we look at $f(x) = {f_latex}$, taking the derivative tells us how steep the curve is at each point. Applying differentiation rules yields:\n\n"
                    f"$$f'(x) = {d_latex}$$\n\n"
                    r"Where $f'(x) = 0$, the curve momentarily flattens—these are our stationary critical points!"
                )

            actions.append({"label": "Open in 3D MVT Explorer", "domain": "calculus", "page": "mvt", "formula": str(sym_expr)})
            actions.append({"label": "Compute Higher-Order Derivatives", "domain": "calculus", "page": "calculus", "formula": str(sym_expr)})
            suggested_prompts = [
                f"Find the stationary points where f'(x) = 0 for {extracted_formula}",
                f"What is the second derivative f''(x) for {extracted_formula}?",
                f"Compute the indefinite integral of {extracted_formula}"
            ]

        elif is_integral and sym_expr is not None:
            f_latex = sp.latex(sym_expr)
            i_latex = sp.latex(sym_integral) if sym_integral is not None else r"\text{Non-elementary}"
            steps.append({
                "title": "Set Up Indefinite Integral",
                "latex": r"\int \left( " + f_latex + r" \right) dx",
                "notes": "Anti-differentiation to determine the continuous primitive family."
            })
            steps.append({
                "title": "Exact Closed-Form Antiderivative",
                "latex": "= " + i_latex + " + C",
                "notes": "Where C represents the arbitrary integration constant."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                f"The closed-form antiderivative of $f(x) = {f_latex}$ evaluated by the analytical engine is:\n\n"
                f"$$\\int {f_latex}\\,dx = {i_latex} + C$$\n\n"
                "By the Fundamental Theorem of Calculus, any definite integral over $[a, b]$ is simply $F(b) - F(a)$."
            )
            actions.append({"label": "Simulate Riemann Sum Partitions", "domain": "calculus", "page": "riemann", "formula": str(sym_expr)})
            actions.append({"label": "Evaluate Definite Bounds in Engine", "domain": "calculus", "page": "calculus", "formula": str(sym_expr)})
            suggested_prompts = [
                f"Approximate the definite integral of {extracted_formula} with Riemann sums",
                f"Does the integral of {extracted_formula} converge over [0, oo)?",
                f"Show the Taylor polynomial series for {extracted_formula}"
            ]

        elif is_mvt:
            mvt_formula = str(sym_expr) if sym_expr else "x^3 - x"
            steps.append({
                "title": "Mean Value Theorem Statement",
                "latex": r"f'(c) = \frac{f(b) - f(a)}{b - a}, \quad c \in (a, b)",
                "notes": "Requires f to be continuous on [a, b] and differentiable on (a, b)."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"The **Mean Value Theorem (MVT)** guarantees that for any function continuous on $[a, b]$ and differentiable on $(a, b)$, there exists at least one interior coordinate $c \in (a, b)$ where the instantaneous slope equals the average secant slope:"
                "\n\n"
                r"$$f'(c) = \frac{f(b) - f(a)}{b - a}$$"
                "\n\n"
                "In our **3D MVT Explorer**, you can observe the tangent plane rolling along the 3D surface, perfectly parallel to the secant vector!"
            )
            actions.append({"label": "Launch 3D MVT Visualizer", "domain": "calculus", "page": "mvt", "formula": mvt_formula})
            suggested_prompts = [
                "How does Rolle's Theorem lead directly to MVT?",
                "Can MVT fail if the function has a sharp corner like |x|?",
                "How does the numerical Brent solver guarantee the exact root c?"
            ]

        elif is_lti:
            steps.append({
                "title": "Linearity Criterion",
                "latex": r"\mathcal{T}\{a x_1(t) + b x_2(t)\} = a \mathcal{T}\{x_1(t)\} + b \mathcal{T}\{x_2(t)\}",
                "notes": "Satisfies both superposition and homogeneity."
            })
            steps.append({
                "title": "Time-Invariance Criterion",
                "latex": r"x(t - t_0) \implies y(t - t_0)",
                "notes": "System behavior is invariant under time translations."
            })
            steps.append({
                "title": "BIBO Stability",
                "latex": r"\int_{-\infty}^{\infty} |h(t)|\,dt < \infty",
                "notes": "Bounded input guarantees bounded output if impulse response is absolutely integrable."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"A system $\mathcal{T}$ is **Linear and Time-Invariant (LTI)** if and only if it satisfies both Superposition and Time-Shift Invariance. Any LTI system is completely characterized by its **impulse response** $h(t)$, where the output is given exclusively by the convolution:"
                "\n\n"
                r"$$y(t) = (x * h)(t) = \int_{-\infty}^{\infty} x(\tau) h(t - \tau)\,d\tau$$"
                "\n\n"
                "You can verify complete formal proofs for systems in the **LTI System Analyzer**!"
            )
            actions.append({"label": "Open LTI System Analyzer", "domain": "signals", "sub": "lti"})
            actions.append({"label": "Explore 4-Track Convolution", "domain": "signals", "sub": "convolution"})
            suggested_prompts = [
                "Prove why y(t) = t * x(t) is linear but NOT time-invariant",
                "Explain why causal systems have h(t) = 0 for t < 0",
                "How to calculate step response s(t) from impulse response h(t)"
            ]

        elif is_fourier:
            steps.append({
                "title": "Fourier Series Synthesis",
                "latex": r"x(t) = a_0 + \sum_{n=1}^N \left[ a_n \cos(n\omega_0 t) + b_n \sin(n\omega_0 t) \right]",
                "notes": "Decomposition of periodic waveforms into orthogonal harmonic bases."
            })
            steps.append({
                "title": "Gibbs Phenomenon",
                "latex": r"\text{Overshoot} \approx 8.95\% \quad \text{at jump discontinuities}",
                "notes": "Truncated harmonic synthesis produces localized overshoot near jump boundaries."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"Fourier analysis proves that any well-behaved periodic signal can be synthesized through an infinite sum of orthogonal sines and cosines:"
                "\n\n"
                r"$$x(t) = a_0 + \sum_{n=1}^\infty [a_n \cos(n\omega_0 t) + b_n \sin(n\omega_0 t)]$$"
                "\n\n"
                r"At jump boundaries (such as square waves), Gibbs phenomenon produces an asymptotic $\sim 8.95\%$ overshoot regardless of harmonic count $N$."
            )
            actions.append({"label": "Launch Fourier Analysis Lab", "domain": "signals", "sub": "fourier"})
            suggested_prompts = [
                "Show Fourier coefficients an and bn for a 50% square wave",
                "Why do even-symmetric functions have bn = 0?",
                "Synthesize a triangle wave with 7 harmonics"
            ]

        elif any(k in lower_msg for k in ["gradient", "saddle", "tangent plane", "multivariable", "divergence", "curl", "stokes", "green", "hessian", "partial derivative"]):
            steps.append({
                "title": "Gradient Vector Ascent",
                "latex": r"\nabla f(x, y) = \left\langle \frac{\partial f}{\partial x}, \frac{\partial f}{\partial y} \right\rangle",
                "notes": "Direction of maximum directional derivative magnitude."
            })
            steps.append({
                "title": "Tangent Plane Linearization",
                "latex": r"z - z_0 = f_x(x_0, y_0)(x - x_0) + f_y(x_0, y_0)(y - y_0)",
                "notes": "First-order Taylor approximation in R^3."
            })
            steps.append({
                "title": "Hessian Second Derivative Test",
                "latex": r"D = f_{xx} f_{yy} - (f_{xy})^2",
                "notes": "Discriminant identifies local extrema vs hyperbolic saddle points."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"In **Multivariable & 3D Vector Calculus**, scalar fields $z = f(x, y)$ are characterized locally by their partial gradients $\nabla f = \langle f_x, f_y \rangle$. The gradient vector is always orthogonal to level contour curves $f(x, y) = c$."
                "\n\n"
                r"Critical points occur where $\nabla f = \mathbf{0}$. The Hessian determinant $D = f_{xx}f_{yy} - (f_{xy})^2$ classifies them into local minima ($D > 0, f_{xx} > 0$), local maxima ($D > 0, f_{xx} < 0$), or hyperbolic saddle points ($D < 0$)!"
            )
            actions.append({"label": "Launch 3D Vector Calculus Lab", "domain": "calculus", "page": "multivariable"})
            actions.append({"label": "Critical Points & Extrema", "domain": "calculus", "page": "critical"})
            suggested_prompts = [
                "Find critical points and saddle point of z = x^2 - y^2",
                "How do Lagrange multipliers solve constrained optimization?",
                "Explain the physical meaning of Curl and Divergence"
            ]

        elif any(k in lower_msg for k in ["laplace", "z-transform", "transfer function", "poles", "zeros", "roc"]):
            steps.append({
                "title": "Bilateral Laplace Transform",
                "latex": r"X(s) = \int_{-\infty}^{\infty} x(t) e^{-st}\,dt, \quad s = \sigma + j\omega",
                "notes": "Continuous frequency s-plane mapping."
            })
            steps.append({
                "title": "Transfer Function Formulation",
                "latex": r"H(s) = \frac{Y(s)}{X(s)} = \frac{b_m s^m + \dots + b_0}{a_n s^n + \dots + a_0}",
                "notes": "Roots of denominator are system natural frequency poles."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"The **Laplace Transform** generalizes Fourier analysis by incorporating real exponential damping $\sigma$, creating the complex frequency variable $s = \sigma + j\omega$."
                "\n\n"
                r"A continuous-time LTI system is **BIBO stable** if and only if all poles of its transfer function $H(s)$ reside strictly in the open left half of the complex $s$-plane ($\text{Re}(p_k) < 0$)."
            )
            actions.append({"label": "Open LTI System Analyzer", "domain": "signals", "sub": "lti"})
            actions.append({"label": "Explore Signal Waveforms", "domain": "signals", "sub": "explorer"})
            suggested_prompts = [
                "Find the Laplace transform of e^(-2t) * u(t)",
                "Why must causal stable systems have poles in left-half plane?",
                "How does the bilateral Laplace ROC determine causality?"
            ]

        elif any(k in lower_msg for k in ["differential equation", "ode", "harmonic oscillator", "dy/dx"]):
            steps.append({
                "title": "Second-Order Damped Oscillator ODE",
                "latex": r"\frac{d^2 y}{dt^2} + 2\zeta\omega_n \frac{dy}{dt} + \omega_n^2 y = 0",
                "notes": "Fundamental governing equation across physics and circuit networks."
            })
            steps.append({
                "title": "Characteristic Roots",
                "latex": r"r_{1,2} = -\zeta\omega_n \pm \omega_n\sqrt{\zeta^2 - 1}",
                "notes": "Damping ratio zeta determines overdamped, critically damped, or underdamped oscillation."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"In dynamical system theory, differential equations model physical states evolving in time. For the canonical harmonic oscillator:"
                "\n\n"
                r"- $\zeta < 1$: Underdamped ringing oscillation $y(t) = A e^{-\zeta\omega_n t} \cos(\omega_d t - \phi)$"
                "\n"
                r"- $\zeta = 1$: Critically damped (fastest non-oscillatory return to equilibrium)"
                "\n"
                r"- $\zeta > 1$: Overdamped exponential decay."
            )
            actions.append({"label": "Open LTI System Analyzer", "domain": "signals", "sub": "lti"})
            actions.append({"label": "Launch Symbolic Calculus Engine", "domain": "calculus", "page": "calculus"})
            suggested_prompts = [
                "Solve dy/dx + 2y = e^(-x) using integrating factor",
                "Explain the physical difference between damping ratios",
                "How does step response relate to impulse response?"
            ]

        elif any(k in lower_msg for k in ["euler", "complex number", "e^(i", "e^(j", "polar form"]):
            steps.append({
                "title": "Euler's Formula",
                "latex": r"e^{i\theta} = \cos\theta + i\sin\theta",
                "notes": "Connecting complex exponential growth to trigonometric rotation."
            })
            steps.append({
                "title": "Euler's Identity",
                "latex": r"e^{i\pi} + 1 = 0",
                "notes": "Uniting the 5 fundamental constants: 0, 1, e, i, pi."
            })
            reply = (
                f"**{persona_name}:** {tone_greeting}\n\n"
                r"**Euler's Formula** $e^{i\theta} = \cos\theta + i\sin\theta$ is the profound foundation of Fourier analysis, quantum mechanics, and electrical engineering. At $\theta = \pi$:"
                "\n\n"
                r"$$e^{i\pi} + 1 = 0$$"
                "\n\n"
                r"In signal processing, this allows representing sinusoidal voltages and waves as rotating complex phasors $e^{j\omega t}$, turning calculus differential equations into algebraic polynomials!"
            )
            actions.append({"label": "Launch Fourier Analysis Lab", "domain": "signals", "sub": "fourier"})
            actions.append({"label": "Signal Explorer Waveforms", "domain": "signals", "sub": "explorer"})
            suggested_prompts = [
                "Prove Euler's formula using Taylor series expansions",
                "What is the physical meaning of negative frequency -omega?",
                "How do rotating phasors describe AC circuits?"
            ]

        else:
            if sym_expr is not None:
                f_latex = sp.latex(sym_expr)
                d_latex = sp.latex(sym_derivative)
                i_latex = sp.latex(sym_integral) if sym_integral is not None else r"\text{Non-elementary}"
                steps.append({
                    "title": "Function Definition",
                    "latex": "f(x) = " + f_latex,
                    "notes": "Target analytical mathematical expression."
                })
                steps.append({
                    "title": "First Derivative",
                    "latex": "f'(x) = " + d_latex,
                    "notes": "Exact instantaneous rate of change."
                })
                reply = (
                    f"**{persona_name}:** {tone_greeting}\n\n"
                    f"I analyzed the mathematical function $f(x) = {f_latex}$:\n\n"
                    f"- **First Derivative:** $f'(x) = {d_latex}$\n"
                    f"- **Indefinite Primitive:** $\\int f(x)\\,dx = {i_latex} + C$\n"
                )
                if sym_limit_0 is not None:
                    reply += f"- **Limit at Origin ($x \\to 0$):** $\\lim_{{x \\to 0}} f(x) = {sp.latex(sym_limit_0)}\n"
                actions.append({"label": "Open in Symbolic Engine", "domain": "calculus", "page": "calculus", "formula": str(sym_expr)})
                actions.append({"label": "Inspect 3D MVT Dynamics", "domain": "calculus", "page": "mvt", "formula": str(sym_expr)})
            else:
                reply = (
                    f"**{persona_name}:** {tone_greeting}\n\n"
                    f"Regarding your inquiry **\"{msg}\"**:\n\n"
                    "In computational mathematics and physical modeling, resolving such problems connects three core pillars:\n\n"
                    "1. **Differential Analysis:** Local rate of change $f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}$ defines trajectory curves and optimization gradients $\\nabla f$.\n\n"
                    "2. **Integral Accumulation:** Total energy, flux, and probability mass evaluate via $\\int_a^b f(x)\\,dx$, guaranteed by the Fundamental Theorem of Calculus.\n\n"
                    "3. **Harmonic Synthesis:** Transforming time signals into frequency spectra via $X(\\omega) = \\int x(t)e^{-j\\omega t}dt$ reveals resonance and stability.\n\n"
                    "You can explore closed-form derivations, 3D plots, and numerical simulations directly across our interactive laboratories below!"
                )
                steps.append({
                    "title": "Mathematical Modeling",
                    "latex": r"y = f(x) \quad \text{or} \quad x(t) \in L^2(\mathbb{R})",
                    "notes": "Formalize the problem structure in continuous functional space."
                })
                steps.append({
                    "title": "Calculus & Spectral Projections",
                    "latex": r"f'(x) = \lim_{h \to 0}\frac{f(x+h)-f(x)}{h}, \quad X(\omega) = \int x(t)e^{-j\omega t}dt",
                    "notes": "Evaluate analytical derivatives and Fourier spectrum."
                })
                actions.append({"label": "Symbolic Calculus Engine", "domain": "calculus", "page": "calculus"})
                actions.append({"label": "3D Vector Calculus Lab", "domain": "calculus", "page": "multivariable"})
                actions.append({"label": "Signals & Waveform Explorer", "domain": "signals", "sub": "explorer"})
                suggested_prompts = [
                    "Explain the Fundamental Theorem of Calculus with examples",
                    "How does gradient descent use partial derivatives?",
                    "Why does Fourier transform decompose signals into sines and cosines?"
                ]

        return {
            "success": True,
            "reply": reply,
            "persona": persona,
            "persona_name": persona_name,
            "level": level,
            "detected_formula": str(sym_expr) if sym_expr is not None else None,
            "steps": steps,
            "actions": actions,
            "suggested_prompts": suggested_prompts
        }
    except Exception as e:
        logger.exception("AI Analyzer error")
        return {"error": "AI Analyzer error: Unable to analyze query."}
