"""FastAPI entrypoint for AI Math Lab (Calculus Core, Hybrid MVT, Signals & Systems)."""

from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
import functools
import logging
import os
import time
import threading

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import sympy as sp
import numpy as np
from scipy.optimize import brentq

from math_parser import (
    x,
    parse_math_expression,
    parse_limit_point,
    safe_eval_signal_expression,
    eval_base_signal,
)
from mvt_engine import (
    MODEL_AVAILABLE,
    model,
    find_mvt_points,
    create_v4_features,
    predict_ml_c,
)
from signals_data import PRACTICE_PROBLEMS, LTI_SYSTEM_CATALOG
from assistant_engine import analyze_math_query

logger = logging.getLogger("ai_math_lab")
if not logger.handlers:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))

MAX_BODY_BYTES = 65_536
RATE_LIMIT_PER_MINUTE = int(os.environ.get("RATE_LIMIT_PER_MINUTE", "120"))
COMPUTE_TIMEOUT_SEC = float(os.environ.get("COMPUTE_TIMEOUT_SEC", "6.0"))
MAX_CONCURRENT_COMPUTE = int(os.environ.get("MAX_CONCURRENT_COMPUTE", "4"))
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)
_rate_lock = threading.Lock()
_compute_sem = threading.BoundedSemaphore(MAX_CONCURRENT_COMPUTE)
_compute_executor = ThreadPoolExecutor(max_workers=MAX_CONCURRENT_COMPUTE, thread_name_prefix="sympy")


def _handle_error(label: str, exc: Exception) -> dict:
    """Expose explicit validation errors; log and sanitize unexpected failures."""
    if isinstance(exc, ValueError):
        return {"error": f"{label}: {exc}"}
    logger.exception("%s failed unexpectedly", label)
    return {"error": f"{label}: Unable to compute expression. Please check syntax and bounds."}


def _with_compute_timeout(label: str):
    """Bound response latency and concurrency for heavy symbolic endpoints."""
    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            if not _compute_sem.acquire(blocking=False):
                return JSONResponse(
                    status_code=503,
                    headers={"Retry-After": "3"},
                    content={"error": f"{label}: Server busy computing other requests. Please retry in a moment."},
                )
            released = False
            future = None
            try:
                future = _compute_executor.submit(fn, *args, **kwargs)

                def _release(_fut):
                    _compute_sem.release()

                future.add_done_callback(_release)
                released = True
                return future.result(timeout=COMPUTE_TIMEOUT_SEC)
            except FuturesTimeoutError:
                logger.warning("%s exceeded %.1fs compute timeout", label, COMPUTE_TIMEOUT_SEC)
                return JSONResponse(
                    status_code=504,
                    content={"error": f"{label}: Computation timed out after {COMPUTE_TIMEOUT_SEC:g}s. Try a simpler expression."},
                )
            finally:
                if not released:
                    _compute_sem.release()
        return wrapper
    return decorator


app = FastAPI(
    title="AI Math Lab API",
    version="2.0.0",
    description="Computational mathematics API with symbolic calculus, numerical methods, and hybrid PyTorch/Brent MVT solving."
)

_default_origins = [
    "https://frontend-kappa-nine-hvdnx63cox.vercel.app",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
_env_origins = os.environ.get("ALLOWED_ORIGINS", "")
ALLOWED_ORIGINS = [o.strip() for o in _env_origins.split(",") if o.strip()] if _env_origins else _default_origins
_allow_creds = "*" not in ALLOWED_ORIGINS

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=_allow_creds,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Reject oversized POST bodies early
    if request.method == "POST":
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_BODY_BYTES:
                    return JSONResponse(status_code=413, content={"error": "Request payload too large."})
            except ValueError:
                return JSONResponse(status_code=400, content={"error": "Invalid Content-Length header."})

        # Sliding-window per-IP rate limit on compute endpoints
        if RATE_LIMIT_PER_MINUTE > 0 and request.url.path not in {"/", "/health"}:
            forwarded = request.headers.get("x-forwarded-for", "")
            client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
            now = time.monotonic()
            cutoff = now - 60.0
            with _rate_lock:
                bucket = _rate_buckets[client_ip]
                while bucket and bucket[0] < cutoff:
                    bucket.popleft()
                if len(bucket) >= RATE_LIMIT_PER_MINUTE:
                    return JSONResponse(
                        status_code=429,
                        headers={"Retry-After": "60"},
                        content={"error": "Rate limit exceeded. Please wait a moment and try again."},
                    )
                bucket.append(now)

    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), geolocation=()")
    return response




# ==========================================
# API ROUTES
# ==========================================

@app.get("/")
def root():
    return {
        "service": "AI Math Lab API",
        "version": "2.0.0",
        "status": "online",
        "model_available": MODEL_AVAILABLE,
        "endpoints": [
            "/health",
            "/function-value",
            "/mvt",
            "/calculus",
            "/limits",
            "/critical-points",
            "/taylor",
            "/riemann-sum"
        ]
    }

@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "AI Math Lab",
        "model_available": MODEL_AVAILABLE
    }


class FunctionValueRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    x: float = Field(..., allow_inf_nan=False, ge=-1e6, le=1e6)


@app.post("/function-value")
def function_value(req: FunctionValueRequest):
    try:
        expr = parse_math_expression(req.expression)
        f = sp.lambdify(x, expr, "numpy")
        val = float(f(req.x))
        if not np.isfinite(val):
            return {"error": "Function is not finite at this x coordinate."}
        return {"expression": str(expr), "x": req.x, "value": val}
    except Exception as e:
        return _handle_error("Evaluation error", e)


class MVTRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    a: float = Field(..., allow_inf_nan=False, ge=-1e6, le=1e6)
    b: float = Field(..., allow_inf_nan=False, ge=-1e6, le=1e6)


