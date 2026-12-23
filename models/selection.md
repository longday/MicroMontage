# Choose a model for the scene

1. Record the action, what must stay unchanged and the acceptance criterion in the edit plan. For footage, get rough-cut approval first. If cropping, editing or existing material suffices, skip generation.
2. For [video](video.md) or [images](image.md), filter on supported input combinations, boundary frames, duration, resolution, aspect ratio and audio. Check the specific provider route, not just the model name. For local work use [local inference](#local-inference).
3. Start with the latest compatible generation. Explain any earlier choice: unavailable mode, shorter minimum duration, verified quality or lower cost for equivalent results. If quality is unknown, propose a comparison on the same difficult excerpt with identical inputs. Separate documentation, hypotheses and observations.
4. Before payment get current pricing: `bun --no-env-file tools/providers/brioi.ts pricing --help`. Compare equivalent modes. Check date, currency, route, input video, audio, resolution, minimum clip charge, quantity, retries, finalization, discounts and bonuses. If a rate is missing, request it from [Brioi pricing](https://vip.brioi.com/pricing) before running. Do not substitute a starting price. For other providers use their official rates.
5. Show the exact material to send, model and route, run count, base estimate and a separate cap including retries. Wait for transfer and spending approvals. Stop and renew approval if terms change. Estimating does not start generation.

## Local inference

For M-series Macs, use the [Apple silicon guide](apple-silicon.md) to check memory, pick candidates by task and verify the local execution path.

Before choosing or revisiting a model, refresh the shortlist. Check the latest checkpoint, the runtime’s stable releases and the actual package registry, not just the local cache or a dated catalog. Record the date, sources, revisions and relevant changes since the last trial. If a source is unavailable, say what remains unverified.

Before downloading weights, record the required inputs, output and disqualifying defects. For each serious candidate name the checkpoint, runtime revision and the command or graph that accepts **all inputs together** on this machine. Mark unsupported and unverified combinations separately. Explain why the first trial fits better than the closest alternative. Prefer task-specific controls over a familiar CLI, a cached model or a fast benchmark in another mode. See the [two-frame example](apple-silicon.md#choose-a-two-frame-bridge).
1. Filter [Hugging Face Models](https://huggingface.co/models) by task and required languages. Compare Trending, recent releases and proven candidates. Trace ports and quantized builds to their original checkpoint and revision. Check the model card and authors’ repository for supported inputs, outputs, limitations, usage terms and examples close to the task. Look for reproducible reports in Community and Issues for the same version, mode and hardware. Likes and downloads aid discovery, not quality assessment.
2. Find the authors’ recommended CLI, library or service for each candidate. Compare it with maintained ports on the target OS, architecture, accelerator and available memory. Check weight format, precision and feature parity. For dubbing, verify speaker extraction and reference transcript conditioning. Neither MLX nor the reference implementation wins by default.
3. Prefer the newest stable runtime compatible with the checkpoint, platform and required features. Check release notes and open regressions. Explain any older pin. After installation approval, test in isolation, lock versions and preserve the working environment until a short inference test passes. Review third-party code before running it. If no local option fits, explain the constraint before changing routes.
4. If the choice is unclear, test the same difficult excerpt with identical inputs. To isolate runtime differences, keep model, precision and settings fixed. Otherwise compare complete configurations and say what changed. For speech, listen for timbre, delivery and pauses; use transcripts to check words, names and numbers. Judge quality first, then elapsed time and peak memory. Record platform, model, runtime, versions, results and rationale in the journal.

## Results

Keep inputs, prompt, settings, model, route, pricing date, receipt and output in `edit/`. In the monthly scene entry link the artifact and record attempt count, defects, total actual charges net of refunds, accepted count and whether to repeat. Do not substitute estimates for unknown charges. Check task status before resubmitting.

Cost per usable second or image = net scene spend / accepted seconds or images. If nothing was accepted, report spend and “no usable output.” Add only verified observations with date, mode and sample size to the catalog. Exclude personal material, paths, prompts and identifiers.
