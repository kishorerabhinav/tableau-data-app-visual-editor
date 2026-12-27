# Initial architecture

## Product boundary

The first release is a source-aware visual editor for a deliberately supported subset of Tableau Data App projects. It is not a universal drag-and-drop editor for arbitrary web applications.

## Editing loop

1. Load a project and identify supported UI elements.
2. Parse supported elements into a normalized component model.
3. Render a preview and a selectable element outline.
4. Edit safe, declared properties in an inspector.
5. Serialize the change and show a source diff.
6. Apply only after explicit confirmation.

## Safety rules

- Preserve unknown source constructs unchanged.
- Mark unsupported or ambiguous elements as read-only.
- Keep source edits deterministic; do not require an LLM.
- Make undo and diff review part of the editing workflow.

## First technical milestone

Build a browser-based editor shell with a sample Data App fixture, a component tree, a preview canvas, and a property inspector. Validate the interaction model before adding broad file-format support.

## Implementation (milestone 1)

| Piece | Where |
|---|---|
| Project loader, package writer | `src/core/project.ts` |
| Source adapter | `src/adapters/`, `src/core/html.ts`, `src/core/edit.ts` |
| Component registry | `src/core/registry.ts` |
| Layout rules | `src/core/layout.ts` |
| Style serializer | `src/core/css.ts` |
| History, diff | `src/core/history.ts`, `src/core/diff.ts` |
| Preview, mock Extensions API, selection bridge | `src/preview/` |
| UI | `src/ui/` |

The model is the source itself: the parser keeps offsets and every edit is a pure function from files to new files. There is no intermediate document that gets re-serialized, so unknown constructs cannot be lost. History stores file snapshots.

`src/adapters/types.ts` is the adapter interface and `htmlDataApp.ts` is its only implementation. It is shaped by HTML: the inspector still reads the parsed HTML tree directly, so a component-source adapter (for bundled framework apps) will need that interface widened.

The build uses esbuild rather than Vite.
