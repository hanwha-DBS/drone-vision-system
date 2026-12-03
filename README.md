# drone-vision-system

## Node dependencies (`node_modules`)

`node_modules/` is not committed (it is in `.gitignore`). It is rebuilt from
[`package-lock.json`](package-lock.json) wherever it is needed.

### On the host

The Electron app needs Node/npm installed locally:

```sh
make install-node   # npm install
make start          # npm start
```

### In podman

The UI image ([`Containerfile.ui`](Containerfile.ui)) runs `npm ci` at build time, so the
Linux packages live inside the image at `/app/node_modules`.

At run time the repo is bind-mounted over `/app`, which would hide the image's
`node_modules`. To prevent that, [`podman-run.mk`](podman-run.mk) mounts a separate
volume at `/app/node_modules` (`NODE_MOUNT`). The UI entrypoint starts
`/app/node_modules/.bin/electron`, so this mount is required.

- Default: a named volume `drone-vision-node-modules`. On first use podman fills it
  from the image's `node_modules`.
- Override with a host folder: `make <target> NODE_MODULES=$(pwd)/.podman/node_modules`
  (`.podman/` is gitignored). Run `make podman-npm-install` to fill it.

Related targets:

| Target | What it does |
| --- | --- |
| `make podman-node-check` | Checks the syntax of `main.js` and loads the `zeromq` native module |
| `make podman-npm-install` | Runs `npm ci` into the mounted `node_modules` (after `package.json` / lock changes) |
| `make podman-node-modules-reset` | Removes the volume or folder; it is filled again on the next run |

After changing dependencies, rebuild the image (`make podman-ui-build`) and either run
`make podman-npm-install` or reset the volume, because an existing volume is not
refreshed from a new image.

## Versioning

The project version is kept in the [`VERSION`](VERSION) file and follows `MAJOR.MINOR.PATCH`.
Every commit bumps it automatically and tags the commit `v<version>`.

### Enable the git hooks (once per clone)

```sh
make hooks        # or: git config core.hooksPath scripts/git-hooks
```

`make setup` also enables them. Run `make version` to print the current version.

### Choosing the bump

```sh
git commit -m "..."              # patch: 0.9.1 -> 0.9.2 (default)
BUMP=minor git commit -m "..."   # minor: 0.9.1 -> 0.10.0
BUMP=major git commit -m "..."   # major: 0.9.1 -> 1.0.0
BUMP=none  git commit -m "..."   # no bump, no tag
```

### How it works

- [`scripts/git-hooks/pre-commit`](scripts/git-hooks/pre-commit) bumps `VERSION`, copies it
  into the `version` field of `package.json`, and stages both into the same commit.
- [`scripts/git-hooks/post-commit`](scripts/git-hooks/post-commit) adds an annotated tag
  `v<version>` (message `drone <version>`) to any commit that changed `VERSION`.
- `git commit --amend` does not bump again; the tag moves to the amended commit.
- Rebase, cherry-pick and revert do not bump.
- The commit is refused if the tag for the new version already exists.

### Pushing tags

Tags are not pushed by default. Push them with your commits:

```sh
git push --follow-tags
# or once: git config push.followTags true
```
