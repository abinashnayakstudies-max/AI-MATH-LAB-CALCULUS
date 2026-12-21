# Math Lab — Hybrid MVT Solver, Symbolic Calculus & Signals/DSP

An interactive computational math platform focused on three core pillars:

1. **Hybrid Mean Value Theorem (MVT) Solver** — A PyTorch neural network (`MVTModelV4`) predicts the interior point $c \in (a, b)$ and pairs with `scipy.optimize.brentq` numerical refinement inside an interactive 3D Three.js viewport.
2. **Symbolic Calculus Engine + Zero-Latency AST Fallback** — FastAPI + SymPy compute exact derivatives, integrals, limits, Taylor series, Riemann sums, and critical points, backed by a custom recursive-descent JavaScript AST parser/differentiator so every lab works instantaneously even during cold starts.
3. **Signals & Systems / DSP Lab** — Continuous & discrete waveforms, 4-track convolution, LTI proof cards, Fourier series with Gibbs overshoot, Web Audio synthesis + live microphone FFT, and an interactive **s-plane Pole-Zero & Bode plot analyzer**.

- **Live Frontend (Vercel):** https://frontend-kappa-nine-hvdnx63cox.vercel.app/
- **Backend API (Render):** https://ai-math-lab-backend.onrender.com/docs

---

## Visual Overview

### Hybrid MVT Solver Benchmark (`MVTModelV4` vs. Midpoint Baseline)
![MVTModelV4 vs Midpoint Baseline Benchmark](docs/mvt_benchmark.png)

Evaluated on 32 held-out unseen functions across polynomial, exponential, logarithmic, trigonometric, rational, radical, hyperbolic, and mixed families (`python backend/train_mvt_model.py --eval-only`, full JSON in [mvt_metrics.json](backend/models/mvt_metrics.json)):

| Metric | `MVTModelV4` | Midpoint Baseline (`0.5`) |
| :--- | :---: | :---: |
| Relative MAE `(c - a) / (b - a)` | **0.01882** | 0.13162 (**85.7% lower**) |
| Relative RMSE | **0.02862** | 0.14792 |
| Absolute MAE | **0.08392** | 0.57450 |
| Median residual `\|f'(c) − secant\|` | **0.02715** | 0.20301 |
| Beats midpoint baseline | **90.6%** | — |

Reproduce or re-train from scratch:
```bash
python backend/train_mvt_model.py --eval-only
python backend/train_mvt_model.py --samples 2000 --epochs 80 --save
```

### Signals & Systems / DSP (Fourier, s-Plane Poles & Zeros, Bode)
![Signals and Systems Demo](docs/signals_dsp_demo.png)

*(Drop live browser UI screenshots into `docs/screenshots/` anytime — the charts above are generated directly from real `backend/models/mvt_metrics.json` and exact DSP equations.)*

---

## Architecture

### Backend (`backend/` — FastAPI, SymPy, NumPy, SciPy, PyTorch)
- `app.py` — FastAPI route layer and Pydantic schemas
- `math_parser.py` — Strict AST parsers for calculus (`x`) and custom signals (`t`, `n`, `x`) with exponent bounds (`|exp| ≤ 100`) and zero `eval()` / `exec()`
- `mvt_engine.py` — `MVTModelV4` checkpoint loader, 102-feature extractor, and Brent root solver
- `signals_data.py` — LTI proof catalog and practice problem definitions
- `assistant_engine.py` — Deterministic keyword-matching + SymPy guided math assistant *(not an LLM)*
- `train_mvt_model.py` — Synthetic dataset generator, trainer, and unseen-function evaluator
- `test_backend.py` & `verify_all.py` — API, math, and security regression tests

### Frontend (`frontend/src/` — React 18, Vite, Three.js, KaTeX, Web Audio API)
- `main.jsx` — App shell, hash/query deep-link routing (`?expr=&a=&b=`), and calculus handlers
- `clientMathEngine.js` — Client-side recursive-descent AST symbolic differentiator, integrator, Simpson quadrature, and signal/LTI/Fourier fallbacks
- `MultivariableVisualizer.jsx` & `VectorFieldFlowLab.jsx` — 3D surfaces `z = f(x, y)` + live 2D particle flow with divergence & curl
- `PoleZeroBodeLab.jsx` — Draggable s-plane pole-zero editor, BIBO stability status, Bode plots, and time response
- `WebAudioDSP.jsx` — PeriodicWave synthesis, biquad LPF/HPF filters, and live microphone FFT
- `components/` — Modularized UI views (`MathText.jsx`, `CalculusPlots.jsx`, `SignalExplorerLab.jsx`, `LtiFourierLabs.jsx`, `PracticeSolver.jsx`, `MathAssistant.jsx`, `HomeAndAbout.jsx`, `AppChrome.jsx`)

*Note on the Guided Math Assistant:* The optional chat panel (`/copilot`) uses deterministic keyword matching combined with SymPy (backend) and the in-browser AST solver (frontend). It is **not** an LLM.

---

## Security & Verification

- **No `eval()` or `exec()`** anywhere in `backend/` (enforced in CI on every push and PR).
- **Exponent magnitude limit (`|exp| ≤ 100`)** prevents SymPy power-expansion DoS.
- **GitHub Actions CI** (`.github/workflows/ci.yml`) runs:
  - Frontend: `node --test tests/clientMathEngine.test.mjs`, JSX reference + React hook import check across all modules, and `npm run build`
  - Backend: forbidden `eval()`/`exec()` scan, `py_compile`, `test_backend.py`, and `verify_all.py`

```bash
# Run locally
node --test frontend/tests/clientMathEngine.test.mjs
python backend/test_backend.py
python backend/verify_all.py
```

### Also Included (Secondary Tools)
- 3D Vector Calculus surfaces & particle flow, interactive Practice Solver & Speed Tangents mini-game, `.tex`/`.ipynb` report export, and shareable deep-link URLs.
