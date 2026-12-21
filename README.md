# Math Lab — Hybrid MVT Solver, Symbolic Calculus & Signals/DSP

[![CI](https://github.com/abinashnayakstudies-max/AI-MATH-LAB-CALCULUS/actions/workflows/ci.yml/badge.svg)](https://github.com/abinashnayakstudies-max/AI-MATH-LAB-CALCULUS/actions/workflows/ci.yml)

An interactive computational math platform focused on three core pillars:

1. **Hybrid Mean Value Theorem (MVT) Solver** — A PyTorch neural network (`MVTModelV4`) predicts the interior point $c \in (a, b)$ and pairs with `scipy.optimize.brentq` numerical refinement inside an interactive 3D Three.js viewport.
2. **Symbolic Calculus Engine + Zero-Latency AST Fallback** — FastAPI + SymPy compute exact derivatives, integrals, limits, Taylor series, Riemann sums, and critical points, backed by a custom recursive-descent JavaScript AST parser/differentiator so every lab works instantaneously even during cold starts.
3. **Signals & Systems / DSP Lab** — Continuous & discrete waveforms, 4-track convolution (with **custom AST `x(t)` and `h(t)` expressions**), LTI proof cards, Fourier series with Gibbs overshoot, Web Audio synthesis + live microphone FFT, and an interactive **s-plane Pole-Zero & Bode plot analyzer**.

- **Live Frontend (Vercel):** https://frontend-kappa-nine-hvdnx63cox.vercel.app/
- **Backend API (Render):** https://ai-math-lab-backend.onrender.com/docs

---

## Visual Overview

### Hybrid MVT Solver Benchmark (`MVTModelV4` vs. Midpoint Baseline)
![MVTModelV4 vs Midpoint Baseline Benchmark](docs/mvt_benchmark.png)

`backend/models/mvt_model_v4.pt` is trained **from scratch** by [train_mvt_model.py](backend/train_mvt_model.py) (`seed=42`, 3,000 synthetic samples: 2,550 train / 450 val, 90 epochs, best val MAE `0.00195`). Full results are saved in [mvt_metrics.json](backend/models/mvt_metrics.json):

| Split | `MVTModelV4` Rel. MAE | Midpoint (`0.5`) | 10-pt `df` Grid | vs. Midpoint | vs. 10-pt Grid |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Overall (`n = 49`)** | **0.01287** | 0.12400 | 0.09590 | **89.62%** (93.9% win) | **86.58%** (83.7% win) |
| Held-out familiar families (`n = 29`) | **0.00776** | 0.13482 | 0.09672 | **94.25%** (96.6% win) | **91.98%** (93.1% win) |
| Out-of-distribution (`n = 20`: `tanh`, `sinh`, `cosh`, `atan`, `asin`, `acos`, sigmoid, Gaussian, softplus, smooth `\|x\|`, entropy, chirp) | **0.02029** | 0.10832 | 0.09471 | **81.27%** (90.0% win) | **78.58%** (70.0% win) |

*Honest nuance:* On the 20 OOD functions, the coarse 10-point derivative grid slightly edges out the raw unrefined neural prediction on median residual (`0.01322` vs. `0.01757`) because it can jump to any root with small `|f'(x) − secant|` rather than the canonical midpoint-nearest root — which is why our production solver always pairs `MVTModelV4` with `brentq` root verification. Full JSON is in [mvt_metrics.json](backend/models/mvt_metrics.json).

Reproduce end-to-end:
```bash
python backend/train_mvt_model.py --samples 3000 --epochs 90 --seed 42 --save
python backend/train_mvt_model.py --eval-only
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
- `vite.config.js` — Vendor `manualChunks` (`react`, `three`, `katex`, `lucide-react`) + `React.lazy` on-demand module chunks (initial entry bundle down from ~511 kB to ~156 kB in esbuild split check)
- `main.jsx` — App shell, hash/query deep-link routing (`?expr=&a=&b=`), lazy module routes, and calculus handlers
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