@app.post("/mvt")
@_with_compute_timeout("MVT")
def calculate_mvt(req: MVTRequest):
    if req.a >= req.b:
        return {"error": "Lower bound a must be strictly less than upper bound b."}

    try:
        expr = parse_math_expression(req.expression)
        derivative = sp.diff(expr, x)

        points, secant_slope, f, df = find_mvt_points(expr, derivative, req.a, req.b)
        if len(points) == 0:
            return {"error": "No MVT point c was found numerically in this interval."}

        midpoint = (req.a + req.b) / 2
        canonical_c = min(points, key=lambda c: abs(c - midpoint))
        numerical_residual = abs(float(df(canonical_c) - secant_slope))

        # Sample curve points for 3D and 2D visualization
        plot_x = np.linspace(req.a, req.b, 161)
        plot_points = []
        for px in plot_x:
            try:
                py = float(f(px))
                if np.isfinite(py) and abs(py) < 1e7:
                    plot_points.append({"x": float(px), "y": py})
            except Exception:
                continue

        ml_available = False
        ml_c = ml_relative_c = ml_residual = None
        if MODEL_AVAILABLE:
            try:
                ml_c, ml_relative_c = predict_ml_c(expr, derivative, req.a, req.b)
                ml_residual = abs(float(df(ml_c) - secant_slope))
                ml_available = True
            except Exception as e:
                print("ML prediction notice:", e)

        hybrid_c = hybrid_residual = None
        if ml_available and ml_c is not None:
            if ml_residual is not None and ml_residual <= 1e-3:
                hybrid_c, hybrid_residual = ml_c, ml_residual
            else:
                hybrid_c = min(points, key=lambda c: abs(c - ml_c))
                hybrid_residual = abs(float(df(hybrid_c) - secant_slope))
        else:
            hybrid_c = canonical_c
            hybrid_residual = numerical_residual

        return {
            "expression": str(expr),
            "derivative": str(derivative),
            "a": req.a,
            "b": req.b,
            "secant_slope": secant_slope,
            "mvt_points": points,
            "canonical_c": canonical_c,
            "numerical_residual": numerical_residual,
            "ml_available": ml_available,
            "ml_c": ml_c,
            "ml_relative_c": ml_relative_c,
            "ml_residual": ml_residual,
            "hybrid_c": hybrid_c,
            "hybrid_residual": hybrid_residual,
            "plot_points": plot_points,
            "valid": req.a < canonical_c < req.b
        }
    except Exception as e:
        return _handle_error("MVT calculation error", e)


class CalculusRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    operation: str = Field(default="differentiate")
    a: float | None = Field(default=None, allow_inf_nan=False, ge=-1e6, le=1e6)
    b: float | None = Field(default=None, allow_inf_nan=False, ge=-1e6, le=1e6)
    order: int = Field(default=1, ge=1, le=5)


@app.post("/calculus")
@_with_compute_timeout("Calculus")
def calculate_calculus(req: CalculusRequest):
    if req.operation not in {"differentiate", "integrate", "definite_integral"}:
        return {"error": "Unsupported operation. Choose differentiate, integrate, or definite_integral."}
    try:
        expr = parse_math_expression(req.expression)
        antideriv_expr = None
        if req.operation == "differentiate":
            result = sp.diff(expr, x, req.order)
            operation_name = f"{req.order}{'st' if req.order == 1 else 'nd' if req.order == 2 else 'rd' if req.order == 3 else 'th'} Derivative"
        elif req.operation == "integrate":
            antideriv_expr = sp.integrate(expr, x)
            result = antideriv_expr
            operation_name = "Indefinite Integral"
        else:
            if req.a is None or req.b is None:
                return {"error": "Both lower and upper limits are required for a definite integral."}
            if not np.isfinite(req.a) or not np.isfinite(req.b):
                return {"error": "Integral limits must be finite numbers."}
            if req.a > req.b:
                return {"error": "Lower limit must be less than or equal to upper limit."}
            result = sp.integrate(expr, (x, req.a, req.b))
            operation_name = "Definite Integral"

        derivative = sp.diff(expr, x)
        f = sp.lambdify(x, expr, "numpy")
        df = sp.lambdify(x, derivative, "numpy")
        left = req.a if req.a is not None else -5.0
        right = req.b if req.b is not None else 5.0
        if not np.isfinite(left) or not np.isfinite(right) or left >= right:
            left, right = -5.0, 5.0
        left, right = max(left, -50.0), min(right, 50.0)
        xs = np.linspace(left, right, 141)
        original_points, derivative_points = [], []
        for xv in xs:
            try:
                yv = float(f(xv))
                dyv = float(df(xv))
                if np.isfinite(yv) and abs(yv) < 1e7:
                    original_points.append({"x": float(xv), "y": yv})
                if np.isfinite(dyv) and abs(dyv) < 1e7:
                    derivative_points.append({"x": float(xv), "y": dyv})
            except Exception:
                continue

        steps = []
        if req.operation == "differentiate":
            steps.append({
                "title": "Define function",
                "description": "Expression to differentiate with respect to x",
                "latex": f"f(x) = {sp.latex(expr)}"
            })
            if req.order == 1:
                steps.append({
                    "title": "Apply differentiation rules",
                    "description": "Compute first derivative with standard rules",
                    "latex": f"\\frac{{d}}{{dx}}\\left[{sp.latex(expr)}\\right]"
                })
                steps.append({
                    "title": "Resulting derivative",
                    "description": "Simplified closed-form derivative",
                    "latex": f"f'(x) = {sp.latex(result)}"
                })
            else:
                for ord_i in range(1, req.order + 1):
                    d_i = sp.diff(expr, x, ord_i)
                    steps.append({
                        "title": f"Order {ord_i} derivative",
                        "description": f"Differentiating f^({ord_i - 1})(x)",
                        "latex": f"f^{{({ord_i})}}(x) = {sp.latex(d_i)}"
                    })
        elif req.operation == "integrate":
            steps.append({
                "title": "Set up indefinite integral",
                "description": "Find antiderivative of the function",
                "latex": f"\\int \\left({sp.latex(expr)}\\right) dx"
            })
            steps.append({
                "title": "Antiderivative calculation",
                "description": "Evaluate closed-form antiderivative",
                "latex": f"= {sp.latex(result)}"
            })
            steps.append({
                "title": "Constant of integration",
                "description": "Include arbitrary constant C for family of curves",
                "latex": f"{sp.latex(result)} + C"
            })
        else:
            steps.append({
                "title": "Set up definite integral",
                "description": f"Net signed area over [{req.a}, {req.b}]",
                "latex": f"\\int_{{{req.a}}}^{{{req.b}}} \\left({sp.latex(expr)}\\right) dx"
            })
            try:
                if antideriv_expr is None:
                    antideriv_expr = sp.integrate(expr, x)
                antideriv_latex_step = sp.latex(antideriv_expr)
            except Exception:
                antideriv_latex_step = r"\text{Non-elementary}"
            steps.append({
                "title": "Find general antiderivative F(x)",
                "description": "Determine indefinite integral F(x)",
                "latex": f"F(x) = {antideriv_latex_step}"
            })
            steps.append({
                "title": "Fundamental Theorem of Calculus",
                "description": f"Evaluate F({req.b}) - F({req.a})",
                "latex": f"\\left[ {antideriv_latex_step} \\right]_{{{req.a}}}^{{{req.b}}}"
            })
            steps.append({
                "title": "Final evaluated area",
                "description": "Evaluated definite integral value",
                "latex": f"= {sp.latex(result)}"
            })

        try:
            if antideriv_expr is None:
                antideriv_expr = sp.integrate(expr, x)
            antideriv_latex = sp.latex(antideriv_expr)
        except Exception:
            antideriv_latex = r"\text{Non-elementary}"

        return {
            "success": True,
            "operation": operation_name,
            "expression": str(expr),
            "result": str(result),
            "latex": sp.latex(result),
            "original_latex": sp.latex(expr),
            "derivative": sp.latex(derivative),
            "integral": antideriv_latex,
            "integral_latex": antideriv_latex,
            "derivative_str": str(derivative),
            "variable": "x",
            "plot_points": original_points,
            "derivative_plot_points": derivative_points,
            "integration_constant_note": "+ C" if req.operation == "integrate" else None,
            "steps": steps
        }
    except Exception as e:
        return _handle_error("Calculus calculation error", e)


class LimitRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    point: str = Field(default="0", max_length=30)
    operation: str = "limit"
    direction: str = "both"



@app.post("/limits")
@_with_compute_timeout("Limits")
def calculate_limits(req: LimitRequest):
    try:
        expr = parse_math_expression(req.expression)
        point = parse_limit_point(req.point)

        if req.operation not in {"limit", "continuity"}:
            return {"error": "Unsupported operation. Choose limit or continuity."}
        if req.direction not in {"both", "left", "right"}:
            return {"error": "Direction must be both, left, or right."}
        if req.operation == "continuity" and point in {sp.oo, -sp.oo}:
            return {"error": "Continuity must be checked at a finite point."}

        if point in {sp.oo, -sp.oo}:
            limit_val = sp.limit(expr, x, point)
            return {
                "success": True,
                "operation": "Limit at infinity",
                "expression": str(expr),
                "point": str(point),
                "result": str(limit_val),
                "latex": sp.latex(limit_val),
                "direction": "both"
            }

        left_lim = sp.limit(expr, x, point, dir="-")
        right_lim = sp.limit(expr, x, point, dir="+")
        func_val = sp.simplify(expr.subs(x, point))

        if req.operation == "limit":
            if req.direction == "left":
                res = left_lim
            elif req.direction == "right":
                res = right_lim
            else:
                if left_lim == right_lim or (
                    left_lim.is_finite is True
                    and right_lim.is_finite is True
                    and sp.simplify(left_lim - right_lim) == 0
                ):
                    res = left_lim
                else:
                    res = "Does not exist (left limit != right limit)"

            return {
                "success": True,
                "operation": "Limit",
                "expression": str(expr),
                "point": str(point),
                "direction": req.direction,
                "left_limit": str(left_lim),
                "right_limit": str(right_lim),
                "result": str(res),
                "latex": sp.latex(res) if isinstance(res, sp.Expr) else str(res)
            }

        continuous = (
            getattr(left_lim, 'is_finite', False) is True
            and getattr(right_lim, 'is_finite', False) is True
            and getattr(func_val, 'is_finite', False) is True
            and sp.simplify(left_lim - right_lim) == 0
            and sp.simplify(left_lim - func_val) == 0
        )

        return {
            "success": True,
            "operation": "Continuity Check",
            "expression": str(expr),
            "point": str(point),
            "left_limit": str(left_lim),
            "right_limit": str(right_lim),
            "function_value": str(func_val),
            "continuous": bool(continuous),
            "result": f"Continuous at x = {point}" if continuous else f"Discontinuous at x = {point}"
        }
    except Exception as e:
        return _handle_error("Limit calculation error", e)


class CriticalPointsRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    a: float = Field(default=-10.0, ge=-1000, le=1000)
    b: float = Field(default=10.0, ge=-1000, le=1000)


