# drone-vision-system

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
