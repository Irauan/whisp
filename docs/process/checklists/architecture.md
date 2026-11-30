# Checklist: architecture

The baseline designs with it; the architecture review checks against it.

## Quality attributes

- Quality attributes come from the project goals, in rank order. Name the attribute with its sub-characteristic: for example maintainability (modifiability, testability), reliability (fault tolerance, recoverability), security (confidentiality, integrity).
- Consider each family before you leave it out: functional suitability, performance efficiency, compatibility, interaction capability, reliability, security, maintainability, flexibility and safety.
- Each attribute has a scenario: the source, the stimulus, the environment, the part it reaches, the response and the response measure. A scenario without a measure cannot be tested.
- The highest-ranked scenarios become tests or gates: fitness functions that check the attribute on every change.
- Name each trade-off: where one choice helps one attribute and hurts another.

## Structure

- Decompose by what is likely to change. Each module hides one decision, such as a data format or a protocol.
- High cohesion inside a module, low coupling between modules. A change to one use case should touch one module.
- Dependencies point one way, towards the stable core. Name the rule, then make a gate check it.
- Keep each external system behind one module of its own: an adapter with a port that the core owns.
- One owner for the writes of each domain. Other parts read through its interface, never its tables.
- Each module has an interface: its operations, inputs, results and errors.
- Prefer the simplest style that meets the ranked attributes. A pattern needs a quality attribute that it serves.

## Cross-cutting concepts

- Each concept has one pattern and one place: state, communication between processes, errors, persistence and migrations, security, configuration, logging, accessibility.
- Errors: each failure has a path to the user or to a log. No failure is swallowed.
- Persistence: a schema version and a migration for each change. Saved data survives a crash in the middle of a write.
- Security: the least privilege for each process. Validate each input that crosses a trust boundary.

## Decisions

- Record each significant decision as an ADR: structure, quality attributes, dependencies, interfaces, construction techniques.
- Each ADR states the context without a preference, at least two real options with their good and bad sides, the decision in active sentences, all the consequences, and how compliance is confirmed.
- The drivers of a decision are complete and do not overlap. When two conflict, the ADR says which wins.
- Each ADR traces to a quality attribute, a constraint or a project goal, and names the proven design it follows.
- An ADR is never edited after acceptance. A new ADR supersedes it, and the old one is marked.

## Risks and debt

- List each risk with its impact and its mitigation.
- Technical debt is a gap between the code and an accepted rule or ADR. Record it with the rule, the evidence, the impact and the fix. Say whether it was deliberate or found later.
