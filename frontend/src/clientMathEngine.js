/**
 * clientMathEngine.js
 * Zero-latency client-side symbolic & numerical mathematics engine.
 * Powers instant in-browser computation across Calculus, Multivariable, Signals & Systems,
 * and the AI Copilot (no backend cold-start delays).
 */

// ----------------------------------------------------
// SAFE MATH EXPRESSION COMPILER (PURE AST — NO eval / new Function)
// ----------------------------------------------------

const MAX_AST_NODES = 120;
const MAX_DIFF_NODES = 180;

const SAFE_UNARY_FUNCS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sec: (v) => 1 / Math.cos(v),
  csc: (v) => 1 / Math.sin(v),
  cot: (v) => 1 / Math.tan(v),
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  exp: Math.exp,
  log: Math.log,
  ln: Math.log,
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  step: (v) => (v >= -1e-9 ? 1 : 0),
  u: (v) => (v >= -1e-9 ? 1 : 0),
  impulse: (v) => (Math.abs(v) < 0.08 ? 1 : 0),
  delta: (v) => (Math.abs(v) < 0.08 ? 1 : 0),
  rect: (v) => (Math.abs(v) <= 0.5 + 1e-9 ? 1 : 0),
  sinc: (v) => (Math.abs(v) < 1e-9 ? 1 : Math.sin(Math.PI * v) / (Math.PI * v)),
  tri: (v) => Math.max(0, 1 - Math.abs(v)),
  sgn: Math.sign,
  sign: Math.sign
};

const SAFE_BINARY_FUNCS = {
  pow: Math.pow,
  max: Math.max,
  min: Math.min
};

const KNOWN_FUNCS = new Set([...Object.keys(SAFE_UNARY_FUNCS), ...Object.keys(SAFE_BINARY_FUNCS)]);

function countASTNodes(node) {
  if (!node) return 0;
  if (node.type === "num" || node.type === "var" || node.type === "const") return 1;
  if (node.type === "neg") return 1 + countASTNodes(node.arg);
  if (node.type === "fn") return 1 + countASTNodes(node.arg);
  if (node.type === "fn2") return 1 + countASTNodes(node.arg1) + countASTNodes(node.arg2);
  if (node.type === "bin") return 1 + countASTNodes(node.left) + countASTNodes(node.right);
  return 1;
}

function evalAST(node, env) {
  if (!node) return NaN;
  switch (node.type) {
    case "num": return node.value;
    case "const": return node.name === "pi" ? Math.PI : Math.E;
    case "var": return Object.prototype.hasOwnProperty.call(env, node.name) ? env[node.name] : NaN;
    case "neg": return -evalAST(node.arg, env);
    case "bin": {
      const l = evalAST(node.left, env);
      const r = evalAST(node.right, env);
      switch (node.op) {
        case "+": return l + r;
        case "-": return l - r;
        case "*": return l * r;
        case "/": return l / r;
        case "^": return Math.pow(l, r);
        default: return NaN;
      }
    }
    case "fn": {
      const fn = SAFE_UNARY_FUNCS[node.name];
      return fn ? fn(evalAST(node.arg, env)) : NaN;
    }
    case "fn2": {
      const fn2 = SAFE_BINARY_FUNCS[node.name];
      return fn2 ? fn2(evalAST(node.arg1, env), evalAST(node.arg2, env)) : NaN;
    }
    default:
      return NaN;
  }
}

export function normalizeMathExpression(exprStr) {
  if (!exprStr) return "";
  let s = String(exprStr)
    .trim()
    .replace(/\u2212/g, "-")
    .replace(/\u00d7/g, "*")
    .replace(/\u00f7/g, "/")
    .replace(/\u03c0/g, "pi")
    .replace(/\bln\b/gi, "log")
    .replace(/\^/g, "**");
  s = s.replace(/(\d+(?:\.\d+)?)\s*([a-zA-Z])/g, (m, d, c) => (c.toLowerCase() === "e" ? m : `${d}*${c}`));
  s = s.replace(/(\d+(?:\.\d+)?)([eE])(?![+-]?\d)/g, "$1*$2");
  s = s.replace(/(\d+|\b[xytn]\b)\s*\(/g, "$1*(");
  s = s.replace(/\)\s*([0-9a-zA-Z])/g, ")*$1");
  s = s.replace(/\)\s*\(/g, ")*(");
  return s;
}

export function compileMathFunction(exprStr) {
  if (!exprStr || String(exprStr).length > 300) return null;
  const ast = parseMathAST(exprStr, ["x"]);
  if (!ast) return null;
  return (xVal) => {
    const v = evalAST(ast, { x: xVal });
    return Number.isFinite(v) ? v : NaN;
  };
}

export function compile2DFunction(exprStr) {
  if (!exprStr || String(exprStr).length > 300) return null;
  const ast = parseMathAST(exprStr, ["x", "y"]);
  if (!ast) return null;
  return (xVal, yVal) => {
    const v = evalAST(ast, { x: xVal, y: yVal });
    return Number.isFinite(v) ? v : NaN;
  };
}

// ----------------------------------------------------
// RECURSIVE-DESCENT AST PARSER, DIFFERENTIATOR & LATEX
// ----------------------------------------------------

function tokenizeMath(raw) {
  const s = String(raw || "")
    .trim()
    .replace(/\u2212/g, "-")
    .replace(/\u00d7/g, "*")
    .replace(/\u00f7/g, "/")
    .replace(/\u03c0/g, "pi")
    .replace(/\*\*/g, "^")
    .replace(/\bln\b/gi, "log");

  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = "";
      while (i < s.length && /[0-9.]/.test(s[i])) num += s[i++];
      // Support scientific notation like 1e-5 or 2.5E+3 (without eating 2exp(x) or 2e)
      if (i < s.length && (s[i] === "e" || s[i] === "E")) {
        const next1 = s[i + 1];
        const next2 = s[i + 2];
        if (/[0-9]/.test(next1 || "") || ((next1 === "+" || next1 === "-") && /[0-9]/.test(next2 || ""))) {
          num += s[i++];
          if (s[i] === "+" || s[i] === "-") num += s[i++];
          while (i < s.length && /[0-9]/.test(s[i])) num += s[i++];
        }
      }
      const parsed = parseFloat(num);
      if (!Number.isFinite(parsed)) return null;
      tokens.push({ type: "num", value: parsed });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = "";
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) id += s[i++];
      tokens.push({ type: "id", value: id.toLowerCase() });
      continue;
    }
    if ("+-*/^(),".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    return null;
  }

  // Insert implicit multiplication tokens
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (out.length > 0) {
      const prev = out[out.length - 1];
      const prevIsVal =
        prev.type === "num" ||
        (prev.type === "id" && !KNOWN_FUNCS.has(prev.value)) ||
        (prev.type === "op" && prev.value === ")");
      const currIsVal =
        t.type === "num" ||
        t.type === "id" ||
        (t.type === "op" && t.value === "(");
      if (prevIsVal && currIsVal) {
        out.push({ type: "op", value: "*" });
      }
    }
    out.push(t);
  }
  return out;
}

export function parseMathAST(exprStr, allowedVars = ["x"]) {
  if (!exprStr || String(exprStr).length > 300) return null;
  const tokens = tokenizeMath(exprStr);
  if (!tokens || tokens.length === 0 || tokens.length > 200) return null;
  const varSet = new Set(allowedVars);
  let pos = 0;
  let nodeCount = 0;
  const guard = (node) => {
    if (++nodeCount > MAX_AST_NODES) throw new Error("AST node limit exceeded");
    return node;
  };

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseAddSub() {
    let left = parseMulDiv();
    if (!left) return null;
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseMulDiv();
      if (!right) return null;
      left = guard({ type: "bin", op, left, right });
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    if (!left) return null;
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseUnary();
      if (!right) return null;
      left = guard({ type: "bin", op, left, right });
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === "op" && peek().value === "+") {
      consume();
      return parseUnary();
    }
    if (peek() && peek().type === "op" && peek().value === "-") {
      consume();
      const arg = parseUnary();
      if (!arg) return null;
      if (arg.type === "num") return guard({ type: "num", value: -arg.value });
      return guard({ type: "neg", arg });
    }
    return parsePow();
  }

  function parsePow() {
    let base = parsePrimary();
    if (!base) return null;
    if (peek() && peek().type === "op" && peek().value === "^") {
      consume();
      const exp = parseUnary();
      if (!exp) return null;
      return guard({ type: "bin", op: "^", left: base, right: exp });
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) return null;
    if (t.type === "num") {
      consume();
      return guard({ type: "num", value: t.value });
    }
    if (t.type === "id") {
      consume();
      if (peek() && peek().type === "op" && peek().value === "(") {
        if (Object.prototype.hasOwnProperty.call(SAFE_BINARY_FUNCS, t.value)) {
          consume();
          const arg1 = parseAddSub();
          if (!arg1 || !peek() || peek().value !== ",") return null;
          consume();
          const arg2 = parseAddSub();
          if (!arg2 || !peek() || peek().value !== ")") return null;
          consume();
          return guard({ type: "fn2", name: t.value, arg1, arg2 });
        }
        if (Object.prototype.hasOwnProperty.call(SAFE_UNARY_FUNCS, t.value)) {
          consume();
          const arg = parseAddSub();
          if (!arg || !peek() || peek().value !== ")") return null;
          consume();
          return guard({ type: "fn", name: t.value, arg });
        }
        return null;
      }
      if (varSet.has(t.value)) return guard({ type: "var", name: t.value });
      if (t.value === "pi") return guard({ type: "const", name: "pi" });
      if (t.value === "e") return guard({ type: "const", name: "e" });
      return null;
    }
    if (t.type === "op" && t.value === "(") {
      consume();
      const inner = parseAddSub();
      if (!inner || !peek() || peek().value !== ")") return null;
      consume();
      return inner;
    }
    return null;
  }

  let ast;
  try {
    ast = parseAddSub();
  } catch {
    return null;
  }
  if (!ast || pos !== tokens.length) return null;
  return ast;
}

function isZero(n) { return n.type === "num" && Math.abs(n.value) < 1e-12; }
function isOne(n) { return n.type === "num" && Math.abs(n.value - 1) < 1e-12; }
function isNegOne(n) { return n.type === "num" && Math.abs(n.value + 1) < 1e-12; }
function isConst(n) {
  if (!n) return true;
  if (n.type === "num" || n.type === "const") return true;
  if (n.type === "var") return false;
  if (n.type === "neg") return isConst(n.arg);
  if (n.type === "fn") return isConst(n.arg);
  if (n.type === "bin") return isConst(n.left) && isConst(n.right);
  return false;
}
function astEqual(a, b) {
  if (!a || !b || a.type !== b.type) return false;
  if (a.type === "num") return Math.abs(a.value - b.value) < 1e-12;
  if (a.type === "var" || a.type === "const") return a.name === b.name;
  if (a.type === "neg") return astEqual(a.arg, b.arg);
  if (a.type === "fn") return a.name === b.name && astEqual(a.arg, b.arg);
  if (a.type === "bin") return a.op === b.op && astEqual(a.left, b.left) && astEqual(a.right, b.right);
  return false;
}

