# Checklist: TypeScript

- Turn on `strict`, with every check it includes: no implicit `any` or `this`, strict null checks, strict function types, strict property initialization, and `unknown` in catch clauses.
- Add the checks outside `strict`: `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, and `exactOptionalPropertyTypes` where the code allows it.
- Validate data at each boundary with a schema, and derive the type from the schema: IPC, files, the database, agent messages.
- No `any` and no type assertion at a boundary. A narrowing function replaces an assertion.
- A new strict check from a TypeScript upgrade is turned on, or an ADR says why not.
