// What the model guidance and the bundled samples say a formula can call must be
// exactly what the engine registers: a documented name the engine lacks evaluates
// to #NAME?. agentcalc checks its own docs/functions.md against the registry.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isRegisteredFunction } from "../../src/core/functionList.ts";
import { SYSTEM_PROMPT, TOOL_DEFINITION } from "../../src/core/definition.ts";
import { allGuidance } from "../../src/core/guidanceTopics.ts";
import { samples } from "../../src/core/samples.ts";
import { FUNCTION_NAME_SOURCE } from "agentcalc/internal/functionName";
import { isSpreadsheetError } from "agentcalc/internal/spreadsheet-errors";
import { spilledBeside } from "./formulaAnswers.ts";

// The system prompt and the topics read on demand: together, all a model can be told.
const GUIDANCE = [SYSTEM_PROMPT, ...allGuidance().map(([, text]) => text)].join(" ");

// The engine upper-cases a name before looking it up, so match any case. The
// whole text is scanned rather than just the formulas in it, so a prose word
// written directly before "(" fails the check too — deliberately, as a false
// alarm is cheaper than a missed call.
const FUNCTION_CALL = new RegExp(`\\b(${FUNCTION_NAME_SOURCE})\\(`, "gi");

const functionsIn = (formula: string): string[] => [...formula.matchAll(FUNCTION_CALL)].map((match) => match[1] ?? "");

/** Every string value starting with "=" anywhere inside `value`. */
const formulasIn = (value: unknown): string[] => {
  if (typeof value === "string") return value.startsWith("=") ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(formulasIn);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(formulasIn);
  return [];
};

// Upper case only, so a prose word in the list ("etc.") is not taken for a name.
const LISTED_NAME = new RegExp(`^(?:${FUNCTION_NAME_SOURCE})$`);

// Google Sheets functions an agent writes from Sheets habit.
const SHEETS_HABIT_FUNCTIONS = `SPLIT JOIN REGEXMATCH FLATTEN SORTN ARRAY_CONSTRAIN COUNTUNIQUE COUNTUNIQUEIFS
  ISBETWEEN AVERAGE.WEIGHTED MARGINOFERROR ISDATE ISEMAIL ISURL EPOCHTODATE TO_DATE TO_PERCENT TO_DOLLARS TO_PURE_NUMBER TO_TEXT
  ADD MINUS MULTIPLY DIVIDE EQ NE GT GTE LT LTE UMINUS UPLUS UNARY_PERCENT IMLOG IMTANH IMCOTH`.split(/\s+/);

// pandas-style analysis functions an agent reaches for to look at or clean data in one formula.
const ANALYSIS_FUNCTIONS = `DESCRIBE VALUECOUNTS CORRMATRIX COVMATRIX GROUPBY PIVOTBY CUMSUM CUMPROD CUMMAX CUMMIN FILLNA INTERPOLATE DIFF
  PCTCHANGE ROLLING RESAMPLE ROLLING2 EXPANDING SHIFT RANKS EMA ZSCORE OUTLIERS AUTOCORREL PACF CCF ADFULLER DECOMPOSE CUMCOUNT
  INTERP SPLINE CUT QCUT DUMMIES DROPNA DUPLICATED DROPDUPLICATES EXPLODE FUZZYSCORE FUZZYLOOKUP`.split(/\s+/);

// Weighted statistics an agent reaches for over survey weights and pre-aggregated counts.
const WEIGHTED_FUNCTIONS = ["AVERAGE.WEIGHTED", "MEDIAN.WEIGHTED", "PERCENTILE.WEIGHTED", "STDEV.WEIGHTED"];

// Numerical functions an agent reaches for to integrate, optimise, interpolate, filter or count, as numpy and scipy.
const NUMERICAL_FUNCTIONS = `TRAPEZOID GRADIENT FFT IFFT PERIODOGRAM INTEGRATE INTEGRATE2 ROOT DERIVATIVE DERIV.TEXT TAYLOR ODE.SOLVE
  SIMPSON CUMTRAPZ MINIMIZE.SCALAR MINIMIZE MAXIMIZE.SCALAR MAXIMIZE LINPROG MILP INTERP2 SMOOTHSPLINE ISOTONIC GRIDDATA RBF
  BUTTER CHEBY1 FIRWIN LFILTER FILTFILT MEDFILT DETREND WELCH CSD COHERENCE RFFT FFTFREQ RFFTFREQ HILBERT CORRELATE WINDOW
  ZETA DIGAMMA POLYGAMMA BETA GAMMAINC BETAINC EXPINT EI LAMBERTW LEGENDRE ELLIPK ELLIPE HYP2F1 AIRY FRESNEL SICI SHICHI
  DAWSON ERFINV ERFCINV ERFCX SPHBESSELJ SPHBESSELY STRUVE HERMITE LAGUERRE CHEBYSHEVT CHEBYSHEVU JACOBIP GEGENBAUER GAUSSNODES
  ISPRIME FACTORINT PRIMES NEXTPRIME TOTIENT MODPOW MODINV RATIONAL COMBINATIONS PERMUTATIONS CARTESIAN SETUNION
  SETINTERSECT SETDIFF STIRLING2 BELL CATALAN RANDOM.DRAW SOBOL HALTON LHS`.split(/\s+/);

