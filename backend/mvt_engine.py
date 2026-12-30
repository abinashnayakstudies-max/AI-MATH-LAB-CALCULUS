"""PyTorch MVTModelV4 loader, feature extraction, and Brent numerical MVT solver."""

import os
import numpy as np
import sympy as sp
import torch
import torch.nn as nn
from scipy.optimize import brentq
from math_parser import x


class MVTModelV4(nn.Module):
    def __init__(self):
        super().__init__()
        self.network = nn.Sequential(
            nn.Linear(102, 128), nn.ReLU(),
            nn.Linear(128, 64), nn.ReLU(),
            nn.Linear(64, 32), nn.ReLU(),
            nn.Linear(32, 1), nn.Sigmoid()
        )
    def forward(self, x):
        return self.network(x)

model = MVTModelV4()
MODEL_PATH = os.path.join(os.path.dirname(__file__), "models", "mvt_model_v4.pt")
MODEL_AVAILABLE = False

if os.path.exists(MODEL_PATH):
    try:
        model.load_state_dict(torch.load(MODEL_PATH, map_location="cpu", weights_only=True))
        model.eval()
        MODEL_AVAILABLE = True
    except Exception as e:
        print(f"Warning: could not load PyTorch model: {e}")


def find_mvt_points(expr, derivative, a, b, grid_size=300):
    f = sp.lambdify(x, expr, "numpy")
    df = sp.lambdify(x, derivative, "numpy")
    secant_slope = float((f(b) - f(a)) / (b - a))

    def equation(z):
        try:
            return float(df(z) - secant_slope)
        except Exception:
            return float("nan")

    grid = np.linspace(a, b, grid_size)
    values = np.asarray([equation(z) for z in grid], dtype=float)
    roots = []

    for i in range(len(grid) - 1):
        y1, y2 = values[i], values[i + 1]
        if not np.isfinite(y1) or not np.isfinite(y2):
            continue
        if abs(y1) < 1e-10:
            roots.append(float(grid[i]))
        elif y1 * y2 < 0:
            try:
                root = brentq(equation, grid[i], grid[i + 1])
                if a < root < b:
                    roots.append(float(root))
            except (ValueError, RuntimeError, ZeroDivisionError, OverflowError):
                pass

    unique_roots = []
    for r in roots:
        if not any(abs(r - u) < 1e-6 for u in unique_roots):
            unique_roots.append(r)
    return unique_roots, secant_slope, f, df


def create_v4_features(expr, derivative, a, b):
    f = sp.lambdify(x, expr, "numpy")
    df = sp.lambdify(x, derivative, "numpy")
    x_grid = np.linspace(a, b, 50)
    f_values = np.asarray(f(x_grid), dtype=float)
    df_values = np.asarray(df(x_grid), dtype=float)

    if not np.all(np.isfinite(f_values)):
        raise ValueError("Function produced non-finite values in this interval.")
    if not np.all(np.isfinite(df_values)):
        raise ValueError("Derivative produced non-finite values in this interval.")

    f_std = np.std(f_values)
    df_std = np.std(df_values)
    if f_std < 1e-10 or df_std < 1e-10:
        raise ValueError("Function variation is too small.")

    f_values = (f_values - np.mean(f_values)) / f_std
    df_values = (df_values - np.mean(df_values)) / df_std

    features = np.concatenate([f_values, df_values, [a, b]])
    if len(features) != 102:
        raise ValueError(f"Expected 102 features, got {len(features)}")
    return features


def predict_ml_c(expr, derivative, a, b):
    if not MODEL_AVAILABLE:
        raise RuntimeError("PyTorch model was not loaded.")
    features = create_v4_features(expr, derivative, a, b)
    tensor = torch.tensor(features, dtype=torch.float32).unsqueeze(0)
    with torch.no_grad():
        relative_c = model(tensor).item()
    c_ml = a + relative_c * (b - a)
    return c_ml, relative_c
