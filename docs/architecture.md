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
