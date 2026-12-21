"""Static catalogs for practice problems and LTI system proof cards."""

PRACTICE_PROBLEMS = [
    {
        "id": "calc_deriv_1",
        "category": "calculus",
        "topic": "Derivatives & Chain Rule",
        "difficulty": "Fundamentals",
        "question": "Find the first derivative $\\frac{d}{dx} \\left[ (3x^2 - 4)^5 \\right]$.",
        "options": [
            "30x(3x^2 - 4)^4",
            "5(3x^2 - 4)^4",
            "15x(3x^2 - 4)^4",
            "30x^2(3x^2 - 4)^4"
        ],
        "correct_index": 0,
        "hint": "Use the Chain Rule: if $y = u^5$ and $u = 3x^2 - 4$, then $\\frac{dy}{dx} = 5u^4 \\cdot \\frac{du}{dx}$.",
        "steps": [
            {"title": "Identify Inner & Outer Functions", "content": "Let outer function $g(u) = u^5$ and inner function $u(x) = 3x^2 - 4$."},
            {"title": "Differentiate Outer Function", "content": "$\\frac{d}{du}[u^5] = 5u^4 = 5(3x^2 - 4)^4$."},
            {"title": "Differentiate Inner Function", "content": "$\\frac{d}{dx}[3x^2 - 4] = 6x$."},
            {"title": "Multiply via Chain Rule", "content": "$\\frac{dy}{dx} = 5(3x^2 - 4)^4 \\cdot (6x) = 30x(3x^2 - 4)^4$."}
        ]
    },
    {
        "id": "calc_mvt_1",
        "category": "calculus",
        "topic": "Mean Value Theorem",
        "difficulty": "Standard",
        "question": "For $f(x) = x^3 - x$ on $[0, 2]$, find the value of $c \\in (0, 2)$ guaranteed by the Mean Value Theorem.",
        "options": [
            "\\frac{2}{\\sqrt{3}}",
            "\\frac{1}{\\sqrt{3}}",
            "\\sqrt{2}",
            "1.0"
        ],
        "correct_index": 0,
        "hint": "Calculate the secant slope $m = \\frac{f(2) - f(0)}{2 - 0}$, then solve $f'(c) = m$.",
        "steps": [
            {"title": "Compute Secant Slope", "content": "$f(0) = 0$, $f(2) = 2^3 - 2 = 6$. Secant slope $m = \\frac{6 - 0}{2 - 0} = 3$."},
            {"title": "Find Derivative f'(x)", "content": "$f'(x) = 3x^2 - 1$."},
            {"title": "Equate f'(c) = m", "content": "$3c^2 - 1 = 3 \\implies 3c^2 = 4 \\implies c^2 = \\frac{4}{3}$."},
            {"title": "Select Root in (0, 2)", "content": "$c = \\frac{2}{\\sqrt{3}} = \\frac{2\\sqrt{3}}{3} \\approx 1.155 \\in (0, 2)$."}
        ]
    },
    {
        "id": "calc_integral_1",
        "category": "calculus",
        "topic": "Definite Integration",
        "difficulty": "Standard",
        "question": "Evaluate the definite integral $\\int_0^1 x e^{x^2} dx$.",
        "options": [
            "\\frac{e - 1}{2}",
            "e - 1",
            "\\frac{e}{2}",
            "\\frac{e + 1}{2}"
        ],
        "correct_index": 0,
        "hint": "Use u-substitution with $u = x^2$, so $du = 2x\\,dx$.",
        "steps": [
            {"title": "Substitution", "content": "Let $u = x^2 \\implies du = 2x\\,dx \\implies x\\,dx = \\frac{du}{2}$."},
            {"title": "Change Limits", "content": "When $x = 0 \\implies u = 0$. When $x = 1 \\implies u = 1$."},
            {"title": "Integrate in u", "content": "$\\int_0^1 \\frac{1}{2} e^u du = \\left[ \\frac{1}{2} e^u \\right]_0^1 = \\frac{e^1 - e^0}{2} = \\frac{e - 1}{2}$."}
        ]
    },
    {
        "id": "sig_trans_1",
        "category": "signals",
        "topic": "Signal Transformations",
        "difficulty": "Fundamentals",
        "question": "Given signal $x(t)$, which operation correctly represents $y(t) = x(2t + 4)$ using the standard order of operations?",
        "options": [
            "Shift left by 4, then compress in time by a factor of 2",
            "Shift right by 4, then expand in time by a factor of 2",
            "Compress by 2, then shift left by 4",
            "Shift right by 2, then compress by 2"
        ],
        "correct_index": 0,
        "hint": "Express as $x(2(t + 2))$ or follow: 1) shift first $t \\to t + 4$, then scale $t \\to 2t$.",
        "steps": [
            {"title": "Approach 1: Shift then Scale", "content": "Start with $x(t)$. First shift left by 4 units: $x(t) \\to x(t + 4)$. Then replace $t$ with $2t$: $x(2t + 4)$ (time compression by 2)."},
            {"title": "Approach 2: Factor Form x(a(t - t0))", "content": "Rewrite $x(2t + 4) = x(2(t + 2))$. Here $t_0 = -2$, meaning compress by 2 and advance (shift left) by 2."},
            {"title": "Conclusion", "content": "Both methods confirm: shift left by 4 then compress by 2, or compress by 2 then shift left by 2."}
        ]
    },
    {
        "id": "sig_conv_1",
        "category": "signals",
        "topic": "Discrete Convolution",
        "difficulty": "Standard",
        "question": "Compute the linear convolution of $x[n] = \\{1, 2\\}$ and $h[n] = \\{1, 1\\}$, both starting at $n=0$. What is $y[1]$?",
        "options": [
            "3",
            "2",
            "1",
            "4"
        ],
        "correct_index": 0,
        "hint": "$y[1] = x[0]h[1] + x[1]h[0]$.",
        "steps": [
            {"title": "Convolution Sum Formula", "content": "$y[n] = \\sum_k x[k] h[n - k]$."},
            {"title": "Evaluate at n = 0", "content": "$y[0] = x[0]h[0] = 1 \\cdot 1 = 1$."},
            {"title": "Evaluate at n = 1", "content": "$y[1] = x[0]h[1] + x[1]h[0] = (1)(1) + (2)(1) = 1 + 2 = 3$."},
            {"title": "Full Sequence", "content": "$y[n] = \\{1, 3, 2\\}$ starting at $n = 0$."}
        ]
    },
    {
        "id": "sig_lti_1",
        "category": "signals",
        "topic": "BIBO Stability",
        "difficulty": "Challenge",
        "question": "A discrete LTI system has impulse response $h[n] = (0.8)^n u[n]$. Is this system BIBO stable?",
        "options": [
            "Yes, because \\sum_{n=-\\infty}^\\infty |h[n]| = \\frac{1}{1 - 0.8} = 5 < \\infty",
            "No, because the response extends to infinity",
            "Yes, because h[0] is finite",
            "No, because |h[n]| does not reach zero"
        ],
        "correct_index": 0,
        "hint": "A discrete LTI system is BIBO stable if and only if its impulse response is absolutely summable: $\\sum_{n=-\\infty}^\\infty |h[n]| < \\infty$.",
        "steps": [
            {"title": "BIBO Stability Criterion", "content": "For discrete-time LTI systems, stability requires $\\sum_{n=-\\infty}^\\infty |h[n]| < \\infty$."},
            {"title": "Sum the Absolute Impulse Response", "content": "$\\sum_{n=0}^\\infty |0.8|^n = \\sum_{n=0}^\\infty 0.8^n$."},
            {"title": "Infinite Geometric Series", "content": "Since $|r| = 0.8 < 1$, the sum converges to $\\frac{a}{1 - r} = \\frac{1}{1 - 0.8} = \\frac{1}{0.2} = 5 < \\infty$."},
            {"title": "Conclusion", "content": "The absolute sum is finite ($5 < \\infty$), so the system is strictly BIBO stable."}
        ]
    }
]


