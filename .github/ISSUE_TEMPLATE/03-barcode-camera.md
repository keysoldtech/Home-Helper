---
name: Barcode — webcam / hardware scanner
about: Capture barcodes from a camera or USB scanner instead of typing digits.
title: "[Nutrition] Barcode camera / hardware scanner"
labels: ["enhancement", "nutrition"]
---

## Goal

Support **scanning** barcodes (webcam on laptop, or USB wedge scanner) to fill the barcode field and trigger Open Food Facts lookup.

## Notes

- Current implementation: manual barcode entry + HTTP lookup (no AI).
- Webcam likely needs a small JS library (e.g. ZXing) or native OS integration — evaluate Tauri + permissions per platform.

## Acceptance

- [ ] Scan popover or inline camera preview (where supported).
- [ ] Graceful fallback: keep manual entry on unsupported platforms.