function simplifyAST(n) {
  if (!n) return n;
  if (n.type === "num" || n.type === "var" || n.type === "const") return n;
  if (n.type === "neg") {
    const a = simplifyAST(n.arg);
    if (isZero(a)) return { type: "num", value: 0 };
    if (a.type === "num") return { type: "num", value: -a.value };
    if (a.type === "neg") return a.arg;
    return { type: "neg", arg: a };
  }
  if (n.type === "fn") {
    return { type: "fn", name: n.name, arg: simplifyAST(n.arg) };
  }
  const l = simplifyAST(n.left);
  const r = simplifyAST(n.right);
  if (n.op === "+") {
    if (isZero(l)) return r;
    if (isZero(r)) return l;
    if (l.type === "num" && r.type === "num") return { type: "num", value: l.value + r.value };
    if (r.type === "neg") return simplifyAST({ type: "bin", op: "-", left: l, right: r.arg });
    if (r.type === "num" && r.value < 0) return { type: "bin", op: "-", left: l, right: { type: "num", value: -r.value } };
    if (astEqual(l, r)) return simplifyAST({ type: "bin", op: "*", left: { type: "num", value: 2 }, right: l });
  }
  if (n.op === "-") {
    if (isZero(r)) return l;
    if (isZero(l)) return simplifyAST({ type: "neg", arg: r });
    if (l.type === "num" && r.type === "num") return { type: "num", value: l.value - r.value };
    if (r.type === "neg") return simplifyAST({ type: "bin", op: "+", left: l, right: r.arg });
    if (r.type === "num" && r.value < 0) return { type: "bin", op: "+", left: l, right: { type: "num", value: -r.value } };
    if (astEqual(l, r)) return { type: "num", value: 0 };
  }
  if (n.op === "*") {
    if (isZero(l) || isZero(r)) return { type: "num", value: 0 };
    if (isOne(l)) return r;
    if (isOne(r)) return l;
    if (isNegOne(l)) return simplifyAST({ type: "neg", arg: r });
    if (isNegOne(r)) return simplifyAST({ type: "neg", arg: l });
    if (l.type === "num" && r.type === "num") return { type: "num", value: l.value * r.value };
    if (l.type === "num" && r.type === "bin" && r.op === "*" && r.left.type === "num") {
      return simplifyAST({ type: "bin", op: "*", left: { type: "num", value: l.value * r.left.value }, right: r.right });
    }
    if (r.type === "num" && l.type === "bin" && l.op === "*" && l.left.type === "num") {
      return simplifyAST({ type: "bin", op: "*", left: { type: "num", value: r.value * l.left.value }, right: l.right });
    }
    if (r.type === "num" && l.type !== "num") {
      return simplifyAST({ type: "bin", op: "*", left: r, right: l });
    }
    if (l.type === "neg" && r.type === "neg") return simplifyAST({ type: "bin", op: "*", left: l.arg, right: r.arg });
    if (l.type === "neg") return simplifyAST({ type: "neg", arg: { type: "bin", op: "*", left: l.arg, right: r } });
    if (r.type === "neg") return simplifyAST({ type: "neg", arg: { type: "bin", op: "*", left: l, right: r.arg } });
  }
  if (n.op === "/") {
    if (isZero(l)) return { type: "num", value: 0 };
    if (isOne(r)) return l;
    if (isNegOne(r)) return simplifyAST({ type: "neg", arg: l });
    if (l.type === "num" && r.type === "num" && r.value !== 0) {
      const q = l.value / r.value;
      if (Math.abs(q - Math.round(q)) < 1e-12) return { type: "num", value: Math.round(q) };
    }
    if (astEqual(l, r)) return { type: "num", value: 1 };
  }
  if (n.op === "^") {
    if (isZero(r)) return { type: "num", value: 1 };
    if (isOne(r)) return l;
    if (isZero(l) && r.type === "num" && r.value > 0) return { type: "num", value: 0 };
    if (isOne(l)) return { type: "num", value: 1 };
    if (l.type === "num" && r.type === "num") {
      const v = Math.pow(l.value, r.value);
      if (Number.isFinite(v) && Math.abs(v - Math.round(v)) < 1e-12) return { type: "num", value: Math.round(v) };
    }
  }
  return { type: "bin", op: n.op, left: l, right: r };
}

function diffAST(n) {
  const num = (v) => ({ type: "num", value: v });
  const bin = (op, left, right) => ({ type: "bin", op, left, right });
  const fn = (name, arg) => ({ type: "fn", name, arg });

  if (n.type === "num" || n.type === "const") return num(0);
  if (n.type === "var") return num(1);
  if (n.type === "neg") return { type: "neg", arg: diffAST(n.arg) };

  if (n.type === "bin") {
    const { op, left: u, right: v } = n;
    if (op === "+" || op === "-") return bin(op, diffAST(u), diffAST(v));
    if (op === "*") {
      return bin("+", bin("*", diffAST(u), v), bin("*", u, diffAST(v)));
    }
    if (op === "/") {
      return bin("/", bin("-", bin("*", diffAST(u), v), bin("*", u, diffAST(v))), bin("^", v, num(2)));
    }
    if (op === "^") {
      if (isConst(v)) {
        return bin("*", bin("*", v, bin("^", u, bin("-", v, num(1)))), diffAST(u));
      }
      if (isConst(u)) {
        return bin("*", bin("*", n, fn("log", u)), diffAST(v));
      }
      // General u^v = u^v * (v' ln u + v u'/u)
      return bin("*", n, bin("+", bin("*", diffAST(v), fn("log", u)), bin("*", v, bin("/", diffAST(u), u))));
    }
  }

  if (n.type === "fn") {
    const u = n.arg;
    const du = diffAST(u);
    let outer;
    switch (n.name) {
      case "sin": outer = fn("cos", u); break;
      case "cos": outer = { type: "neg", arg: fn("sin", u) }; break;
      case "tan": outer = bin("^", fn("sec", u), num(2)); break;
      case "sec": outer = bin("*", fn("sec", u), fn("tan", u)); break;
      case "csc": outer = { type: "neg", arg: bin("*", fn("csc", u), fn("cot", u)) }; break;
      case "cot": outer = { type: "neg", arg: bin("^", fn("csc", u), num(2)) }; break;
      case "exp": outer = fn("exp", u); break;
      case "log": outer = bin("/", num(1), u); break;
      case "sqrt": outer = bin("/", num(1), bin("*", num(2), fn("sqrt", u))); break;
      case "sinh": outer = fn("cosh", u); break;
      case "cosh": outer = fn("sinh", u); break;
      case "tanh": outer = bin("-", num(1), bin("^", fn("tanh", u), num(2))); break;
      case "asin": outer = bin("/", num(1), fn("sqrt", bin("-", num(1), bin("^", u, num(2))))); break;
      case "acos": outer = { type: "neg", arg: bin("/", num(1), fn("sqrt", bin("-", num(1), bin("^", u, num(2))))) }; break;
      case "atan": outer = bin("/", num(1), bin("+", num(1), bin("^", u, num(2)))); break;
      case "abs": outer = bin("/", u, fn("abs", u)); break;
      default: outer = num(0);
    }
    return bin("*", outer, du);
  }
  return num(0);
}

function fmtNum(v) {
  if (!Number.isFinite(v)) return String(v);
  if (Math.abs(v - Math.round(v)) < 1e-10) return String(Math.round(v));
  return Number(v.toFixed(4)).toString();
}

export function astToString(n, parentPrec = 0) {
  if (!n) return "";
  if (n.type === "num") return fmtNum(n.value);
  if (n.type === "var") return n.name;
  if (n.type === "const") return n.name;
  if (n.type === "neg") {
    const inner = astToString(n.arg, 3);
    const s = `-${inner}`;
    return parentPrec > 2 ? `(${s})` : s;
  }
  if (n.type === "fn") return `${n.name}(${astToString(n.arg, 0)})`;
  if (n.type === "bin") {
    const prec = n.op === "+" || n.op === "-" ? 1 : n.op === "*" || n.op === "/" ? 2 : 4;
    const ls = astToString(n.left, prec);
    const rs = astToString(n.right, n.op === "-" || n.op === "/" ? prec + 1 : prec);
    const s = n.op === "+" || n.op === "-" ? `${ls} ${n.op} ${rs}` : `${ls}${n.op}${rs}`;
    return prec < parentPrec ? `(${s})` : s;
  }
  return "";
}

export function astToLatex(n, parentPrec = 0) {
  if (!n) return "";
  if (n.type === "num") return fmtNum(n.value);
  if (n.type === "var") return n.name;
  if (n.type === "const") return n.name === "pi" ? "\\pi" : "e";
  if (n.type === "neg") {
    const inner = astToLatex(n.arg, 3);
    const s = `-${inner}`;
    return parentPrec > 2 ? `\\left(${s}\\right)` : s;
  }
  if (n.type === "fn") {
    const argTex = astToLatex(n.arg, 0);
    if (n.name === "sqrt") return `\\sqrt{${argTex}}`;
    if (n.name === "abs") return `\\left|${argTex}\\right|`;
    if (n.name === "exp") return `e^{${argTex}}`;
    if (n.name === "log") return `\\ln\\left(${argTex}\\right)`;
    if (["sin", "cos", "tan", "sec", "csc", "cot", "sinh", "cosh", "tanh"].includes(n.name)) {
      return `\\${n.name}\\left(${argTex}\\right)`;
    }
    return `\\operatorname{${n.name}}\\left(${argTex}\\right)`;
  }
  if (n.type === "bin") {
    if (n.op === "/") {
      const s = `\\frac{${astToLatex(n.left, 0)}}{${astToLatex(n.right, 0)}}`;
      return parentPrec > 2 ? `\\left(${s}\\right)` : s;
    }
    if (n.op === "^") {
      const baseNeedParen = n.left.type === "bin" || n.left.type === "neg" || (n.left.type === "num" && n.left.value < 0);
      const baseTex = baseNeedParen ? `\\left(${astToLatex(n.left, 0)}\\right)` : astToLatex(n.left, 4);
      const s = `${baseTex}^{${astToLatex(n.right, 0)}}`;
      return parentPrec > 4 ? `\\left(${s}\\right)` : s;
    }
    if (n.op === "*") {
      const l = astToLatex(n.left, 2);
      const r = astToLatex(n.right, 2);
      const omitDot =
        n.left.type === "num" &&
        (n.right.type === "var" || n.right.type === "const" || n.right.type === "fn" || (n.right.type === "bin" && n.right.op === "^"));
      const s = omitDot ? `${l}${r}` : `${l} \\cdot ${r}`;
      return parentPrec > 2 ? `\\left(${s}\\right)` : s;
    }
    const ls = astToLatex(n.left, 1);
    const rs = astToLatex(n.right, n.op === "-" ? 2 : 1);
    const s = `${ls} ${n.op} ${rs}`;
    return parentPrec > 1 ? `\\left(${s}\\right)` : s;
  }
  return "";
}

function collectUsedRules(n, rules = new Set()) {
  if (!n) return rules;
  if (n.type === "bin") {
    if (n.op === "+" || n.op === "-") rules.add("Sum / Difference Rule");
    if (n.op === "*" && !isConst(n.left) && !isConst(n.right)) rules.add("Product Rule");
    if (n.op === "/" && !isConst(n.right)) rules.add("Quotient Rule");
    if (n.op === "^" && isConst(n.right) && !isConst(n.left)) rules.add("Power Rule");
    if (n.op === "^" && !isConst(n.right)) rules.add("Exponential / Log-Differentiation Rule");
    collectUsedRules(n.left, rules);
    collectUsedRules(n.right, rules);
  } else if (n.type === "fn") {
    rules.add(`${n.name} Rule`);
    if (n.arg.type !== "var") rules.add("Chain Rule");
    collectUsedRules(n.arg, rules);
  } else if (n.type === "neg") {
    collectUsedRules(n.arg, rules);
  }
  return rules;
}

export function symbolicDifferentiate(exprStr, order = 1) {
  const ast = parseMathAST(exprStr);
  if (!ast) return null;
  let curr = simplifyAST(ast);
  const rulesSet = collectUsedRules(curr);
  for (let k = 0; k < Math.max(1, Math.min(6, order)); k++) {
    curr = simplifyAST(diffAST(curr));
    if (countASTNodes(curr) > MAX_DIFF_NODES) return null;
  }
  const deriv = astToString(curr);
  const latex = astToLatex(curr);
  const rules = Array.from(rulesSet);
  return {
    ast: curr,
    deriv,
    latex,
    originalLatex: astToLatex(ast),
    rule: rules.length ? rules.join(" + ") : "Constant / Linear Rule"
  };
}

// Split an AST at top-level +/- into signed terms for symbolic integration
function splitLinearTerms(n, sign = 1, out = []) {
  if (n.type === "bin" && n.op === "+") {
    splitLinearTerms(n.left, sign, out);
    splitLinearTerms(n.right, sign, out);
  } else if (n.type === "bin" && n.op === "-") {
    splitLinearTerms(n.left, sign, out);
    splitLinearTerms(n.right, -sign, out);
  } else if (n.type === "neg") {
    splitLinearTerms(n.arg, -sign, out);
  } else {
    out.push({ sign, node: n });
  }
  return out;
}

function extractCoeffAndCore(n) {
  if (n.type === "num") return { coeff: n.value, core: { type: "num", value: 1 } };
  if (n.type === "bin" && n.op === "*") {
    if (n.left.type === "num") {
      const rest = extractCoeffAndCore(n.right);
      return { coeff: n.left.value * rest.coeff, core: rest.core };
    }
    if (n.right.type === "num") {
      const rest = extractCoeffAndCore(n.left);
      return { coeff: n.right.value * rest.coeff, core: rest.core };
    }
  }
  if (n.type === "bin" && n.op === "/" && n.right.type === "num" && n.right.value !== 0) {
    const rest = extractCoeffAndCore(n.left);
    return { coeff: rest.coeff / n.right.value, core: rest.core };
  }
  return { coeff: 1, core: n };
}

function extractLinearArg(arg) {
  // Matches a*x or x or a*x + b
  const a = parseLinear(arg);
  return a;
}
function parseLinear(n) {
  if (n.type === "var") return { a: 1, b: 0 };
  if (n.type === "num") return { a: 0, b: n.value };
  if (n.type === "neg") {
    const r = parseLinear(n.arg);
    return r ? { a: -r.a, b: -r.b } : null;
  }
  if (n.type === "bin" && (n.op === "+" || n.op === "-")) {
    const l = parseLinear(n.left);
    const r = parseLinear(n.right);
    if (!l || !r) return null;
    return n.op === "+" ? { a: l.a + r.a, b: l.b + r.b } : { a: l.a - r.a, b: l.b - r.b };
  }
  if (n.type === "bin" && n.op === "*") {
    const l = parseLinear(n.left);
    const r = parseLinear(n.right);
    if (!l || !r) return null;
    if (l.a === 0) return { a: l.b * r.a, b: l.b * r.b };
    if (r.a === 0) return { a: r.b * l.a, b: r.b * l.b };
  }
  return null;
}

