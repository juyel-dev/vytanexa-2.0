# Git history rewrite — 2026-11-27

**Read this before you push anything if your local clone or branch is older than 2026-11-27.**
Approved by Juyel (repo owner). Done once; do not repeat it without his explicit approval.

## What happened

- Nine commits (PRs #27 to #35, 22–23 Nov 2026) carried a malformed trailer:
  `Co-authored-by: juyel-dev <noreply@users.noreply.github.com>`.
  GitHub reads `<name>@users.noreply.github.com` as "the account called *name*",
  so an unrelated stranger's account, `noreply`, appeared in the repo's Contributors list.
- Fix: those nine messages now say `<juyel-dev@users.noreply.github.com>`.
- To change a message, every commit after it must be recreated. Result:
  - **42 commits on `main` have new hashes** (from the old `c59fba0` up to the tip).
    Old tip `a5b4cc4` is now `918519a`.
  - The **293 older commits are untouched** (same hashes).
  - File contents (tree hashes), authors, committers, dates and subjects are identical
    on all commits. The only text difference is the trailer address above.
  - PR #73 (`feat/seed-images`) was rewritten the same way and stays open and mergeable.
- Cost: the 42 recreated commits lost GitHub's "Verified" badge (a rewrite invalidates the
  signature). 24 older commits keep it.

## Nothing is lost: the old history is kept

- `backup/pre-rewrite-main-2026-11-27` and `backup/pre-rewrite-seed-images-2026-11-27`
  hold the exact old history, so old hashes in Vercel deployments, PR comments and
  links still resolve.
- `docs/operations/git-history-rewrite-2026-11-27.map` translates old hash -> new hash.
- Juyel decides when to delete the backup branches. Do not delete them yourself.

## If you have a local clone or a working branch

1. **Never** `git push --force` anything based on the old `main`, and never merge old
   `main` into new `main`. That would bring back the old commits and the stray contributor.
2. Am I affected? Run `git fetch origin && git merge-base --is-ancestor a5b4cc43db58424c1374ea85b70273608cd897e3 origin/main && echo "old history"`.
   Prints nothing: you are on the new history. Prints "old history": follow step 3 or 4.
   (If your clone is older than `c59fba0`, nothing changed for you.)
3. **No local work to keep:**
   `git fetch origin && git checkout main && git reset --hard origin/main`
4. **You have unpushed commits or a branch built on old `main`:**
   - find the newest old-main commit your branch contains (call it `OLDBASE`);
   - look up its new hash: `grep OLDBASE docs/operations/git-history-rewrite-2026-11-27.map`;
   - move your work: `git rebase --onto <new-hash> OLDBASE your-branch`
     (or `git cherry-pick OLDBASE..your-branch` on a fresh branch from `origin/main`).
5. A PR that shows ~42 unexpected commits is built on old history. Rebase as in step 4
   and force-push **your own branch only**.
6. CI and Vercel build from new hashes automatically. Old deployments keep the old SHA;
   the backup branches keep those links alive.

## Rule from now on: co-author trailers

- Correct:
  - `Co-authored-by: Claude <noreply@anthropic.com>`
  - `Co-authored-by: juyel-dev <juyel-dev@users.noreply.github.com>`
- **Never** write `<noreply@users.noreply.github.com>`. It points at a real, unrelated account.
- `<name>@users.noreply.github.com` is an account lookup. Use it only when *name* is the
  GitHub login you mean.
- Before pushing: `git log origin/main..HEAD --format=%B | grep -i co-authored-by`.
- Do not rewrite shared history (force-push `main`) without Juyel's explicit approval.

## How it was checked (for the record)

Same file contents (tree hash) on `main` and on PR #73's branch; same commit count; the 293 oldest
hashes unchanged; authors, committers, dates and subjects identical on every commit; messages
differ only by the trailer; no malformed address left; `git fsck` clean.
GitHub may take a few hours to refresh the Contributors sidebar.
