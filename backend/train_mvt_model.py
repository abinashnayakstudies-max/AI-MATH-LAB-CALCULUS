"""
Reproducible data generation, training, and unseen-function evaluation for MVTModelV4.

Usage:
  # Evaluate the existing backend/models/mvt_model_v4.pt against a midpoint baseline:
  python backend/train_mvt_model.py --eval-only

  # Train a fresh model, evaluate on unseen test functions, and save metrics + weights:
  python backend/train_mvt_model.py --epochs 80 --samples 2400 --save
"""

import argparse
import json
import os
import random
import sys
import numpy as np
import sympy as sp
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BACKEND_DIR)

from math_parser import x
from mvt_engine import MVTModelV4, MODEL_PATH, create_v4_features, find_mvt_points

METRICS_PATH = os.path.join(BACKEND_DIR, "models", "mvt_metrics.json")

# Held-out unseen function templates NEVER used during training
UNSEEN_TEST_SPECS = [
    # Polynomials (higher/mixed degrees & shifted)
    ("0.3*x**3 - 1.2*x**2 + 0.5*x + 2", -2.0, 4.0, "poly"),
    ("x**4 - 3*x**2 + x", -1.5, 2.5, "poly"),
    ("-0.5*x**3 + 2*x - 1", -3.0, 1.0, "poly"),
    ("x**5 - 5*x**3 + 4*x", -1.2, 1.8, "poly"),
    ("0.2*x**4 + 0.5*x**3 - x**2", -2.0, 2.0, "poly"),
    ("2*x**3 - 7*x**2 + 3*x + 5", 0.0, 3.0, "poly"),
    # Exponentials & logarithmic
    ("exp(0.6*x)", -1.0, 3.0, "exp"),
    ("exp(-0.5*x) + 0.3*x", -2.0, 4.0, "exp"),
    ("x*exp(-0.4*x)", 0.0, 4.0, "exp"),
    ("log(x + 2)", -1.0, 5.0, "log"),
    ("log(x**2 + 1)", -1.0, 4.0, "log"),
    # Trigonometric & mixed
    ("sin(x) + 0.4*x", 0.0, 3.5, "trig"),
    ("cos(0.8*x) - 0.2*x", -1.0, 3.0, "trig"),
    ("x*sin(0.7*x)", 0.0, 3.5, "trig"),
    ("exp(0.25*x)*cos(x)", 0.0, 2.5, "mixed"),
    ("sqrt(x + 3)", -2.0, 6.0, "radical"),
    ("1 / (x + 3)", -2.0, 3.0, "rational"),
    # Out-of-distribution (OOD) families NEVER sampled during training
    ("tanh(0.9*x)", -1.5, 3.5, "ood"),
    ("sinh(0.5*x)", -1.0, 3.0, "ood"),
    ("cosh(0.6*x)", -0.8, 2.8, "ood"),
    ("atan(x)", -0.5, 4.5, "ood"),
    ("atan(2*x - 1)", -1.0, 3.0, "ood"),
    ("1 / (1 + exp(-x))", -2.0, 4.0, "ood"),          # Logistic sigmoid
    ("exp(-0.5*x**2)", -0.5, 2.5, "ood"),             # Gaussian
    ("x*exp(-0.3*x**2)", -0.5, 2.2, "ood"),           # Gaussian derivative
    ("sqrt(x**2 + 0.25)", -1.0, 3.0, "ood"),          # Smooth |x|
    ("x*log(x + 2)", -1.0, 4.0, "ood"),               # Entropy-like product
    ("log(cosh(x))", -1.0, 3.0, "ood"),               # Softplus-like
    ("log(1 + exp(x))", -2.0, 3.0, "ood"),            # Softplus
    ("tanh(x) + 0.25*x", -1.5, 2.5, "ood"),           # Hyperbolic + linear
    ("sin(0.5*x**2)", 0.2, 2.4, "ood"),               # Fresnel-like chirp
    ("atan(x) + 0.2*x**2", -1.0, 3.0, "ood"),         # Mixed inv-trig
    ("asin(0.4*x)", -1.0, 2.0, "ood"),                # Inverse sine
    ("acos(0.4*x)", -1.2, 1.8, "ood"),                # Inverse cosine
    ("exp(-x**2) + 0.3*tanh(x)", -1.0, 2.0, "ood"),   # Composite OOD
    ("sinh(0.4*x) - 0.15*x**2", -1.0, 3.0, "ood"),    # Hyperbolic - quad
    ("log(1 + exp(0.8*x)) - 0.3*x", -2.0, 3.5, "ood"),# Shifted softplus
    # Additional varied intervals on familiar families
    ("exp(0.9*x)", 0.0, 2.5, "exp"),
    ("x**3 + 0.5*x**2 - 2*x", -1.0, 3.0, "poly"),
    ("x**4 - x", 0.0, 2.0, "poly"),
    ("sin(1.2*x) + cos(0.5*x)", -0.5, 2.0, "trig"),
    ("log(2*x + 5)", -2.0, 4.0, "log"),
    ("sqrt(2*x + 4)", -1.5, 5.0, "radical"),
    ("1 / (x**2 + 1)", 0.2, 3.0, "rational"),
    ("exp(-0.7*x)", -1.0, 3.5, "exp"),
    ("0.4*x**3 + 1.5*x**2", -2.5, 0.5, "poly"),
    ("cos(x) + 0.5*sin(x)", 0.0, 2.8, "trig"),
    ("x**2.0 + exp(0.5*x)", -1.0, 2.5, "mixed"),
    ("log(x + 4) - 0.1*x**2", -2.0, 5.0, "mixed"),
]


