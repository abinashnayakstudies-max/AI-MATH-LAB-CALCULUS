"""Safe AST-based math and custom-signal expression parsers (no eval/exec)."""

import ast
import operator
import re
import numpy as np
import sympy as sp

x = sp.Symbol("x")


def preprocess_expression(expression: str) -> str:
    """Preprocess math input: replace ^ with **, ln with log, and insert implicit multiplications."""
    expr = expression.strip()
    if not expr or len(expr) > 200:
        raise ValueError("Expression must contain 1–200 characters.")
    
    # Normalize ln to log
    expr = re.sub(r'\bln\b', 'log', expr)
    expr = expr.replace("^", "**")

    # Implicit multiplication conversions (preserve scientific notation like 1e-5 / 2.5E+3):
    # 1. Number directly before variable, constant, or function: 2x -> 2*x, 3sin(x) -> 3*sin(x), 4pi -> 4*pi
    expr = re.sub(
        r'(\d+(?:\.\d+)?)\s*([a-zA-Z_])',
        lambda m: m.group(0) if (m.group(2) in ("e", "E") and not any(c.isspace() for c in m.group(0))) else f"{m.group(1)}*{m.group(2)}",
        expr,
    )
    # Wait: re-handle explicit 2e^x / 2exp(x) / 2e followed by non-digit/non-sign:
    expr = re.sub(r'(\d+(?:\.\d+)?)([eE])(?![+-]?\d)', r'\1*\2', expr)
    # 2. Number or variable directly before open parenthesis: 2(x+1) -> 2*(x+1), x(x+1) -> x*(x+1)
    expr = re.sub(r'(\d+|\bx\b)\s*\(', r'\1*(', expr)
    # 3. Close parenthesis directly before number, variable, or function: (x+1)x -> (x+1)*x, (x+1)2 -> (x+1)*2
    expr = re.sub(r'\)\s*([0-9a-zA-Z])', r')*\1', expr)
    # 4. Close parenthesis directly before open parenthesis: (x+1)(x-1) -> (x+1)*(x-1)
    expr = re.sub(r'\)\s*\(', r')*(', expr)
    # 5. Variable x directly before a function call: x sin(x) -> x*sin(x)
    expr = re.sub(r'\b(x)\s*([a-zA-Z_]\w*)', r'\1*\2', expr)

    return expr


MAX_AST_NODES = 120


