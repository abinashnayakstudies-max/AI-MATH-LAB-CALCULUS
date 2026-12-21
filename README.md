<div align="center">

# Math Lab

**Hybrid PyTorch + Brent MVT Solver · Symbolic Calculus Engine · Signals & Systems / DSP Lab**

[![CI](https://github.com/abinashnayakstudies-max/AI-MATH-LAB-CALCULUS/actions/workflows/ci.yml/badge.svg)](https://github.com/abinashnayakstudies-max/AI-MATH-LAB-CALCULUS/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/demo-Vercel-0D0B0E?style=flat&logo=vercel&logoColor=F5EFE6)](https://frontend-kappa-nine-hvdnx63cox.vercel.app/)
[![API Docs](https://img.shields.io/badge/API-FastAPI-009688?style=flat&logo=fastapi&logoColor=white)](https://ai-math-lab-backend.onrender.com/docs)
[![Python 3.11+](https://img.shields.io/badge/python-3.11+-3776AB?style=flat&logo=python&logoColor=white)](backend/requirements.txt)
[![Node 20+](https://img.shields.io/badge/node-20+-339933?style=flat&logo=node.js&logoColor=white)](frontend/package.json)
[![PyTorch](https://img.shields.io/badge/PyTorch-MVTModelV4-EE4C2C?style=flat&logo=pytorch&logoColor=white)](backend/train_mvt_model.py)

<p>
  <a href="https://frontend-kappa-nine-hvdnx63cox.vercel.app/"><strong>Live App</strong></a> ·
  <a href="https://ai-math-lab-backend.onrender.com/docs"><strong>OpenAPI Docs</strong></a> ·
  <a href="#-quick-start"><strong>Quick Start</strong></a> ·
  <a href="#-mvt-model-benchmark"><strong>ML Benchmark</strong></a> ·
  <a href="#-architecture"><strong>Architecture</strong></a>
</p>

<img src="docs/demo.gif" alt="Math Lab animated demo: Hybrid MVT tangent alignment, Fourier Gibbs synthesis, and s-plane stability response" width="100%" />

<sub><em>Animated visualization generated directly from the solver equations (MVT, Fourier series, and s-plane impulse response). Drop live browser captures into <code>docs/screenshots/</code> anytime.</em></sub>

</div>

---

## 🎯 Core Focus

| Pillar | What It Does | Key Tech |
| :--- | :--- | :--- |
| **1. Hybrid MVT Solver** | Predicts interior point $c \in (a, b)$ using `MVTModelV4` and refines with `scipy.optimize.brentq` inside a 3D Three.js viewport. | PyTorch, SciPy, Three.js |
| **2. Symbolic Calculus + AST Fallback** | Computes derivatives, integrals, limits, Taylor series, Riemann sums, and critical points with SymPy — backed by a zero-latency in-browser recursive-descent JS AST engine. | SymPy, FastAPI, custom JS AST |
| **3. Signals & Systems / DSP** | Continuous/discrete waveforms, 4-track convolution with **custom AST `x(t)` / `h(t)`**, LTI proofs, Fourier Gibbs synthesis, Web Audio + live mic FFT, and draggable **s-plane Pole-Zero & Bode** plots. | NumPy, Web Audio API, SVG/Canvas |

> **Transparency note:** The optional Guided Math Assistant (`#/copilot`) is **deterministic keyword-matching + SymPy / AST evaluation**, **not** an LLM. The ML component in this repo is the trained PyTorch `MVTModelV4` hybrid solver.

---

## 📊 MVT Model Benchmark

`backend/models/mvt_model_v4.pt` is trained **from scratch** by [train_mvt_model.py](backend/train_mvt_model.py) (`seed=42`, 3,000 synthetic samples: 2,550 train / 450 val, 90 epochs, best val MAE `0.00195`). Full results live in [mvt_metrics.json](backend/models/mvt_metrics.json).

![MVTModelV4 vs Midpoint and 10-pt Grid Baselines](docs/mvt_benchmark.png)

| Split | `MVTModelV4` Rel. MAE | Midpoint (`0.5`) | 10-pt `df` Grid | vs. Midpoint | vs. 10-pt Grid |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Overall (`n = 49`)** | **0.01287** | 0.12400 | 0.09590 | **89.62%** (93.9% win) | **86.58%** (83.7% win) |
| Held-out familiar families (`n = 29`) | **0.00776** | 0.13482 | 0.09672 | **94.25%** (96.6% win) | **91.98%** (93.1% win) |
| Out-of-distribution (`n = 20`)* | **0.02029** | 0.10832 | 0.09471 | **81.27%** (90.0% win) | **78.58%** (70.0% win) |

<sub>*OOD test functions were never sampled during training: <code>tanh</code>, <code>sinh</code>, <code>cosh</code>, <code>atan</code>, <code>asin</code>, <code>acos</code>, logistic sigmoid, Gaussian, Gaussian derivative, smooth <code>|x|</code>, <code>x·log(x+2)</code>, softplus, and Fresnel-like chirp. On OOD median residual <code>|f'(c) − secant|</code>, the 10-pt grid (<code>0.01322</code>) slightly beats the unrefined neural prediction (<code>0.01757</code>) because it can jump to any matching root — which is why production always verifies with <code>brentq</code>.</sub>

---

## 📡 Signals & Systems / DSP Showcase

![Fourier Gibbs Synthesis, s-Plane Poles/Zeros, and Bode Magnitude Response](docs/signals_dsp_demo.png)

- **Custom AST Convolution:** Enter arbitrary safe expressions for both `x(t)` / `x[n]` and `h(t)` / `h[n]` (e.g. `rect(t/2)` convolved with `exp(-abs(t))`).
- **Interactive s-Plane Pole-Zero & Bode Lab (`#/signals/polezero`):** Drag poles (`×`) and zeros (`○`) across the imaginary axis to watch BIBO stability, Bode magnitude/phase, and impulse/step responses update live.
- **Web Audio DSP:** `PeriodicWave` harmonic synthesis, biquad LPF/HPF filters, and live microphone FFT.

---

## 📋 Requirements

### System Prerequisites
- **Node.js** `>= 20.x` (required for Vite build & `node --test`)
- **Python** `>= 3.11` (backend API, SymPy/SciPy, PyTorch model training & tests)
- **Browser:** Modern Chromium, Firefox, or Safari with **WebGL** (3D Three.js plots) and **Web Audio API** (Fourier DSP; microphone permission only needed for live mic FFT)
- **Hardware:** CPU is sufficient (no GPU required for training or inference; `mvt_model_v4.pt` is `98 KB`).

### Python Dependencies ([backend/requirements.txt](backend/requirements.txt))
| Package | Version | Purpose |
| :--- | :--- | :--- |
| `fastapi` | `>=0.115,<1.0` | REST API server & OpenAPI docs |
| `uvicorn[standard]` | `>=0.30,<1.0` | ASGI server |
| `numpy` | `>=2.0,<3.0` | Vectorized grids, FFT/convolution numerics |
| `scipy` | `>=1.14,<2.0` | `brentq` root refinement for MVT |
| `sympy` | `>=1.13,<2.0` | Exact symbolic calculus, limits, Taylor series |
| `torch` | `>=2.2,<3.0` | `MVTModelV4` neural network (CPU wheel supported) |
| `pydantic` | `>=2.7,<3.0` | Strict request/response validation |
| `httpx` *(dev/CI only)* | latest | FastAPI `TestClient` integration tests |

### Frontend Dependencies ([frontend/package.json](frontend/package.json))
| Package | Version | Purpose |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^18.3.1` | UI & `React.lazy` code-splitting |
| `vite` / `@vitejs/plugin-react` | `^5.4.10` / `^4.3.3` | Dev server & chunked production build |
| `three` | `^0.169.0` | 3D MVT & multivariable surface plots |
| `katex` | `^0.16.11` | LaTeX typesetting |
| `lucide-react` | `^0.468.0` | UI icons |

---

## ⚡ Quick Start

### 1. Clone the repository
```bash
git clone https://github.com/abinashnayakstudies-max/AI-MATH-LAB-CALCULUS.git
cd AI-MATH-LAB-CALCULUS
```

### 2. Run the Backend (FastAPI)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install --index-url https://download.pytorch.org/whl/cpu torch
pip install -r requirements.txt httpx
uvicorn app:app --reload --port 8000
```
API docs will be live at `http://127.0.0.1:8000/docs`.

### 3. Run the Frontend (Vite + React)
```bash
cd ../frontend
npm install
# Optional: point to your local backend instead of Render
echo "VITE_API_BASE_URL=http://127.0.0.1:8000" > .env.local
npm run dev
```
Open `http://localhost:5173`. Even without running the backend, the in-browser AST engine handles calculus, signals, convolution, Fourier, LTI, and Pole-Zero/Bode instantaneously.

### 4. Reproduce ML Training & Metrics (Optional)
```bash
python backend/train_mvt_model.py --eval-only
python backend/train_mvt_model.py --samples 3000 --epochs 90 --seed 42 --save
```

### 5. Run Tests
```bash
node --test frontend/tests/clientMathEngine.test.mjs
python backend/test_backend.py
python backend/verify_all.py
```

---

## 🏗 Architecture

```text
AI-MATH-LAB-CALCULUS/
├── .github/workflows/ci.yml       # Node tests, JSX/hook audit, Vite build, eval/exec scan, backend tests
├── backend/
│   ├── app.py                     # FastAPI route layer & Pydantic schemas
│   ├── math_parser.py             # Safe AST parsers for calculus (x) and signals (t, n, x) — no eval()
│   ├── mvt_engine.py              # MVTModelV4 loader, 102-feature extractor & brentq solver
│   ├── signals_data.py            # LTI proof catalog & practice problem bank
│   ├── assistant_engine.py        # Deterministic keyword + SymPy assistant (not an LLM)
│   ├── train_mvt_model.py         # Synthetic data generator, trainer & OOD evaluator
│   ├── models/                    # mvt_model_v4.pt + mvt_metrics.json
│   ├── test_backend.py            # Integration, security & edge-case tests
│   └── verify_all.py              # Direct module verification
├── frontend/
│   ├── vite.config.js             # Vendor manualChunks + React.lazy route splitting
│   ├── tests/clientMathEngine.test.mjs
│   └── src/
│       ├── main.jsx               # App shell, lazy routes & shareable deep links (?expr=&a=&b=)
│       ├── clientMathEngine.js    # Recursive-descent JS AST CAS & DSP fallbacks
│       ├── MultivariableVisualizer.jsx & VectorFieldFlowLab.jsx
│       ├── PoleZeroBodeLab.jsx    # Interactive s-plane poles/zeros, Bode & time response
│       ├── WebAudioDSP.jsx        # PeriodicWave synthesis, biquad filters & live mic FFT
│       └── components/            # MathText, CalculusPlots, SignalExplorerLab, LtiFourierLabs,
│                                  # PracticeSolver, MathAssistant, HomeAndAbout, AppChrome
└── docs/                          # demo.gif, mvt_benchmark.png, signals_dsp_demo.png, screenshots/
```

---

## 🔌 API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check |
| `POST` | `/mvt` | Hybrid PyTorch `MVTModelV4` + `brentq` solver |
| `POST` | `/calculus` | Derivatives (1st–5th), indefinite & definite integrals |
| `POST` | `/limits` | One-/two-sided limits, `±∞`, continuity checks |
| `POST` | `/critical-points` | Critical points, inflections, local & global extrema |
| `POST` | `/taylor` | Taylor & Maclaurin series + plot points |
| `POST` | `/riemann-sum` | Left, right, midpoint & trapezoid approximations |
| `POST` | `/signals/generate` | Standard & safe AST custom signals + transforms |
| `POST` | `/signals/convolution` | Continuous/discrete convolution (presets or custom AST `x`, `h`) |
| `POST` | `/signals/lti` | LTI property classification & formal proof cards |
| `POST` | `/signals/fourier` | Square, triangle & sawtooth harmonic synthesis |

---

## 🛡 Security & CI

- **Zero `eval()` / `exec()`** anywhere in `backend/` (verified automatically in CI on every push/PR).
- **Exponent magnitude cap (`|exp| ≤ 100`)** prevents SymPy power-expansion DoS.
- **GitHub Actions CI** runs unit tests, JSX/hook import checks, production Vite build, `eval`/`exec` scan, `py_compile`, `test_backend.py`, and `verify_all.py`.

<details>
<summary><strong>Secondary Tools Included</strong></summary>

- 3D Vector Calculus surfaces (`z = f(x, y)`) & 60 FPS particle flow (`∇·F`, scalar curl)
- Practice Solver with `localStorage` progress & Speed Tangents Arena
- LaTeX (`.tex`) and runnable Jupyter Notebook (`.ipynb`) report exporter
- Shareable deep-link URLs (`#/critical?expr=x^3-3x&a=-2&b=2`)

</details>

---

## 📄 Notices

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party attributions.