def sample_random_function(rng: random.Random):
    family = rng.choice(["poly3", "poly4", "exp", "log", "trig", "rational", "radical", "mixed"])
    if family == "poly3":
        a3 = rng.uniform(-1.5, 1.5)
        a2 = rng.uniform(-3.0, 3.0)
        a1 = rng.uniform(-3.0, 3.0)
        a0 = rng.uniform(-2.0, 2.0)
        expr = a3 * x**3 + a2 * x**2 + a1 * x + a0
        lo = rng.uniform(-3.0, 1.0)
        hi = lo + rng.uniform(1.0, 4.5)
    elif family == "poly4":
        a4 = rng.uniform(-0.8, 0.8)
        a3 = rng.uniform(-1.0, 1.0)
        a2 = rng.uniform(-2.5, 2.5)
        a1 = rng.uniform(-2.0, 2.0)
        expr = a4 * x**4 + a3 * x**3 + a2 * x**2 + a1 * x
        lo = rng.uniform(-2.5, 0.5)
        hi = lo + rng.uniform(1.0, 3.5)
    elif family == "exp":
        k = rng.uniform(-1.0, 1.0)
        if abs(k) < 0.15:
            k = 0.4
        c1 = rng.uniform(0.3, 2.0)
        c2 = rng.uniform(-1.0, 1.0)
        expr = c1 * sp.exp(k * x) + c2 * x
        lo = rng.uniform(-2.0, 1.0)
        hi = lo + rng.uniform(1.2, 4.0)
    elif family == "log":
        shift = rng.uniform(1.5, 6.0)
        scale = rng.uniform(0.5, 2.5)
        expr = scale * sp.log(x + shift)
        lo = rng.uniform(-shift + 0.5, 1.0)
        hi = lo + rng.uniform(1.5, 5.0)
    elif family == "trig":
        w = rng.uniform(0.4, 1.6)
        amp = rng.uniform(0.5, 2.5)
        slope = rng.uniform(-1.0, 1.0)
        expr = (amp * sp.sin(w * x) if rng.random() < 0.5 else amp * sp.cos(w * x)) + slope * x
        lo = rng.uniform(-2.0, 1.0)
        hi = lo + rng.uniform(1.0, 3.5)
    elif family == "rational":
        s = rng.uniform(2.0, 6.0)
        k = rng.uniform(0.5, 2.0)
        expr = k / (x + s)
        lo = rng.uniform(-s + 0.6, 1.0)
        hi = lo + rng.uniform(1.5, 4.5)
    elif family == "radical":
        s = rng.uniform(2.0, 6.0)
        expr = sp.sqrt(x + s)
        lo = rng.uniform(-s + 0.4, 1.0)
        hi = lo + rng.uniform(1.5, 5.0)
    else:
        w = rng.uniform(0.5, 1.4)
        k = rng.uniform(-0.4, 0.4)
        expr = sp.exp(k * x) * sp.sin(w * x)
        lo = rng.uniform(-1.5, 0.5)
        hi = lo + rng.uniform(1.0, 3.0)
    return expr, round(lo, 3), round(hi, 3), family