def parse_math_expression(expression: str):
    """Safely parse arithmetic and elementary functions using Python AST."""
    cleaned = preprocess_expression(expression)
    tree = ast.parse(cleaned, mode="eval")
    if sum(1 for _ in ast.walk(tree)) > MAX_AST_NODES:
        raise ValueError("Expression is too complex.")

    allowed_functions = {
        "sin": sp.sin, "cos": sp.cos, "tan": sp.tan,
        "asin": sp.asin, "acos": sp.acos, "atan": sp.atan,
        "sec": sp.sec, "csc": sp.csc, "cot": sp.cot,
        "exp": sp.exp, "log": sp.log, "sqrt": sp.sqrt,
        "abs": sp.Abs, "sinh": sp.sinh, "cosh": sp.cosh, "tanh": sp.tanh,
    }
    binary_ops = {
        ast.Add: operator.add, ast.Sub: operator.sub,
        ast.Mult: operator.mul, ast.Div: operator.truediv,
        ast.Pow: operator.pow,
    }
    unary_ops = {ast.UAdd: operator.pos, ast.USub: operator.neg}

    def visit(node):
        if isinstance(node, ast.Expression):
            return visit(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            return sp.Integer(node.value) if isinstance(node.value, int) else sp.Float(node.value)
        if isinstance(node, ast.Name):
            if node.id == "x": return x
            if node.id == "pi": return sp.pi
            if node.id == "e": return sp.E
            raise ValueError(f"Unsupported symbol '{node.id}'. Supported symbols: x, pi, e.")
        if isinstance(node, ast.BinOp) and type(node.op) in binary_ops:
            left, right = visit(node.left), visit(node.right)
            if isinstance(node.op, ast.Pow):
                if hasattr(right, "is_number") and right.is_number:
                    exp_val = None
                    try:
                        exp_val = float(right)
                    except (TypeError, ValueError):
                        exp_val = None
                    if exp_val is not None and (not np.isfinite(exp_val) or abs(exp_val) > 100):
                        raise ValueError("Exponent magnitude must not exceed 100.")
                    # Guard chained integer power towers like (((10^100)^100)^100) before evaluation
                    if isinstance(left, sp.Integer) and left != 0 and abs(int(left)) > 1 and exp_val is not None and exp_val > 0:
                        if abs(int(left)).bit_length() * exp_val > 1024:
                            raise ValueError("Power expression exceeds safe magnitude limit.")
                elif isinstance(left, sp.Pow) or isinstance(right, sp.Pow):
                    raise ValueError("Nested power towers are not supported.")
            return binary_ops[type(node.op)](left, right)
        if isinstance(node, ast.UnaryOp) and type(node.op) in unary_ops:
            return unary_ops[type(node.op)](visit(node.operand))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in allowed_functions and len(node.args) == 1 and not node.keywords:
            return allowed_functions[node.func.id](visit(node.args[0]))
        raise ValueError("Invalid expression syntax. Use x, numbers, +, -, *, /, ^, parentheses, and functions like sin, cos, exp, ln, sqrt.")

    result = visit(tree)
    if not isinstance(result, sp.Expr):
        result = sp.sympify(result)
    if len(str(result)) > 1000:
        raise ValueError("Expression is too complex.")
    return result


def parse_limit_point(point: str):
    point = point.strip().lower()
    if point in {"oo", "+oo", "inf", "+inf", "infinity", "+infinity"}:
        return sp.oo
    if point in {"-oo", "-inf", "-infinity"}:
        return -sp.oo
    value = float(point)
    if not np.isfinite(value) or abs(value) > 1_000_000:
        raise ValueError("Enter a finite number within ±1,000,000 or use oo/-oo.")
    return sp.Float(value)


def safe_eval_signal_expression(expr_str: str, t_val: float) -> float:
    """Safely evaluate a custom signal expression with t, n, or x via Python AST (no eval/exec)."""
    cleaned = preprocess_expression(expr_str)
    # Reuse preprocess_expression; normalize ln->log already done and ^->** done.
    # Also support t/n implicit multiplication (e.g. 2t, 3n, t(t-1)).
    cleaned = re.sub(r'(\bt\b|\bn\b)\s*\(', r'\1*(', cleaned)
    cleaned = re.sub(r'\b(t|n)\s+([a-zA-Z_]\w*)', r'\1*\2', cleaned)
    tree = ast.parse(cleaned, mode="eval")
    if sum(1 for _ in ast.walk(tree)) > MAX_AST_NODES:
        raise ValueError("Expression is too complex.")

    allowed_funcs = {
        "sin": lambda v: float(np.sin(v)),
        "cos": lambda v: float(np.cos(v)),
        "tan": lambda v: float(np.tan(v)),
        "exp": lambda v: float(np.exp(np.clip(v, -700.0, 700.0))),
        "log": lambda v: float(np.log(v)) if v > 0 else float("nan"),
        "ln": lambda v: float(np.log(v)) if v > 0 else float("nan"),
        "sqrt": lambda v: float(np.sqrt(v)) if v >= 0 else float("nan"),
        "abs": lambda v: float(abs(v)),
        "sinh": lambda v: float(np.sinh(np.clip(v, -700.0, 700.0))),
        "cosh": lambda v: float(np.cosh(np.clip(v, -700.0, 700.0))),
        "tanh": lambda v: float(np.tanh(v)),
        "sinc": lambda v: 1.0 if abs(v) < 1e-9 else float(np.sin(np.pi * v) / (np.pi * v)),
        "rect": lambda v: 1.0 if abs(v) <= 0.5 + 1e-9 else 0.0,
        "step": lambda v: 1.0 if v >= -1e-9 else 0.0,
        "u": lambda v: 1.0 if v >= -1e-9 else 0.0,
        "impulse": lambda v: 1.0 if abs(v) < 0.05 else 0.0,
        "delta": lambda v: 1.0 if abs(v) < 0.05 else 0.0,
        "tri": lambda v: float(max(0.0, 1.0 - abs(v))),
        "sgn": lambda v: float(np.sign(v)),
        "sign": lambda v: float(np.sign(v)),
    }
    binary_ops = {
        ast.Add: operator.add,
        ast.Sub: operator.sub,
        ast.Mult: operator.mul,
        ast.Div: operator.truediv,
        ast.Pow: operator.pow,
    }
    unary_ops = {ast.UAdd: operator.pos, ast.USub: operator.neg}

    def visit(node):
        if isinstance(node, ast.Expression):
            return visit(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            return float(node.value)
        if isinstance(node, ast.Name):
            if node.id in ("t", "n", "x"):
                return float(t_val)
            if node.id == "pi":
                return float(np.pi)
            if node.id == "e":
                return float(np.e)
            raise ValueError(f"Unsupported symbol '{node.id}'. Allowed: t, n, x, pi, e.")
        if isinstance(node, ast.BinOp) and type(node.op) in binary_ops:
            left = float(visit(node.left))
            right = float(visit(node.right))
            if isinstance(node.op, ast.Pow):
                if not np.isfinite(right) or abs(right) > 100:
                    raise ValueError("Exponent magnitude must not exceed 100.")
                if left < 0 and abs(right - round(right)) > 1e-12:
                    return float("nan")
            return float(binary_ops[type(node.op)](left, right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in unary_ops:
            return float(unary_ops[type(node.op)](visit(node.operand)))
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in allowed_funcs and len(node.args) == 1 and not node.keywords:
            return float(allowed_funcs[node.func.id](visit(node.args[0])))
        raise ValueError("Invalid custom signal syntax.")

    val = float(visit(tree))
    return val if np.isfinite(val) else 0.0


def eval_base_signal(t_val: float, signal_type: str, amp: float, freq: float, phase: float, decay: float, width: float, domain: str, custom_expr: str = "") -> float:
    st = signal_type.lower()
    if st == "custom" and custom_expr.strip():
        try:
            res = safe_eval_signal_expression(custom_expr, t_val)
            return amp * res if np.isfinite(res) else 0.0
        except (ValueError, TypeError, ZeroDivisionError, OverflowError, ArithmeticError):
            return 0.0
    elif st == "impulse":
        if domain == "discrete":
            return amp if abs(round(t_val)) == 0 else 0.0
        else:
            return amp if abs(t_val) < 0.05 else 0.0
    elif st == "step":
        if t_val >= -1e-9:
            return amp
        return 0.0
    elif st == "ramp":
        return amp * t_val if t_val >= 0 else 0.0
    elif st == "rect":
        half_w = width / 2.0
        return amp if abs(t_val) <= half_w + 1e-9 else 0.0
    elif st == "sine":
        return amp * np.sin(freq * t_val + phase)
    elif st == "cosine":
        return amp * np.cos(freq * t_val + phase)
    elif st == "exponential":
        if t_val >= -1e-9:
            return amp * np.exp(decay * t_val)
        return 0.0
    elif st == "sinc":
        if abs(t_val) < 1e-9:
            return amp
        return amp * np.sin(np.pi * t_val) / (np.pi * t_val)
    elif st == "chirp":
        return amp * np.sin(0.7 * t_val * t_val + phase)
    elif st == "damped_sine":
        return amp * np.exp(-0.35 * abs(t_val)) * np.cos(freq * t_val + phase)
    elif st == "gaussian":
        return amp * np.exp(-0.5 * t_val * t_val)
    return 0.0
