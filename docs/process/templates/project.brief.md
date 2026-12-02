# Project brief

The project-level brief, at `docs/project/brief.md`. The brief node updates it at each intake round. Only intake and the brief node read it. `brief:lint` fails when a feature-level section appears here: acceptance checks, skeleton, deferred items, carried-over items and tool probes belong in a feature brief.

## Vision

What the project is for, and for whom.

## Users

## Goals

| ID | Goal |
|---|---|

## Constraints

## Non-goals

## Features

Each feature has a folder `docs/features/<id>/` with `feature.json`, and a brief once it leaves draft. The state lives in `feature.json`; `process:features` lists it.

| Feature | Goal | Brief |
|---|---|---|
