# Node: dependency-audit

Owner: starting-session. Lane: release.

Checks the project's npm dependencies before a release and reports the ones that are behind.

## Steps

1. Read `package.json` and `package-lock.json`.
2. List each outdated package with its pinned and its latest version.
3. Ask the user which upgrades to take.

## Exit

The user has decided on each outdated package.
