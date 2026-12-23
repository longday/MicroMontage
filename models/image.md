# Images: choose by task

Use cases from the [Brioi catalog](https://brioi.com/pricing/data.json) as of 2026-12-20, not comparative test results.

| Task | Candidate | What to check |
|---|---|---|
| Compare compositions quickly | [GPT Image 2.6 Flare](https://brioi.com/en/models/gpt-image-2-6/) `gpt-image-2.6-flare` | Request one output per call to estimate the cost range. |
| Change a specific object | [GPT Image 2.6 Sunburst](https://brioi.com/en/models/gpt-image-2-6/) `gpt-image-2.6-sunburst` | Like Flare, billed by token with a per-request floor and a per-image cap. |
| Prepare a detailed frame for cropping | [Nano Banana 3](https://brioi.com/en/models/nano-banana-3/) `nano-banana-3` | Gemini, 1K/2K/4K/8K tiers. Verify actual dimensions and fine detail after cropping. |
| Repeat a proven JPEG edit | [GPT Image 2](https://brioi.com/en/models/gpt-image-2/) `gpt-image-2` | 1K/2K/4K. Used by `brioi.ts edit`. A listed price for another model does not imply client support. |

Specify the edit region, object position, light source and what to preserve outside the region. For sequences, compare relative object positions and silhouettes before animation.

## Observations

2026-12-20 · GPT Image 2 · Four portrait edits at 2160×3840. In one composition an object switched sides relative to the source shot. Suitable for standalone concepts; check geometry manually for connected shots. One set does not establish a defect rate.