LTI_SYSTEM_CATALOG = {
    "delay": {
        "id": "delay",
        "name": "Ideal Delay / Shift Operator",
        "equation_latex": "y[n] = x[n - 2] \\quad \\text{or} \\quad y(t) = x(t - 1)",
        "linear": True,
        "time_invariant": True,
        "causal": True,
        "stable": True,
        "memory": "Dynamic (Memory Required)",
        "impulse_response": "h[n] = \\delta[n - 2]",
        "step_response": "s[n] = u[n - 2]",
        "linearity_proof": "T\\{a x_1 + b x_2\\} = a x_1[n - 2] + b x_2[n - 2] = a y_1[n] + b y_2[n]. Homogeneity and additivity hold strictly.",
        "time_invariance_proof": "Delay input by k: x_k[n] = x[n - k] \\implies T\\{x_k[n]\\} = x[n - k - 2] = y[n - k]. Identical to delayed output.",
        "causality_proof": "Output at time index n depends exclusively on past input at n - 2. No future samples are referenced.",
        "stability_proof": "\\sum_{n=-\\infty}^\\infty |h[n]| = |\\delta[0]| = 1 < \\infty. The impulse response is absolutely summable, hence strictly BIBO stable."
    },
    "accumulator": {
        "id": "accumulator",
        "name": "Accumulator / Discrete Integrator",
        "equation_latex": "y[n] = \\sum_{k=-\\infty}^n x[k] \\quad \\text{or} \\quad y(t) = \\int_{-\\infty}^t x(\\tau) d\\tau",
        "linear": True,
        "time_invariant": True,
        "causal": True,
        "stable": False,
        "memory": "Dynamic (Infinite Memory)",
        "impulse_response": "h[n] = u[n]",
        "step_response": "s[n] = (n + 1)u[n]",
        "linearity_proof": "The summation operator is linear: \\sum (a x_1 + b x_2) = a \\sum x_1 + b \\sum x_2. Superposition holds.",
        "time_invariance_proof": "Shifting input x by k yields \\sum_{m=-\\infty}^n x[m - k] = \\sum_{r=-\\infty}^{n - k} x[r] = y[n - k]. Time-invariant.",
        "causality_proof": "Summation upper bound is the present sample index n (k \\le n). Output never relies on future indices k > n.",
        "stability_proof": "\\sum_{n=-\\infty}^\\infty |h[n]| = \\sum_{n=0}^\\infty 1 = \\infty. Impulse response is NOT summable. A bounded unit step x[n] = u[n] produces an unbounded ramp y[n] = (n + 1) \\to \\infty. System is BIBO UNSTABLE."
    },
    "moving_average": {
        "id": "moving_average",
        "name": "3-Point Moving Average Filter",
        "equation_latex": "y[n] = \\frac{1}{3} \\big(x[n] + x[n - 1] + x[n - 2]\\big)",
        "linear": True,
        "time_invariant": True,
        "causal": True,
        "stable": True,
        "memory": "Dynamic (Finite Memory / FIR)",
        "impulse_response": "h[n] = \\frac{1}{3} \\big(\\delta[n] + \\delta[n - 1] + \\delta[n - 2]\\big)",
        "step_response": "s[n] = \\{0, \\frac{1}{3}, \\frac{2}{3}, 1, 1, \\dots\\}",
        "linearity_proof": "Linear weighted sum of input samples: T\\{a x_1 + b x_2\\} = a y_1[n] + b y_2[n]. Superposition holds.",
        "time_invariance_proof": "All filter coefficients are constant scalars. Shifting input by n_0 shifts all components identically.",
        "causality_proof": "Output at n depends only on current sample x[n] and past samples x[n-1], x[n-2].",
        "stability_proof": "\\sum_{n} |h[n]| = \\frac{1}{3} + \\frac{1}{3} + \\frac{1}{3} = 1 < \\infty. Absolutely summable, guaranteed BIBO stable."
    },
    "squarer": {
        "id": "squarer",
        "name": "Squarer (Non-Linear)",
        "equation_latex": "y[n] = (x[n])^2 \\quad \\text{or} \\quad y(t) = [x(t)]^2",
        "linear": False,
        "time_invariant": True,
        "causal": True,
        "stable": True,
        "memory": "Memoryless (Static)",
        "impulse_response": "Undefined (Concept only applies to Linear systems)",
        "step_response": "s[n] = u[n]",
        "linearity_proof": "Let x_2[n] = 2 x_1[n]. Then T\\{x_2\\} = (2 x_1)^2 = 4 x_1^2 \\neq 2 y_1[n]. Homogeneity fails. System is NON-LINEAR.",
        "time_invariance_proof": "T\\{x[n - k]\\} = (x[n - k])^2 = y[n - k]. Shift in input produces identical shift in output.",
        "causality_proof": "Output at time n depends strictly on input at the exact same instant n. Memoryless and strictly causal.",
        "stability_proof": "If |x[n]| \\le B_x < \\infty, then |y[n]| = |x[n]|^2 \\le B_x^2 < \\infty. Every bounded input produces a bounded output."
    },
    "time_compressor": {
        "id": "time_compressor",
        "name": "Time Compressor / Downsampler (Time-Varying & Non-Causal)",
        "equation_latex": "y[n] = x[2n] \\quad \\text{or} \\quad y(t) = x(2t)",
        "linear": True,
        "time_invariant": False,
        "causal": False,
        "stable": True,
        "memory": "Dynamic",
        "impulse_response": "Time-varying kernel h[n, k]",
        "step_response": "s[n] = u[2n] = u[n]",
        "linearity_proof": "T\\{a x_1 + b x_2\\} = a x_1[2n] + b x_2[2n] = a y_1[n] + b y_2[n]. Superposition holds.",
        "time_invariance_proof": "Let x_k[n] = x[n - 1]. Then T\\{x_k\\} = x[2n - 1]. But y[n - 1] = x[2(n - 1)] = x[2n - 2]. Since x[2n - 1] \\neq x[2n - 2], TIME-INVARIANCE FAILS.",
        "causality_proof": "For positive index n = 2, output is y[2] = x[4], which requires future input sample 4. System is NON-CAUSAL.",
        "stability_proof": "If |x[n]| \\le B < \\infty, then |y[n]| = |x[2n]| \\le B < \\infty. Bounded input produces bounded output."
    }
}
