# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.5.2", "scipy==1.18.1"]
# ///
"""Reference answers for the Monte Carlo simulation's draws and summary, from numpy and scipy themselves.

Draws: one numpy.random.RandomState(seed), then for each input in the order given all `count` draws of it
(rs.normal, rs.uniform, rs.triangular, rs.lognormal, rs.choice(values, count, p=probabilities)), as the
simulation takes them. Counts are often odd, so a normal input's cached second value crosses into the next
input; some cases are long enough to pass the Mersenne Twister's refill of its 624 words several times.
Parameters include sd 0, sigma 0 and low = high for uniform (constants numpy still draws for), modes at
either end, and discrete values with zero probabilities. Long cases keep every 37th draw and the last.

Summaries: the same draws (half the cases from triangular and discrete inputs alone, whose draws numpy's
builds round alike, so their mean, sd, percentiles and shares must agree exactly), a result per trial that is sum(coefficient * draw) taken left to right, and
numpy.mean, numpy.std(ddof=1), numpy.percentile (linear), the share strictly below / above thresholds, and
scipy.stats.spearmanr of each input with the result (null when either is constant).

Writes tests/engine/fixtures/simulation-reference.json, which tests/core/test_simulationReference.ts compares
the engine against.
Regenerate with:  uv run tests/tools/generate_simulation_reference.py && yarn format
(the fixture is committed as yarn format writes it)
"""

import json
import math
import random
import warnings
from pathlib import Path

import numpy as np
import scipy.stats as st

SEED = 20261210
DRAW_CASES = 120
SUMMARY_CASES = 60
KEPT_EVERY = 37
FULL_UP_TO = 60
OUT = Path(__file__).resolve().parents[1] / "engine" / "fixtures" / "simulation-reference.json"
MAX_SEED = 2**32 - 1


KINDS = ["normal", "uniform", "triangular", "lognormal", "discrete"]
# Draws with no multiply-add, which numpy's builds round alike, so summaries over them must agree exactly.
EXACT_KINDS = ["triangular", "discrete"]


def distribution(rng, kinds=KINDS):
    """One input's distribution, as the request writes it."""
    kind = rng.choice(kinds)
    if kind == "normal":
        return {"distribution": kind, "mean": rng.uniform(-1000, 1000), "sd": rng.choice([0, 1, rng.uniform(0, 300)])}
    if kind == "lognormal":
        return {"distribution": kind, "mean": rng.uniform(-2, 3), "sigma": rng.choice([0, 0.5, rng.uniform(0, 1.5)])}
    low = rng.uniform(-100, 100)
    high = low + rng.choice([0, 1, rng.uniform(0, 500)]) if kind == "uniform" else low + rng.choice([1, rng.uniform(0.1, 500)])
    if kind == "uniform":
        return {"distribution": kind, "low": low, "high": high}
    if kind == "triangular":
        return {"distribution": kind, "low": low, "mode": rng.choice([low, high, rng.uniform(low, high)]), "high": high}
    size = rng.randint(1, 6)
    weights = [rng.choice([0, 1, rng.random()]) for _ in range(size)]
    weights[0] += 1
    total = sum(weights)
    return {"distribution": kind, "values": [rng.choice([rng.randint(-5, 5), rng.uniform(-50, 50)]) for _ in range(size)], "probabilities": [w / total for w in weights]}


def draws(seed, inputs, count):
    """Each input's draws, in the order given, from one stream."""
    rs = np.random.RandomState(seed)
    out = []
    for given in inputs:
        kind = given["distribution"]
        if kind == "normal":
            out.append(rs.normal(given["mean"], given["sd"], count))
        elif kind == "uniform":
            out.append(rs.uniform(given["low"], given["high"], count))
        elif kind == "triangular":
            out.append(rs.triangular(given["low"], given["mode"], given["high"], count))
        elif kind == "lognormal":
            out.append(rs.lognormal(given["mean"], given["sigma"], count))
        else:
            out.append(rs.choice(np.array(given["values"], dtype=float), count, p=given["probabilities"]))
    return out


def seed_choice(rng):
    return rng.choice([0, 1, 42, MAX_SEED, rng.randint(0, MAX_SEED), rng.randint(0, 1000)])


def draw_case(rng):
    count = rng.choice([1, 2, 3, 5, 7, rng.randint(1, FULL_UP_TO), rng.randint(300, 2500)])
    seed = seed_choice(rng)
    inputs = [distribution(rng) for _ in range(rng.randint(1, 4))]
    kept = list(range(count)) if count <= FULL_UP_TO else sorted(set(range(0, count, KEPT_EVERY)) | {count - 1})
    taken = draws(seed, inputs, count)
    return {"seed": seed, "count": count, "inputs": inputs, "at": kept, "draws": [[float(d[i]) for i in kept] for d in taken]}


def finite_or_none(value):
    return None if math.isnan(value) else float(value)


def summary_case(rng):
    count = rng.choice([1, 2, 3, 8, 127, 128, 129, rng.randint(2, 300), rng.randint(300, 3000)])
    seed = seed_choice(rng)
    exact = rng.random() < 0.5
    inputs = [distribution(rng, EXACT_KINDS if exact else KINDS) for _ in range(rng.randint(1, 4))]
    coefficients = [rng.choice([1, -1, rng.uniform(-3, 3)]) for _ in inputs]
    taken = draws(seed, inputs, count)
    result = []
    for trial in range(count):
        total = 0.0
        for c, d in zip(coefficients, taken):
            total = total + c * float(d[trial])
        result.append(total)
    values = np.array(result)
    percentiles = rng.sample([0, 1, 2.5, 5, 10, 25, 33.3, 50, 75, 90, 95, 97.5, 99, 100], rng.randint(0, 5))
    below = [float(np.percentile(values, rng.uniform(0, 100))) for _ in range(rng.randint(0, 3))]
    above = [rng.uniform(values.min() - 1, values.max() + 1) for _ in range(rng.randint(0, 3))]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        rho = [finite_or_none(st.spearmanr(d, values).statistic) if count > 1 else None for d in taken]
    return {
        "seed": seed,
        "count": count,
        "exact": exact,
        "inputs": inputs,
        "coefficients": coefficients,
        "percentiles": percentiles,
        "below": below,
        "above": above,
        "mean": float(np.mean(values)),
        "sd": finite_or_none(np.std(values, ddof=1)) if count > 1 else None,
        "percentileValues": [float(np.percentile(values, p)) for p in percentiles],
        "belowShares": [float(np.mean(values < t)) for t in below],
        "aboveShares": [float(np.mean(values > t)) for t in above],
        "spearman": rho,
    }


def main():
    rng = random.Random(SEED)
    fixture = {
        "source": "numpy 2.5.2 RandomState and summaries, scipy 1.18.1 spearmanr; tests/tools/generate_simulation_reference.py",
        "draws": [draw_case(rng) for _ in range(DRAW_CASES)],
        "summaries": [summary_case(rng) for _ in range(SUMMARY_CASES)],
    }
    OUT.write_text(json.dumps(fixture))


if __name__ == "__main__":
    main()
