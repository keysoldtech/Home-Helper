---
name: Barcode — native / advanced scanner
about: Deeper integration beyond webcam + USB keyboard wedge (e.g. platform APIs, dedicated hardware).
title: "[Nutrition] Barcode native / advanced scanner"
labels: ["enhancement", "nutrition"]
---

## Goal

Improve barcode capture beyond the current **webcam (ZXing)** and **USB keyboard wedge** (rapid digits + Enter) flows.

## Notes

- Current: manual entry, webcam scan, optional wedge mode (Nutrition panel), Open Food Facts lookup via Rust (no AI).
- Ideas: OS-level barcode APIs, Bluetooth scanners, or tighter permission UX on mobile-like targets if the app expands.

## Acceptance

- [ ] Document platform constraints and supported hardware classes.
- [ ] Graceful fallback when a feature is unavailable (manual entry remains).
