## Language

- **Conversation in Spanish.** Reply, ask questions, and report progress in Spanish.
- **Artifacts in English.** Write code (identifiers, type names, test names), commit messages, PR and issue text, and documentation (`README.md`, `docs/`, `AGENTS.md`) in English.
- **Product copy keeps its language.** User-facing UI text follows the product's language, currently Spanish.

## Validation

Before declaring work done, run `npm run check` (typecheck + tests + build). CI runs the same steps on every push/PR to `main` (`.github/workflows/ci.yml`).

## Workflow

- **Never commit to `main`.** Every change, including docs, goes on a branch created from an up-to-date `main` and reaches `main` through a pull request. This overrides any skill instruction to commit to the current branch.
- **One PR per ticket.** Push the branch and open the PR with `gh pr create`, linking the issue with `Closes #<n>`.
- **Merge only when CI is green.** Run `gh pr checks <n> --watch`, then `gh pr merge <n> --squash --delete-branch`. Do not rely on GitHub auto-merge: the repo has no required status checks. If a check fails, fix it on the same branch and watch again; do not merge a red PR.
- **A ticket is resolved when its PR is merged.** Do not close the issue earlier; `Closes #<n>` closes it on merge.
- **Merging to `main` deploys.** Every push to `main` publishes the app to GitHub Pages (`.github/workflows/deploy.yml`).
- **Use Node 24.** `.node-version` declares it; with fnm, run `fnm use` before any `npm` command.

## Agent skills

### Issue tracker

Issues live as GitHub issues in `moruno21/tune-timeline`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Ticket graph orchestration

`/implement-graph #<spec>` implements a spec's sub-issues as a task graph: one background agent per unblocked `ready-for-agent` ticket, each in its own worktree and merging its own PR, while `ready-for-human` tickets are handed to the user. See `.claude/skills/implement-graph/SKILL.md`.
