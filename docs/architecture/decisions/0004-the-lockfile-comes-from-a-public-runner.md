# 0004. The lockfile comes from a public runner

- Status: Accepted
- Date: 2026-12-02

## Context

A developer machine may reach npm only through a mirror. pnpm records what the registry
tells it: resolved through a mirror with its own download paths, every entry of
`pnpm-lock.yaml` carried that mirror's tarball URL and a sha1 integrity. Committed, that
lockfile would put a private host name in the tree (`AGENTS.md`, clean room) and would not
install for anyone else. A mirror can also lag the public registry, so a version published
an hour ago resolves on a public runner and cannot be downloaded through the mirror.

## Decision

- `pnpm-lock.yaml` is resolved by the `lock` workflow, which runs `task lock` on a GitHub
  runner and uploads the file as an artifact. It runs when `package.json` or
  `pnpm-workspace.yaml` changes on a branch, and on demand. The artifact is committed as
  it is; a locally resolved lockfile is not.
- A test in `tests/architecture/` fails on any `tarball:` line or `sha1-` integrity in the
  lockfile.
- No project `.npmrc` sets a registry. `publishConfig.registry` names the public registry.
- `pnpm-workspace.yaml` sets `minimumReleaseAge` to seven days, so the resolver skips
  versions that are newer than that, and `autoInstallPeers` to false, so the two optional
  peers enter the lockfile only when Phase 2 pins them in `devDependencies`.

## Consequences

- A dependency change takes one more step: push, wait for the workflow, download the
  artifact (`gh run download`), commit it.
- A dependency cannot be bumped to a release less than a week old without lowering
  `minimumReleaseAge` for that change.
- With `autoInstallPeers` off, a required peer of a dev tool is listed by hand. `vite` is
  there for that reason: `vitest` needs it.
- `task install` works unchanged behind a mirror, because a clean lockfile holds only
  names, versions and sha512 integrity.

## Alternatives

Resolving once on another network works, but has to be remembered at every dependency
change. Having the workflow commit the lockfile to the branch would save the download, at
the cost of a workflow with write access to the repository.