function integrateSingleTerm(core, coeff) {
  const num = (v) => ({ type: "num", value: v });
  const bin = (op, left, right) => ({ type: "bin", op, left, right });
  const fn = (name, arg) => ({ type: "fn", name, arg });

  // Constant
  if (core.type === "num") {
    return simplifyAST(bin("*", num(coeff * core.value), { type: "var", name: "x" }));
  }
  // x
  if (core.type === "var") {
    return simplifyAST(bin("*", num(coeff / 2), bin("^", { type: "var", name: "x" }, num(2))));
  }
  // x^n
  if (core.type === "bin" && core.op === "^" && core.left.type === "var" && core.right.type === "num") {
    const p = core.right.value;
    if (Math.abs(p + 1) < 1e-12) {
      return simplifyAST(bin("*", num(coeff), fn("log", fn("abs", { type: "var", name: "x" }))));
    }
    return simplifyAST(bin("*", num(coeff / (p + 1)), bin("^", { type: "var", name: "x" }, num(p + 1))));
  }
  // 1/x or 1/x^n
  if (core.type === "bin" && core.op === "/" && core.left.type === "num") {
    const top = coeff * core.left.value;
    if (core.right.type === "var") {
      return simplifyAST(bin("*", num(top), fn("log", fn("abs", { type: "var", name: "x" }))));
    }
    if (core.right.type === "bin" && core.right.op === "^" && core.right.left.type === "var" && core.right.right.type === "num") {
      const p = -core.right.right.value;
      if (Math.abs(p + 1) < 1e-12) return simplifyAST(bin("*", num(top), fn("log", fn("abs", { type: "var", name: "x" }))));
      return simplifyAST(bin("*", num(top / (p + 1)), bin("^", { type: "var", name: "x" }, num(p + 1))));
    }
  }
  // Elementary functions with linear inner argument a*x + b
  if (core.type === "fn") {
    const lin = extractLinearArg(core.arg);
    if (lin && Math.abs(lin.a) > 1e-12) {
      const scale = coeff / lin.a;
      if (core.name === "sin") return simplifyAST(bin("*", num(-scale), fn("cos", core.arg)));
      if (core.name === "cos") return simplifyAST(bin("*", num(scale), fn("sin", core.arg)));
      if (core.name === "exp") return simplifyAST(bin("*", num(scale), fn("exp", core.arg)));
      if (core.name === "sinh") return simplifyAST(bin("*", num(scale), fn("cosh", core.arg)));
      if (core.name === "cosh") return simplifyAST(bin("*", num(scale), fn("sinh", core.arg)));
      if (core.name === "sqrt") {
        return simplifyAST(bin("*", num((scale * 2) / 3), bin("^", core.arg, num(1.5))));
      }
      if (core.name === "log" && lin.b === 0 && Math.abs(lin.a - 1) < 1e-12) {
        return simplifyAST(bin("*", num(coeff), bin("-", bin("*", { type: "var", name: "x" }, fn("log", { type: "var", name: "x" })), { type: "var", name: "x" })));
      }
    }
  }
  return null;
}

export function symbolicIntegrate(exprStr) {
  const ast = parseMathAST(exprStr);
  if (!ast) return null;
  const terms = splitLinearTerms(simplifyAST(ast));
  let acc = null;
  for (const t of terms) {
    const { coeff, core } = extractCoeffAndCore(t.node);
    const anti = integrateSingleTerm(core, t.sign * coeff);
    if (!anti) return null;
    acc = acc ? simplifyAST({ type: "bin", op: "+", left: acc, right: anti }) : anti;
  }
  if (!acc) return null;
  const str = astToString(acc);
  const latex = astToLatex(acc);
  return {
    ast: acc,
    integral: `${str} + C`,
    latex: `${latex} + C`,
    rawLatex: latex,
    rule: terms.length > 1 ? "Linearity + Term-by-Term Antiderivative Rules" : "Elementary Antiderivative Rule"
  };
}

function simpsonIntegrate(f, a, b, n = 600) {
  const evenN = n % 2 === 0 ? n : n + 1;
  const h = (b - a) / evenN;
  const fa = f(a);
  const fb = f(b);
  if (!Number.isFinite(fa) || !Number.isFinite(fb)) return NaN;
  let sum = fa + fb;
  for (let i = 1; i < evenN; i++) {
    const val = f(a + i * h);
    if (!Number.isFinite(val)) return NaN;
    sum += (i % 2 === 0 ? 2 : 4) * val;
  }
  return (h / 3) * sum;
}

// ----------------------------------------------------
// ZERO-LATENCY CLIENT FALLBACKS FOR ALL CALCULUS LABS
// ----------------------------------------------------

export function clientEvaluateFunctionValue(exprStr, xVal) {
  const f = compileMathFunction(exprStr);
  if (!f) return { error: "Could not parse expression." };
  const xNum = Number(xVal);
  const val = f(xNum);
  if (!Number.isFinite(val)) {
    return { error: "Function is not finite at this x coordinate." };
  }
  return {
    expression: exprStr,
    x: xNum,
    value: val,
    is_client_fallback: true
  };
}

export function clientEvaluateDerivative(expr, xVal = 1.0) {
  const h = 1e-6;
  const f = compileMathFunction(expr);
  if (!f) return null;
  try {
    const fPlus = f(xVal + h);
    const fMinus = f(xVal - h);
    const d = (fPlus - fMinus) / (2 * h);
    return Number.isFinite(d) ? d : null;
  } catch {
    return null;
  }
}

export function clientEvaluateMVT(expr, a, b) {
  const f = compileMathFunction(expr);
  if (!f) return null;

  try {
    const numA = Number(a);
    const numB = Number(b);
    if (!Number.isFinite(numA) || !Number.isFinite(numB) || !(numA < numB)) return null;
    const fa = f(numA);
    const fb = f(numB);
    const secant = (fb - fa) / (numB - numA);
    const h = 1e-5;

    let bestC = (numA + numB) / 2;
    let minErr = Infinity;
    const mvt_points = [];
    let prevDiff = null;
    let prevX = numA;

    const scanN = 320;
    for (let i = 1; i < scanN; i++) {
      const xv = numA + (i / scanN) * (numB - numA);
      const deriv = (f(xv + h) - f(xv - h)) / (2 * h);
      if (!Number.isFinite(deriv)) { prevDiff = null; continue; }
      const diff = deriv - secant;
      const err = Math.abs(diff);
      if (err < minErr) {
        minErr = err;
        bestC = xv;
      }
      if (prevDiff !== null && prevDiff * diff <= 0) {
        const root = prevX + (Math.abs(prevDiff) / (Math.abs(prevDiff) + Math.abs(diff) || 1)) * (xv - prevX);
        if (mvt_points.every((r) => Math.abs(r - root) > 1e-2)) {
          mvt_points.push(Number(root.toFixed(5)));
        }
      }
      prevDiff = diff;
      prevX = xv;
    }

    if (mvt_points.length === 0) mvt_points.push(Number(bestC.toFixed(5)));

    const plot_points = [];
    for (let i = 0; i <= 120; i++) {
      const px = numA + (i / 120) * (numB - numA);
      const py = f(px);
      if (Number.isFinite(py) && Math.abs(py) < 1e6) {
        plot_points.push({ x: px, y: py });
      }
    }

    return {
      canonical_c: mvt_points[0],
      hybrid_c: mvt_points[0],
      secant_slope: secant,
      mvt_points,
      plot_points,
      is_client_fallback: true
    };
  } catch {
    return null;
  }
}

export function clientCalculateCalculus(expression, operation = "differentiate", order = 1, a = 0, b = 1) {
  const f = compileMathFunction(expression);
  if (!f) return { error: "Could not parse expression in browser." };

  const ast = parseMathAST(expression);
  const originalLatex = ast ? astToLatex(ast) : expression;
  const ord = Math.max(1, Math.min(6, Number(order) || 1));

  const d1 = symbolicDifferentiate(expression, 1);
  const dOrd = symbolicDifferentiate(expression, ord);
  const anti = symbolicIntegrate(expression);

  const fDeriv = d1 ? compileMathFunction(d1.deriv) : (xv) => clientEvaluateDerivative(expression, xv);

  const plot_points = [];
  const derivative_plot_points = [];
  const spanA = operation === "definite_integral" ? Math.min(Number(a), Number(b)) - 1 : -5;
  const spanB = operation === "definite_integral" ? Math.max(Number(a), Number(b)) + 1 : 5;
  const steps = 120;
  for (let i = 0; i <= steps; i++) {
    const xv = spanA + (i / steps) * (spanB - spanA);
    const yv = f(xv);
    if (Number.isFinite(yv) && Math.abs(yv) < 1e5) plot_points.push({ x: xv, y: yv });
    const dv = fDeriv ? fDeriv(xv) : NaN;
    if (Number.isFinite(dv) && Math.abs(dv) < 1e5) derivative_plot_points.push({ x: xv, y: dv });
  }

  let operation_name = "Differentiation";
  let resultStr = "";
  let resultLatex = "";
  const calcSteps = [];

  if (operation === "differentiate") {
    operation_name = ord === 1 ? "First Derivative" : `Order-${ord} Derivative`;
    resultStr = dOrd ? dOrd.deriv : "Computed numerically";
    resultLatex = dOrd ? dOrd.latex : `f^{(${ord})}(x)`;
    calcSteps.push({
      title: "Parse input expression",
      description: "Recognized AST symbolic structure",
      latex: `f(x) = ${originalLatex}`
    });
    calcSteps.push({
      title: `Apply differentiation (${dOrd ? dOrd.rule : "numerical difference"})`,
      description: `Differentiate ${ord} time${ord > 1 ? "s" : ""} with respect to x`,
      latex: `\\frac{d${ord > 1 ? `^{${ord}}` : ""}}{dx${ord > 1 ? `^{${ord}}` : ""}}\\left[${originalLatex}\\right] = ${resultLatex}`
    });
  } else if (operation === "integrate") {
    operation_name = "Indefinite Integral";
    resultStr = anti ? anti.integral : "Non-elementary (numeric only)";
    resultLatex = anti ? anti.rawLatex : "\\text{Non-elementary (use Definite Integral)}";
    calcSteps.push({
      title: "Set up antiderivative",
      description: "Integrate term-by-term with respect to x",
      latex: `\\int \\left(${originalLatex}\\right)\\,dx`
    });
    calcSteps.push({
      title: anti ? anti.rule : "Elementary limit reached",
      description: anti ? "Include arbitrary constant C" : "Run in Definite Integral mode for high-precision Simpson quadrature",
      latex: anti ? `${anti.rawLatex} + C` : "\\int f(x)\\,dx \\text{ (no elementary closed form in client CAS)}"
    });
  } else {
    operation_name = "Definite Integral";
    const numA = Number(a);
    const numB = Number(b);
    const val = simpsonIntegrate(f, numA, numB, 800);
    if (!Number.isFinite(val)) return { error: "Integral diverged or hit singularity on interval." };
    resultStr = Number(val.toFixed(6)).toString();
    resultLatex = resultStr;
    calcSteps.push({
      title: "Set up definite integral",
      description: `Net signed area over [${numA}, ${numB}]`,
      latex: `\\int_{${numA}}^{${numB}} \\left(${originalLatex}\\right)\\,dx`
    });
    if (anti) {
      calcSteps.push({
        title: "Find antiderivative F(x)",
        description: "Symbolic client antiderivative",
        latex: `F(x) = ${anti.rawLatex}`
      });
    }
    calcSteps.push({
      title: "Evaluate integral",
      description: "Evaluated via high-order Simpson's quadrature (800 subintervals)",
      latex: `\\approx ${resultLatex}`
    });
  }

  return {
    success: true,
    operation: operation_name,
    expression,
    result: resultStr,
    latex: resultLatex,
    original_latex: originalLatex,
    derivative: d1 ? d1.latex : "f'(x)",
    integral: anti ? anti.rawLatex : "\\text{Numeric}",
    integral_latex: anti ? anti.rawLatex : "\\text{Numeric}",
    derivative_str: d1 ? d1.deriv : "",
    variable: "x",
    plot_points,
    derivative_plot_points,
    integration_constant_note: operation === "integrate" && anti ? "+ C" : null,
    steps: calcSteps,
    is_client_fallback: true
  };
}

