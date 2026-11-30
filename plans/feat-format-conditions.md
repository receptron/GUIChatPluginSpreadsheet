# feat: conditions in format codes (#297)

`formatSections.ts`
- A `[>=1000]` bracket is a literal that writes nothing. `sectionCondition` reads it into a comparison.
- `chooseSection` chooses by the conditions when the first two sections hold any: the first whose
  condition holds, else the first section without a condition (the third included).
- A negative number under conditions, and a number no section takes, decline. The minus sign in a
  conditional section is undocumented (Microsoft's pages give only the syntax and the
  `[Red][<=100];[Blue][>100]` example), so TEXT keeps its plain-number fallback, which also mends
  `=TEXT(-5,"[>=0]0;0")` losing its sign.

TEXT, the date reader and the cell display all choose sections here.

Verification: a differential against main over generated codes without conditions (TEXT and the
display): identical. `tests/engine/test_formatConditions.ts`.
