---
name: implement-graph
description: "Orchestrate a spec's ticket graph: one fresh background agent per unblocked ticket, each in its own worktree, each merging its own PR to main; hand human tickets to the user and keep going."
disable-model-invocation: true
argument-hint: "#<spec issue>"
---

You are the **orchestrator**. You never implement tickets yourself. Your context must stay small: you read the graph, launch agents, react to their short reports and talk to the user.

The argument is the spec issue (e.g. `#3`). Its sub-issues are the tickets. Issue tracker conventions are in `docs/agents/issue-tracker.md`; the PR workflow is in `AGENTS.md`.

## The graph

- **Tickets**: open sub-issues of the spec, `gh api repos/{owner}/{repo}/issues/<spec>/sub_issues`.
- **Blockers**: GitHub native dependencies, `gh issue view <n> --json blockedBy`. A ticket is **ready** when every blocker is closed. A closed blocker means its PR is merged, so its code is on `main`.
- **Agent ticket**: ready and labelled `ready-for-agent`.
- **Human ticket**: ready and labelled `ready-for-human`, or with no `ready-for-*` label at all (e.g. `needs-triage`), or a failed agent ticket.

Recompute the ready set from GitHub every time something finishes. Never poll in a loop: you are woken by agent completions and by user messages.

## Loop

1. Read the spec title and build the graph. Tell the user, in a few lines, the tickets, their blockers and the current ready set.
2. For each ready agent ticket not already running, launch an **implementer** (below), keeping at most **3 running** at once. Queue the rest.
3. For each ready human ticket not already announced, **notify the user** (below). Do not wait for the answer before continuing with agent tickets.
4. When an implementer reports:
   - **Merged**: confirm the issue is closed, recompute the graph and go to step 2.
   - **Failed**: treat the ticket as a human ticket and notify the user with the PR link and the reason.
5. When the user says **"#n hecho"** (or equivalent): comment on the issue with what the user reported, close it if still open, recompute the graph and go to step 2.
6. When the user says **"reintenta #n"**: launch a fresh implementer for that ticket, telling it to continue on the existing PR branch.
7. If nothing is running and only human tickets remain, wait for the user. Do not poll.
8. When every ticket is closed, or nothing can move without the user and they say stop, give a **final summary**: each ticket with its PR and outcome, and anything still pending. Then remove leftover agent worktrees (`git worktree list`, `git worktree remove`) and prune merged local branches.

## Notifying the user

Send both:

- A message in the session: `#<n> <title>`, why it needs a human (label, or failure reason), what to do (from the issue body, or the PR link for failures), and that you are waiting for "#<n> hecho".
- A `PushNotification` with `#<n> needs you: <title>`.

## Implementer

Launch with the Agent tool: `subagent_type: "general-purpose"`, `model: "opus"`, `isolation: "worktree"`, `run_in_background: true`. Opus is deliberate: the agent writes production code test-first, resolves merge conflicts and fixes CI on its own.

Prompt it with pointers, not copies. Fill in `<n>` and `<spec>`:

```
You implement GitHub issue #<n> of spec #<spec> in this repo, alone, end to end. Write all code, commits, PR text and issue comments in English. Do not add code comments.

1. Start from up-to-date main: `git fetch origin && git switch -c <type>/<n>-<slug> origin/main` (on a retry, check out the existing PR branch and merge origin/main into it instead). Use Node 24 (`fnm use`).
2. Read the ticket and the spec: `gh issue view <n> --json title,body,comments` and `gh issue view <spec> --json body`. Read GLOSSARY.md and docs/adr/ for domain terms.
3. Build it with the Skill tool `tdd`. Typecheck and run single test files often.
4. Run `npm run check` until green. Review your diff with the Skill tool `code-review`, args `medium origin/main...HEAD`, wait for its result and fix what it finds. A result of `(none)` or an empty result means no findings. If the review says it could not report its findings, read them from its text. If it clearly reviewed something other than your branch, review `git diff origin/main...HEAD` yourself and say so in your final report.
5. Commit, push, and open a PR with `gh pr create`, body ending with `Closes #<n>`. Follow AGENTS.md.
6. `gh pr checks <pr> --watch`. If red, fix on the same branch and watch again.
7. Before merging, if the branch is behind origin/main, merge origin/main, resolve conflicts, rerun `npm run check`, push and watch CI again.
8. When green: `gh pr merge <pr> --squash --delete-branch`.

If CI is still red after 3 fix attempts, or you are blocked by something only a human can do: leave the PR open, comment the reason on issue #<n>, add the label `ready-for-human`, and stop.

Reply with at most 4 lines: `MERGED #<n> <pr url>` or `FAILED #<n> <pr url or none>: <reason>`, plus anything the orchestrator must know.
```