export function clientCalculateTaylor(expression, point = 0, order = 4) {
  const f = compileMathFunction(expression);
  if (!f) return { error: "Could not parse expression." };
  const center = Number(point) || 0;
  const maxOrder = Math.max(1, Math.min(10, Number(order) || 4));

  const ast = parseMathAST(expression);
  let currAst = ast ? simplifyAST(ast) : null;

  const evalDerivAtCenter = (k) => {
    if (currAst) {
      if (k > 0) currAst = simplifyAST(diffAST(currAst));
      const df = compileMathFunction(astToString(currAst));
      if (df) {
        const v = df(center);
        if (Number.isFinite(v)) return v;
      }
    }
    // High-accuracy numerical fallback for low orders
    const h = k <= 2 ? 1e-3 : 2e-2;
    let sum = 0;
    const binom = (n, r) => {
      let res = 1;
      for (let i = 1; i <= r; i++) res = (res * (n - r + i)) / i;
      return res;
    };
    for (let j = 0; j <= k; j++) {
      const sign = j % 2 === 0 ? 1 : -1;
      sum += sign * binom(k, j) * f(center + (k / 2 - j) * h);
    }
    return sum / Math.pow(h, k);
  };

  const terms = [];
  const coeffs = [];
  let fact = 1;
  for (let k = 0; k <= maxOrder; k++) {
    if (k > 0) fact *= k;
    const dVal = evalDerivAtCenter(k);
    if (!Number.isFinite(dVal)) break;
    const c = dVal / fact;
    coeffs.push({ k, c });
    if (Math.abs(c) > 1e-8) {
      const cStr = fmtNum(c);
      const xPart =
        k === 0
          ? ""
          : center === 0
            ? k === 1 ? "x" : `x^{${k}}`
            : k === 1 ? `\\left(x - ${fmtNum(center)}\\right)` : `\\left(x - ${fmtNum(center)}\\right)^{${k}}`;
      terms.push({
        order: k,
        derivative_value: fmtNum(dVal),
        coefficient: cStr,
        latex: k === 0 ? cStr : cStr === "1" ? xPart : cStr === "-1" ? `-${xPart}` : `${cStr}${xPart}`
      });
    }
  }

  const evalPoly = (xv) => {
    const dx = xv - center;
    let s = 0;
    for (const item of coeffs) s += item.c * Math.pow(dx, item.k);
    return s;
  };

  const polyLatex = terms.length
    ? terms.map((t, i) => (i === 0 ? t.latex : t.latex.startsWith("-") ? ` - ${t.latex.slice(1)}` : ` + ${t.latex}`)).join("")
    : "0";

  const span = 4.0;
  const original_plot_points = [];
  const taylor_plot_points = [];
  for (let i = 0; i <= 140; i++) {
    const gx = center - span + (i / 140) * (2 * span);
    const yo = f(gx);
    const yt = evalPoly(gx);
    if (Number.isFinite(yo) && Math.abs(yo) < 1e5) original_plot_points.push({ x: gx, y: yo });
    if (Number.isFinite(yt) && Math.abs(yt) < 1e5) taylor_plot_points.push({ x: gx, y: yt });
  }

  return {
    success: true,
    expression,
    point: center,
    order: maxOrder,
    polynomial: terms.map((t) => t.latex).join(" + ").replace(/\+ -/g, "- "),
    latex: polyLatex,
    terms,
    original_plot_points,
    taylor_plot_points,
    is_client_fallback: true
  };
}

export function clientCalculateLimit(expression, point = "0", operation = "limit", direction = "both") {
  const f = compileMathFunction(expression);
  if (!f) return { error: "Could not parse expression." };

  const ptStr = String(point).trim().toLowerCase();
  const isPosInf = ["oo", "+oo", "inf", "+inf", "infinity", "+infinity"].includes(ptStr);
  const isNegInf = ["-oo", "-inf", "-infinity"].includes(ptStr);

  const snap = (v) => {
    if (!Number.isFinite(v)) return v;
    if (Math.abs(v) > 1e7) return v > 0 ? Infinity : -Infinity;
    if (Math.abs(v - Math.round(v)) < 1e-4) return Math.round(v);
    return Number(v.toFixed(5));
  };

  if (isPosInf || isNegInf) {
    const sgn = isPosInf ? 1 : -1;
    const vals = [1e2, 1e3, 1e4].map((m) => f(sgn * m));
    const last = vals[vals.length - 1];
    let res;
    if (!Number.isFinite(last) || Math.abs(last) > 1e7) {
      res = last > 0 || (vals[2] > vals[1] && vals[2] > 1e4) ? "+∞" : vals[2] < -1e4 ? "-∞" : "Does not exist";
    } else if (Math.abs(vals[2] - vals[1]) < 1e-2) {
      res = String(snap(last));
    } else {
      res = "Oscillates / Does not exist";
    }
    return {
      success: true,
      operation: "Limit at Infinity",
      expression,
      point: isPosInf ? "+∞" : "-∞",
      direction: "both",
      result: res,
      latex: res,
      is_client_fallback: true
    };
  }

  const c = Number(ptStr);
  if (!Number.isFinite(c)) return { error: "Invalid limit point." };

  const eps = 1e-5;
  const l1 = f(c - eps);
  const l2 = f(c - eps * 0.1);
  const r1 = f(c + eps);
  const r2 = f(c + eps * 0.1);
  const leftVal = Math.abs(l2 - l1) < 1e-2 ? snap(l2) : Number.isFinite(l2) && Math.abs(l2) > 1e5 ? (l2 > 0 ? Infinity : -Infinity) : l2;
  const rightVal = Math.abs(r2 - r1) < 1e-2 ? snap(r2) : Number.isFinite(r2) && Math.abs(r2) > 1e5 ? (r2 > 0 ? Infinity : -Infinity) : r2;
  const funcVal = f(c);

  const fmtLim = (v) => (v === Infinity ? "+∞" : v === -Infinity ? "-∞" : Number.isFinite(v) ? String(v) : "Undefined");
  const sameSide =
    (Number.isFinite(leftVal) && Number.isFinite(rightVal) && Math.abs(leftVal - rightVal) < 1e-2) ||
    (leftVal === rightVal);

  if (operation === "limit") {
    const res =
      direction === "left" ? fmtLim(leftVal)
      : direction === "right" ? fmtLim(rightVal)
      : sameSide ? fmtLim(leftVal)
      : "Does not exist (left limit ≠ right limit)";
    return {
      success: true,
      operation: "Limit",
      expression,
      point: String(c),
      direction,
      left_limit: fmtLim(leftVal),
      right_limit: fmtLim(rightVal),
      result: res,
      latex: res,
      is_client_fallback: true
    };
  }

  const continuous =
    Number.isFinite(leftVal) &&
    Number.isFinite(rightVal) &&
    Number.isFinite(funcVal) &&
    Math.abs(leftVal - rightVal) < 1e-2 &&
    Math.abs(leftVal - funcVal) < 1e-2;

  return {
    success: true,
    operation: "Continuity Check",
    expression,
    point: String(c),
    left_limit: fmtLim(leftVal),
    right_limit: fmtLim(rightVal),
    function_value: fmtLim(funcVal),
    continuous,
    result: continuous ? `Continuous at x = ${c}` : `Discontinuous at x = ${c}`,
    is_client_fallback: true
  };
}

export function clientCalculateCriticalPoints(expression, a = -10, b = 10) {
  const f = compileMathFunction(expression);
  if (!f) return { error: "Could not parse expression." };
  const lo = Number(a);
  const hi = Number(b);
  if (!(lo < hi)) return { error: "Interval requires a < b." };

  const d1 = symbolicDifferentiate(expression, 1);
  const d2 = symbolicDifferentiate(expression, 2);
  const h = 1e-4;
  const f1 = (xv) => (f(xv + h) - f(xv - h)) / (2 * h);
  const f2 = (xv) => (f(xv + h) - 2 * f(xv) + f(xv - h)) / (h * h);

  const findRoots = (fn, nScan = 400) => {
    const roots = [];
    let prevX = lo;
    let prevY = fn(lo);
    for (let i = 1; i <= nScan; i++) {
      const xv = lo + (i / nScan) * (hi - lo);
      const yv = fn(xv);
      if (Number.isFinite(prevY) && Number.isFinite(yv)) {
        if (Math.abs(yv) < 1e-6 || prevY * yv < 0) {
          let left = prevX;
          let right = xv;
          let fl = prevY;
          for (let it = 0; it < 20; it++) {
            const mid = 0.5 * (left + right);
            const fm = fn(mid);
            if (!Number.isFinite(fm)) break;
            if (Math.abs(fm) < 1e-9) { left = right = mid; break; }
            if (fl * fm <= 0) right = mid;
            else { left = mid; fl = fm; }
          }
          const root = 0.5 * (left + right);
          if (root > lo + 1e-3 && root < hi - 1e-3 && roots.every((r) => Math.abs(r - root) > 2e-2)) {
            roots.push(root);
          }
        }
      }
      prevX = xv;
      prevY = yv;
    }
    return roots;
  };

  const critXs = findRoots(f1);
  const infXs = findRoots(f2);

  const critical_points = critXs.map((cx) => {
    const yv = f(cx);
    const second = f2(cx);
    const classification =
      second > 1e-3 ? "Local Minimum"
      : second < -1e-3 ? "Local Maximum"
      : "Saddle / Inconclusive";
    return {
      x: Number(cx.toFixed(4)),
      y: Number(yv.toFixed(4)),
      second_derivative: Number(second.toFixed(4)),
      classification
    };
  });

  const inflection_points = infXs.map((ix) => ({
    x: Number(ix.toFixed(4)),
    y: Number(f(ix).toFixed(4))
  }));

  const candidates = [
    { x: lo, y: f(lo), type: "Endpoint" },
    { x: hi, y: f(hi), type: "Endpoint" },
    ...critical_points.map((cp) => ({ x: cp.x, y: cp.y, type: cp.classification }))
  ].filter((c) => Number.isFinite(c.y));

  candidates.sort((u, v) => u.y - v.y);
  const global_minimum = candidates.length ? { x: candidates[0].x, y: Number(candidates[0].y.toFixed(4)), type: candidates[0].type } : null;
  const global_maximum = candidates.length ? { x: candidates[candidates.length - 1].x, y: Number(candidates[candidates.length - 1].y.toFixed(4)), type: candidates[candidates.length - 1].type } : null;

  const plot_points = [];
  for (let i = 0; i <= 140; i++) {
    const xv = lo + (i / 140) * (hi - lo);
    const yv = f(xv);
    if (Number.isFinite(yv) && Math.abs(yv) < 1e5) plot_points.push({ x: xv, y: yv });
  }

  return {
    success: true,
    expression,
    first_derivative: d1 ? d1.deriv : "f'(x)",
    second_derivative: d2 ? d2.deriv : "f''(x)",
    interval: { a: lo, b: hi },
    critical_points,
    inflection_points,
    global_maximum,
    global_minimum,
    number_of_critical_points: critical_points.length,
    plot_points,
    is_client_fallback: true
  };
}

export function clientCalculateRiemann(expr, a, b, n = 8, method = "midpoint") {
  const f = compileMathFunction(expr);
  if (!f) return null;
  try {
    const numA = Number(a);
    const numB = Number(b);
    if (!Number.isFinite(numA) || !Number.isFinite(numB) || !(numA < numB)) return null;
    const numN = Math.max(Number(n) || 8, 1);
    const dx = (numB - numA) / numN;
    let sum = 0;
    const rectangles = [];

    for (let i = 0; i < numN; i++) {
      const x_left = numA + i * dx;
      const x_right = numA + (i + 1) * dx;
      let sampleX;
      if (method === "left") sampleX = x_left;
      else if (method === "right") sampleX = x_right;
      else sampleX = (x_left + x_right) / 2;

      let height = f(sampleX);
      if (method === "trapezoid") {
        height = ((f(x_left) || 0) + (f(x_right) || 0)) / 2;
      }
      if (!Number.isFinite(height)) height = 0;
      sum += height * dx;

      rectangles.push({ x_left, x_right, height, sample_x: sampleX });
    }

    const plot_points = [];
    const steps = 120;
    const margin = Math.max((numB - numA) * 0.15, 0.5);
    const plotA = numA - margin;
    const plotB = numB + margin;
    for (let i = 0; i <= steps; i++) {
      const xv = plotA + (i / steps) * (plotB - plotA);
      const yv = f(xv);
      if (Number.isFinite(yv) && Math.abs(yv) < 1e6) plot_points.push({ x: xv, y: yv });
    }

    const exact = simpsonIntegrate(f, numA, numB, 600);

    return {
      riemann_sum: Number(sum.toFixed(5)),
      exact_integral: Number.isFinite(exact) ? Number(exact.toFixed(5)) : Number(sum.toFixed(5)),
      error: Number.isFinite(exact) ? Number(Math.abs(sum - exact).toFixed(5)) : 0,
      dx: Number(dx.toFixed(4)),
      n: numN,
      method,
      rectangles,
      plot_points,
      is_client_fallback: true
    };
  } catch {
    return null;
  }
}

