# FFT and periodogram (#1109)

`FFT` and `IFFT` answer `#NAME?` on main. Three functions are added, none an Excel or Google Sheets
name. Ground truth is `numpy.fft.fft` / `numpy.fft.ifft` and `scipy.signal.periodogram`.

- `FFT(values, [inverse], [split])`: the discrete Fourier transform of a series; `inverse` TRUE
  gives the inverse transform.
- `IFFT(values, [split])`: `FFT(values, TRUE, split)`, numpy's name for it.
- `PERIODOGRAM(values, [fs], [scaling], [detrend])`: frequency and power per bin.

## Complex output

Excel's own complex functions (IMSUM, IMPRODUCT, COMPLEX) write a complex number as text,
`x+yi`, and the Analysis ToolPak's Fourier Analysis tool writes its answer the same way, one text
per cell down a column. FFT does the same by default (each part as the IM functions write it, so
IMREAL, IMAGINARY and IMABS read the answer back), answered along the input's own direction (a
column gives a column, a row a row). With `split` TRUE it answers two numbers per bin instead, the
real part and the imaginary part side by side (two columns for a column, two rows for a row), for
charting or arithmetic without the IM functions.

The input is read the same way: each cell a number or complex text the IM functions read (`3`,
`-2+2i`, `4j`), so `IFFT(FFT(x))` round-trips. Real and imaginary columns go in through COMPLEX:
`IFFT(COMPLEX(A2:A9, B2:B9))`.

## Conventions

- Scaling as numpy's default `norm="backward"` and the ToolPak: the forward transform is not
  scaled, the inverse divides by n.
- Any length from 1 (the ToolPak needs a power of two up to 4096; numpy takes any n): a power of
  two by the iterative radix-2 transform, any other n by Bluestein's chirp-z method over the next
  power of two at or above 2n − 1, its chirp angle reduced (k² mod 2n) so it stays accurate for
  large k; twiddles and chirps are worked from the angle within its quadrant, so a quarter, half and
  three quarters of a turn are exact and `FFT({1,2,3,4})` answers exactly `10, -2+2i, -2, -2-2i`.
- A part at or below n·ε times the largest part of the answer is answered as 0: it is the
  transform's own rounding, and without this `IFFT(FFT(x))` of a real x would read `1-8.9E-17i`.
  A part past the largest number keeps the floor at 0, so the overflow answers `#NUM!`.
- A series far from 1 (past 2^±240) is transformed brought near 1 by a power of two and shifted
  back (exact; the transform is linear), so a subnormal series keeps its digits through Bluestein's
  chirps.
- One cell is read as a column (the ToolPak lays its answer down a column).

## Periodogram

scipy's defaults: a boxcar window, `detrend="constant"` (the mean taken off), one-sided, `fs` 1.
It answers n//2 + 1 rows of two columns, the frequency k·fs/n and the power.

- `scaling` "density" (scipy's default): power spectral density, |Xₖ|²/(fs·n), in units² per unit
  of frequency, so its sum times fs/n is the variance (Parseval).
- `scaling` "spectrum": power spectrum, |Xₖ|²/n², in units², the squared amplitude of a sine at
  that frequency / 2.
- Either way every bin but the zero frequency and (n even) the Nyquist one is doubled, to fold the
  negative frequencies in.
- `detrend` "constant" (default), "linear" (the least-squares line on the index taken off) or "none".
- The series is worked brought near 1 by a power of two, its trend taken off and transformed there,
  and each power is |Xₖ|² divided by n and by fs's mantissa (or n), then shifted by a power of two,
  so no step overflows or underflows where the power itself is finite: `[1E200, -1E200]` at fs 1E100
  is 2E300, as scipy, and a constant `[1E200, 1E200]` with linear detrend is 0 (scipy overflows in
  its own least squares there and answers inf). The frequency is (k/n)·fs.

## Errors

- Values not a single row or column `#VALUE!`; a blank or a logical cell `#VALUE!`; text that is not
  a complex number `#NUM!` (as IMSUM reads it); an error cell that error. PERIODOGRAM reads its
  series as the time series functions do (`seriesArg`: a number or text that is one).
- `fs` at or below 0 `#NUM!`; any other `scaling` or `detrend` `#VALUE!`.
- An answer past the largest number `#NUM!`.

## Files

- `src/engine/functions/fft-math.ts`: the transforms (radix-2, Bluestein), pure.
- `src/engine/functions/periodogram-math.ts`: detrending and the periodogram, pure.
- `src/engine/functions/fourier.ts`: reading the series, handlers and registration (category
  Engineering, beside the IM functions).
- `tests/tools/generate_fourier_reference.py` (numpy, scipy pinned) writes
  `tests/engine/fixtures/fourier-reference.json`, with the command in its docstring.
- `tests/engine/test_fourier.ts`: the fixture; the rules both ways (shape, blank, text, logical,
  error cell, length 1, non-power-of-two lengths, fs, scaling, detrend); generated series with a
  printed seed against IFFT(FFT(x)) = x, Parseval, the transform of a real series being conjugate
  symmetric, linearity, and the periodogram's sum against the variance; a large prime length within
  a time budget.
- README: the names under Engineering and a paragraph. SYSTEM_PROMPT is frozen (#1274).
