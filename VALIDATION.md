# Measurement model and validation

## Geometry

The top-left pixel center is (0.5, 0.5). Rendered zoom does not enter calculations. Assume square pixels, a planar sample, no perspective or lens distortion and a reference acquired at the same scale. The output is a projected diameter or span. Disk area assumes a circle. Reject clipped, touching, elongated, tilted or ambiguous boundaries. There is no 3D size inference.

For circles, sample 72 angular profiles about the input midpoint with bilinear interpolation, averaging across three tangential positions. Search approximately ±38% around the seed radius for radial gradient peaks, with quadratic peak refinement. The ranker uses gradient strength, signed contrast at two more scales, seed distance and its square, flank variation and agreement with the dominant polarity. Select one candidate per available ray. Solve for center and radius using iteratively reweighted geometric least squares with Tukey weights. Fewer than 24 candidate rays, excessive drift or a singular solve fails the fit.

Edge support counts residuals within the larger of 1.6 px and 5.5% of the radius. Review means support below 67%, any 45° sector with fewer than two inliers, median gradient below 14 gray levels, or contrast agreement below 78%. Agreement compares intensities at 0.72 and 1.28 radii, with differences of at most three gray levels counting as half a vote for each polarity. A boundary crossing the image is flagged Clipped. These are inspection rules. They cannot establish particle presence or quantify confidence in shape.

## Uncertainty

Let L be the reference length, B its pixel span and s = L/B. Let D be the fitted pixel diameter or manual pixel length and d = sD. The reference length standard uncertainty is uL. Endpoint uncertainties p for the reference and q for manual spans are per endpoint along the line, in px. Assuming independent errors and small perturbations, first-order propagation gives

```
relative scale uncertainty  r = hypot(uL/L, sqrt(2) p/B)
manual pixel uncertainty    uD = sqrt(2) q
length uncertainty          u = hypot(d r, s uD)
disk area                   A = π d²/4
area uncertainty            uA = π d u/2
```

The scale term is common to measurements on one calibration. Its covariance contribution for two rows is d₁ d₂ r². It does not shrink with the number of particles. No independence assumption is justified for repeated edits of the same edge. Avoid the linearized model for large relative errors, shared endpoints or poorly resolved features.

For fitted circles the segmentation proxy is (0.25 + 1.4826 × median absolute radial residual) × (1 + 2 × missing inlier fraction). On the error-calibration split, sort by proxy and compute RMS diameter error in blocks of 25. Pool adjacent decreasing blocks, weighted by count. This yields a monotone seven-step lookup of uD from 1.28 to 6.04 px, incorporating simulated seed variation and bias. Larger proxies use the last bin. Radius outside 12–40 px or proxy above the last threshold triggers an extrapolation warning. Saturation can understate risk. The displayed ± is a modeled standard uncertainty, k = 1. It has no guaranteed coverage. The 2u diagnostic below concerns pixel diameter alone with no scale uncertainty.

## Reproducible split

`tests/fixtures.mjs` renders continuous disks at pixel centers with subpixel centers, blur, light or dark contrast, noisy intensities, a brightness ramp, variable rim and occasional neighbors. Stress cases reduce contrast, increase noise and force overlap. Truth is twice the generated radius. Seed radius varies by ±18% and center by ±11% of radius per axis. All comparisons use identical seeds and images. Splits share the generator and have disjoint deterministic case IDs. There is no claim of instrument-level generalization.

| Purpose | IDs | Count |
|---|---|---:|
| Pairwise logistic training | 1–160 | 160 |
| Error calibration, ordinary then stress | 1001–1200, 1201–1300 | 300 |
| Development checks on earlier calibration approaches | 2001–2300, 3001–3080, 4001–4300, 5001–5080 | 760 |
| Held-out diameter test | 6001–6300 | 300 |
| Held-out diameter stress | 7001–7080 | 80 |

Training uses 25,667 within-ray comparisons, 240 full-batch steps, learning rate 0.65 and L2 coefficient 0.003. A positive is the nearest candidate within 1.4 px of truth, paired with candidates over 2 px away. No SEM pixels enter learning. The first approach to uncertainty produced an empty calibration stratum. The second could assign a smaller error to worse edges. The pooled monotone curve replaced both before the reported diameter tests. A later noise-only diagnostic motivated the contrast agreement rule. This affects review labels only. Treat status breakdowns as diagnostic.

## Measured results

Absolute diameter errors in pixels. All methods returned a value for every disk. The strongest-gradient control uses the same ray sampling, subpixel refinement and robust geometric solver. Only peak choice differs.

| Method | Ordinary MAE | Ordinary P95 | Stress MAE | Stress P95 |
|---|---:|---:|---:|---:|
| Input chord | 4.728 | 10.840 | 3.954 | 10.921 |
| Strongest gradient | 1.116 | 2.418 | 2.405 | 5.837 |
| Trained ranking | 1.101 | 2.361 | 2.420 | 6.096 |

Paired MAE change for trained ranking versus strongest gradient was −0.015 px on ordinary disks and +0.015 px under stress. Percentile intervals from 2,000 paired bootstrap resamples were [−0.026, −0.003] and [−0.471, +0.498] px. The main improvement over the seed comes from finding edges and fitting the circle. The learned ranking offers little additional gain here.

- Ordinary disks had 297 Supported and 3 Review. Errors were within twice the modeled pixel uncertainty for 294 of 300. Worst case 6143 passed the support rules with 2.896 px error. Agreement cannot detect a systematic displacement of the edge.
- Stress disks had 15 Supported and 65 Review, with MAE 1.360 and 2.665 px respectively. All 80 were within 2u. This conservative coverage does not imply general reliability. Case 7032 combined a 10.921 px seed error, weak contrast, overlap and noise. Ranking missed by 11.982 px while the gradient control missed by 0.666 px. The seed prior can reinforce a wrong boundary. Review was triggered. Reposition the input or use a manual span.
- On independent uniform noise patches, the initial support check passed 69 of 100 radius-10 seeds. After adding the polarity check, the separate 500-case control in `tests/noise.mjs` produced 499 Review and one Supported. All 500 still returned circles. Always inspect the underlying image. This workflow presumes the operator has identified a real feature.

## Independent geometry and real-image checks

The Python browser test independently rasterizes a 64 px diameter disk with a 100 px reference representing 50 µm. It drives the actual UI and checks CSV values with separate equations. Chromium measured 31.829 ± 0.930 µm by fitting and 32.000 ± 0.884 µm after two manual handle corrections, against 32 µm analytic truth. This one fixture checks integration. It also checks blank-field rejection, undo, redo, reload, recalibration, deletion, export, restoration and rejection of malformed history. Minor pointer and JPEG decoding differences are possible across browsers.

The [silica example](data/README.md) has a 426 px reference labeled 500 nm. Its 1 px reference endpoint uncertainty is illustrative. Unknown instrument error is excluded. The three visual chords below are inputs chosen by Codex. They are correlated with the fit and cannot serve as accuracy labels.

| Particle | Input chord, nm | Fitted diameter, nm | Status |
|---|---:|---:|---|
| 01 | 194.84 | 188.75 | Supported |
| 02 | 157.28 | 153.10 | Supported |
| 03 | 178.40 | 173.24 | Review |

All three radii exceed the simulation range. The third boundary has uneven support among neighboring particles. These checks demonstrate operation on a real image only. No traceable instrument calibration, certified accuracy, clinical use or general validation on real micrographs is claimed.
