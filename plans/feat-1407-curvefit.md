# CURVEFIT: nonlinear least squares as scipy's curve_fit (#1407)

LINEST, LOGEST and OLS fit models linear in their parameters. `CURVEFIT(known_y, known_x, model, [initial])`
fits a model that is not: a named one or a LAMBDA of x and the parameters. It spills a header row and one row
per parameter: its name, its estimate (scipy's `popt`) and its standard error (`sqrt(diag(pcov))`).

## Models

| model | curve | parameters |
|---|---|---|
| `"exp"` | a·e^(b·x) | a, b |
| `"exp_offset"` | a·e^(b·x) + c | a, b, c |
| `"power"` | a·x^b | a, b |
| `"logistic"` | L / (1 + e^(−k·(x − x0))) | L, k, x0 |
| `"gompertz"` | a·e^(−b·e^(−c·x)) | a, b, c |
| `LAMBDA(x, p1, …, f)` | f | p1, … (its own names) |

The LAMBDA is called once per trial point with x as the whole column, so `a*EXP(b*x)` answers every x at once;
a single number is read as the same value at every x.

## Rules (each a pure function in its own file)

- `levenberg-marquardt.ts`: Levenberg–Marquardt with Marquardt's diagonal scaling, a central-difference
  Jacobian, and a budget counted in model evaluations (not time), reported to a `WorkMeter`. It stops when a
  step moves no parameter by more than a small share of its size, or no longer lowers the residual sum of
  squares by more than a small share of it. The budget spent without settling is #NUM! (scipy raises
  "Optimal parameters not found"). The linear solves reuse MSOLVE's `solveSystem`.
- `curvefit-models.ts`: the named models and their parameter names.
- `curvefit-starts.ts`: default starts from a linearised fit, reusing LINEST's least squares: ln y on x
  (exp), ln y on ln x (power), the logit and the log-log of y over a level just above the largest y
  (logistic, Gompertz), and for exp_offset an exponential over y less a level just below the smallest y or
  above the largest, whichever fits better. Data the linearisation cannot take (a y of the wrong sign, an x
  at or below 0 for power) start from 1s, as scipy does without p0; so does a LAMBDA.
- `curvefit-math.ts`: the covariance as curve_fit gives it without `absolute_sigma`: (JᵀJ)⁻¹ times the
  residual sum of squares over n − p; and the spilled table.

## Arguments and errors

- known_y and known_x as LINEST reads one x variable; more than one x variable is #VALUE!.
- Fewer points than parameters is #NUM! (scipy raises). As many: the estimates, with standard errors
  #DIV/0! (no degrees of freedom; scipy gives inf).
- A model word that is none of these, a LAMBDA without a parameter after x, or `initial` with a count other
  than the parameters' is #VALUE!.
- A model that is not a finite number at the start: the LAMBDA's own error, else #NUM! (scipy raises).
- JᵀJ singular at the estimates: standard errors #NUM! (scipy: "covariance could not be estimated").

## Verification

`tests/tools/generate_curvefit_reference.py` (uv, scipy pinned) writes `tests/engine/fixtures/curvefit-reference.json`
from generated noisy data for every model and a LAMBDA. scipy is run twice: with its defaults, and with tight
tolerances from the same start (the converged optimum). The engine must give the converged optimum's
parameters and standard errors within tolerance, and a residual sum of squares no worse than scipy's
defaults. The comparison is against the converged optimum rather than scipy's last iterate because scipy
stops at its default relative tolerances on the sum of squares and the step, so its iterate is not a fixed point
another implementation should reproduce digit for digit. Cases left without `initial` are checked against
scipy started from the true parameters, so the default starts are tested to reach that optimum.

Property tests with a printed seed: on exact data from each model the fit recovers the parameters; the
evaluation count never passes the budget.
