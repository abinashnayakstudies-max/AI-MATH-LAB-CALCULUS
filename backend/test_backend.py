import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi.testclient import TestClient
from app import app

client = TestClient(app)

def test_root():
    r = client.get("/")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "online"
    print("[PASS] Root endpoint:", data["service"])

def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    print("[PASS] Health endpoint OK")

def test_implicit_multiplication_and_mvt():
    r = client.post("/mvt", json={"expression": "x^2", "a": -2.0, "b": 3.0})
    assert r.status_code == 200
    data = r.json()
    assert "canonical_c" in data
    print(f"[PASS] MVT: canonical_c={data['canonical_c']}, residual={data['numerical_residual']}")

    r2 = client.post("/mvt", json={"expression": "2x^2 - 4x + 1", "a": 0.0, "b": 4.0})
    assert r2.status_code == 200
    data2 = r2.json()
    assert "canonical_c" in data2
    print(f"[PASS] MVT with implicit multiplication '2x^2 - 4x + 1': c={data2['canonical_c']}")

def test_calculus():
    r = client.post("/calculus", json={"expression": "3x^3 - 2x", "operation": "differentiate", "order": 1})
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    print(f"[PASS] Calculus differentiation '3x^3 - 2x': result={data['result']}")

    r2 = client.post("/calculus", json={"expression": "sin(2x)", "operation": "integrate", "order": 1})
    assert r2.status_code == 200
    data2 = r2.json()
    assert data2["success"] is True
    print(f"[PASS] Calculus integration 'sin(2x)': result={data2['result']}")

    r3 = client.post("/calculus", json={"expression": "x^2", "operation": "definite_integral", "a": 0.0, "b": 3.0})
    assert r3.status_code == 200
    data3 = r3.json()
    assert data3["success"] is True
    print(f"[PASS] Calculus definite integral 'x^2' on [0, 3]: result={data3['result']}")

def test_limits():
    r = client.post("/limits", json={"expression": "sin(x)/x", "point": "0", "operation": "limit", "direction": "both"})
    assert r.status_code == 200
    data = r.json()
    assert data["result"] == "1"
    print(f"[PASS] Limit sin(x)/x as x->0: {data['result']}")

def test_critical_points():
    r = client.post("/critical-points", json={"expression": "x^3 - 3x", "a": -2.0, "b": 2.0})
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    print(f"[PASS] Critical points 'x^3 - 3x': found {data['number_of_critical_points']} points, max={data['global_maximum']}, min={data['global_minimum']}")

def test_taylor():
    r = client.post("/taylor", json={"expression": "sin(x)", "point": 0.0, "order": 5})
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    print(f"[PASS] Taylor series sin(x) at 0 (order 5): {data['polynomial']}")
    assert len(data["terms"]) > 0

def test_riemann_sum():
    r = client.post("/riemann-sum", json={"expression": "x^2", "a": 0.0, "b": 3.0, "n": 6, "method": "midpoint"})
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    print(f"[PASS] Riemann sum midpoint n=6: sum={data['riemann_sum']}, exact={data['exact_integral']}, error={data['error']}")
    assert len(data["rectangles"]) == 6

def test_signals_generate():
    r = client.post("/signals/generate", json={
        "signal_type": "step",
        "domain": "continuous",
        "time_start": -3.0,
        "time_end": 3.0,
        "amplitude": 1.0,
        "time_shift": 1.0,
        "time_scaling": 2.0,
        "time_reversal": False,
        "amp_scale": 1.5
    })
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    assert len(data["original_samples"]) > 0
    assert len(data["transformed_samples"]) > 0
    print(f"[PASS] Signals Generate step: base={data['base_latex']}, transformed={data['transformed_latex']}")

def test_signals_convolution():
    r = client.post("/signals/convolution", json={
        "preset_x": "rect",
        "preset_h": "rect",
        "domain": "discrete",
        "current_shift": 2.0
    })
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    assert len(data["output_points"]) > 0
    print(f"[PASS] Discrete Convolution rect*rect: instant={data['instant_value']} at n={data['current_shift']}")

