# Strata

Measure round particles and two-point spans in materials micrographs. Strata keeps the scale, edge evidence, correction history and uncertainty contributions with each specimen. It runs locally in a modern browser with no build, backend service, runtime packages or API keys. Materials work only. No medical use.

## Run

From this directory run `python3 -m http.server 8000 --bind 127.0.0.1`, then open [the local workbench](http://127.0.0.1:8000/). Stop with Ctrl+C. Use the same origin to resume. ES modules need an HTTP origin. The bundled example and all analysis run without internet access.

1. Inspect the three circles on the [public-domain silica SEM](data/README.md). Select a measurement to zoom. Toggle **Hide marks** to check the edge. **Fit** restores the full view. Use the wheel or ± to zoom and Shift-drag to pan.
2. Choose **Open file** to load a permitted, non-sensitive PNG or JPEG. Limits are 8 MB, 12 MP and 8–8192 px per side. Transparent pixels are composited on white. The analysis uses browser-decoded 8-bit grayscale. Calibrate each new image.
3. Drag from one end of a scale bar to the other. Enter its length, unit and standard uncertainties. A value of zero excludes that contribution. Select the scale readout to edit or redraw. Changing units reinterprets the entered numbers. Recalibration updates all rows.
4. Select **Fit circle** and drag roughly across a diameter, through the center. Minimum chord is 14 px. Mint dots mark retained edges. The dashed input chord can differ from the robust fit. Inspect the boundary and status before using any result.
5. Drag either handle to correct the active measurement in its matching tool. **Use manual span** preserves the chord, removes the circle assumption and enables manual endpoint uncertainty. **Span** also creates a new direct measurement, minimum 2 px. To compare two methods side by side, draw separate rows. K, C, L and P select calibrate, circle, span and pan. Use Ctrl/Cmd+Z and Shift for undo and redo.
6. Export **Results CSV** for the current measurements or **Project JSON** to restore via Open file. CSV includes the input geometry, full-precision results, quality flags, scale and uncertainty terms. Area is in squared display units. JSON contains the imported image and up to 100 undo steps, including deleted rows still in history. The bundled example is referenced by relative path. Reopening recomputes measurements. Keep the same software version with your records.

One local IndexedDB slot holds up to 100 measurements. Browser cleanup, private browsing or storage limits can remove it. Export JSON before switching projects or clearing site data. Avoid concurrent tabs. Files stay local unless you share an export. Use trusted project files.

## Verify

Run `python3 tests/verify.py` from a clean extraction. It checks the SEM digest, rebuilds the model byte for byte in a temporary copy, runs the numerical tests, evaluates held-out fixtures and controls, and drives Chromium against an ephemeral loopback server. No downloads occur. Tested on Linux with Node 24.22.3, Python 3.12, Python Playwright 1.62.0 and system Chromium 156.0.8078.79. Browser tests expect Playwright plus Chromium or Google Chrome on PATH, or Playwright's installed Chromium. If Playwright is missing, use a virtual environment with `python3 -m pip install playwright==1.62.0` and an existing Chromium installation.

Individual checks run with `node tests/units.mjs`, `node tests/evaluate.mjs`, `node tests/noise.mjs` and `python3 tests/browser.py`. To intentionally retrain the checked-in model, run `node tests/train.mjs`. The model and scoring code are readable JavaScript.

[Methods and measured performance](VALIDATION.md) · [Source and rights](data/README.md)

Implementation, fixture generation and test execution by OpenAI Codex. No independent laboratory validation or human observer study. Publication and source licensing decisions remain with the project owner.
