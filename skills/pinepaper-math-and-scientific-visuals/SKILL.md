---
name: pinepaper-math-and-scientific-visuals
description: "Publication-grade scientific animations pairing animated pen attractors, Pro Studio kinematics/PDE panels, and native LaTeX equations."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper Math & Scientific Visuals

## When to use
- Dynamical systems (`lorenz`, `lissajous`, `harmonograph`), kinematics linkages, SVD/PDE visualizations, and LaTeX explainers.

## Studio Workflow & Art Direction
1. Load STEM tools via `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["pinepaper_pen_figure", "pinepaper_pro_studio", "pinepaper_equation", "pinepaper_equation_path", "pinepaper_capture_frames"]`).
2. Use a crisp scientific slate (`#0b1120` or warm drafting paper) with balanced 2-zone composition: active plot left/center + LaTeX callout header/sidebar (`>= 60px` margins).
3. Prefer `pinepaper_pen_figure` (`figure: "lorenz" | "lissajous" | "harmonograph" | "hilbert"`) or `pinepaper_pro_studio` (`kinematics_chart`, `pde_panel`) for authentic live-drawn math curves.
4. Typeset equations crisply with native `pinepaper_equation` (never plain raw caret strings like `x^2`).
5. Confirm curve progression (`t = 0.3s -> 2.4s`) with `pinepaper_capture_frames` prior to export.
