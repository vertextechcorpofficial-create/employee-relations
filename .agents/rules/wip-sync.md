---
trigger: manual
---

# WIP Sync & Backup Workflow

Sync current work-in-progress changes with the latest master and back up to the remote branch without triggering a Pull Request.

## Steps

1. **Stage**: Run `git add <intended paths>` after reviewing `git status`; never blind `git add .`.
2. **Commit**: If there are staged changes, generate a professional commit message and run `git commit -m "type(scope): fully detailed description of all changes"`.
3. **Sync**: Run `git fetch origin` and then `git rebase origin/master --autostash` (on a feature branch, not `master`).
4. **Push**: Run `git push origin HEAD` for the current branch. Use `--force-with-lease` only on your own feature branch and only after the user approves; never force-push `master`.
5. **Done**: Confirm to the user: "Your WIP code is now synced with the latest master and backed up to your remote branch. No Pull Request has been created."