def test_practice_mode():
    r = client.get("/practice/problems?category=calculus")
    assert r.status_code == 200
    probs = r.json()["problems"]
    assert len(probs) > 0
    p0 = probs[0]
    print(f"[PASS] Practice Problems: fetched {len(probs)} calculus problems, first={p0['id']}")

    r2 = client.post("/practice/verify", json={"problem_id": p0["id"], "selected_index": p0["correct_index"]})
    assert r2.status_code == 200
    res = r2.json()
    assert res["is_correct"] is True
    assert len(res["steps"]) > 0
    print("[PASS] Practice Verify: verified answer correctly with step-by-step breakdown")

def test_signals_lti():
    r = client.post("/signals/lti", json={"system_id": "accumulator", "domain": "discrete"})
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    assert data["system"]["linear"] is True
    assert data["system"]["stable"] is False
    print(f"[PASS] LTI System Analyzer: {data['system']['name']}, Linear={data['system']['linear']}, Stable={data['system']['stable']}")

def test_security_and_limits():
    # 1. Exponent magnitude limit must actually reject x^1000
    r_exp = client.post("/calculus", json={"expression": "x^1000", "operation": "differentiate", "order": 1})
    assert r_exp.status_code == 200
    assert "error" in r_exp.json()
    assert "exponent" in r_exp.json()["error"].lower()
    print("[PASS] Security: exponent limit rejected x^1000:", r_exp.json()["error"])

    # 2. Custom signals accept safe AST expressions with t and n
    r_sig = client.post("/signals/generate", json={
        "signal_type": "custom",
        "custom_expression": "sin(2*t) + 0.5*rect(t)",
        "domain": "continuous",
        "time_start": -2.0,
        "time_end": 2.0,
    })
    assert r_sig.status_code == 200
    assert r_sig.json()["success"] is True
    assert any(abs(s["y"]) > 0.1 for s in r_sig.json()["original_samples"])
    print("[PASS] Security: custom signal AST evaluated sin(2*t) + 0.5*rect(t)")

    # 3. Malicious payloads must not execute code (must yield 0.0 / rejected safely)
    payloads = [
        "__import__('os').system('echo PWNED')",
        "().__class__.__base__.__subclasses__()",
        "t^500"
    ]
    for p in payloads:
        r_bad = client.post("/signals/generate", json={
            "signal_type": "custom",
            "custom_expression": p,
            "domain": "continuous",
            "time_start": -1.0,
            "time_end": 1.0,
        })
        assert r_bad.status_code == 200
        assert all(s["y"] == 0.0 for s in r_bad.json()["original_samples"])
    print("[PASS] Security: malicious custom signal payloads safely blocked via AST")

    # 4. Direct helper raises ValueError on unsafe expressions
    from app import safe_eval_signal_expression
    for bad in ["__import__('os')", "t^101", "open('x')"]:
        try:
            safe_eval_signal_expression(bad, 1.0)
            raise AssertionError(f"Expected ValueError for {bad}")
        except ValueError:
            pass
    print("[PASS] Security: safe_eval_signal_expression raises ValueError on unsafe inputs")

def test_edge_cases_and_custom_convolution():
    # Invalid bounds a >= b
    r_bad = client.post("/mvt", json={"expression": "x^2", "a": 3.0, "b": 1.0})
    assert r_bad.status_code == 200
    assert "error" in r_bad.json()
    print("[PASS] Edge case: MVT rejects a >= b")

    # Constant function (no variation) should not crash
    r_const = client.post("/mvt", json={"expression": "5", "a": 0.0, "b": 2.0})
    assert r_const.status_code == 200
    assert "canonical_c" in r_const.json() or "error" in r_const.json()
    print("[PASS] Edge case: MVT handles constant function without 500")

    # Discontinuous 1/x on [-1, 1] handled safely without 500
    r_disc = client.post("/mvt", json={"expression": "1/x", "a": -1.0, "b": 1.0})
    assert r_disc.status_code == 200
    assert "canonical_c" in r_disc.json() or "error" in r_disc.json()
    print("[PASS] Edge case: MVT handles discontinuous 1/x safely")

    # Non-differentiable abs(x) on [-1, 1] handled safely without 500
    r_abs = client.post("/mvt", json={"expression": "abs(x)", "a": -1.0, "b": 1.0})
    assert r_abs.status_code == 200
    assert "canonical_c" in r_abs.json() or "error" in r_abs.json()
    print("[PASS] Edge case: MVT handles non-differentiable abs(x) safely")

    # Custom convolution expressions via safe AST
    r_cc = client.post("/signals/convolution", json={
        "preset_x": "custom",
        "preset_h": "custom",
        "custom_x": "rect(t/2)",
        "custom_h": "rect(t/2)",
        "domain": "continuous",
        "current_shift": 0.0
    })
    assert r_cc.status_code == 200
    cc = r_cc.json()
    assert cc["success"] is True
    assert abs(cc["instant_value"] - 2.0) < 0.2
    print(f"[PASS] Custom AST Convolution rect(t/2)*rect(t/2): instant={cc['instant_value']}")

    # Malicious custom convolution rejected safely
    r_mc = client.post("/signals/convolution", json={
        "preset_x": "custom",
        "preset_h": "rect",
        "custom_x": "__import__('os').system('echo PWNED')",
        "domain": "continuous",
        "current_shift": 0.0
    })
    assert r_mc.status_code == 200
    assert "error" in r_mc.json()
    print("[PASS] Security: malicious custom convolution payload safely rejected")