@app.post("/critical-points")
@_with_compute_timeout("Critical Points")
def calculate_critical_points(req: CriticalPointsRequest):
    try:
        if req.a >= req.b:
            return {"error": "Lower bound a must be strictly less than upper bound b."}

        expr = parse_math_expression(req.expression)
        df = sp.diff(expr, x)
        d2f = sp.diff(df, x)

        domain = sp.Interval(req.a, req.b)
        sol_set = sp.solveset(df, x, domain=domain)

        candidates = []
        if isinstance(sol_set, sp.FiniteSet):
            candidates = list(sol_set)
        else:
            # Numerical root search for transcendental equations
            df_np = sp.lambdify(x, df, "numpy")
            grid = np.linspace(req.a, req.b, 1001)
            vals = []
            for pt in grid:
                try:
                    v = float(df_np(float(pt)))
                    vals.append(v if np.isfinite(v) else np.nan)
                except Exception:
                    vals.append(np.nan)

            for i in range(len(grid) - 1):
                y1, y2 = vals[i], vals[i + 1]
                if np.isnan(y1) or np.isnan(y2):
                    continue
                if abs(y1) < 1e-8:
                    candidates.append(sp.Float(grid[i]))
                elif y1 * y2 < 0:
                    try:
                        r = brentq(lambda z: float(df_np(z)), grid[i], grid[i + 1])
                        candidates.append(sp.Float(r))
                    except Exception:
                        pass

        f_np = sp.lambdify(x, expr, "numpy")
        d2f_np = sp.lambdify(x, d2f, "numpy")

        numeric_pts = []
        for c in candidates:
            try:
                p = float(sp.N(c))
                if np.isfinite(p) and (req.a - 1e-7 <= p <= req.b + 1e-7):
                    if not any(abs(p - ex) < 1e-5 for ex in numeric_pts):
                        numeric_pts.append(p)
            except Exception:
                continue

        numeric_pts.sort()

        critical_points = []
        for p in numeric_pts:
            try:
                y_val = float(f_np(p))
                second_val = float(d2f_np(p))
                if not (np.isfinite(y_val) and np.isfinite(second_val)):
                    continue

                if second_val > 1e-6:
                    classification = "Local Minimum"
                elif second_val < -1e-6:
                    classification = "Local Maximum"
                else:
                    classification = "Stationary Point (Inconclusive)"

                critical_points.append({
                    "x": round(p, 5),
                    "y": round(y_val, 5),
                    "second_derivative": round(second_val, 5),
                    "classification": classification
                })
            except Exception:
                continue

        # Check inflection points (where d2f == 0)
        inflection_points = []
        try:
            d2_sols = sp.solveset(d2f, x, domain=domain)
            if isinstance(d2_sols, sp.FiniteSet):
                for inf_c in d2_sols:
                    ip = float(sp.N(inf_c))
                    if req.a <= ip <= req.b:
                        iy = float(f_np(ip))
                        if np.isfinite(iy):
                            inflection_points.append({"x": round(ip, 5), "y": round(iy, 5)})
        except Exception:
            pass

        # Global extrema on closed interval [a, b]
        all_evals = []
        for boundary in [req.a, req.b]:
            try:
                by = float(f_np(boundary))
                if np.isfinite(by):
                    all_evals.append({"x": round(boundary, 5), "y": round(by, 5), "type": f"Boundary x={boundary}"})
            except Exception:
                pass

        for cp in critical_points:
            all_evals.append({"x": cp["x"], "y": cp["y"], "type": cp["classification"]})

        global_max = max(all_evals, key=lambda it: it["y"]) if all_evals else None
        global_min = min(all_evals, key=lambda it: it["y"]) if all_evals else None

        # Sample plot points
        plot_x = np.linspace(req.a, req.b, 161)
        plot_points = []
        for pt in plot_x:
            try:
                v = float(f_np(float(pt)))
                if np.isfinite(v) and abs(v) < 1e7:
                    plot_points.append({"x": float(pt), "y": v})
            except Exception:
                continue

        return {
            "success": True,
            "expression": str(expr),
            "first_derivative": str(df),
            "second_derivative": str(d2f),
            "interval": {"a": req.a, "b": req.b},
            "critical_points": critical_points,
            "inflection_points": inflection_points,
            "global_maximum": global_max,
            "global_minimum": global_min,
            "number_of_critical_points": len(critical_points),
            "plot_points": plot_points
        }
    except Exception as e:
        return _handle_error("Critical point error", e)


# ==========================================
# TAYLOR & MACLAURIN SERIES EXPANSION
# ==========================================

class TaylorRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    point: float = Field(default=0.0, allow_inf_nan=False, ge=-1e6, le=1e6)
    order: int = Field(default=4, ge=1, le=12)


@app.post("/taylor")
@_with_compute_timeout("Taylor Series")
def calculate_taylor(req: TaylorRequest):
    try:
        expr = parse_math_expression(req.expression)
        center = req.point
        
        # Calculate Taylor series polynomial
        series_poly = sp.series(expr, x, x0=center, n=req.order + 1).removeO()
        
        # Step-by-step term breakdown: f^(k)(a)/k! * (x - a)^k
        terms = []
        f_eval = expr
        factorial = 1
        for k in range(req.order + 1):
            if k > 0:
                factorial *= k
                f_eval = sp.diff(f_eval, x)
            try:
                deriv_val = sp.simplify(f_eval.subs(x, center))
                coeff = deriv_val / factorial
                if coeff != 0:
                    term_str = f"{coeff}*(x - {center})^{k}" if center != 0 else f"{coeff}*x^{k}"
                    terms.append({
                        "order": k,
                        "derivative_value": str(deriv_val),
                        "coefficient": str(coeff),
                        "latex": sp.latex(coeff * (x - center)**k if center != 0 else coeff * x**k)
                    })
            except Exception:
                continue

        # Plot curves for f(x) and Taylor approximation
        f_np = sp.lambdify(x, expr, "numpy")
        taylor_np = sp.lambdify(x, series_poly, "numpy")
        
        span = 4.0
        grid = np.linspace(center - span, center + span, 141)
        original_points = []
        taylor_points = []
        
        for gx in grid:
            try:
                y_orig = float(f_np(gx))
                if np.isfinite(y_orig) and abs(y_orig) < 1e5:
                    original_points.append({"x": float(gx), "y": y_orig})
            except Exception:
                pass
            try:
                y_tay = float(taylor_np(gx))
                if np.isfinite(y_tay) and abs(y_tay) < 1e5:
                    taylor_points.append({"x": float(gx), "y": y_tay})
            except Exception:
                pass

        return {
            "success": True,
            "expression": str(expr),
            "point": center,
            "order": req.order,
            "polynomial": str(series_poly),
            "latex": sp.latex(series_poly),
            "terms": terms,
            "original_plot_points": original_points,
            "taylor_plot_points": taylor_points
        }
    except Exception as e:
        return _handle_error("Taylor expansion error", e)


