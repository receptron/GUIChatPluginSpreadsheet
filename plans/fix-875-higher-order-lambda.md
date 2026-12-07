# fix-875: a LAMBDA handed to a LAMBDA and called there

Issue: #875. Part of #680.

## Problem

`=LET(g,LAMBDA(h,h(3)),g(LAMBDA(x,x*2)))` answers `#VALUE!`; Excel answers 6. Handing the same LAMBDA by a
LET name (`g(dbl)`) already works, and so do MAP, REDUCE and BYROW given a LAMBDA written in place.

## Where it fails

LET and LAMBDA work by writing text (`nameBinding.ts`): a call of a name bound to a LAMBDA is replaced by the
body, each parameter by its bracketed argument. Three rules get in the way of a LAMBDA handed in as an argument:

1. **The function value pass reads it as a value.** Before any handler runs, `functionValueUsesWritten`
   (`functionValues.ts`) writes `#VALUE!` for a function value used as a value. A LAMBDA given to a function
   counts as used unless the callee is one that passes it on (`keepsFunctionValue`: LET, MAP, IF …). In
   `g(LAMBDA(x,x*2))` the callee is `g`, a name the LET binds, so the LAMBDA became `#VALUE!` before `g` was
   ever written in. MAP is in the list, which is why the inline MAP form works; a LET name passes because a
   bare name that is not a function's is no function value. The rule is: a call of a name a LET or LAMBDA
   around binds passes a function value on, since what the name is is known only once it is written in
   (the same reason `rewrittenSite` already leaves such a call alone).
2. **A bracketed LAMBDA is not a callee for MAP and its family.** A parameter's argument is written in
   bracketed, `(LAMBDA(x, x*2))`, and `functionArgument` (`let-lambda.ts`) parsed only an unbracketed LAMBDA.
   It now strips the brackets first, as `isFunctionValueText` already does.
3. **A LAMBDA called with a LAMBDA is never written out.** `calledBoundText` left a call as written when both
   the callee text and an argument hold a LAMBDA, because a LAMBDA handed itself (`self(self, n-1)`) would be
   inlined without end. Left as written, the parameter's name is unbound there and the call answers `#NAME?`.
   That also broke `h(h(x))`, `compose(f,g)` and every recursion through a parameter. Such a call is now
   written as an engine call `LAMBDA.APPLY(callee, arguments…)` that writes the call out only when it is
   evaluated; IF evaluates only the branch it takes, so a recursion stops where its condition says.

There is still one evaluator: `LAMBDA.APPLY` writes the same `(callee)(arguments)` text that was written before
and hands it to the same evaluation. A LAMBDA among its callee and arguments is written without the brackets
around it, or a recursion would wrap it in one more pair at every level. A deferred call nested past a fixed depth,
or one whose body exhausts the stack sooner, answers `#NUM!`, as Microsoft documents for too many recursive calls.
(Holding each argument's value once, as LET does, was tried and dropped: a held value in IF's condition may be a
table, so IF evaluated both branches and the recursion never stopped.)

## Excel's answers

Recordings (`lambda_reference_params`, all locales): a parameter bound to a cell or range and called is
`#REF!`, bound to a value `#VALUE!` — unchanged. Microsoft's LAMBDA page: a wrong argument count is `#VALUE!`;
too many recursive calls `#NUM!`; a LAMBDA left uncalled in a cell `#CALC!`. No recording passes a LAMBDA into a
user LAMBDA; those follow the documented rules. Mac ja-JP records self-application (`value_fix_misc`):
`LET(f,LAMBDA(g,n,IF(n>10,n,g(g,n+1))),f(f,1))` is 11 and the unbounded `LET(f,LAMBDA(g,n,g(g,n+1)),f(f,1))` is
`#NUM!` — both `#NAME?` before.

| formula | answer |
|---|---|
| `LET(g,LAMBDA(h,h(3)),g(LAMBDA(x,x*2)))` | 6 |
| `LAMBDA(a,LAMBDA(b,a+b))(1)(2)` | 3 (already) |
| `LET(dbl,LAMBDA(x,x*2),g,LAMBDA(h,h(3)),g(dbl))` | 6 (already) |
| `LET(g,LAMBDA(h,MAP(A1:A3,h)),g(LAMBDA(x,x*2)))` | the column doubled |
| `LET(fact,LAMBDA(self,n,IF(n<=1,1,n*self(self,n-1))),fact(fact,5))` | 120 |
| `LET(g,LAMBDA(h,h(3)),g(LAMBDA(x,y,x*y)))` | `#VALUE!` |
| `LET(g,LAMBDA(h,h(3)),g(5))` / `g(A1)` | `#VALUE!` / `#REF!` |
| `LET(f,LAMBDA(s,s(s)),f(f))` | `#NUM!` |

## Proof

- census2 old vs new over the LET / LAMBDA / dynamic-array goldens: nothing that matched stops matching.
- Differential over generated higher-order formulas, old tree beside new: every formula whose old answer was
  not an error answers the same; each changed answer is listed and explained.
- Permanent test (`tests/engine/test_higherOrderLambda.ts`): the generator of higher-order formulas and the
  property "calling a LAMBDA through a parameter answers what calling it directly answers", plus the table above.
- Full engine suite and fixtures; the demo in a browser showing 6.