// Linear algebra functions an agent reaches for to solve and decompose matrices, as numpy.linalg.
const LINEAR_ALGEBRA_FUNCTIONS = `MSOLVE MEIGEN MSVD MCHOLESKY MRANK MTRACE MNORM MEIG MQR MLU MPINV MLSTSQ MPOWER MEXP MKRON MCOND MNULL
  MORTH`.split(/\s+/);

// Statistics functions an agent reaches for to test, estimate or describe beyond the significance functions.
const STATISTICS_FUNCTIONS =
  `T.TEST MANNWHITNEY.TEST WILCOXON.TEST KS.TEST SHAPIRO.TEST FRIEDMAN.TEST ANOVA.TEST NORMAL.TEST SKEW.TEST KURT.TEST FLIGNER.TEST MOOD.TEST ANSARI.TEST BRUNNERMUNZEL.TEST COCHRANQ.TEST
  TREND.TEST MANTELHAENSZEL.TEST WHITE.TEST RESET.TEST GOLDFELDQUANDT.TEST BINOM.TEST PROPORTION.CI POWER.TTEST
  POWER.PROPORTIONS MAD SEM IQR VARIATION ENTROPY QUANTILE HISTOGRAM KDE DIST DIST.FIT KS.1SAMP ODDSRATIO RELATIVERISK
  ANOVA.TABLE ANOVA2 ANOVA.RM MANOVA TOST PERMUTATION.TEST CRONBACH.ALPHA ICC FLEISS.KAPPA KRIPPENDORFF.ALPHA KENDALL.W
  BAYES.BINOMIAL BAYES.POISSON BAYES.NORMAL BAYES.ABTEST KAPLANMEIER LOGRANK.TEST COXPH COXPH.PREDICT`.split(/\s+/);

// Model functions an agent reaches for to fit, score, classify, cluster or prepare data, as statsmodels and scikit-learn.
const MODEL_FUNCTIONS = `OLS.PREDICT OLS.INFLUENCE WLS POISSON.REG GLM RLM QUANTREG QUANTREG.PREDICT THEILSLOPES SIEGELSLOPES RIDGE
  LASSO ELASTICNET ELASTICNET.CV MNLOGIT MNLOGIT.PREDICT ORDLOGIT MIXEDLM MIXEDLM.RANDOM IV2SLS PANELOLS CURVEFIT POLYFIT
  POLYVAL POLYROOTS POLYDER POLYINT CONFUSION.MATRIX CLASSIFICATION.SCORE COHEN.KAPPA ROC.AUC AVERAGE.PRECISION
  CLASSIFICATION.CURVE LOG.LOSS BRIER.SCORE REGRESSION.SCORE LDA QDA NAIVEBAYES KNN KNN.REGRESS KMEANS CLUSTERS DBSCAN
  DISTANCE.MATRIX MAHALANOBIS CLUSTER.SCORE CLUSTER.AGREEMENT PCA FACTOR.ANALYSIS IMPUTE WINSORIZE BOXCOX YEOJOHNSON EWM
  LOWESS SAVGOL CONVOLVE FINDPEAKS`.split(/\s+/);

// Time-series functions an agent reaches for to check and forecast a series, as statsmodels.
const TIME_SERIES_FUNCTIONS = `AUTOREG ARIMA ARIMA.FILTER STATESPACE.LEVEL ETS HOLTWINTERS THETA VECTOR.AUTOREG GARCH ADFULLER KPSS.TEST
  GRANGER.TEST COINT.TEST JOHANSEN.TEST STL MSTL CHANGEPOINTS`.split(/\s+/);

// Functions an agent reaches for over tables, prices, places, networks, calendars and text.
const DOMAIN_FUNCTIONS = `APPEND MERGE MERGE.INTERVAL SAMPLE TABLE.COMPARE MAXDRAWDOWN CAGR VOLATILITY SHARPE SORTINO VAR.HIST VAR.PARAM
  CVAR CAPM.BETA BLACKSCHOLES IMPLIEDVOL BINOMIAL.OPTION GEODIST NEAREST POLYGON.AREA POLYGON.CENTROID POINT.IN.POLYGON
  CONVEXHULL GRAPH.PATH GRAPH.DISTANCES GRAPH.CENTRALITY GRAPH.COMPONENTS GRAPH.TOPOSORT GRAPH.MST HOLIDAYS
  UNICODE.NORMALIZE HIRAGANA KATAKANA`.split(/\s+/);

