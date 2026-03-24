---
name: Theme — high contrast mode
about: Add a dedicated high-contrast palette for accessibility (WCAG AA/AAA targets).
title: "[Theme] High contrast mode"
labels: ["enhancement", "accessibility", "theme"]
---

## Goal

Provide an optional **high contrast** appearance (or accent preset) that meets stronger contrast ratios than the default calm palette.

## Notes

- Should work with existing appearance (light / dark / system) and accent picker.
- Consider a single toggle vs. a separate `appearance` value like `highContrast`.

## Acceptance

- [ ] Text and interactive elements meet WCAG AA for normal text in both light-on-dark and dark-on-light variants.
- [ ] Document which combinations were verified.