def test_signals_fourier():
    r = client.post("/signals/fourier", json={"waveform": "square", "harmonics": 5, "fundamental_freq": 1.0, "amplitude": 1.0})
    assert r.status_code == 200
    data = r.json()
    assert data["success"] is True
    assert len(data["coefficients"]) == 5
    assert len(data["plot_points"]) > 0
    print(f"[PASS] Fourier Series square wave: harmonics={len(data['coefficients'])}, MSE={data['mse_error']}")

def test_review_regressions():
    # 1. /ai/analyze route is registered and Euler's formula has no tab corruption in \theta
    paths = {route.path for route in app.routes}
    assert "/ai/analyze" in paths, "/ai/analyze route missing from FastAPI app"
    r_ai = client.post("/ai/analyze", json={"message": "explain euler's formula", "persona": "ada", "level": "undergraduate"})
    assert r_ai.status_code == 200
    ai_json = r_ai.json()
    reply_text = str(ai_json)
    assert "\t" not in reply_text, f"Tab corruption found in /ai/analyze response: {reply_text!r}"
    print("[PASS] Regression: /ai/analyze registered and free of tab corruption")

    # 2. /function-value rejects NaN/Inf and out-of-range x with 422
    r_inf = client.post("/function-value", json={"expression": "x^2", "x": 1e9})
    assert r_inf.status_code == 422
    print("[PASS] Regression: /function-value enforces finite bounds")

    # 3. Chained integer power tower rejected safely
    r_pow = client.post("/calculus", json={"expression": "(((10^100)^100)^100)", "operation": "differentiate", "order": 1})
    assert r_pow.status_code == 200
    assert "error" in r_pow.json()
    print("[PASS] Regression: chained power tower rejected:", r_pow.json()["error"])

    # 4. Limits: 1/x^2 as x -> 0 should return +oo (not indeterminate from oo - oo)
    r_lim = client.post("/limits", json={"expression": "1/x^2", "point": "0", "operation": "limit", "direction": "both"})
    assert r_lim.status_code == 200
    assert "oo" in r_lim.json().get("result", "") or "∞" in r_lim.json().get("result", "") or "inf" in r_lim.json().get("result", "").lower()
    print("[PASS] Regression: limit 1/x^2 as x->0 =", r_lim.json().get("result"))

    # 5. Scientific notation + spaced 2 e^x parsed cleanly
    r_sci = client.post("/function-value", json={"expression": "1e-5*x", "x": 1e5})
    assert r_sci.status_code == 200
    assert abs(r_sci.json()["value"] - 1.0) < 1e-6
    r_exp_sp = client.post("/function-value", json={"expression": "2 e^x", "x": 0.0})
    assert r_exp_sp.status_code == 200
    assert abs(r_exp_sp.json()["value"] - 2.0) < 1e-6
    print("[PASS] Regression: scientific notation 1e-5*x and spaced '2 e^x' OK")

    # 6. Signals generate rejects time_start >= time_end
    r_rng = client.post("/signals/generate", json={
        "signal_type": "step", "domain": "continuous", "time_start": 3.0, "time_end": 1.0
    })
    assert r_rng.status_code == 200
    assert "error" in r_rng.json()
    print("[PASS] Regression: signals/generate rejects time_start >= time_end")

    # 7. Discrete convolution does not silently clip output to [-10, 10]
    r_conv = client.post("/signals/convolution", json={
        "preset_x": "rect", "preset_h": "rect", "domain": "discrete", "current_shift": 0.0
    })
    assert r_conv.status_code == 200
    out_ns = [pt["n"] for pt in r_conv.json()["output_points"]]
    assert min(out_ns) <= -11 and max(out_ns) >= 11, f"Expected full range beyond [-10, 10], got [{min(out_ns)}, {max(out_ns)}]"
    print(f"[PASS] Regression: discrete convolution range unclipped [{min(out_ns)}, {max(out_ns)}]")

    # 8. Signal AST rejects overly complex expressions (> 120 nodes)
    from math_parser import safe_eval_signal_expression
    try:
        safe_eval_signal_expression("+".join(["t"] * 65), 1.0)
        raise AssertionError("Expected ValueError for overly complex signal expression")
    except ValueError:
        pass
    print("[PASS] Regression: signal AST node cap enforced")

    # 9. Security headers present on responses
    r_hdr = client.get("/health")
    assert r_hdr.headers.get("x-content-type-options") == "nosniff"
    assert r_hdr.headers.get("x-frame-options") == "DENY"
    assert r_hdr.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    print("[PASS] Security: HTTP security headers verified")

    # 10. Oversized POST body rejected with 413
    r_big = client.post("/calculus", content=b" " * 70_000, headers={"Content-Type": "application/json", "Content-Length": "70000"})
    assert r_big.status_code == 413
    print("[PASS] Security: oversized POST body rejected with 413")

    # 11. Unbounded/Inf values rejected across Calculus, Taylor, Riemann, Convolution
    assert client.post("/calculus", json={"expression": "x^2", "operation": "definite_integral", "a": 1e9, "b": 2}).status_code == 422
    assert client.post("/taylor", json={"expression": "sin(x)", "point": 1e9, "order": 3}).status_code == 422
    assert client.post("/riemann-sum", json={"expression": "x^2", "a": 0, "b": 1e9, "n": 10}).status_code == 422
    assert client.post("/signals/convolution", json={"preset_x": "rect", "preset_h": "rect", "current_shift": 1e6}).status_code == 422
    print("[PASS] Security: finite bounds enforced on Calculus/Taylor/Riemann/Convolution")

    # 12. Sliding-window rate limiter enforces 429 cleanly
    import app as app_mod
    orig_limit = app_mod.RATE_LIMIT_PER_MINUTE
    try:
        app_mod.RATE_LIMIT_PER_MINUTE = 3
        with app_mod._rate_lock:
            app_mod._rate_buckets.clear()
        for _ in range(3):
            assert client.post("/function-value", json={"expression": "x", "x": 1.0}).status_code == 200
        r_rl = client.post("/function-value", json={"expression": "x", "x": 1.0})
        assert r_rl.status_code == 429
        assert r_rl.headers.get("retry-after") == "60"
        print("[PASS] Security: sliding-window rate limiter returned 429 with Retry-After")
    finally:
        app_mod.RATE_LIMIT_PER_MINUTE = orig_limit
        with app_mod._rate_lock:
            app_mod._rate_buckets.clear()

    # 13. Bounded compute timeout decorator returns 504 on slow call
    orig_timeout = app_mod.COMPUTE_TIMEOUT_SEC
    try:
        app_mod.COMPUTE_TIMEOUT_SEC = 0.05
        import time as _time
        @app_mod._with_compute_timeout("SlowTest")
        def _slow():
            _time.sleep(0.25)
            return {"ok": True}
        resp_timeout = _slow()
        assert resp_timeout.status_code == 504
        print("[PASS] Reliability: compute timeout decorator returned 504 cleanly")
    finally:
        app_mod.COMPUTE_TIMEOUT_SEC = orig_timeout
        _time.sleep(0.25)

if __name__ == "__main__":
    test_root()
    test_health()
    test_implicit_multiplication_and_mvt()
    test_calculus()
    test_limits()
    test_critical_points()
    test_taylor()
    test_riemann_sum()
    test_signals_generate()
    test_signals_convolution()
    test_signals_lti()
    test_signals_fourier()
    test_practice_mode()
    test_security_and_limits()
    test_edge_cases_and_custom_convolution()
    test_review_regressions()
    print("\nALL BACKEND UNIT TESTS (CALCULUS + SIGNALS + FOURIER + LTI + PRACTICE + SECURITY + EDGE CASES + REGRESSIONS) PASSED WITH 100% SUCCESS!")