// Timestamp functions an agent reaches for to read log and API times in the user's zone.
const TIMESTAMP_FUNCTIONS = ["ISO.TODATE", "TZ.CONVERT"];

// Significance functions an agent reaches for to say whether a finding could be chance.
const SIGNIFICANCE_FUNCTIONS = [
  "CORREL.TEST",
  "OLS",
  "OLS.RESID",
  "VIF",
  "TTEST.1SAMP",
  "KRUSKAL.TEST",
  "LEVENE.TEST",
  "BARTLETT.TEST",
  "FISHER.TEST",
  "TUKEY.HSD",
  "LOGIT",
  "LOGIT.PREDICT",
  "CHISQ.CONTINGENCY",
  "CRAMERS.V",
  "PROPORTIONS.ZTEST",
  "MCNEMAR.TEST",
  "PADJUST",
  "COHEN.D",
  "HEDGES.G",
  "BOOTSTRAP.CI",
];

// A header row over three columns of numbers, as large as the examples' ranges.
const EXAMPLE_ROWS = 100;
const EXAMPLE_SPREAD = 50;
const EXAMPLE_TABLE = [
  ["a", "b", "c"],
  ...Array.from({ length: EXAMPLE_ROWS - 1 }, (_, row) => [row, (row * 7) % EXAMPLE_SPREAD, (row * row) % EXAMPLE_SPREAD]),
];

// The sheet fields where the model defines its own functions and names, whose examples call no built-in.
const DEFINING_FIELDS = ["functions", "names"];

/** The guidance's example calls of the named functions, "=NAME(…)", a call inside them included. */
const examplesCalling = (names: string[], text: string): string[] =>
  [...text.matchAll(new RegExp(`=(${FUNCTION_NAME_SOURCE})\\((?:[^()]|\\([^()]*\\))*\\)`, "g"))]
    .filter((match) => names.includes(match[1] ?? ""))
    .map((match) => match[0]);

/** The names in prose lists such as "functions (SUM, AVERAGE, IF, etc.)", which are not written as calls. */
const listedFunctions = (text: string): string[] =>
  [...text.matchAll(/functions \(([^)]*)\)/g)]
    .flatMap((match) => (match[1] ?? "").split(",").map((item) => item.trim()))
    .filter((item) => LISTED_NAME.test(item));

/** Each name is listed in the guidance, and each example call of one answers a value over a table, not an error. */
const assertListedAndAnswering = (names: string[]): void => {
  const listed = new Set(listedFunctions(GUIDANCE));
  assert.deepEqual(
    names.filter((name) => !listed.has(name)),
    [],
  );
  const examples = examplesCalling(names, GUIDANCE);
  assert.ok(examples.length > 0, "the guidance has example calls");
  examples.forEach((formula) => {
    const answer = spilledBeside(formula, EXAMPLE_TABLE).flat();
    assert.ok(answer.length > 0 && !answer.some(isSpreadsheetError), `${formula}: ${JSON.stringify(answer.slice(0, 3))}`);
  });
};