def build_sample(expr, a: float, b: float):
    derivative = sp.diff(expr, x)
    points, secant_slope, _, df = find_mvt_points(expr, derivative, a, b, grid_size=250)
    if not points:
        return None
    midpoint = 0.5 * (a + b)
    canonical_c = min(points, key=lambda c: abs(c - midpoint))
    rel_c = (canonical_c - a) / (b - a)
    if not (0.0 < rel_c < 1.0):
        return None
    feats = create_v4_features(expr, derivative, a, b)
    return feats, float(rel_c), float(canonical_c), float(secant_slope), df


def generate_dataset(n_samples: int, seed: int = 42):
    rng = random.Random(seed)
    X_list, y_list = [], []
    attempts = 0
    while len(X_list) < n_samples and attempts < n_samples * 6:
        attempts += 1
        try:
            expr, a, b, _ = sample_random_function(rng)
            sample = build_sample(expr, a, b)
            if sample is None:
                continue
            feats, rel_c, _, _, _ = sample
            X_list.append(feats)
            y_list.append(rel_c)
        except Exception:
            continue
    return np.asarray(X_list, dtype=np.float32), np.asarray(y_list, dtype=np.float32)


def evaluate_on_unseen(net: nn.Module):
    net.eval()
    rows = []
    for expr_str, a, b, family in UNSEEN_TEST_SPECS:
        try:
            expr = sp.sympify(expr_str)
            sample = build_sample(expr, a, b)
            if sample is None:
                continue
            feats, true_rel, true_c, secant_slope, df = sample
            with torch.no_grad():
                pred_rel = float(net(torch.tensor(feats, dtype=torch.float32).unsqueeze(0)).item())
            pred_c = a + pred_rel * (b - a)
            mid_rel = 0.5
            mid_c = a + mid_rel * (b - a)

            # Smarter baseline: coarse 10-point derivative grid search
            grid10 = np.linspace(a, b, 12)[1:-1]
            grid_errs = [abs(float(df(gx)) - secant_slope) if np.isfinite(df(gx)) else float("inf") for gx in grid10]
            grid_c = float(grid10[int(np.argmin(grid_errs))])
            grid_rel = (grid_c - a) / (b - a)

            model_rel_err = abs(pred_rel - true_rel)
            mid_rel_err = abs(mid_rel - true_rel)
            grid_rel_err = abs(grid_rel - true_rel)
            model_abs_err = abs(pred_c - true_c)
            mid_abs_err = abs(mid_c - true_c)
            model_res = abs(float(df(pred_c)) - secant_slope)
            mid_res = abs(float(df(mid_c)) - secant_slope)
            grid_res = abs(float(df(grid_c)) - secant_slope)
            if not (np.isfinite(model_res) and np.isfinite(mid_res) and np.isfinite(grid_res)):
                continue

            rows.append({
                "expr": expr_str,
                "family": family,
                "a": a,
                "b": b,
                "true_rel_c": round(true_rel, 5),
                "model_rel_c": round(pred_rel, 5),
                "model_rel_err": model_rel_err,
                "midpoint_rel_err": mid_rel_err,
                "grid10_rel_err": grid_rel_err,
                "model_abs_err": model_abs_err,
                "midpoint_abs_err": mid_abs_err,
                "model_residual": model_res,
                "midpoint_residual": mid_res,
                "grid10_residual": grid_res,
                "model_beats_midpoint": model_rel_err < mid_rel_err,
                "model_beats_grid10": model_rel_err < grid_rel_err,
            })
        except Exception:
            continue

    n = len(rows)
    assert n > 0, "No unseen test samples evaluated."
    ood_families = {"ood"}

    def _agg(subset):
        if not subset:
            return None
        m_r = np.array([r["model_rel_err"] for r in subset])
        b_r = np.array([r["midpoint_rel_err"] for r in subset])
        g_r = np.array([r["grid10_rel_err"] for r in subset])
        m_a = np.array([r["model_abs_err"] for r in subset])
        b_a = np.array([r["midpoint_abs_err"] for r in subset])
        m_res = np.array([r["model_residual"] for r in subset])
        b_res = np.array([r["midpoint_residual"] for r in subset])
        g_res = np.array([r["grid10_residual"] for r in subset])
        wins_m = sum(1 for r in subset if r["model_beats_midpoint"])
        wins_g = sum(1 for r in subset if r["model_beats_grid10"])
        return {
            "n": len(subset),
            "model_relative_mae": round(float(np.mean(m_r)), 5),
            "model_relative_rmse": round(float(np.sqrt(np.mean(m_r**2))), 5),
            "midpoint_relative_mae": round(float(np.mean(b_r)), 5),
            "midpoint_relative_rmse": round(float(np.sqrt(np.mean(b_r**2))), 5),
            "grid10_relative_mae": round(float(np.mean(g_r)), 5),
            "grid10_relative_rmse": round(float(np.sqrt(np.mean(g_r**2))), 5),
            "model_absolute_mae": round(float(np.mean(m_a)), 5),
            "midpoint_absolute_mae": round(float(np.mean(b_a)), 5),
            "model_median_residual": round(float(np.median(m_res)), 5),
            "midpoint_median_residual": round(float(np.median(b_res)), 5),
            "grid10_median_residual": round(float(np.median(g_res)), 5),
            "mae_reduction_vs_midpoint_pct": round(float((1 - np.mean(m_r) / np.mean(b_r)) * 100), 2),
            "mae_reduction_vs_grid10_pct": round(float((1 - np.mean(m_r) / np.mean(g_r)) * 100), 2),
            "win_rate_vs_midpoint_pct": round(float(wins_m / len(subset) * 100), 1),
            "win_rate_vs_grid10_pct": round(float(wins_g / len(subset) * 100), 1),
        }

    overall = _agg(rows)
    in_family = _agg([r for r in rows if r["family"] not in ood_families])
    ood = _agg([r for r in rows if r["family"] in ood_families])

    summary = {
        "n_unseen_functions": overall["n"],
        **{k: v for k, v in overall.items() if k != "n"},
        "note": (
            "Split reports held-out expressions from familiar training families "
            "(poly, exp, log, trig, rational, radical, mixed) separately from "
            "20 out-of-distribution (OOD) functions (tanh, sinh, cosh, atan, asin, "
            "acos, sigmoid, Gaussian, softplus, smooth |x|, entropy, Fresnel-like chirp)."
        ),
        "breakdown": {
            "held_out_familiar_families": in_family,
            "ood_unseen_families": ood,
        },
        "sample_results": [
            {
                "expr": r["expr"],
                "family": r["family"],
                "interval": [r["a"], r["b"]],
                "true_rel_c": r["true_rel_c"],
                "model_rel_c": r["model_rel_c"],
                "model_rel_err": round(r["model_rel_err"], 4),
                "midpoint_rel_err": round(r["midpoint_rel_err"], 4),
                "grid10_rel_err": round(r["grid10_rel_err"], 4),
            }
            for r in rows[:10]
        ],
    }
    return summary


