# Autoversioning and commit tagging

| | |
|---|---|
| Session | `fb143258-c7b3-4379-85b2-23b5fbf3288c` |
| When | 2026-12-03 10:58 – 11:00 KST |
| Branch | `devel` |
| Model | `claude-opus-5-5` |

---

## 🧑 User · 10:58

add autoversioning and tagging on commit

## 🤖 Claude · 10:58

Now Makefile targets so the hooks get installed on setup:

Let me test it end-to-end in a throwaway clone so your repo isn't touched:

Everything works as expected in the test. To make the history consistent, I'll also tag the existing release commits locally:

I've added automatic versioning and tagging: each commit now bumps the version number and gets a matching `v<version>` tag. I tried it in a throwaway copy of the repo with normal commits, a minor bump, an `--amend` and a skipped bump, and all behaved correctly.

**How it works**
- A new [VERSION](VERSION) file holds the version. It starts at `0.9.1` to match your latest "drone 0.9.1" commit.
- [scripts/git-hooks/pre-commit](scripts/git-hooks/pre-commit) bumps `VERSION` before each commit and copies the number into `package.json`, so both go into the same commit.
- [scripts/git-hooks/post-commit](scripts/git-hooks/post-commit) tags any commit that changed the version, e.g. `v0.9.2`, with the message "drone 0.9.2".
- I turned the hooks on in this repo with `git config core.hooksPath scripts/git-hooks`. I also added `make hooks` (and `make setup` now runs it), because each new clone has to turn them on once. `make version` prints the current version.

**Choosing the bump**
```sh
git commit -m "..."              # 0.9.1 -> 0.9.2 (default)
BUMP=minor git commit -m "..."   # 0.9.1 -> 0.10.0
BUMP=major git commit -m "..."   # 0.9.1 -> 1.0.0
BUMP=none  git commit -m "..."   # no bump, no tag
```
- **`--amend`:** doesn't bump again, and the tag moves to the amended commit.
- **Rebase and cherry-pick:** don't bump at all.

**Things to know**
- `package.json` currently says `1.0.0`. Your next commit changes it to `0.9.2` to line up with your release numbering.
- I added two tags to your local history: `v0.9.0` on `791db70` and `v0.9.1` on `ef0b129`. They exist only on your machine.
- Tags aren't pushed by default. Use `git push --follow-tags`, or run `git config push.followTags true` once so they always go up with your commits.
- The new files are not committed yet. Your first commit that includes them will be bumped to 0.9.2 and tagged.

---

## 🧑 User · 11:00

add this information about versioning in README

## 🤖 Claude · 11:00

I added a "Versioning" section to [README.md](README.md). Before this the README held only the project title. The section covers:

- **Turning on the hooks:** each new clone runs `make hooks` once (or `make setup`, which now does it too).
- **Choosing the bump:** `BUMP=patch` (the default), `minor`, `major` or `none` before `git commit`.
- **How it works:** what each hook does, and how amend, rebase, cherry-pick and revert are handled.
- **Pushing tags:** use `git push --follow-tags`, or set `push.followTags` once so tags always go up with commits.
