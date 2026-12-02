# Project brief

The project-level brief, at `docs/project/brief.md`. The brief node updates it at each intake round. Only intake and the brief node read it. `brief:lint` fails when a feature-level section appears here: acceptance checks, skeleton, deferred items, carried-over items and tool probes belong in a feature brief.

## Vision

Aether is a desktop workspace for agent sessions. A developer runs many agent sessions across several project folders and finds each one again quickly.

## Users

- A developer who runs several agent sessions a day, in a few project folders.

## Goals

| ID | Goal |
|---|---|
| G1 | The user finds a session by its project folder in a few seconds. |
| G2 | The user sees what each running session is doing without opening it. |

## Constraints

- Windows 11 first. Data stays on the user's machine.

## Non-goals

- No cloud sync of sessions.

## Features

Each feature has a folder `docs/features/<id>/` with `feature.json`, and a brief once it leaves draft. The state lives in `feature.json`; `process:features` lists it.

| Feature | Goal | Brief |
|---|---|---|
