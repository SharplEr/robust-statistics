"""Fixed-sample simultaneous quantile effect bands. Standard library only.

The confidence statement assumes i.i.d. observations within each group and
fixed sample sizes. Inputs, population targets and units stay unchanged when
switching from a shift to a ratio or changing a practical threshold.
"""
import argparse
import json
from math import ceil, inf, isfinite, log, sqrt
from sampling_helpers import mulberry32


def dkw_radius(n, alpha):
    """Family error alpha: each of the two groups receives alpha / 2."""
    if not isinstance(n, int) or n < 1 or not 0 < alpha < 1:
        raise ValueError("Expected n >= 1 and family error alpha in (0, 1)")
    return sqrt(log(4 / alpha) / (2 * n))


def quantile_sorted(ordered, p):
    """Inverse ECDF on 0 < p <= 1, extended by -inf / +inf outside."""
    if not isfinite(p):
        raise ValueError("Expected a finite probability level")
    if p <= 0:
        return -inf
    if p > 1:
        return inf
    rank = min(len(ordered), ceil(p * len(ordered)))
    while rank > 1 and (rank - 1) / len(ordered) >= p:
        rank -= 1
    while rank < len(ordered) and rank / len(ordered) < p:
        rank += 1
    return ordered[rank - 1]


def quantile_band(ordered, p, epsilon):
    return dict(lower=quantile_sorted(ordered, p - epsilon),
                upper=quantile_sorted(ordered, p + epsilon))


def effect_at(a, b, p, epsilon_a, epsilon_b, metric):
    qa, qb = quantile_sorted(a, p), quantile_sorted(b, p)
    ba, bb = quantile_band(a, p, epsilon_a), quantile_band(b, p, epsilon_b)
    if metric == "shift":
        return dict(p=p, qa=qa, qb=qb, estimate=qb - qa,
                    lower=bb["lower"] - ba["upper"], upper=bb["upper"] - ba["lower"])
    if metric != "ratio":
        raise ValueError("Expected shift or ratio")
    return dict(p=p, qa=qa, qb=qb, estimate=qb / qa,
                lower=max(0, bb["lower"]) / ba["upper"],
                upper=bb["upper"] / ba["lower"] if ba["lower"] > 0 else inf)


def cell_upper(a, b, left, right, epsilon_a, epsilon_b, metric):
    """An upper bound on the effect at EVERY p in [left, right]."""
    lower_a = quantile_band(a, left, epsilon_a)["lower"]
    upper_b = quantile_band(b, right, epsilon_b)["upper"]
    if metric == "shift":
        return upper_b - lower_a
    return upper_b / lower_a if lower_a > 0 else inf


def population_quantile(group, p, scenario):
    if not 0 <= p < 1 or group not in ("a", "b") or scenario not in ("none", "tail", "crossing"):
        raise ValueError("Unknown population model")
    base = 20 / sqrt(1 - p)
    if group == "a" or scenario == "none":
        return base
    return 20 / (1 - p) ** 0.35 if scenario == "tail" else 1.3 * base - 15


def draw_samples(n, scenario, seed):
    if (not isinstance(n, int) or not 2 <= n <= 100000 or
            not isinstance(seed, int) or not 0 <= seed <= 4294967295):
        raise ValueError("Expected n in 2..100000 and a uint32 seed")
    population_quantile("b", 0.5, scenario)
    rng, a, b = mulberry32(seed), [], []
    for _ in range(n):
        a.append(population_quantile("a", next(rng) + 0.5 / 4294967296, scenario))
        b.append(population_quantile("b", next(rng) + 0.5 / 4294967296, scenario))
    return sorted(a), sorted(b)