def train_model(X: np.ndarray, y: np.ndarray, epochs: int, seed: int = 42):
    torch.manual_seed(seed)
    np.random.seed(seed)
    split = int(0.85 * len(X))
    X_tr, y_tr = X[:split], y[:split]
    X_val, y_val = X[split:], y[split:]

    ds = TensorDataset(torch.tensor(X_tr), torch.tensor(y_tr).unsqueeze(1))
    loader = DataLoader(ds, batch_size=64, shuffle=True)

    net = MVTModelV4()
    opt = torch.optim.Adam(net.parameters(), lr=1.5e-3, weight_decay=1e-5)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    loss_fn = nn.SmoothL1Loss(beta=0.05)

    best_val = float("inf")
    best_state = None
    xv_t = torch.tensor(X_val)
    yv_t = torch.tensor(y_val).unsqueeze(1)

    for epoch in range(1, epochs + 1):
        net.train()
        for bx, by in loader:
            opt.zero_grad()
            pred = net(bx)
            loss = loss_fn(pred, by)
            loss.backward()
            opt.step()
        scheduler.step()

        net.eval()
        with torch.no_grad():
            val_mae = float(torch.mean(torch.abs(net(xv_t) - yv_t)).item())
        if val_mae < best_val:
            best_val = val_mae
            best_state = {k: v.clone() for k, v in net.state_dict().items()}
        if epoch % 20 == 0 or epoch == epochs:
            print(f"Epoch {epoch:3d}/{epochs} | val_rel_MAE = {val_mae:.5f}")

    net.load_state_dict(best_state)
    return net, round(best_val, 5), len(X_tr), len(X_val)


