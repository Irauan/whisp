# Checklist: React

- Components and hooks are pure: the same inputs give the same output, with no side effect during render.
- Props, state and values passed to hooks or JSX are never changed after render.
- Render components with JSX; never call a component function directly. Never pass a hook around as a value.
- Call hooks only at the top level of a component or a custom hook, never in a loop, a condition or a nested function.
- Run in Strict Mode, and lint with the React hooks rules.
- State lives at the lowest component that all its readers share. State the main process owns is not copied into the renderer.
- Side effects that sync with outside systems go in effects; derived values are computed during render, not stored.