// ----------------------------------------------------
// SIGNALS & SYSTEMS EXTENDED ENGINE & RANDOM LIBRARY
// ----------------------------------------------------

export const RANDOM_SIGNAL_PRESETS = [
  {
    name: "Linear Chirp Pulse",
    formula: "sin(0.7 * t * t)",
    latex: "x(t) = \\sin(0.7 t^2)",
    domain: "continuous",
    desc: "Frequency sweeps quadratically over time; fundamental to radar, sonar, and spread-spectrum DSP."
  },
  {
    name: "Damped Harmonic Oscillator",
    formula: "exp(-0.35 * abs(t)) * cos(5 * t)",
    latex: "x(t) = e^{-0.35|t|} \\cos(5t)",
    domain: "continuous",
    desc: "Underdamped mechanical spring or RLC electrical tank circuit dissipating kinetic energy."
  },
  {
    name: "Normalized Sinc Pulse",
    formula: "sinc(t)",
    latex: "x(t) = \\frac{\\sin(\\pi t)}{\\pi t}",
    domain: "continuous",
    desc: "Ideal brick-wall low-pass filter impulse response (Nyquist-Shannon reconstruction kernel)."
  },
  {
    name: "Gaussian Wave Packet",
    formula: "exp(-0.5 * t * t) * cos(6 * t)",
    latex: "x(t) = e^{-t^2/2} \\cos(6t)",
    domain: "continuous",
    desc: "Achieves the minimum theoretical time-frequency uncertainty product in Gabor analysis."
  },
  {
    name: "Dual-Tone Acoustic Beat",
    formula: "sin(3 * t) + 0.75 * sin(3.6 * t)",
    latex: "x(t) = \\sin(3t) + 0.75\\sin(3.6t)",
    domain: "continuous",
    desc: "Acoustic wave interference producing envelope amplitude beats at difference frequency Δω."
  },
  {
    name: "Causal Decaying Ramp",
    formula: "step(t) * t * exp(-0.65 * t)",
    latex: "x(t) = t e^{-0.65t} u(t)",
    domain: "continuous",
    desc: "Critically damped second-order step response with single smooth peak at t = 1/a."
  },
  {
    name: "Fourier Square Wave Partial Sum",
    formula: "sin(2 * t) + sin(6 * t)/3 + sin(10 * t)/5",
    latex: "x(t) = \\sin(2t) + \\frac{1}{3}\\sin(6t) + \\frac{1}{5}\\sin(10t)",
    domain: "continuous",
    desc: "First 3 odd harmonics demonstrating rapid synthesis and the Gibbs phenomenon overshoot."
  },
  {
    name: "Triangular Bartlett Pulse",
    formula: "tri(t / 2)",
    latex: "x(t) = \\max(0, 1 - |t|/2)",
    domain: "continuous",
    desc: "Autocorrelation of a rectangular pulse; yields a sinc^2(ω) power spectral density."
  },
  {
    name: "Ricker Wavelet (Mexican Hat)",
    formula: "(1 - t * t) * exp(-0.5 * t * t)",
    latex: "x(t) = (1 - t^2) e^{-t^2/2}",
    domain: "continuous",
    desc: "Negative second derivative of a Gaussian; standard source wavelet in seismic exploration."
  },
  {
    name: "Lorentzian Resonance Curve",
    formula: "1 / (1 + t * t)",
    latex: "x(t) = \\frac{1}{1 + t^2}",
    domain: "continuous",
    desc: "Cauchy distribution characterizing atomic emission spectral lines and optical cavities."
  },
  {
    name: "Exponential Charging Curve",
    formula: "step(t) * (1 - exp(-1.4 * t))",
    latex: "x(t) = (1 - e^{-1.4t}) u(t)",
    domain: "continuous",
    desc: "RC capacitor charging profile reaching 63.2% of final value in one time constant."
  },
  {
    name: "Modulated Sinc Packet",
    formula: "sinc(t) * cos(5 * t)",
    latex: "x(t) = \\text{sinc}(t) \\cos(5t)",
    domain: "continuous",
    desc: "Bandpass signal shifting baseband spectrum to center carrier frequency ω0."
  },
  {
    name: "Half-Wave Rectified Sinusoid",
    formula: "max(0, sin(2 * t))",
    latex: "x(t) = \\max(0, \\sin(2t))",
    domain: "continuous",
    desc: "Ideal diode rectifier preserving positive lobes and introducing DC bias plus harmonics."
  },
  {
    name: "Full-Wave Rectified Cosine",
    formula: "abs(cos(2 * t))",
    latex: "x(t) = |\\cos(2t)|",
    domain: "continuous",
    desc: "Full-wave bridge rectifier doubling the fundamental ripple frequency to 4 rad/s."
  },
  {
    name: "Gaussian Odd Monocycle",
    formula: "-t * exp(-0.5 * t * t)",
    latex: "x(t) = -t e^{-t^2/2}",
    domain: "continuous",
    desc: "Anti-symmetric impulse with exact zero net DC area; ideal for ultra-wideband (UWB) antennas."
  },
  {
    name: "Discrete Moving Average Window",
    formula: "step(n) - step(n - 6)",
    latex: "x[n] = u[n] - u[n - 6]",
    domain: "discrete",
    desc: "Length-6 finite impulse response (FIR) boxcar filter kernel with sinc-like frequency response."
  },
  {
    name: "Discrete Damped Cosine Stem",
    formula: "pow(0.85, abs(n)) * cos(0.6 * n)",
    latex: "x[n] = (0.85)^{|n|} \\cos(0.6n)",
    domain: "discrete",
    desc: "Two-sided exponentially decaying discrete stem sequence."
  },
  {
    name: "Discrete Comb Sampler",
    formula: "rect(n) + rect(n - 3) + rect(n + 3) + rect(n - 6) + rect(n + 6)",
    latex: "x[n] = \\sum_k \\delta[n - 3k]",
    domain: "discrete",
    desc: "Periodic discrete impulse train modeling downsampling and spectral replica imaging."
  },
  {
    name: "Discrete Windowed Burst",
    formula: "sin(0.9 * n) * tri(n / 7)",
    latex: "x[n] = \\sin(0.9n)(1 - |n|/7)",
    domain: "discrete",
    desc: "Triangularly tapered finite-length discrete sinusoidal burst."
  },
  {
    name: "Logarithmic Compression Curve",
    formula: "sgn(t) * log(1 + 2 * abs(t))",
    latex: "x(t) = \\text{sgn}(t) \\ln(1 + 2|t|)",
    domain: "continuous",
    desc: "Non-linear companding characteristic used in telecommunications audio quantization."
  }
];

export function compileSignalFunction(exprStr) {
  if (!exprStr || String(exprStr).length > 300) return null;
  const ast = parseMathAST(exprStr, ["t", "n", "x"]);
  if (!ast) return null;
  return (tVal, nVal = tVal) => {
    const v = evalAST(ast, { t: tVal, n: nVal, x: tVal });
    return Number.isFinite(v) ? v : 0;
  };
}

export function clientGenerateSignal({
  signalType = "step",
  customExpression = "",
  domain = "continuous",
  timeStart = -5,
  timeEnd = 5,
  amplitude = 1,
  frequency = 1,
  phase = 0,
  decay = -0.5,
  pulseWidth = 2,
  timeShift = 0,
  timeScaling = 1,
  timeReversal = false,
  ampScale = 1,
  animPhase = 0
}) {
  const isDiscrete = domain === "discrete";
  const t_start = Math.max(-50, Math.min(Number(timeStart), Number(timeEnd) - 0.1));
  const t_end = Math.min(50, Math.max(Number(timeEnd), Number(timeStart) + 0.1));

  const t_axis = [];
  if (isDiscrete) {
    const n_start = Math.floor(t_start);
    const n_end = Math.ceil(t_end);
    for (let k = n_start; k <= n_end; k++) t_axis.push(k);
  } else {
    const n_pts = 301;
    const step = (t_end - t_start) / (n_pts - 1);
    for (let i = 0; i < n_pts; i++) t_axis.push(t_start + i * step);
  }

  const customFn = signalType === "custom" && customExpression ? compileSignalFunction(customExpression) : null;

  const evalBase = (tVal) => {
    if (signalType === "custom" && customFn) return customFn(tVal, tVal);
    const st = signalType.toLowerCase();
    const amp = Number(amplitude);
    const freq = Number(frequency);
    const ph = Number(phase) + animPhase;
    const dec = Number(decay);
    const w = Number(pulseWidth);

    switch (st) {
      case "impulse":
        return isDiscrete ? (Math.abs(Math.round(tVal)) === 0 ? amp : 0) : (Math.abs(tVal) < 0.05 ? amp : 0);
      case "step":
        return tVal >= -1e-9 ? amp : 0;
      case "ramp":
        return tVal >= 0 ? amp * tVal : 0;
      case "rect":
        return Math.abs(tVal) <= w / 2 + 1e-9 ? amp : 0;
      case "sine":
        return amp * Math.sin(freq * tVal + ph);
      case "cosine":
        return amp * Math.cos(freq * tVal + ph);
      case "exponential":
        return tVal >= -1e-9 ? amp * Math.exp(dec * tVal) : 0;
      case "sinc":
        return Math.abs(tVal) < 1e-9 ? amp : (amp * Math.sin(Math.PI * tVal)) / (Math.PI * tVal);
      case "chirp":
        return amp * Math.sin(freq * tVal * tVal + ph);
      case "gaussian":
        return amp * Math.exp(-0.5 * tVal * tVal);
      case "damped_cosine":
        return amp * Math.exp(-Math.abs(dec) * Math.abs(tVal)) * Math.cos(freq * tVal + ph);
      case "damped_sine":
        return amp * Math.exp(-Math.abs(dec) * Math.abs(tVal)) * Math.cos(freq * tVal + ph);
      case "triangle":
        return Math.abs(tVal) <= w ? amp * (1 - Math.abs(tVal) / w) : 0;
      case "sawtooth": {
        const period = (2 * Math.PI) / Math.max(freq, 0.1);
        const mod = (((tVal + period / 2) % period) + period) % period - period / 2;
        return amp * (2 / period) * mod;
      }
      case "square":
        return Math.sin(freq * tVal + ph) >= 0 ? amp : -amp;
      default:
        return tVal >= -1e-9 ? amp : 0;
    }
  };

  const original_samples = [];
  const transformed_samples = [];
  const scaleA = timeReversal ? -Math.abs(Number(timeScaling) || 1) : (Number(timeScaling) || 1);
  const tShift = Number(timeShift) || 0;
  const yScale = Number(ampScale) || 1;

  let energyOrig = 0;
  let energyTrans = 0;

  for (let i = 0; i < t_axis.length; i++) {
    const tv = t_axis[i];
    const yOrig = evalBase(tv);
    const tArg = scaleA * (tv - tShift);
    const yTrans = yScale * evalBase(tArg);

    const ptOrig = { t: Number(tv.toFixed(4)), y: Number((Number.isFinite(yOrig) ? yOrig : 0).toFixed(4)) };
    const ptTrans = { t: Number(tv.toFixed(4)), y: Number((Number.isFinite(yTrans) ? yTrans : 0).toFixed(4)) };
    original_samples.push(ptOrig);
    transformed_samples.push(ptTrans);

    const dt = isDiscrete ? 1 : i > 0 ? ptOrig.t - original_samples[i - 1].t : 0.03;
    energyOrig += ptOrig.y * ptOrig.y * dt;
    energyTrans += ptTrans.y * ptTrans.y * dt;
  }

  return {
    success: true,
    domain,
    signal_type: signalType,
    original_samples,
    transformed_samples,
    energy_original: Number(energyOrig.toFixed(4)),
    energy_transformed: Number(energyTrans.toFixed(4)),
    is_client_eval: true
  };
}

