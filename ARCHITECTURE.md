# Architecture

AI Math Lab is split into a **React 18 + Vite** frontend (with a zero-`eval()` recursive-descent JS AST fallback engine) and a **FastAPI** backend combining **SymPy**, **SciPy**, **NumPy**, and a **PyTorch** Mean Value Theorem model (`MVTModelV4`).

## System Data Flow & Fallback

```mermaid
flowchart LR
    U["User / Browser"] --> UI["React 18 UI (Vite, Hash Routes)"]
    UI -->|"Always safe, zero eval/new Function"| AST["clientMathEngine.js (JS AST Parser & Solvers)"]
    UI -->|"fetchJsonWithTimeout (HTTPS)"| MW["FastAPI Middleware (CORS, Headers, 64KB Cap, 429 Rate Limit)"]
    MW --> TO["Bounded SymPy Timeout & Concurrency Guard (503 / 504)"]
    TO --> P["math_parser.py (Python AST, <=120 nodes, Power-Tower Guard)"]
    P --> S["SymPy / SciPy / NumPy Engines"]
    P --> M["mvt_engine.py (MVTModelV4 + brentq Refinement)"]
    UI -.->|"Fallback on cold start / 5xx / offline"| AST
    UI --> R["Three.js (WebGL) · KaTeX (bundled) · Web Audio API"]
```

## Security Boundaries

| Layer | Control | Location |
| :--- | :--- | :--- |
| **Client Parsing** | Pure recursive-descent AST evaluator for 1D, 2D, and custom signal expressions (`MAX_AST_NODES = 120`, zero `eval`/`new Function`/`with (Math)`) | `frontend/src/clientMathEngine.js` |
| **Client Rendering** | Bundled KaTeX (`trust: false`, `maxExpand: 200`, `maxSize: 10`), no unverified CDN scripts | `frontend/src/components/MathText.jsx`, `frontend/index.html` |
| **Client Exports** | AST-validated formulas, escaped LaTeX text, `JSON.stringify` notebook literals | `frontend/src/ExportReportModal.jsx` |
| **Browser Headers** | `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` | `frontend/vercel.json`, `vercel.json` |
| **API Perimeter** | Env-configured CORS allowlist (`ALLOWED_ORIGINS`), 64 KB body cap (`413`), sliding-window per-IP rate limit (`429`), security headers | `backend/app.py` |
| **API Execution** | Pydantic `allow_inf_nan=False` & finite bounds, bounded thread executor timeout (`504`) + semaphore (`503`), sanitized error handler + `logging` | `backend/app.py`, `backend/assistant_engine.py` |
| **Server Parsing** | Python `ast.parse` allowlist with `MAX_AST_NODES = 120`, exponent magnitude & chained power-tower guards | `backend/math_parser.py` |
| **ML Deserialization** | `torch.load(..., weights_only=True)` | `backend/mvt_engine.py`, `backend/train_mvt_model.py` |

## Module Map

- **Backend (`backend/`)**
  - `app.py` — FastAPI routes, middleware, timeout guard, error sanitization
  - `math_parser.py` — Safe AST parsers for calculus and custom `t`/`n` signals
  - `mvt_engine.py` — `MVTModelV4` inference + `scipy.optimize.brentq` verification
  - `train_mvt_model.py` — Reproducible training & 49-function held-out / OOD benchmark (`--eval-only`)
  - `assistant_engine.py` — Deterministic keyword-matching + SymPy guided assistant (not an LLM)
  - `signals_data.py` — Curated LTI system catalog and practice problem bank
  - `test_backend.py` & `verify_all.py` — Integration, security, regression, and functional checks
- **Frontend (`frontend/src/`)**
  - `main.jsx` — Hash routing, deep links (`expr`, `a`, `b`, `op`, `order`, `n`, `method`, `point`, `dir`), context-aware export wiring, `React.lazy` code-splitting
  - `clientMathEngine.js` — Offline AST parser, symbolic differentiator/integrator, calculus/signals/assistant fallbacks
  - `components/` — Modularized views (`AppChrome`, `HomeAndAbout`, `CalculusPlots`, `SignalExplorerLab`, `LtiFourierLabs`, `PracticeSolver`, `MathAssistant`, `MathText`)
  - `MultivariableVisualizer.jsx`, `VectorFieldFlowLab.jsx`, `PoleZeroBodeLab.jsx`, `WebAudioDSP.jsx`, `SpeedTangentsArena.jsx`, `ExportReportModal.jsx`
  - `tests/clientMathEngine.test.mjs` — Node unit & injection-safety tests (15/15)
  - `tests/smoke.mjs` — Playwright Chromium smoke test across all 16 hash routes

## Verified MVT Model Benchmark

`backend/models/mvt_model_v4.pt` is trained by `backend/train_mvt_model.py` (`seed=42`, 3,000 synthetic samples, 90 epochs).

| Split | `n` | `MVTModelV4` Rel. MAE | Midpoint (`0.5`) | 10-pt `df` Grid | vs. Midpoint | vs. 10-pt Grid |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Overall | 49 | **0.01287** | 0.12400 | 0.09590 | **89.62%** | **86.58%** |
| Held-out familiar families | 29 | **0.00776** | 0.13482 | 0.09672 | **94.25%** | **91.98%** |
| Out-of-distribution (OOD) | 20 | **0.02029** | 0.10832 | 0.09471 | **81.27%** | **78.58%** |

Production MVT responses always verify candidate points with `scipy.optimize.brentq` rather than trusting raw neural predictions.

## CI Pipeline (`.github/workflows/ci.yml`)

- **Frontend job:** `node --test`, JSX/hook ref checks, forbidden dynamic-code scan, `npm run build`, and 16-route headless Chromium Playwright smoke test (SwiftShader WebGL, stubbed external hosts).
- **Backend job:** Forbidden `eval`/`exec` scan, `py_compile`, `test_backend.py` (including `413`, `422`, `429`, `504`, security headers, and AST guards), and `verify_all.py`.