def analyse(values_a, values_b, *, alpha=0.05, p0=0.90, p1=0.99,
            metric="shift", minimum=5, cells=200):
    if not values_a or not values_b or not all(isfinite(x) for x in (*values_a, *values_b)):
        raise ValueError("Expected two nonempty finite samples")
    if (not 0 < p0 < p1 < 1 or metric not in ("shift", "ratio") or
            not isfinite(minimum) or minimum < 0 or (metric == "ratio" and minimum >= 1) or
            not isinstance(cells, int) or not 1 <= cells <= 10000):
        raise ValueError("Invalid effect-curve settings")
    a, b = sorted(values_a), sorted(values_b)
    if metric == "ratio" and not (a[0] > 0 and b[0] > 0):
        raise ValueError("Ratio bounds here require strictly positive observations")
    ea, eb = dkw_radius(len(a), alpha), dkw_radius(len(b), alpha)
    threshold = -minimum if metric == "shift" else 1 - minimum
    neutral = 0 if metric == "shift" else 1
    worst, max_lower, worst_cell, regression_at = -inf, -inf, None, None
    curve = []
    for i in range(cells + 1):
        p = p1 if i == cells else p0 + (p1 - p0) * i / cells
        point = effect_at(a, b, p, ea, eb, metric)
        curve.append(point)
        if point["lower"] > max_lower:
            max_lower, regression_at = point["lower"], p
        if i:
            left = curve[i - 1]["p"]
            upper = cell_upper(a, b, left, p, ea, eb, metric)
            if upper > worst:
                worst, worst_cell = upper, dict(left=left, right=p)
    decision = "improvement" if worst <= threshold else "regression" if max_lower > neutral else "inconclusive"
    return dict(alpha=alpha, p0=p0, p1=p1, metric=metric, minimum=minimum, cells=cells,
                threshold=threshold, neutral=neutral, epsilonA=ea, epsilonB=eb,
                worstUpper=worst, worstCell=worst_cell, maxLower=max_lower,
                regressionAt=regression_at, decision=decision, curve=curve,
                rows=[effect_at(a, b, p, ea, eb, metric) for p in (0.5, 0.75, 0.9, 0.95, 0.99)])


def json_safe(value):
    if isinstance(value, float) and not isfinite(value):
        return "+inf" if value > 0 else "-inf"
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, list):
        return [json_safe(item) for item in value]
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--n", type=int, default=10000, help="observations in EACH group")
    parser.add_argument("--scenario", choices=("none", "tail", "crossing"), default="tail")
    parser.add_argument("--seed", type=int, default=43)
    parser.add_argument("--metric", choices=("shift", "ratio"), default="shift")
    parser.add_argument("--minimum", type=float, help="ms for shift; fraction for ratio (0.10 = 10%%)")
    parser.add_argument("--p0", type=float, default=0.90)
    parser.add_argument("--p1", type=float, default=0.99)
    parser.add_argument("--alpha", type=float, default=0.05)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    minimum = args.minimum if args.minimum is not None else 5 if args.metric == "shift" else 0.10
    try:
        a, b = draw_samples(args.n, args.scenario, args.seed)
        result = analyse(a, b, alpha=args.alpha, p0=args.p0, p1=args.p1,
                         metric=args.metric, minimum=minimum)
    except ValueError as error:
        parser.error(str(error))
    if args.json:
        print(json.dumps(json_safe(result), ensure_ascii=False, allow_nan=False))
        return
    print("Fixed n in each group:", args.n, "| model:", args.scenario, "| seed:", args.seed)
    print("i.i.d. within groups; simultaneous coverage >=", 1 - args.alpha)
    print("epsilon:", result["epsilonA"], "| criterion threshold:", result["threshold"])
    print("Quantile     A, ms       B, ms     Effect      Simultaneous bounds")
    for point in result["rows"]:
        print(f'p{point["p"] * 100:02.0f}    {point["qa"]:10.3f} {point["qb"]:10.3f} '
              f'{point["estimate"]:10.3f}   [{point["lower"]:.3f}, {point["upper"]:.3f}]')
    print("Whole interval:", (args.p0, args.p1), "| worst cell upper bound:", result["worstUpper"])
    print("Decision:", result["decision"])
    print("inconclusive means the stated criterion was not established by these bounds.")


if __name__ == "__main__":
    main()
