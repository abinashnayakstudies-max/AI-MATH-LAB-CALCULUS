import test from "node:test";
import assert from "node:assert/strict";
import {
  symbolicDifferentiate,
  symbolicIntegrate,
  clientEvaluateFunctionValue,
  clientEvaluateMVT,
  clientCalculateCalculus,
  clientCalculateTaylor,
  clientCalculateLimit,
  clientCalculateCriticalPoints,
  clientCalculateRiemann,
  clientCalculateConvolution,
  clientCalculateFourier,
  clientAnalyzeLTI,
  clientSolveCopilotQuery,
  compile2DFunction,
  RANDOM_SIGNAL_PRESETS
} from "../src/clientMathEngine.js";

test("symbolicDifferentiate handles polynomials, product rule, and chain rule", () => {
  assert.equal(symbolicDifferentiate("x^3 - 3x").latex, "3x^{2} - 3");
  assert.equal(
    symbolicDifferentiate("x^2*sin(3x)").latex,
    "2x \\cdot \\sin\\left(3x\\right) + x^{2} \\cdot 3\\cos\\left(3x\\right)"
  );
  assert.equal(symbolicDifferentiate("exp(-x^2)").latex, "-\\left(e^{-x^{2}} \\cdot 2x\\right)");
  assert.equal(symbolicDifferentiate("ln(x^2 + 1)").latex, "\\frac{1}{x^{2} + 1} \\cdot 2x");
});

test("symbolicIntegrate handles linear combinations and trig/exp", () => {
  const res = symbolicIntegrate("x^2 + 3*cos(2x)");
  assert.ok(res);
  assert.ok(res.latex.includes("x^{3}"));
  assert.ok(res.latex.includes("1.5\\sin\\left(2x\\right)"));
  assert.ok(res.latex.endsWith("+ C"));
});

test("clientCalculateCalculus definite integral via Simpson quadrature", () => {
  const res = clientCalculateCalculus("x^2", "definite_integral", 1, 0, 3);
  assert.equal(res.success, true);
  assert.ok(Math.abs(Number(res.result) - 9) < 1e-4);
});

test("clientEvaluateFunctionValue evaluates expressions accurately", () => {
  const res = clientEvaluateFunctionValue("sin(x) + x^2", 0);
  assert.equal(res.value, 0);
  assert.ok(clientEvaluateFunctionValue("1/0", 0).error);
});

test("clientCalculateLimit evaluates classic indeterminate forms", () => {
  assert.equal(clientCalculateLimit("sin(x)/x", "0").result, "1");
  const lim = Number(clientCalculateLimit("(1 - cos(x))/x^2", "0").result);
  assert.ok(Math.abs(lim - 0.5) < 1e-3);
});

test("clientCalculateTaylor generates Maclaurin sin(x) order 5", () => {
  const res = clientCalculateTaylor("sin(x)", 0, 5);
  assert.equal(res.success, true);
  assert.equal(res.terms.length, 3);
  assert.equal(res.terms[0].order, 1);
  assert.equal(res.terms[1].order, 3);
  assert.equal(res.terms[2].order, 5);
});

test("clientCalculateCriticalPoints classifies extrema on x^3 - 3x", () => {
  const res = clientCalculateCriticalPoints("x^3 - 3x", -4, 4);
  assert.equal(res.critical_points.length, 2);
  assert.equal(res.critical_points[0].classification, "Local Maximum");
  assert.equal(res.critical_points[1].classification, "Local Minimum");
  assert.ok(Math.abs(res.critical_points[0].x + 1) < 1e-2);
  assert.ok(Math.abs(res.critical_points[1].x - 1) < 1e-2);
});

test("clientEvaluateMVT finds c = 2/sqrt(3) for x^3 - x on [0, 2]", () => {
  const res = clientEvaluateMVT("x^3 - x", 0, 2);
  assert.ok(Math.abs(res.mvt_points[0] - 2 / Math.sqrt(3)) < 1e-2);
});

test("clientCalculateRiemann approximates integral of x^2 on [0, 3]", () => {
  const res = clientCalculateRiemann("x^2", 0, 3, 20, "midpoint");
  assert.ok(Math.abs(res.exact_integral - 9) < 1e-3);
  assert.ok(Math.abs(res.riemann_sum - 9) < 0.1);
});

test("clientCalculateConvolution matches continuous and discrete math", () => {
  const cont = clientCalculateConvolution("rect", "rect", "continuous", 0);
  assert.equal(cont.success, true);
  assert.ok(Math.abs(cont.instant_value - 2.0) < 0.1);

  const disc = clientCalculateConvolution("rect", "rect", "discrete", 2);
  assert.equal(disc.instant_value, 3);

  const custom = clientCalculateConvolution("custom", "custom", "continuous", 0, "rect(t/2)", "rect(t/2)");
  assert.equal(custom.success, true);
  assert.ok(Math.abs(custom.instant_value - 2.0) < 0.2);
});

test("clientCalculateFourier and clientAnalyzeLTI return valid LaTeX", () => {
  const fourier = clientCalculateFourier("square", 5, 1, 1);
  assert.equal(fourier.success, true);
  assert.equal(fourier.coefficients.length, 5);
  assert.ok(fourier.formula_latex.includes("\\frac"));

  const lti = clientAnalyzeLTI("moving_average", "discrete");
  assert.equal(lti.system.stable, true);
  assert.ok(lti.system.equation_latex.includes("\\frac"));
});

test("clientSolveCopilotQuery executes symbolic AST queries", () => {
  const diffQ = clientSolveCopilotQuery("differentiate x^3 + sin(2x)");
  assert.ok(diffQ.steps[1].latex.includes("3x^{2} + 2\\cos\\left(2x\\right)"));

  const limQ = clientSolveCopilotQuery("limit of (exp(x)-1)/x as x -> 0");
  assert.ok(limQ.reply.includes("= 1"));
});

test("compile2DFunction and RANDOM_SIGNAL_PRESETS sanity", () => {
  assert.ok(Math.abs(compile2DFunction("sin(y)")(0, Math.PI / 2) - 1) < 1e-9);
  assert.ok(RANDOM_SIGNAL_PRESETS.length >= 15);
  for (const p of RANDOM_SIGNAL_PRESETS) {
    assert.ok(!p.latex.includes("\f"), `Form-feed corruption in preset ${p.name}`);
    assert.ok(!p.latex.includes("\t"), `Tab corruption in preset ${p.name}`);
  }
});
