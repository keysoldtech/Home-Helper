---
name: Theme — custom accent color
about: Let users pick any accent color (color picker) instead of only presets.
title: "[Theme] Custom accent color picker"
labels: ["enhancement", "theme"]
---

## Goal

Allow choosing a **custom hex color** for `--accent` (with sensible defaults for `--accent-soft` derived or configurable).

## Considerations

- Persist in `app_settings` (extend `ui_theme` JSON or new key).
- Validate contrast against background for primary buttons (warn if too low).

## Acceptance

- [ ] Color picker in Appearance panel; preview updates live.
- [ ] Value survives restart and export/import if included in backup JSON.