# ==========================================
# RIEMANN SUMS & NUMERICAL INTEGRATION
# ==========================================

class RiemannRequest(BaseModel):
    expression: str = Field(..., min_length=1, max_length=200)
    a: float = Field(..., allow_inf_nan=False, ge=-1e6, le=1e6)
    b: float = Field(..., allow_inf_nan=False, ge=-1e6, le=1e6)
    n: int = Field(default=10, ge=2, le=100)
    method: str = Field(default="midpoint") # left, right, midpoint, trapezoid


@app.post("/riemann-sum")
@_with_compute_timeout("Riemann Sum")
def calculate_riemann_sum(req: RiemannRequest):
    if req.a >= req.b:
        return {"error": "Lower limit a must be less than upper limit b."}
    if req.method not in {"left", "right", "midpoint", "trapezoid"}:
        return {"error": "Method must be left, right, midpoint, or trapezoid."}

    try:
        expr = parse_math_expression(req.expression)
        f_np = sp.lambdify(x, expr, "numpy")
        
        # Analytical integral for exact comparison
        exact_integral = None
        try:
            exact_sym = sp.integrate(expr, (x, req.a, req.b))
            exact_val = float(sp.N(exact_sym))
            if np.isfinite(exact_val):
                exact_integral = exact_val
        except Exception:
            pass

        n_steps = req.n
        dx = (req.b - req.a) / n_steps
        rectangles = []
        total_sum = 0.0

        for i in range(n_steps):
            x_left = req.a + i * dx
            x_right = x_left + dx

            if req.method == "left":
                x_eval = x_left
                height = float(f_np(x_eval))
                area = height * dx
            elif req.method == "right":
                x_eval = x_right
                height = float(f_np(x_eval))
                area = height * dx
            elif req.method == "midpoint":
                x_eval = (x_left + x_right) / 2.0
                height = float(f_np(x_eval))
                area = height * dx
            else: # trapezoid
                x_eval = (x_left + x_right) / 2.0
                h_left = float(f_np(x_left))
                h_right = float(f_np(x_right))
                height = (h_left + h_right) / 2.0
                area = height * dx

            if not np.isfinite(height):
                return {"error": f"Function produced non-finite value near x={round(x_eval, 4)}"}

            total_sum += area
            rectangles.append({
                "index": i,
                "x_left": round(x_left, 5),
                "x_right": round(x_right, 5),
                "x_eval": round(x_eval, 5),
                "height": round(height, 5),
                "area": round(area, 5)
            })

        error = abs(total_sum - exact_integral) if exact_integral is not None else None

        # Sample function curve for visualization
        plot_x = np.linspace(req.a, req.b, 161)
        plot_points = []
        for px in plot_x:
            try:
                py = float(f_np(px))
                if np.isfinite(py):
                    plot_points.append({"x": float(px), "y": py})
            except Exception:
                pass

        return {
            "success": True,
            "expression": str(expr),
            "a": req.a,
            "b": req.b,
            "n": n_steps,
            "method": req.method,
            "dx": round(dx, 5),
            "riemann_sum": round(total_sum, 6),
            "exact_integral": round(exact_integral, 6) if exact_integral is not None else None,
            "error": round(error, 6) if error is not None else None,
            "rectangles": rectangles,
            "plot_points": plot_points
        }
    except Exception as e:
        return _handle_error("Riemann sum error", e)


# ========================================================
# SIGNALS & SYSTEMS LAB MODELS & ENDPOINTS
# ========================================================

class SignalGenerateRequest(BaseModel):
    signal_type: str = Field("step", description="impulse, step, ramp, rect, sine, cosine, exponential, sinc, chirp, damped_sine, gaussian, custom")
    custom_expression: str = Field("", max_length=200, description="Custom mathematical expression in t or n")
    domain: str = Field("continuous", description="continuous or discrete")
    time_start: float = Field(-5.0, allow_inf_nan=False, ge=-50.0, le=50.0, description="Start time/index")
    time_end: float = Field(5.0, allow_inf_nan=False, ge=-50.0, le=50.0, description="End time/index")
    amplitude: float = Field(1.0, allow_inf_nan=False, ge=-100.0, le=100.0, description="Signal amplitude A")
    frequency: float = Field(1.0, allow_inf_nan=False, ge=-100.0, le=100.0, description="Frequency (rad/s for cont, rad/sample for disc)")
    phase: float = Field(0.0, allow_inf_nan=False, ge=-100.0, le=100.0, description="Phase shift in radians")
    decay: float = Field(-0.5, allow_inf_nan=False, ge=-20.0, le=20.0, description="Exponential decay/growth factor")
    pulse_width: float = Field(2.0, allow_inf_nan=False, gt=0.0, le=100.0, description="Width for rectangular pulse")
    time_shift: float = Field(0.0, allow_inf_nan=False, ge=-50.0, le=50.0, description="Time shift t0 (positive = delay, negative = advance)")
    time_scaling: float = Field(1.0, allow_inf_nan=False, ge=-20.0, le=20.0, description="Time scaling factor a in x(a*t)")
    time_reversal: bool = Field(False, description="Whether to reverse time x(-t)")
    amp_scale: float = Field(1.0, allow_inf_nan=False, ge=-100.0, le=100.0, description="Amplitude scaling factor")



