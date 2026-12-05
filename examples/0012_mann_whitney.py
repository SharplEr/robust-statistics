"""Парные сравнения и точный односторонний тест для маленьких независимых групп.

python3 examples/0012_mann_whitney.py
python3 examples/0012_mann_whitney.py --a 3 3 3 3 3 --b 1 1 1 4 5 --top-code 20
"""

import argparse
from collections import Counter
from fractions import Fraction
from itertools import combinations
from statistics import mean


def doubled_u(a, b):
    """Два очка за победу B и одно за ничью. Только целочисленные операции."""
    return sum(2 * (y > x) + (y == x) for x in a for y in b)


def exact_comparison(a, b):
    """Каждый набор индексов B считается отдельно, в том числе при совпадениях."""
    if not (1 <= len(a) <= 8 and 1 <= len(b) <= 8):
        raise ValueError("Для полного учебного перебора нужно 1–8 оценок в каждой группе.")
    pool = [*a, *b]
    observed = doubled_u(a, b)
    counts = Counter()
    for indices in combinations(range(len(pool)), len(b)):
        selected = set(indices)
        new_a = [score for i, score in enumerate(pool) if i not in selected]
        new_b = [pool[i] for i in indices]
        counts[doubled_u(new_a, new_b)] += 1
    tail = sum(count for value, count in counts.items() if value >= observed)
    total = sum(counts.values())
    return {
        "u": Fraction(observed, 2),
        "theta": Fraction(observed, 2 * len(a) * len(b)),
        "tail": tail,
        "total": total,
        "p": Fraction(tail, total),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--a", nargs="+", type=int, choices=range(1, 6), default=[2, 3, 3])
    parser.add_argument("--b", nargs="+", type=int, choices=range(1, 6), default=[3, 4, 5])
    parser.add_argument("--top-code", type=int, choices=(5, 20), default=5)
    args = parser.parse_args()
    if max(len(args.a), len(args.b)) > 8:
        parser.error("Для полного перебора в каждой группе допустимо до 8 наблюдений.")
    a, b = ([args.top_code if x == 5 else x for x in group] for group in (args.a, args.b))
    result = exact_comparison(a, b)
    print(f"U = {result['u']}, θ̂ = {result['theta']}")
    print(f"Одностороннее p-value = {result['tail']}/{result['total']} = {float(result['p']):.4f}")
    print(f"Разность средних кодов (B − A) = {mean(b) - mean(a):.4f}")


if __name__ == "__main__":
    main()
