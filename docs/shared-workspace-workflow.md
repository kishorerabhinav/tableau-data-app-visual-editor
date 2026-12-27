# Shared Workspace: Claude Code + ChatGPT

## Purpose

Use this GitHub repository as the shared source of truth for a two-agent development workflow. Claude Code is the primary implementation agent; ChatGPT contributes product direction, architecture review, code review, debugging and targeted implementation.

**Repository:** `kishorerabhinav/tableau-data-app-visual-editor`  
**Default branch:** `main`

Neither agent should rely on private chat context as the authoritative record of project state. The repository, its issues, documentation and commit history are the durable workspace.

## Responsibilities

### Claude Code — implementation

- Inspect the current repository before making changes.
- Implement agreed milestones and features.
- Run the application, tests, linting and production build where available.
- Fix failures rather than reporting unverified success.
- Update documentation and commit completed work.
- Report changed files, commit SHA, commands run, test/build results, known limitations and the recommended next task.

### ChatGPT — product and engineering review

- Maintain focus on the product goal and agreed scope.
- Review committed code and implementation decisions.
- Challenge assumptions, identify gaps and suggest focused improvements.
- Make targeted repository changes when useful and when GitHub access permits.
- Review test coverage, usability, compatibility claims and risks.
- Provide Claude with actionable follow-up tasks based on the actual repository state.

## Collaboration loop

1. **Establish the baseline.** Before starting a task, read the latest default branch and relevant project documentation.
2. **Agree on a bounded task.** Each task should have a clear outcome and acceptance criteria. Avoid parallel work on the same feature or files.
3. **Implement.** One agent owns the active implementation task and makes changes in a working branch or commits them in a clearly communicated sequence.
4. **Hand off through Git.** Push or commit the work, then share the branch name and commit SHA. The next agent reviews that exact state.
5. **Review and verify.** The reviewing agent checks the real diff and, where possible, runs or requests tests. Do not rely only on a prose completion summary.
6. **Resolve feedback.** The implementation owner addresses review findings in a follow-up commit.
7. **Integrate.** Merge or fast-forward verified work into `main`, keeping the default branch usable.

## Git and coordination rules

- Treat GitHub as the shared source of truth.
- Always fetch/pull the latest state before editing.
- Prefer a short-lived feature branch for substantial changes; use descriptive branch names.
- Do not have both agents edit or commit to the same files at the same time.
- Do not force-push, rewrite shared history or overwrite another agent's work.
- Before updating an existing file through the GitHub API, fetch its current contents and blob SHA.
- Use small, reviewable commits with descriptive messages.
- Include the commit SHA and changed-file list in every handoff.
- If a merge conflict or unexpected change appears, stop and reconcile it; do not discard work to make the conflict disappear.
- Keep secrets, tokens, credentials, private datasets and employer-proprietary material out of the repository and commit history.

## Handoff template

Use this format when handing work to the other agent:

```text
Task:
Branch:
Commit SHA:
Summary:
Files changed:
Commands run:
Tests:
Production build:
Known limitations / unresolved issues:
Suggested next task:
```

A task is not complete merely because code was written. State clearly what was actually run and what remains unverified.

## Product guardrails

The product is an open-source visual editing tool for Tableau Data Apps.

The core experience we are trying to prove is:

**Open a supported Data App project → select an element visually → edit its properties through a visual inspector → see the preview update → review deterministic source changes → save or export.**

Keep these principles in force:

- Prioritise genuine visual selection and editing over a code editor with a preview.
- Start with a deliberately supported component model and fixture; do not claim universal compatibility.
- Preserve unknown or unsupported source constructs and identify them as read-only where possible.
- Keep parsing, editing, validation and serialization deterministic; AI is not required for the core workflow.
- Show source diffs and make destructive changes explicit.
- Validate the interaction model with a small, credible MVP before expanding scope.
- Use fictional, original sample data. Do not include employer-specific or proprietary material.

## Definition of a useful milestone

A milestone should deliver a working, testable increment with documented limitations. Prefer a small end-to-end workflow over a broad set of disconnected features. Keep the README current so a new contributor can clone the repository and understand how to run and evaluate the project.