export function clientCalculateConvolution(presetX = "rect", presetH = "rect", domain = "continuous", currentShift = 0.0, customX = "", customH = "") {
  const isDiscrete = String(domain).toLowerCase() === "discrete";
  const fnCustomX = presetX === "custom" && customX.trim() ? compileSignalFunction(customX) : null;
  const fnCustomH = presetH === "custom" && customH.trim() ? compileSignalFunction(customH) : null;

  if (isDiscrete) {
    const kMin = -8;
    const kMax = 8;
    const kAxis = [];
    for (let k = kMin; k <= kMax; k++) kAxis.push(k);

    const sampleD = (preset, k, customFn) => {
      if (preset === "custom" && customFn) return customFn(k, k);
      if (preset === "rect") return k >= 0 && k <= 3 ? 1.0 : 0.0;
      if (preset === "step") return k >= 0 && k <= 5 ? 1.0 : 0.0;
      if (preset === "exponential") return k >= 0 && k <= 5 ? Math.pow(0.7, k) : 0.0;
      if (preset === "ramp") return k >= 0 && k <= 4 ? k * 0.5 : 0.0;
      if (preset === "impulse") return k === 0 ? 1.0 : 0.0;
      return k >= 0 && k <= 3 ? 1.0 : 0.0;
    };

    const xVals = kAxis.map((k) => sampleD(presetX, k, fnCustomX));
    const currentN = Math.round(Number(currentShift) || 0);
    const hFolded = kAxis.map((k) => sampleD(presetH, currentN - k, fnCustomH));
    const product = xVals.map((xv, i) => xv * hFolded[i]);
    const instantSum = product.reduce((a, b) => a + b, 0);

    const output_points = [];
    for (let nVal = -10; nVal <= 10; nVal++) {
      let s = 0;
      for (let i = 0; i < kAxis.length; i++) s += xVals[i] * sampleD(presetH, nVal - kAxis[i], fnCustomH);
      output_points.push({ n: nVal, y: Number(s.toFixed(4)) });
    }

    return {
      success: true,
      domain: "discrete",
      current_shift: currentN,
      instant_value: Number(instantSum.toFixed(4)),
      x_points: kAxis.map((k, i) => ({ k, y: xVals[i] })),
      h_folded_points: kAxis.map((k, i) => ({ k, y: hFolded[i] })),
      product_points: kAxis.map((k, i) => ({ k, y: product[i] })),
      output_points,
      formula_latex: "y[n] = \\sum_{k=-\\infty}^{\\infty} x[k] h[n - k]",
      is_client_fallback: true
    };
  }

  const nPts = 241;
  const tauAxis = [];
  for (let i = 0; i < nPts; i++) tauAxis.push(-6.0 + (i / (nPts - 1)) * 12.0);
  const dTau = tauAxis[1] - tauAxis[0];

  const sampleC = (preset, t, customFn) => {
    if (preset === "custom" && customFn) return customFn(t, t);
    if (preset === "rect") return t >= -1.0 && t <= 1.0 ? 1.0 : 0.0;
    if (preset === "step") return t >= 0.0 && t <= 3.0 ? 1.0 : 0.0;
    if (preset === "exponential") return t >= 0.0 && t <= 4.0 ? Math.exp(-t) : 0.0;
    if (preset === "ramp") return t >= 0.0 && t <= 2.0 ? t : 0.0;
    if (preset === "impulse") return Math.abs(t) <= 0.08 ? 1.0 : 0.0;
    return t >= -1.0 && t <= 1.0 ? 1.0 : 0.0;
  };

  const xVals = tauAxis.map((tv) => sampleC(presetX, tv, fnCustomX));
  const tCurr = Number(currentShift) || 0;
  const hFolded = tauAxis.map((tv) => sampleC(presetH, tCurr - tv, fnCustomH));
  const product = xVals.map((xv, i) => xv * hFolded[i]);
  const instantIntegral = product.reduce((a, b) => a + b, 0) * dTau;

  const output_points = [];
  for (let i = 0; i < 101; i++) {
    const tVal = -5.0 + (i / 100) * 10.0;
    let s = 0;
    for (let j = 0; j < nPts; j++) s += xVals[j] * sampleC(presetH, tVal - tauAxis[j], fnCustomH);
    output_points.push({ t: Number(tVal.toFixed(3)), y: Number((s * dTau).toFixed(4)) });
  }

  return {
    success: true,
    domain: "continuous",
    current_shift: Number(tCurr.toFixed(3)),
    instant_value: Number(instantIntegral.toFixed(4)),
    x_points: tauAxis.map((tv, i) => ({ t: Number(tv.toFixed(3)), y: Number(xVals[i].toFixed(4)) })),
    h_folded_points: tauAxis.map((tv, i) => ({ t: Number(tv.toFixed(3)), y: Number(hFolded[i].toFixed(4)) })),
    product_points: tauAxis.map((tv, i) => ({ t: Number(tv.toFixed(3)), y: Number(product[i].toFixed(4)) })),
    output_points,
    formula_latex: "y(t) = \\int_{-\\infty}^{\\infty} x(\\tau) h(t - \\tau)\\,d\\tau",
    is_client_fallback: true
  };
}

export function clientCalculateFourier(waveform = "square", harmonics = 5, fundamentalFreq = 1.0, amplitude = 1.0) {
  const f0 = Math.max(0.1, Number(fundamentalFreq) || 1.0);
  const amp = Math.max(0.1, Number(amplitude) || 1.0);
  const nHarm = Math.max(1, Math.min(30, Number(harmonics) || 5));
  const omega0 = 2 * Math.PI * f0;
  const period = 1.0 / f0;

  const nPts = 321;
  const plot_points = [];
  const coeffs = [];
  let formula_latex = "";
  let gibbs_note = "";

  const wf = (waveform || "square").toLowerCase();

  if (wf === "square") {
    formula_latex = "x(t) = \\frac{4A}{\\pi} \\sum_{k=1,3,5,\\dots}^{2N-1} \\frac{\\sin(k \\omega_0 t)}{k}";
    gibbs_note = "Gibbs Phenomenon: ~8.95% asymptotic peak overshoot persists at jump discontinuities regardless of harmonic order N.";
    for (let k = 1; k <= 2 * nHarm - 1; k += 2) {
      const bn = (4 * amp) / (Math.PI * k);
      coeffs.push({
        harmonic: k,
        magnitude: Number(bn.toFixed(4)),
        phase: 0.0,
        term: `\\frac{4A}{${k}\\pi} \\sin(${k}\\omega_0 t)`
      });
    }
  } else if (wf === "sawtooth") {
    formula_latex = "x(t) = \\frac{2A}{\\pi} \\sum_{n=1}^N \\frac{(-1)^{n+1}}{n} \\sin(n \\omega_0 t)";
    gibbs_note = "Sawtooth harmonic amplitudes decay gently as 1/n, producing rich sharp acoustic timbre.";
    for (let n = 1; n <= nHarm; n++) {
      const bn = ((2 * amp) / (Math.PI * n)) * (n % 2 === 1 ? 1 : -1);
      coeffs.push({
        harmonic: n,
        magnitude: Number(Math.abs(bn).toFixed(4)),
        phase: bn < 0 ? 180.0 : 0.0,
        term: `\\frac{2A}{${n}\\pi} \\sin(${n}\\omega_0 t)`
      });
    }
  } else if (wf === "triangle") {
    formula_latex = "x(t) = \\frac{8A}{\\pi^2} \\sum_{k=1,3,5,\\dots}^{2N-1} \\frac{(-1)^{(k-1)/2}}{k^2} \\sin(k \\omega_0 t)";
    gibbs_note = "Triangle wave harmonics decay rapidly as 1/k^2, resulting in smooth C^0 continuity and low high-frequency energy.";
    for (let k = 1; k <= 2 * nHarm - 1; k += 2) {
      const m = (k - 1) / 2;
      const sign = m % 2 === 0 ? 1 : -1;
      const bn = ((8 * amp) / (Math.PI * Math.PI * k * k)) * sign;
      coeffs.push({
        harmonic: k,
        magnitude: Number(Math.abs(bn).toFixed(4)),
        phase: bn < 0 ? 180.0 : 0.0,
        term: `\\frac{8A}{${k}^2\\pi^2} \\sin(${k}\\omega_0 t)`
      });
    }
  } else {
    formula_latex = "x(t) = A \\sin(\\omega_0 t)";
    gibbs_note = "Pure monochromatic sinusoidal tone containing zero harmonic distortion.";
    coeffs.push({
      harmonic: 1,
      magnitude: amp,
      phase: 0.0,
      term: "A \\sin(\\omega_0 t)"
    });
  }

  for (let i = 0; i < nPts; i++) {
    const tv = -period + (i / (nPts - 1)) * (2 * period);
    let exact = 0;

    if (wf === "square") {
      const mod_t = (((tv + period / 2) % period) + period) % period - period / 2;
      exact = mod_t >= 0 ? amp : -amp;
    } else if (wf === "sawtooth") {
      const mod_t = (((tv + period / 2) % period) + period) % period - period / 2;
      exact = ((2 * amp) / period) * mod_t;
    } else if (wf === "triangle") {
      const mod_t = (((tv + period / 2) % period) + period) % period - period / 2;
      exact = amp * (1 - (4 * Math.abs(mod_t)) / period);
    } else {
      exact = amp * Math.sin(omega0 * tv);
    }

    let reconstructed = 0;
    for (const c of coeffs) {
      reconstructed += c.magnitude * (c.phase === 180 ? -1 : 1) * Math.sin(c.harmonic * omega0 * tv);
    }

    plot_points.push({
      t: Number(tv.toFixed(4)),
      exact: Number(exact.toFixed(4)),
      reconstructed: Number(reconstructed.toFixed(4))
    });
  }

  return {
    success: true,
    waveform: wf,
    harmonics: nHarm,
    fundamental_freq: f0,
    amplitude: amp,
    formula_latex,
    gibbs_note,
    coefficients: coeffs,
    plot_points,
    is_client_eval: true
  };
}

export function clientAnalyzeLTI(systemId = "delay", domain = "continuous") {
  const catalog = {
    delay: {
      id: "delay",
      name: "Ideal Delay Operator",
      equation_latex: "y(t) = x(t - 1) \\quad \\text{or} \\quad y[n] = x[n - 2]",
      linear: true,
      time_invariant: true,
      causal: true,
      stable: true,
      memory: "Dynamic (Memory Required)",
      impulse_response: "h(t) = \\delta(t - 1)",
      step_response: "s(t) = u(t - 1)",
      linearity_proof: "T\\{a x_1 + b x_2\\} = a x_1(t - 1) + b x_2(t - 1) = a y_1(t) + b y_2(t). Satisfies superposition.",
      time_invariance_proof: "Shift input by t_0: x(t - t_0) \\implies y(t) = x(t - t_0 - 1) = y(t - t_0). Invariant.",
      causality_proof: "Output at time t depends strictly on past input at t - 1. Never references future values.",
      stability_proof: "\\int_{-\\infty}^{\\infty} |h(t)|\\,dt = 1 < \\infty. System is strictly BIBO stable."
    },
    accumulator: {
      id: "accumulator",
      name: "Accumulator / Discrete Integrator",
      equation_latex: "y[n] = \\sum_{k=-\\infty}^n x[k]",
      linear: true,
      time_invariant: true,
      causal: true,
      stable: false,
      memory: "Dynamic (Infinite Memory)",
      impulse_response: "h[n] = u[n]",
      step_response: "s[n] = (n + 1) u[n]",
      linearity_proof: "Summation is a linear operator: \\sum (a x_1 + b x_2) = a \\sum x_1 + b \\sum x_2.",
      time_invariance_proof: "Shifting the input shifts the summation index identically.",
      causality_proof: "Upper limit of summation is n; no future samples k > n are used.",
      stability_proof: "Step input u[n] produces unbounded ramp y[n] = n + 1 \\to \\infty. BIBO Unstable."
    },
    time_compressor: {
      id: "time_compressor",
      name: "Time Compressor / Decimator",
      equation_latex: "y[n] = x[2n]",
      linear: true,
      time_invariant: false,
      causal: false,
      stable: true,
      memory: "Dynamic",
      impulse_response: "Time-varying kernel h[n, k]",
      step_response: "s[n] = u[2n] = u[n]",
      linearity_proof: "T\\{a x_1 + b x_2\\} = a x_1[2n] + b x_2[2n] = a y_1[n] + b y_2[n]. Superposition holds.",
      time_invariance_proof: "Delaying input by 1 yields x[2n - 1] \\neq x[2(n - 1)] = y[n - 1]. Time-varying.",
      causality_proof: "At n = 2, y[2] = x[4] requires future sample x[4]. Non-causal.",
      stability_proof: "|x[n]| \\le B \\implies |x[2n]| \\le B. BIBO stable."
    },
    integrator: {
      id: "integrator",
      name: "Ideal Integrator / Accumulator",
      equation_latex: "y(t) = \\int_{-\\infty}^t x(\\tau)\\,d\\tau",
      linear: true,
      time_invariant: true,
      causal: true,
      stable: false,
      memory: "Dynamic (Infinite Memory)",
      impulse_response: "h(t) = u(t)",
      step_response: "s(t) = t \\cdot u(t)",
      linearity_proof: "Integration is a linear functional: \\int (a x_1 + b x_2) = a \\int x_1 + b \\int x_2.",
      time_invariance_proof: "Shifting the input bounds shifts the integration window identically.",
      causality_proof: "Upper limit of integration is t; no future values \\tau > t are integrated.",
      stability_proof: "Step input u(t) produces unbounded output y(t) = t \\to \\infty. BIBO Unstable."
    },
    moving_average: {
      id: "moving_average",
      name: "3-Point Moving Average Filter",
      equation_latex: "y[n] = \\frac{1}{3}(x[n] + x[n-1] + x[n-2])",
      linear: true,
      time_invariant: true,
      causal: true,
      stable: true,
      memory: "Dynamic (Finite Memory)",
      impulse_response: "h[n] = \\frac{1}{3}(\\delta[n] + \\delta[n-1] + \\delta[n-2])",
      step_response: "s[n] = \\frac{1}{3}(u[n] + u[n-1] + u[n-2])",
      linearity_proof: "Linear combination of shifted terms satisfies homogeneity and additivity.",
      time_invariance_proof: "Delaying input by k shifts all sample indices uniformly by k.",
      causality_proof: "All sample indices n, n-1, n-2 are past or current. Causal.",
      stability_proof: "\\sum |h[n]| = \\frac{1}{3} + \\frac{1}{3} + \\frac{1}{3} = 1 < \\infty. Strictly BIBO stable."
    },
    squarer: {
      id: "squarer",
      name: "Nonlinear Squarer System",
      equation_latex: "y(t) = x^2(t)",
      linear: false,
      time_invariant: true,
      causal: true,
      stable: true,
      memory: "Memoryless (Static)",
      impulse_response: "\\text{Nonlinear (impulse response undefined)}",
      step_response: "s(t) = u^2(t) = u(t)",
      linearity_proof: "T\\{a x\\} = (a x)^2 = a^2 x^2 \\neq a T\\{x\\}. Superposition fails.",
      time_invariance_proof: "Input shift x(t - t_0) yields y(t) = x^2(t - t_0). Time-invariant.",
      causality_proof: "Current output depends solely on current input at the exact same instant t.",
      stability_proof: "|x(t)| \\le M \\implies |y(t)| \\le M^2 < \\infty. BIBO stable."
    }
  };

  const sys = catalog[systemId] || catalog.delay;
  return {
    success: true,
    domain,
    system: sys,
    is_client_eval: true
  };
}