describe("documented functions match the registry", () => {
  // The `functions` field (#114) and the `names` field are where the model DEFINES a workbook's own functions and
  // names: their examples call those (a named LAMBDA such as TAX), so neither is a built-in to look up.
  it("the model guidance only calls registered functions", () => {
    const guidance = `${GUIDANCE}\n${JSON.stringify(TOOL_DEFINITION, (key, value: unknown) => (DEFINING_FIELDS.includes(key) ? undefined : value))}`;
    const called = [...functionsIn(guidance), ...listedFunctions(guidance)];
    assert.ok(listedFunctions(guidance).length > 0, "the guidance lists functions");
    assert.deepEqual(
      called.filter((name) => !isRegisteredFunction(name)),
      [],
    );
  });

  it("the model guidance names the Google Sheets functions an agent writes from habit", () => {
    const listed = new Set(listedFunctions(GUIDANCE));
    assert.deepEqual(
      SHEETS_HABIT_FUNCTIONS.filter((name) => !listed.has(name)),
      [],
    );
  });

  it("the model guidance names the pandas-style analysis functions", () => {
    const listed = new Set(listedFunctions(GUIDANCE));
    assert.deepEqual(
      ANALYSIS_FUNCTIONS.filter((name) => !listed.has(name)),
      [],
    );
  });

  it("each example call of an analysis function in the model guidance spills an answer over a table, not an error", () => {
    const examples = examplesCalling(ANALYSIS_FUNCTIONS, GUIDANCE);
    assert.ok(examples.length > 0, "the guidance has example calls");
    examples.forEach((formula) => {
      const answer = spilledBeside(formula, EXAMPLE_TABLE).flat();
      assert.ok(answer.length > 1 && !answer.every(isSpreadsheetError), `${formula}: ${JSON.stringify(answer.slice(0, 3))}`);
    });
  });

  it("the model guidance names the significance functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(SIGNIFICANCE_FUNCTIONS);
  });

  it("the model guidance names the weighted functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(WEIGHTED_FUNCTIONS);
  });

  it("the model guidance names the numerical functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(NUMERICAL_FUNCTIONS);
  });

  it("the model guidance names the linear algebra functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(LINEAR_ALGEBRA_FUNCTIONS);
  });

  it("the model guidance names the statistics functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(STATISTICS_FUNCTIONS);
  });

  it("the model guidance names the model functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(MODEL_FUNCTIONS);
  });

  it("the model guidance names the time-series functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(TIME_SERIES_FUNCTIONS);
  });

  it("the model guidance names the table, finance, geometry, graph, calendar and text functions, and each example answers a value over a table, not an error", () => {
    assertListedAndAnswering(DOMAIN_FUNCTIONS);
  });

  it("each example of QUERY's expressions and of WORKDAY over HOLIDAYS answers a value over a table, not an error", () => {
    const examples = examplesCalling(["QUERY", "WORKDAY"], GUIDANCE);
    assert.ok(examples.some((formula) => formula.startsWith("=QUERY(")) && examples.some((formula) => formula.startsWith("=WORKDAY(")));
    examples.forEach((formula) => {
      const answer = spilledBeside(formula, EXAMPLE_TABLE).flat();
      assert.ok(answer.length > 0 && !answer.some(isSpreadsheetError), `${formula}: ${JSON.stringify(answer.slice(0, 3))}`);
    });
  });

  it("the model guidance names the timestamp functions, and each example answers a date-time, not an error", () => {
    const listed = new Set(listedFunctions(GUIDANCE));
    assert.deepEqual(
      TIMESTAMP_FUNCTIONS.filter((name) => !listed.has(name)),
      [],
    );
    const examples = examplesCalling(TIMESTAMP_FUNCTIONS, GUIDANCE);
    assert.ok(examples.length > 0, "the guidance has example calls");
    examples.forEach((formula) => {
      const [answer] = spilledBeside(formula, [["time"], ["2024-03-10T12:00:00Z"]]).flat();
      assert.ok(typeof answer === "string" && /^2024-03-10 \d\d:00:00$/.test(answer), `${formula}: ${JSON.stringify(answer)}`);
    });
  });

  it("the model guidance shows GROUPBY with several aggregations at once, each under its function's name", () => {
    const example = examplesCalling(ANALYSIS_FUNCTIONS, GUIDANCE).find((formula) => formula.includes("HSTACK("));
    assert.ok(example, "an example with a vector of functions");
    assert.deepEqual(spilledBeside(example, EXAMPLE_TABLE)[0], ["", "SUM", "AVERAGE", "COUNT"]);
  });

  it("a listed name is read whole, with `_` and `.` parts, and a prose word is not one", () => {
    assert.deepEqual(listedFunctions("functions (ARRAY_CONSTRAIN, AVERAGE.WEIGHTED, T.DIST.2T, SUM, etc.)"), [
      "ARRAY_CONSTRAIN",
      "AVERAGE.WEIGHTED",
      "T.DIST.2T",
      "SUM",
    ]);
    assert.deepEqual(listedFunctions("functions (Sum, A_, .X, 1A)"), ["A_"]);
    assert.deepEqual(listedFunctions("functions ()"), []);
    assert.deepEqual(listedFunctions("no list here"), []);
  });

  it("the bundled samples only call registered functions", () => {
    const called = formulasIn(samples).flatMap(functionsIn);
    assert.ok(called.length > 0, "the samples contain formulas");
    assert.deepEqual(
      called.filter((name) => !isRegisteredFunction(name)),
      [],
    );
  });
});

describe("the fields that define a workbook's functions and names", () => {
  it("are in the tool definition, and only they were left out of the scan above, beside the tables field", () => {
    const sheetProperties = TOOL_DEFINITION.parameters?.properties["sheets"]?.items?.properties;
    assert.ok(sheetProperties !== undefined);
    DEFINING_FIELDS.forEach((field) => assert.ok(field in sheetProperties));
    assert.deepEqual(Object.keys(sheetProperties), [
      "name",
      "data",
      "csv",
      "json",
      "parquet",
      "conditionalFormats",
      "filterViews",
      "activeFilterView",
      "slicers",
      "notes",
      "validations",
      "columns",
      "rows",
      "freeze",
      "hidden",
      "protection",
      "merges",
      "arrayFormulas",
      "functions",
      "names",
      "tables",
      "pivots",
      "iterativeCalculation",
      "dataTables",
      "scenarios",
    ]);
  });
});
