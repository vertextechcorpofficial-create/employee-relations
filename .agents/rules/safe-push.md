---
trigger: manual
---

[Important Notes]: Ask user for confirmation if the code is ready for production!

# Safe Push & PR Workflow

Stage changes, sync with master, push safely, and create/update a PR.

## Steps

1. **Stage**: Run `git add <intended paths>` after reviewing `git status`; never blind `git add .`.
2. **Commit**: If there are staged changes, generate a professional commit message and run `git commit -m "type(scope): fully detailed description of all changes"`.
3. **Sync**: Run `git fetch origin` and then `git rebase origin/master --autostash` (on a feature branch, not `master`).
4. **Push**: Run `git push origin HEAD` for the current branch. Use `--force-with-lease` only on your own feature branch and only after the user approves; never force-push `master`.
5. **PR**:
   - Check if a PR already exists for this branch using `gh pr view`.
   - If no PR exists, run `gh pr create --fill`.
   - If a PR exists, notify the user that the PR has been updated.
6. **Done**: Confirm to the user that the code is live and the PR is ready.