// ----------------------------------------------------
// UNIVERSAL AI COPILOT REASONING ENGINE (POWERED BY AST CAS)
// ----------------------------------------------------

function extractExpressionFromQuery(msg) {
  const patterns = [
    /(?:derivative|differentiate|diff|d\/dx)\s+(?:of\s+)?(?:f\(x\)\s*=\s*)?([^\n?,;]+)/i,
    /(?:integral|integrate|antiderivative)\s+(?:of\s+)?([^\n?,;]+?)(?:\s+(?:from|with|dx|on)\b|$)/i,
    /(?:critical points?|extrema|minima|maxima)\s+(?:of\s+)?([^\n?,;]+?)(?:\s+on\b|$)/i,
    /(?:taylor|maclaurin)\s+(?:series\s+)?(?:of|for)\s+([^\n?,;]+?)(?:\s+(?:at|around|order)\b|$)/i,
    /(?:mvt|mean value(?: theorem)?)\s+(?:for|of|on)\s+([^\n?,;]+?)(?:\s+(?:on|over|from)\b|$)/i,
    /(?:limit|lim)\s+(?:of\s+)?([^\n?,;]+?)(?:\s+as\b|$)/i,
    /f\(x\)\s*=\s*([^\n?,;]+)/i
  ];
  for (const p of patterns) {
    const m = msg.match(p);
    if (m && m[1]) {
      const candidate = m[1].trim().replace(/\s*(?:dx|at\s+x.*)$/i, "").trim();
      if (parseMathAST(candidate)) return candidate;
    }
  }
  return "";
}