def main():
    parser = argparse.ArgumentParser(description="Train & evaluate MVTModelV4 vs midpoint baseline")
    parser.add_argument("--eval-only", action="store_true", help="Evaluate existing mvt_model_v4.pt only")
    parser.add_argument("--samples", type=int, default=2000, help="Number of synthetic training samples")
    parser.add_argument("--epochs", type=int, default=80, help="Training epochs")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--save", action="store_true", help="Save trained weights and metrics JSON")
    args = parser.parse_args()

    if args.eval_only:
        net = MVTModelV4()
        net.load_state_dict(torch.load(MODEL_PATH, map_location="cpu", weights_only=True))
        metrics = evaluate_on_unseen(net)
        print(json.dumps(metrics, indent=2))
        if args.save:
            with open(METRICS_PATH, "w", encoding="utf-8") as f:
                json.dump(metrics, f, indent=2)
            print(f"Saved metrics to {METRICS_PATH}")
        return

    print(f"Generating {args.samples} synthetic MVT training samples (seed={args.seed})...")
    X, y = generate_dataset(args.samples, seed=args.seed)
    print(f"Generated {len(X)} valid samples.")

    net, val_mae, n_tr, n_val = train_model(X, y, epochs=args.epochs, seed=args.seed)
    metrics = evaluate_on_unseen(net)
    metrics["training"] = {
        "seed": args.seed,
        "epochs": args.epochs,
        "n_train": n_tr,
        "n_val": n_val,
        "best_val_relative_mae": val_mae,
    }
    print("\n=== Unseen Test Set Evaluation vs Midpoint Baseline ===")
    print(json.dumps(metrics, indent=2))

    if args.save:
        os.makedirs(os.path.dirname(MODEL_PATH), exist_ok=True)
        torch.save(net.state_dict(), MODEL_PATH)
        with open(METRICS_PATH, "w", encoding="utf-8") as f:
            json.dump(metrics, f, indent=2)
        print(f"Saved weights to {MODEL_PATH} and metrics to {METRICS_PATH}")


if __name__ == "__main__":
    main()