@app.post("/signals/generate")
def generate_signal(req: SignalGenerateRequest):
    try:
        if req.time_start >= req.time_end:
            return {"error": "time_start must be strictly less than time_end."}
        t_start = max(-50.0, req.time_start)
        t_end = min(50.0, req.time_end)
        is_discrete = req.domain.lower() == "discrete"

        if is_discrete:
            n_start = int(np.floor(t_start))
            n_end = int(np.ceil(t_end))
            t_axis = [float(n) for n in range(n_start, n_end + 1)]
        else:
            n_pts = 301
            t_axis = [float(val) for val in np.linspace(t_start, t_end, n_pts)]

        original_samples = []
        transformed_samples = []

        scale_a = req.time_scaling if req.time_scaling != 0 else 1.0
        if req.time_reversal:
            scale_a = -abs(scale_a)

        for t in t_axis:
            y_orig = float(eval_base_signal(t, req.signal_type, req.amplitude, req.frequency, req.phase, req.decay, req.pulse_width, req.domain, req.custom_expression))
            original_samples.append({"t": round(t, 4), "y": round(y_orig, 5)})

            t_eval = scale_a * (t - req.time_shift)
            y_trans = float(req.amp_scale * eval_base_signal(t_eval, req.signal_type, req.amplitude, req.frequency, req.phase, req.decay, req.pulse_width, req.domain, req.custom_expression))
            transformed_samples.append({"t": round(t, 4), "y": round(y_trans, 5)})

        var_sym = "n" if is_discrete else "t"
        st = req.signal_type.lower()
        if st == "impulse":
            base_tex = f"{req.amplitude}\\delta[{var_sym}]" if is_discrete else f"{req.amplitude}\\delta({var_sym})"
        elif st == "step":
            base_tex = f"{req.amplitude}u[{var_sym}]" if is_discrete else f"{req.amplitude}u({var_sym})"
        elif st == "ramp":
            base_tex = f"{req.amplitude}r({var_sym})"
        elif st == "rect":
            base_tex = f"{req.amplitude}\\text{{rect}}\\left(\\frac{{{var_sym}}}{{{req.pulse_width}}}\\right)"
        elif st == "sine":
            base_tex = f"{req.amplitude}\\sin({req.frequency}{var_sym} + {req.phase})"
        elif st == "cosine":
            base_tex = f"{req.amplitude}\\cos({req.frequency}{var_sym} + {req.phase})"
        elif st == "exponential":
            base_tex = f"{req.amplitude}e^{{{req.decay}{var_sym}}} u({var_sym})"
        elif st == "sinc":
            base_tex = f"{req.amplitude}\\text{{sinc}}({var_sym})"
        elif st == "chirp":
            base_tex = f"{req.amplitude}\\sin(0.7 {var_sym}^2)"
        elif st == "damped_sine":
            base_tex = f"{req.amplitude}e^{{-0.35|{var_sym}|}}\\cos({req.frequency}{var_sym})"
        elif st == "gaussian":
            base_tex = f"{req.amplitude}e^{{-{var_sym}^2/2}}"
        elif st == "custom":
            base_tex = req.custom_expression or f"x({var_sym})"
        else:
            base_tex = f"x({var_sym})"

        shift_str = f" - {req.time_shift}" if req.time_shift > 0 else (f" + {abs(req.time_shift)}" if req.time_shift < 0 else "")
        rev_str = "-" if req.time_reversal else ""
        scale_str = f"{abs(req.time_scaling)}" if abs(req.time_scaling) != 1.0 else ""
        inner_trans = f"{rev_str}{scale_str}({var_sym}{shift_str})" if shift_str else f"{rev_str}{scale_str}{var_sym}"
        amp_prefix = f"{req.amp_scale} \\cdot " if req.amp_scale != 1.0 else ""
        trans_tex = f"{amp_prefix}x({inner_trans})" if not is_discrete else f"{amp_prefix}x[{inner_trans}]"

        y_vals = np.array([pt["y"] for pt in original_samples])
        trapz_func = getattr(np, 'trapezoid', getattr(np, 'trapz', None))
        energy = float(np.sum(y_vals ** 2)) if is_discrete else float(trapz_func(y_vals ** 2, t_axis) if trapz_func else np.sum(y_vals**2)*(t_axis[1]-t_axis[0]))

        return {
            "success": True,
            "signal_type": req.signal_type,
            "domain": req.domain,
            "base_latex": base_tex,
            "transformed_latex": trans_tex,
            "energy": round(energy, 4),
            "original_samples": original_samples,
            "transformed_samples": transformed_samples
        }
    except Exception as e:
        return _handle_error("Signal generation error", e)


class ConvolutionRequest(BaseModel):
    preset_x: str = Field("rect", description="Signal x: rect, step, exponential, ramp, impulse")
    preset_h: str = Field("rect", description="Signal h: rect, step, exponential, ramp, impulse, custom")
    domain: str = Field("discrete", description="discrete or continuous")
    current_shift: float = Field(0.0, allow_inf_nan=False, ge=-1e4, le=1e4, description="Current shift parameter n or t")
    custom_x: str = Field("", max_length=200, description="Optional safe AST expression for x(t) or x[n]")
    custom_h: str = Field("", max_length=200, description="Optional safe AST expression for h(t) or h[n]")