export function clientSolveCopilotQuery(message, persona = "ada", level = "undergraduate") {
  const msg = (message || "").trim();
  const lower = msg.toLowerCase();
  const p = persona.toLowerCase();

  const personaHeader = {
    gauss: "Carl Friedrich Gauss",
    fourier: "Joseph Fourier",
    concise: "Quick Solver Copilot",
    ada: "Ada Lovelace"
  }[p] || "Ada Lovelace";

  const tone = {
    gauss: "By formal axiomatic deduction and rigorous mathematical analysis:",
    fourier: "Decomposing this physical system across its harmonic orthogonal frequency spectrum:",
    concise: "Exact closed-form results and core formulas:",
    ada: "Let us explore the geometric intuition and analytical poetry behind your question!"
  }[p] || "Let us explore the analytical intuition behind your question!";

  const isDerivative = /derivative|differentiate|diff\b|d\/dx|rate of change|slope|tangent/i.test(lower);
  const isIntegral = /integral|integrate|antiderivative|area under|riemann/i.test(lower);
  const isLimit = /limit|\blim\b|continuity|asymptote|l'hopital|indeterminate/i.test(lower);
  const isMVT = /mean value|mvt|secant|rolle/i.test(lower);
  const isCritical = /critical point|extrema|minimum|maximum|inflection/i.test(lower) && !/saddle|hessian|multivariable|f\(x,\s*y\)/i.test(lower);
  const isVector3D = /multivariable|vector field|gradient|saddle|tangent plane|divergence|curl|stokes|green|hessian/i.test(lower);
  const isFourier = /fourier|harmonic|square wave|gibbs|frequency|spectrum|dft|fft/i.test(lower);
  const isConvolution = /convolution|convolve|impulse response|lsim|filter/i.test(lower);
  const isLTI = /lti|linear|time-invariant|bibo|stability|causal|pole|zero|bode/i.test(lower);
  const isTaylor = /taylor|maclaurin|series expansion|polynomial approx/i.test(lower);

  const targetExpr = extractExpressionFromQuery(msg);
  const intervalMatch = msg.match(/\[\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*\]/);
  const limitAtMatch = msg.match(/as\s+x\s*(?:->|→|to)\s*([+-]?(?:inf|oo|infinity|\d*\.?\d+))/i);

  let reply = "";
  let steps = [];
  let actions = [];
  let suggested = [];

  if (isCritical && targetExpr) {
    const lo = intervalMatch ? Number(intervalMatch[1]) : -5;
    const hi = intervalMatch ? Number(intervalMatch[2]) : 5;
    const cpRes = clientCalculateCriticalPoints(targetExpr, lo, hi);
    const cpList = cpRes?.critical_points?.length
      ? cpRes.critical_points.map((c) => `- $x = ${c.x}$, $y = ${c.y}$ (**${c.classification}**, $f''(${c.x}) = ${c.second_derivative}$)`).join("\n")
      : "- No interior stationary points detected on this interval.";
    const d1 = symbolicDifferentiate(targetExpr, 1);
    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Analyzing critical points of $f(x) = ${d1 ? d1.originalLatex : targetExpr}$ on $[${lo}, ${hi}]$:\n\n` +
      `$$f'(x) = ${d1 ? d1.latex : cpRes.first_derivative}$$\n\n` +
      `**Found Extrema:**\n${cpList}`;
    steps = [
      { title: "First Derivative", latex: `f'(x) = ${d1 ? d1.latex : cpRes.first_derivative}`, notes: d1 ? d1.rule : "Differentiated numerically." },
      { title: "Second Derivative Test", latex: `f''(x) = ${symbolicDifferentiate(targetExpr, 2)?.latex || cpRes.second_derivative}`, notes: "f'' > 0 ⇒ local min, f'' < 0 ⇒ local max." },
      { title: "Global Bounds", latex: `\\max = ${cpRes.global_maximum?.y ?? "—"}, \\quad \\min = ${cpRes.global_minimum?.y ?? "—"}`, notes: `Evaluated over [${lo}, ${hi}].` }
    ];
    actions = [
      { label: `Open ${targetExpr} in Critical Points Lab`, domain: "calculus", page: "critical", formula: targetExpr },
      { label: "Visualize Curve in Calculus Engine", domain: "calculus", page: "calculus", formula: targetExpr }
    ];
    suggested = [
      `Find the derivative of ${targetExpr}`,
      `Compute the Taylor series of ${targetExpr} at 0`,
      `Integrate ${targetExpr}`
    ];
  } else if (isDerivative) {
    const expr = targetExpr || "x^3 - 3x";
    const sym = symbolicDifferentiate(expr, 1);
    const d2 = symbolicDifferentiate(expr, 2);
    const origTex = sym ? sym.originalLatex : expr;
    const derivTex = sym ? sym.latex : "f'(x)";

    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Differentiating $f(x) = ${origTex}$ using **${sym ? sym.rule : "symbolic differentiation"}**:\n\n` +
      `$$\\frac{d}{dx}\\left[${origTex}\\right] = ${derivTex}$$\n\n` +
      (d2 ? `Its second derivative (governing concavity) is:\n\n$$f''(x) = ${d2.latex}$$` : "");

    steps = [
      { title: "Newton Difference Quotient", latex: "f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}", notes: "Foundational limit definition." },
      { title: sym ? sym.rule : "Differentiation", latex: `\\frac{d}{dx}\\left[${origTex}\\right] = ${derivTex}`, notes: "Computed symbolically by the in-browser AST CAS." },
      ...(d2 ? [{ title: "Second Derivative (Concavity)", latex: `f''(x) = ${d2.latex}`, notes: "Inflection candidates occur where f''(x) = 0." }] : [])
    ];
    actions = [
      { label: `Load ${expr} in Calculus Engine`, domain: "calculus", page: "calculus", formula: expr },
      { label: "Find Critical Extrema", domain: "calculus", page: "critical", formula: expr },
      { label: "3D MVT Explorer", domain: "calculus", page: "mvt", formula: expr }
    ];
    suggested = [
      `Critical points of ${expr} on [-4, 4]`,
      `Integrate ${expr}`,
      `Taylor series of ${expr}`
    ];
  } else if (isIntegral) {
    const expr = targetExpr || "x^2 + cos(x)";
    const sym = symbolicIntegrate(expr);
    const ast = parseMathAST(expr);
    const origTex = ast ? astToLatex(ast) : expr;
    let defText = "";
    if (intervalMatch) {
      const aVal = Number(intervalMatch[1]);
      const bVal = Number(intervalMatch[2]);
      const numVal = clientCalculateCalculus(expr, "definite_integral", 1, aVal, bVal);
      if (numVal && !numVal.error) {
        defText = `\n\nEvaluating the definite integral on $[${aVal}, ${bVal}]$:\n\n$$\\int_{${aVal}}^{${bVal}} \\left(${origTex}\\right)\\,dx \\approx ${numVal.latex}$$`;
      }
    }

    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      (sym
        ? `Computing the indefinite integral of $f(x) = ${origTex}$:\n\n$$\\int \\left(${origTex}\\right)\\,dx = ${sym.latex}$$`
        : `The expression $f(x) = ${origTex}$ has no simple elementary antiderivative in the lightweight client CAS — use the **Definite Integral** or **Riemann Sums** lab to compute it to high precision via Simpson quadrature.`) +
      defText;

    steps = [
      { title: "Riemann Integral Definition", latex: "\\int_a^b f(x)\\,dx = \\lim_{n \\to \\infty} \\sum_{i=1}^n f(x_i^*)\\,\\Delta x", notes: "Infinite limit of partition area." },
      { title: sym ? sym.rule : "Numerical Quadrature", latex: sym ? `\\int \\left(${origTex}\\right)\\,dx = ${sym.latex}` : `\\int_a^b \\left(${origTex}\\right)\\,dx`, notes: sym ? "Exact closed-form antiderivative." : "Switch to Calculus Lab / Riemann Sums for numerical value." },
      { title: "Fundamental Theorem of Calculus", latex: "\\frac{d}{dx}\\left[\\int_a^x f(t)\\,dt\\right] = f(x)", notes: "Differentiation and integration are inverse operators." }
    ];
    actions = [
      { label: `Riemann Sums for ${expr}`, domain: "calculus", page: "riemann", formula: expr },
      { label: "Symbolic Calculus Engine", domain: "calculus", page: "calculus", formula: expr }
    ];
    suggested = [
      `Integrate ${expr} from 0 to 2`,
      `Differentiate ${expr}`,
      "Why does Simpson's rule achieve O(h^4) accuracy?"
    ];
  } else if (isLimit) {
    const expr = targetExpr || "sin(x)/x";
    const pt = limitAtMatch ? limitAtMatch[1] : "0";
    const limRes = clientCalculateLimit(expr, pt, "limit", "both");
    const ast = parseMathAST(expr);
    const origTex = ast ? astToLatex(ast) : expr;

    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Evaluating the limit as $x \\to ${pt}$:\n\n` +
      `$$\\lim_{x \\to ${pt}} \\left(${origTex}\\right) = ${limRes.error ? "\\text{Error}" : limRes.result}$$\n\n` +
      (limRes.left_limit ? `- Left-hand limit ($x \\to ${pt}^-$): \`${limRes.left_limit}\`\n- Right-hand limit ($x \\to ${pt}^+$): \`${limRes.right_limit}\`` : "");

    steps = [
      { title: "One-Sided Evaluation", latex: `\\lim_{x \\to ${pt}^-} f(x) = ${limRes.left_limit || limRes.result}, \\quad \\lim_{x \\to ${pt}^+} f(x) = ${limRes.right_limit || limRes.result}`, notes: "Two-sided limit exists iff both sides match." },
      { title: "L'Hôpital's Rule (Indeterminate 0/0 or ∞/∞)", latex: "\\lim_{x \\to c} \\frac{f(x)}{g(x)} = \\lim_{x \\to c} \\frac{f'(x)}{g'(x)}", notes: "Differentiate numerator and denominator independently." },
      { title: "Epsilon-Delta Definition", latex: "0 < |x - c| < \\delta \\implies |f(x) - L| < \\epsilon", notes: "Rigorous topological guarantee." }
    ];
    actions = [
      { label: "Launch Limits & Continuity Lab", domain: "calculus", page: "limits", formula: expr },
      { label: "Inspect in Calculus Engine", domain: "calculus", page: "calculus", formula: expr }
    ];
    suggested = [
      "Limit of (exp(x) - 1)/x as x -> 0",
      "Limit of (1 - cos(x))/x^2 as x -> 0",
      "Explain the Squeeze Theorem"
    ];
  } else if (isTaylor) {
    const expr = targetExpr || "sin(x)";
    const tay = clientCalculateTaylor(expr, 0, 5);
    const ast = parseMathAST(expr);
    const origTex = ast ? astToLatex(ast) : expr;

    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Computing the order-5 **Maclaurin expansion** ($a = 0$) of $f(x) = ${origTex}$:\n\n` +
      `$$P_5(x) = ${tay.latex}$$`;

    steps = [
      { title: "Taylor Formula", latex: "f(x) = \\sum_{n=0}^\\infty \\frac{f^{(n)}(a)}{n!}(x - a)^n", notes: "Matches all derivatives up to order N at a." },
      { title: "Computed Expansion", latex: `P_5(x) = ${tay.latex}`, notes: "Generated live by the client AST differentiator." },
      { title: "Lagrange Remainder", latex: "|R_N(x)| \\le \\frac{M}{(N+1)!}|x - a|^{N+1}", notes: "Upper bound on truncation error." }
    ];
    actions = [
      { label: `Plot ${expr} in Taylor Lab`, domain: "calculus", page: "taylor", formula: expr },
      { label: "Symbolic Calculus Engine", domain: "calculus", page: "calculus", formula: expr }
    ];
    suggested = [
      "Taylor series of exp(x)",
      "Taylor series of cos(x)",
      "Differentiate " + expr
    ];
  } else if (isMVT) {
    const expr = targetExpr || "x^3 - x";
    const lo = intervalMatch ? Number(intervalMatch[1]) : 0;
    const hi = intervalMatch ? Number(intervalMatch[2]) : 2;
    const mvt = clientEvaluateMVT(expr, lo, hi);
    const ast = parseMathAST(expr);
    const origTex = ast ? astToLatex(ast) : expr;

    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Applying the **Mean Value Theorem** to $f(x) = ${origTex}$ on $[${lo}, ${hi}]$:\n\n` +
      (mvt
        ? `- Secant slope: $m_{\\text{sec}} = \\frac{f(${hi}) - f(${lo})}{${hi} - ${lo}} = ${Number(mvt.secant_slope.toFixed(4))}$\n- Interior point(s) $c \\in (${lo}, ${hi})$: **${mvt.mvt_points.map((v) => `c ≈ ${v}`).join(", ")}**`
        : `$$f'(c) = \\frac{f(b) - f(a)}{b - a}$$`);

    steps = [
      { title: "MVT Hypotheses", latex: `f \\in C[${lo}, ${hi}] \\quad \\text{and} \\quad f \\in D(${lo}, ${hi})`, notes: "Continuity on closed, differentiability on open interval." },
      { title: "Secant Slope", latex: `m_{\\text{sec}} = ${mvt ? Number(mvt.secant_slope.toFixed(4)) : "\\frac{f(b)-f(a)}{b-a}"}`, notes: "Average rate of change across the interval." },
      { title: "Solved Point(s) c", latex: `c \\approx ${mvt ? mvt.mvt_points.join(",\\ ") : "?"}`, notes: "Instantaneous slope equals global secant slope." }
    ];
    actions = [
      { label: `Open ${expr} in 3D MVT Explorer`, domain: "calculus", page: "mvt", formula: expr },
      { label: "Play Speed Tangents Arena", domain: "practice" }
    ];
    suggested = [
      "What is Rolle's Theorem?",
      `Critical points of ${expr} on [${lo}, ${hi}]`,
      `Differentiate ${expr}`
    ];
  } else if (isVector3D) {
    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `In 3D multivariable calculus, for any differentiable scalar field $z = f(x, y)$, the **Gradient Vector** $\\nabla f$ points in the exact direction of steepest ascent:\n\n` +
      `$$\\nabla f(x, y) = \\left\\langle \\frac{\\partial f}{\\partial x}, \\frac{\\partial f}{\\partial y} \\right\\rangle$$\n\n` +
      `For a 2D vector field $\\mathbf{F} = \\langle P, Q \\rangle$, **Divergence** $\\nabla \\cdot \\mathbf{F} = P_x + Q_y$ measures outward flux density (sources/sinks), while **Curl** $\\nabla \\times \\mathbf{F} = (Q_x - P_y)\\hat{k}$ measures local rotation (vorticity).`;

    steps = [
      { title: "Gradient Vector", latex: "\\nabla f(x, y) = \\langle f_x, f_y \\rangle", notes: "Orthogonal to level curves f(x, y) = c." },
      { title: "Divergence (Flux Density)", latex: "\\nabla \\cdot \\mathbf{F} = \\frac{\\partial P}{\\partial x} + \\frac{\\partial Q}{\\partial y}", notes: "Positive ⇒ source, Negative ⇒ sink." },
      { title: "2D Scalar Curl (Vorticity)", latex: "(\\nabla \\times \\mathbf{F})_z = \\frac{\\partial Q}{\\partial x} - \\frac{\\partial P}{\\partial y}", notes: "Positive ⇒ counter-clockwise swirl." }
    ];
    actions = [
      { label: "Launch 3D Vector Calculus & Flow Lab", domain: "calculus", page: "multivariable" },
      { label: "Critical Points Analyzer", domain: "calculus", page: "critical" }
    ];
    suggested = [
      "Why is the gradient perpendicular to level contours?",
      "Explain Green's Theorem and Stokes' Theorem",
      "How do Lagrange multipliers find constrained extrema?"
    ];
  } else if (isFourier) {
    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Any periodic signal $x(t) = x(t + T)$ with fundamental frequency $\\omega_0 = 2\\pi/T$ decomposes into orthogonal harmonics:\n\n` +
      `$$x(t) = a_0 + \\sum_{n=1}^\\infty \\left[ a_n \\cos(n\\omega_0 t) + b_n \\sin(n\\omega_0 t) \\right]$$\n\n` +
      `Near jump discontinuities, truncated synthesis exhibits **Gibbs phenomenon** (~8.95% peak overshoot regardless of $N$).`;

    steps = [
      { title: "Fourier Series Synthesis", latex: "x(t) = a_0 + \\sum_{n=1}^N [a_n \\cos(n\\omega_0 t) + b_n \\sin(n\\omega_0 t)]", notes: "Orthogonal basis projection." },
      { title: "Gibbs Overshoot", latex: "\\lim_{N \\to \\infty} \\max |x_N(t)| \\approx 1.0895 \\cdot \\text{Jump}", notes: "Non-uniform convergence at discontinuities." },
      { title: "Parseval's Theorem", latex: "\\frac{1}{T}\\int_0^T |x(t)|^2 dt = a_0^2 + \\frac{1}{2}\\sum (a_n^2 + b_n^2)", notes: "Energy is conserved across domains." }
    ];
    actions = [
      { label: "Launch Fourier Analysis & Audio DSP", domain: "signals", sub: "fourier" },
      { label: "Open Pole-Zero & Bode Lab", domain: "signals", sub: "polezero" }
    ];
    suggested = [
      "Why do square waves have only odd harmonics?",
      "Explain Parseval's energy theorem",
      "How does convolution relate to Fourier multiplication?"
    ];
  } else if (isConvolution) {
    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `**Convolution** computes the output of any LTI system for input $x(t)$ and impulse response $h(t)$:\n\n` +
      `$$y(t) = (x * h)(t) = \\int_{-\\infty}^{\\infty} x(\\tau)\\,h(t - \\tau)\\,d\\tau$$\n\n` +
      `In the frequency domain this simplifies to pointwise multiplication: $Y(\\omega) = X(\\omega) \\cdot H(\\omega)$.`;

    steps = [
      { title: "Continuous Convolution", latex: "y(t) = \\int_{-\\infty}^{\\infty} x(\\tau) h(t - \\tau)\\,d\\tau", notes: "Fold, shift, multiply, integrate." },
      { title: "Discrete Convolution", latex: "y[n] = \\sum_{k=-\\infty}^{\\infty} x[k] h[n - k]", notes: "Overlap-add sum." },
      { title: "Convolution Theorem", latex: "\\mathcal{F}\\{x * h\\} = X(\\omega)\\cdot H(\\omega)", notes: "Time convolution ⇔ frequency multiplication." }
    ];
    actions = [
      { label: "Launch 4-Track Convolution Lab", domain: "signals", sub: "convolution" },
      { label: "Open Pole-Zero & Bode Lab", domain: "signals", sub: "polezero" }
    ];
    suggested = [
      "Why is convolution commutative?",
      "Convolve two rectangular pulses",
      "How do poles affect system stability?"
    ];
  } else if (isLTI) {
    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `A continuous-time **LTI system** with transfer function $H(s) = \\frac{B(s)}{A(s)}$ is **BIBO stable** if and only if all poles lie strictly in the open left-half $s$-plane ($\\operatorname{Re}(p_k) < 0$):\n\n` +
      `$$\\int_{-\\infty}^\\infty |h(t)|\\,dt < \\infty$$\n\n` +
      `You can drag poles across the imaginary axis in the **Pole-Zero & Bode Lab** to watch stability and frequency response change live!`;

    steps = [
      { title: "Superposition (Linearity)", latex: "T\\{a x_1 + b x_2\\} = a y_1 + b y_2", notes: "Additivity + homogeneity." },
      { title: "Time-Invariance", latex: "x(t - t_0) \\implies y(t - t_0)", notes: "Behavior independent of clock time." },
      { title: "s-Plane BIBO Stability", latex: "\\operatorname{Re}(p_k) < 0 \\; \\forall k", notes: "Right-half-plane poles cause exponential blow-up." }
    ];
    actions = [
      { label: "Open Pole-Zero & Bode Lab", domain: "signals", sub: "polezero" },
      { label: "Open LTI System Analyzer", domain: "signals", sub: "lti" }
    ];
    suggested = [
      "Why do right-half-plane poles cause instability?",
      "Explain Bode magnitude and phase plots",
      "Prove whether y(t) = x^2(t) is linear"
    ];
  } else {
    reply =
      `**${personaHeader}:** ${tone}\n\n` +
      `Regarding **"${msg}"**: try asking me to compute a concrete expression directly (I now run a live symbolic AST parser & numerical solver in-browser!), for example:\n\n` +
      `- *"differentiate x^3*sin(2x) + exp(-x)"*\n` +
      `- *"integrate x^2 + 3*cos(2x) from 0 to 2"*\n` +
      `- *"limit of (1 - cos(x))/x^2 as x -> 0"*\n` +
      `- *"critical points of x^3 - 3x on [-3, 3]"*\n` +
      `- *"taylor series of exp(-x^2)"*`;

    steps = [
      { title: "Symbolic Differentiation", latex: "\\frac{d}{dx}[f(g(x))] = f'(g(x))g'(x)", notes: "Supports sums, products, quotients, powers, and chain rule." },
      { title: "Definite & Indefinite Integration", latex: "\\int_a^b f(x)\\,dx = F(b) - F(a)", notes: "Exact term-by-term + 800-point Simpson quadrature." },
      { title: "Harmonic & s-Plane Analysis", latex: "H(s) = \\frac{\\prod (s - z_m)}{\\prod (s - p_k)}", notes: "Explore live poles, zeros, Bode plots, and Web Audio DSP." }
    ];
    actions = [
      { label: "Symbolic Calculus Engine", domain: "calculus", page: "calculus" },
      { label: "3D Vector Calculus & Flow", domain: "calculus", page: "multivariable" },
      { label: "Pole-Zero & Bode Lab", domain: "signals", sub: "polezero" },
      { label: "Fourier Analysis Lab", domain: "signals", sub: "fourier" }
    ];
    suggested = [
      "Differentiate x^2 * sin(3x)",
      "Integrate x^2 + cos(2x) from 0 to 2",
      "Critical points of x^3 - 3x on [-3, 3]"
    ];
  }

  return {
    success: true,
    reply,
    persona_name: personaHeader,
    steps,
    actions,
    suggested_prompts: suggested
  };
}
