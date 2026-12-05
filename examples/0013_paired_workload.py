"""Точные расчёты для модели из урока 13. Достаточно стандартной библиотеки."""

import argparse
from fractions import Fraction
from itertools import accumulate

# Внутри класса четыре равновероятных ID. Времена ответа даны в мс.
PANEL = (
    ((20, 18), (25, 23), (30, 28), (35, 33)),
    ((180, 120), (200, 150), (240, 190), (300, 250)),
)


def weighted_pairs(heavy_percent, rotate=False):
    if not 0 <= heavy_percent <= 100:
        raise ValueError("Доля широких запросов должна лежать между 0 и 100%.")
    result = []
    for group, percent in zip(PANEL, (100 - heavy_percent, heavy_percent)):
        weight = Fraction(percent, 100 * len(group))
        for i, (a, b) in enumerate(group):
            if rotate:
                b = group[(i + 1) % len(group)][1]
            result.append((a, b, weight))
    return result


def quantile(pairs, version, p):
    """Обобщённая обратная функция взвешенной CDF на конечном носителе."""
    if not 0 < p <= 1:
        raise ValueError("Уровень должен принадлежать (0, 1].")
    column = {"A": 0, "B": 1}[version]
    ordered = sorted(pairs, key=lambda row: row[column])
    masses = accumulate(row[2] for row in ordered)
    return next(row[column] for row, mass in zip(ordered, masses) if mass >= p)


def score(b, a):
    return Fraction(1, 2) if b == a else int(b < a)


def analyse(heavy_b=12, heavy_target=8, percentile=95, rotate=False):
    p = Fraction(percentile, 100)
    target = weighted_pairs(heavy_target, rotate)
    observed = (quantile(weighted_pairs(4), "A", p),
                quantile(weighted_pairs(heavy_b, rotate), "B", p))
    common = (quantile(target, "A", p), quantile(target, "B", p))
    paired = sum(weight * score(b, a) for a, b, weight in target)
    independent = sum(wa * wb * score(b, a) for a, _, wa in target for _, b, wb in target)
    return observed, common, paired, independent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--heavy-b", type=int, default=12, help="процент широких запросов у B")
    parser.add_argument("--target", type=int, default=8, help="общий целевой процент широких запросов")
    parser.add_argument("--percentile", type=int, default=95, help="уровень в процентах, от 1 до 100")
    parser.add_argument("--rotate", action="store_true", help="гипотетическая смена соответствия ID")
    args = parser.parse_args()
    try:
        observed, common, paired, independent = analyse(args.heavy_b, args.target, args.percentile, args.rotate)
    except ValueError as error:
        parser.error(str(error))
    for label, (a, b) in (("Фактические смеси", observed), ("Общий состав", common)):
        print(f"{label}: p{args.percentile}(A) = {a}, p{args.percentile}(B) = {b}, Δ = {b-a:+d} мс")
    print(f"Очки B на пару: один ID {float(paired):.4f}, независимые ID {float(independent):.4f}")


if __name__ == "__main__":
    main()
