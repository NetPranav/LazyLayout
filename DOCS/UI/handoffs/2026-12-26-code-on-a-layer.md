# Handoff: code boxes on a layer

- **Date / time:** 2026-12-26
- **Worker:** Claude (Lane A)
- **Branch:** a/kaapi-rebuild
- **Page / phase:** Design inspector; decision 0026
- **Task given by:** the project owner (rebuild kaapi.magnm.in in the editor)

## What changed
- `panels/details/sections/CodeBoxSection.tsx`: **Behaviour code** (any layer) and **SVG code** (SVG groups). Both follow the Style code box: applied on blur or Ctrl/Cmd+Enter; text that can't be read shows its mistake and is not kept.
- `DetailsInspector.tsx`, `sectionUse.ts`: the two sections, open when in use.
- `components/ShipPopover.tsx`: the list of issues scrolls, so it can't push Preview HTML export off the screen.
- Design system: "Element: Code" shows both boxes.

## Decisions made
- The code never runs in the editor: only in the sandboxed export preview and the exported page (0026).

## Components from other sites
- none

## Legacy behaviour dropped
- none

## Tokens / palette touched
- none

## Not done / blocked
- The canvas shows a layer with behaviour code at rest.