@app.post("/signals/convolution")
def compute_convolution(req: ConvolutionRequest):
    try:
        is_discrete = req.domain.lower() == "discrete"

        def eval_custom_arr(expr_str: str, arr: np.ndarray) -> np.ndarray:
            out = np.zeros_like(arr, dtype=float)
            for idx, val in enumerate(arr):
                out[idx] = safe_eval_signal_expression(expr_str, float(val))
            return out

        if is_discrete:
            k_min, k_max = -8, 8
            k_axis = np.arange(k_min, k_max + 1)

            def sample_discrete(preset: str, k_arr: np.ndarray, custom_expr: str = ""):
                if preset == "custom" and custom_expr.strip():
                    return eval_custom_arr(custom_expr, k_arr)
                if preset == "rect":
                    return np.where((k_arr >= 0) & (k_arr <= 3), 1.0, 0.0)
                elif preset == "step":
                    return np.where((k_arr >= 0) & (k_arr <= 5), 1.0, 0.0)
                elif preset == "exponential":
                    return np.where((k_arr >= 0) & (k_arr <= 5), (0.7) ** k_arr, 0.0)
                elif preset == "ramp":
                    return np.where((k_arr >= 0) & (k_arr <= 4), k_arr * 0.5, 0.0)
                elif preset == "impulse":
                    return np.where(k_arr == 0, 1.0, 0.0)
                return np.where((k_arr >= 0) & (k_arr <= 3), 1.0, 0.0)

            x_vals = sample_discrete(req.preset_x, k_axis, req.custom_x)
            h_vals = sample_discrete(req.preset_h, k_axis, req.custom_h)

            full_conv = np.convolve(x_vals, h_vals)
            n_out_min = 2 * k_min
            n_out_max = 2 * k_max
            n_out_axis = np.arange(n_out_min, n_out_max + 1)

            current_n = int(round(req.current_shift))
            h_folded_shifted = sample_discrete(req.preset_h, current_n - k_axis, req.custom_h)
            product_k = x_vals * h_folded_shifted
            current_sum = float(np.sum(product_k))

            x_points = [{"k": int(k), "y": float(y)} for k, y in zip(k_axis, x_vals)]
            h_points = [{"k": int(k), "y": float(y)} for k, y in zip(k_axis, h_folded_shifted)]
            product_points = [{"k": int(k), "y": float(y)} for k, y in zip(k_axis, product_k)]

            y_points = [{"n": int(n_val), "y": round(float(y_val), 4)} for n_val, y_val in zip(n_out_axis, full_conv)]

            return {
                "success": True,
                "domain": "discrete",
                "current_shift": current_n,
                "instant_value": round(current_sum, 4),
                "x_points": x_points,
                "h_folded_points": h_points,
                "product_points": product_points,
                "output_points": y_points,
                "formula_latex": "y[n] = \\sum_{k=-\\infty}^{\\infty} x[k] h[n - k]"
            }
        else:
            tau_axis = np.linspace(-6.0, 6.0, 241)
            d_tau = tau_axis[1] - tau_axis[0]

            def sample_continuous(preset: str, t_arr: np.ndarray, custom_expr: str = ""):
                if preset == "custom" and custom_expr.strip():
                    return eval_custom_arr(custom_expr, t_arr)
                if preset == "rect":
                    return np.where((t_arr >= -1.0) & (t_arr <= 1.0), 1.0, 0.0)
                elif preset == "step":
                    return np.where((t_arr >= 0.0) & (t_arr <= 3.0), 1.0, 0.0)
                elif preset == "exponential":
                    return np.where((t_arr >= 0.0) & (t_arr <= 4.0), np.exp(-t_arr), 0.0)
                elif preset == "ramp":
                    return np.where((t_arr >= 0.0) & (t_arr <= 2.0), t_arr, 0.0)
                elif preset == "impulse":
                    return np.where(np.abs(t_arr) <= 0.08, 1.0, 0.0)
                return np.where((t_arr >= -1.0) & (t_arr <= 1.0), 1.0, 0.0)

            x_vals = sample_continuous(req.preset_x, tau_axis, req.custom_x)
            t_curr = float(req.current_shift)
            h_folded = sample_continuous(req.preset_h, t_curr - tau_axis, req.custom_h)
            product = x_vals * h_folded
            instant_integral = float(np.sum(product) * d_tau)

            t_sweep = np.linspace(-5.0, 5.0, 101)
            output_curve = []
            for t_val in t_sweep:
                h_shift = sample_continuous(req.preset_h, t_val - tau_axis, req.custom_h)
                val = float(np.sum(x_vals * h_shift) * d_tau)
                output_curve.append({"t": round(float(t_val), 3), "y": round(val, 4)})

            return {
                "success": True,
                "domain": "continuous",
                "current_shift": round(t_curr, 3),
                "instant_value": round(instant_integral, 4),
                "x_points": [{"t": round(float(t), 3), "y": round(float(y), 4)} for t, y in zip(tau_axis, x_vals)],
                "h_folded_points": [{"t": round(float(t), 3), "y": round(float(y), 4)} for t, y in zip(tau_axis, h_folded)],
                "product_points": [{"t": round(float(t), 3), "y": round(float(y), 4)} for t, y in zip(tau_axis, product)],
                "output_points": output_curve,
                "formula_latex": "y(t) = \\int_{-\\infty}^{\\infty} x(\\tau) h(t - \\tau) d\\tau"
            }
    except Exception as e:
        return _handle_error("Convolution error", e)


# ========================================================
# PRACTICE MODE & STEP-BY-STEP SOLVER ENDPOINTS


@app.get("/practice/problems")
def get_practice_problems(category: str | None = None):
    if category:
        filtered = [p for p in PRACTICE_PROBLEMS if p["category"].lower() == category.lower()]
        return {"problems": filtered}
    return {"problems": PRACTICE_PROBLEMS}


class VerifyAnswerRequest(BaseModel):
    problem_id: str
    selected_index: int


@app.post("/practice/verify")
def verify_practice_answer(req: VerifyAnswerRequest):
    prob = next((p for p in PRACTICE_PROBLEMS if p["id"] == req.problem_id), None)
    if not prob:
        return {"error": "Problem not found."}

    is_correct = (req.selected_index == prob["correct_index"])
    return {
        "success": True,
        "is_correct": is_correct,
        "correct_index": prob["correct_index"],
        "hint": prob["hint"],
        "steps": prob["steps"]
    }



