# feat: number theory and exact integers (#1601)

ISPRIME, FACTORINT, PRIMES, NEXTPRIME, TOTIENT, MODPOW, MODINV and RATIONAL. None is an Excel or Google
Sheets function; GCD, LCM, FACT, COMBIN and MOD keep Excel's behaviour.

## Ground truth

`tests/tools/generate_number_theory_reference.py` (sympy 1.14.0, a fixed seed) writes
`tests/engine/fixtures/number-theory-reference.json` from sympy's isprime, factorint, primerange,
nextprime and totient, Python's `pow(base, exp, mod)` and `pow(a, -1, m)`, and
`Fraction(x).limit_denominator(max_denominator)`.

## Design

- `exact-integer.ts`: an argument is a whole number up to 2^53 (past it a number is not exact: #NUM!) or
  digit text up to 2^64 in size (other text #VALUE!); an answer past 2^53 is digit text.
- `number-theory-math.ts` (BigInt): Miller-Rabin with a base set exact past 2^64; Pollard rho (Brent) with
  a step budget; a segmented sieve for PRIMES; extended Euclid for the inverse.
- `rational-math.ts`: the double's exact fraction and Python's limit_denominator, in BigInt.
- `number-theory.ts` registers them; all but FACTORINT and PRIMES are element-wise.

## Decisions

- ISPRIME of a negative n is #NUM! (the issue's rule; sympy answers False). n < 2 is FALSE otherwise.
- PRIMES includes both ends (sympy.primerange(lower, upper + 1)) and tests at most 100,000 numbers.
- An empty answer (FACTORINT(1), a PRIMES range without primes) is #CALC!.
- NEXTPRIME below 2 is 2, as sympy. TOTIENT, FACTORINT below 1 and a modulus below 1 are #NUM!.
- RATIONAL's max_denominator is 1,000,000 when left out, as Python.
- SYSTEM_PROMPT is frozen: the guidance sentence goes to #1274.

## Tests

`tests/engine/test_numberTheory.ts`: the fixture through formulas, known values, errors both ways,
argument counts, spilling, and identities over generated integers (seed printed, `NUMBER_THEORY_SEED`).