# ========================================================
# LTI SYSTEM ANALYZER & FOURIER ANALYSIS LAB ENDPOINTS
# ========================================================


class LTIAnalyzeRequest(BaseModel):
    system_id: str = "delay"
    domain: str = "discrete"


@app.post("/signals/lti")
def analyze_lti_system(req: LTIAnalyzeRequest):
    sys_info = LTI_SYSTEM_CATALOG.get(req.system_id, LTI_SYSTEM_CATALOG["delay"])
    return {
        "success": True,
        "domain": req.domain,
        "system": sys_info
    }


class FourierSeriesRequest(BaseModel):
    waveform: str = "square"
    harmonics: int = Field(5, ge=1, le=30)
    fundamental_freq: float = Field(1.0, ge=0.1, le=10.0)
    amplitude: float = Field(1.0, ge=0.1, le=10.0)


@app.post("/signals/fourier")
def calculate_fourier_series(req: FourierSeriesRequest):
    try:
        f0 = req.fundamental_freq
        amp = req.amplitude
        omega0 = 2 * np.pi * f0
        period = 1.0 / f0
        t_vals = np.linspace(-period, period, 321)

        coeffs = []
        reconstructed = np.zeros_like(t_vals)
        exact = np.zeros_like(t_vals)

        if req.waveform == "square":
            mod_t = (t_vals + period / 2) % period - period / 2
            exact = np.where(mod_t >= 0, amp, -amp)
            formula_latex = "x(t) = \\frac{4A}{\\pi} \\sum_{k=1,3,5,\\dots}^{2N-1} \\frac{\\sin(k \\omega_0 t)}{k}"
            gibbs_note = "Gibbs Phenomenon: ~8.95% overshoot persists at jump discontinuities regardless of harmonic order N."

            for idx, n in enumerate(range(1, 2 * req.harmonics, 2)):
                b_n = (4 * amp) / (np.pi * n)
                coeffs.append({
                    "harmonic": n,
                    "magnitude": round(float(b_n), 4),
                    "phase": 0.0,
                    "term": f"\\frac{{4A}}{{{n}\\pi}} \\sin({n}\\omega_0 t)"
                })
                reconstructed += b_n * np.sin(n * omega0 * t_vals)

        elif req.waveform == "triangle":
            mod_t = (t_vals + period / 2) % period - period / 2
            exact = amp * (1 - 4 * np.abs(mod_t) / period)
            formula_latex = "x(t) = \\frac{8A}{\\pi^2} \\sum_{k=1,3,5,\\dots}^{2N-1} \\frac{(-1)^{(k-1)/2}}{k^2} \\sin(k \\omega_0 t)"
            gibbs_note = "Continuous everywhere: Rapid 1/k² harmonic decay; no Gibbs overshoot occurs."

            for idx, k in enumerate(range(1, 2 * req.harmonics, 2)):
                sign = (-1) ** ((k - 1) // 2)
                b_k = (8 * amp * sign) / ((np.pi ** 2) * (k ** 2))
                coeffs.append({
                    "harmonic": k,
                    "magnitude": round(float(abs(b_k)), 4),
                    "phase": 0.0 if sign > 0 else round(np.pi, 3),
                    "term": f"\\frac{{8A}}{{{k}^2\\pi^2}} \\sin({k}\\omega_0 t)"
                })
                reconstructed += b_k * np.sin(k * omega0 * t_vals)

        elif req.waveform == "sawtooth":
            mod_t = (t_vals + period / 2) % period - period / 2
            exact = 2 * amp * (mod_t / period)
            formula_latex = "x(t) = \\frac{2A}{\\pi} \\sum_{n=1}^N \\frac{(-1)^{n+1}}{n} \\sin(n \\omega_0 t)"
            gibbs_note = "Contains step discontinuities: Demonstrates 1/n harmonic decay and persistent Gibbs ripples at period boundaries."

            for n in range(1, req.harmonics + 1):
                b_n = (2 * amp * ((-1) ** (n + 1))) / (np.pi * n)
                coeffs.append({
                    "harmonic": n,
                    "magnitude": round(float(abs(b_n)), 4),
                    "phase": 0.0 if b_n >= 0 else round(np.pi, 3),
                    "term": f"\\frac{{2A}}{{{n}\\pi}} \\sin({n}\\omega_0 t)"
                })
                reconstructed += b_n * np.sin(n * omega0 * t_vals)
        else:
            return {"error": "Unsupported waveform. Choose square, triangle, or sawtooth."}

        mse = float(np.mean((exact - reconstructed) ** 2))

        return {
            "success": True,
            "waveform": req.waveform,
            "harmonics_count": len(coeffs),
            "fundamental_freq": req.fundamental_freq,
            "amplitude": req.amplitude,
            "formula_latex": formula_latex,
            "gibbs_note": gibbs_note,
            "mse_error": round(mse, 5),
            "coefficients": coeffs,
            "plot_points": [
                {"t": round(float(t), 4), "exact": round(float(ex), 4), "reconstructed": round(float(rec), 4)}
                for t, ex, rec in zip(t_vals, exact, reconstructed)
            ]
        }
    except Exception as e:
        return _handle_error("Fourier analysis error", e)


# ==========================================
# 12. RULE-BASED + SYMPY MATH ASSISTANT
# ==========================================

class AIAnalyzeRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    persona: str = Field(default="ada")
    level: str = Field(default="undergraduate")
    active_formula: str | None = None
    active_module: str | None = None


@app.post("/ai/analyze")
def ai_analyze_math(req: AIAnalyzeRequest):
    return analyze_math_query(req)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
