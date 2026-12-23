# MicroMontage

Write all repository content, including skills, in English. Keep dialogue and project material in the languages the work requires.

Start every project with the [short brief](.agents/skills/micromontage-brief/SKILL.md). Revisit only affected decisions when the audience, platform or format changes. For Shorts, Reels and other short edits from footage, use [micromontage-shorts](.agents/skills/micromontage-shorts/SKILL.md) for scene selection, pacing, alternatives and finishing.

## Rules for all MicroMontage projects

“Global” here means all projects in MicroMontage. Record shared rules here, not in personal agent settings.

- Before using the cloud or declaring a task unsupported, check local tools, hardware acceleration and models, including MLX Serve. Prefer local processing when quality and speed suffice. Consider privacy and cost. Extend existing tools for recurring gaps. Installation, data transfer and spending still require approval.
- Before each model choice for video, images, audio or text, [check current models and runtimes](models/selection.md#local-inference) against the target hardware. Search Hugging Face by task and language, including Trending. Verify recent releases, user reports and known issues upstream. Compare the authors’ implementation with compatible ports. Choose by quality on project material, not popularity, release date or availability in MLX.
- On an M-series Mac, follow [local generation on Apple silicon](models/apple-silicon.md) before installing a runtime, loading media or choosing an acceleration path.
- Before downloading, check `.runtime/models/` in the primary MicroMontage checkout (first entry in `git worktree list --porcelain`) and, on macOS, `~/.mlx-serve/models/`. Store new weights in the shared project directory: `hf/` for `HF_HOME`, `separator/` for RoFormer’s `--model_file_dir`, `mossformer2_se/` for MossFormer2 SE. For offline inference use `hf/hub/models--…/snapshots/<revision>`.
- Preserve the highest quality available from the originals. Agree on any reduction in master quality in advance. Reduce preview resolution, frame rate or bitrate only if it does not affect the assessment. Lighten a copy of the output, not the generator inputs. Do not change generation settings or input dimensions to save money without separate approval. Check the [master](.agents/skills/micromontage-brief/SKILL.md#master) before and after rendering.
- For local creative revisions, render and show only the changed passages. Include a short lead-in and tail so reviewers can judge both transitions in picture and sound. Render the full cut for overall pacing, final review or delivery, or when requested.
- Match memes, sounds, visuals and edits to the scene and the audience’s current cultural context. Verify trends against fresh examples in the same niche and region. Recognition and lifetime views do not prove a trend is current. Use retro references when the story calls for them or they have returned to use. If nothing fits, leave the scene alone.

## File layout

- Keep shared media commands in `tools/` and external clients in `tools/providers/`. Allowlist individual tool files in `.gitignore`.
- Keep each local production in `projects/<project>/`. Put the brief and relative paths in `project.json`, verified source copies in `footage/` and the journal in `todo/`.
- Group work by stage in `edit/`. For concepts, use `concepts/inputs/` for references, `concepts/prompts/` for prompts and `concepts/outputs/` for results and `.task` receipts. Use the same scene stem, such as `01-courtyard`. Create directories on first use.
- Reserve `previews/` for review copies and `renders/` for final versions. Keep working files out of both.

## Generation

- Before selecting a model, estimating cost or retrying, follow [scene selection](models/selection.md). Obtain separate approvals for sending material and spending money. Never switch providers or routes automatically.
- Use `tools/providers/` from the first trial. If an operation is missing, first add a dry run, receipt storage and resume support to the client. Do not call paid APIs from one-off code. For Brioi see `bun --no-env-file tools/providers/brioi.ts --help`.
- After each attempt save parameters in `edit/` and update the monthly scene entry using the [evaluation rules](models/selection.md#results). Only publish verified, anonymized findings in the catalog.

## Brioi access

- For file-based configuration, copy `.env.example` to `.env` alongside it and set `BRIOI_API_KEY` locally. This is plaintext. Track only the empty template.
- The client checks the script checkout’s root `.env`, then the process variable `BRIOI_API_KEY`, then the OS credential store. Run `bun --no-env-file tools/providers/brioi.ts models` to prevent Bun from injecting variables from the current directory. The client reads its own root `.env` regardless of working directory.
- Alternatively, pass the key on stdin to `key`. After validation the client stores it in Keychain (macOS), Credential Manager (Windows) or Secret Service via libsecret (Linux). Never put a secret in command arguments.

## Editing from footage

- Before any generation, show a rough cut (`bun tools/montage.ts rough`) using only footage, approved music and gray cards describing missing action for its full duration. No generated concepts, UI, simulated walking or effects. Record timecodes and durations in the edit plan.
- Wait for explicit approval of framing, scene order and pacing. Until then, change only the rough cut. Edit approval does not authorize transfer or spending.
- Generate only missing material. Distinguish insert duration, total runtime and billable seconds, including minimum request duration and input video. Choose for motion quality and task fit, not price alone. Preserve target resolution unless there is a reason to reduce it.
- Use the adjacent shots’ boundary frames for each insert. Check lighting, color, weather, perspective, scale, object positions, camera direction and speed, and audio continuity at both ends. Do not change time of day only in the insert. Fix visible seams before rendering.
- Watch loops twice with sound. Place the seam inside continuous movement, away from recognizable starting poses.

## Make the next edit faster

- Before each stage check available commands (`bun tools/montage.ts --help`, `bun tools/providers/brioi.ts --help`), presets and previous results. Reuse or extend the closest tool rather than duplicating it.
- Test the idea on a contact sheet, keyframes or a short preview. Get style approval before animation and preview approval before the final render. Number previews and renders separately. Never overwrite versions.
- Save timecodes, prompts, settings and task IDs in `edit/`. Reuse identical runs. Recompute only changed scenes and dependent stages. After an interruption check task status before paying again.
- When a manual step recurs or becomes a bottleneck, save the smallest repeatable command, preset or check. Give shared tools `--help`, exclude project data and verify on a small sample. Keep one-off creative decisions in the project.
- After release record delays, reuse and the first improvement to make. Where measured, compare time, attempts and cost for equivalent work. Never save time by skipping checks or approvals.

## Monthly project journal

Before working in `projects/<project>/`, read `project.json` and the current `todo/YYYY-MM.md`. If missing, create the journal on the first change. Carry forward relevant decisions, blockers and open tasks from the latest month. Link to it without editing it. For new projects start with the brief.

After each decision, check or status change, update the journal before replying. Use four sections:

- **Starting point** — initial state and goal for the month.
- **Done** — `- [x] YYYY-MM-DD` with result, verification and a relative link to any artifact. Distinguish previews from approved finals.
- **Blockers** — what prevents progress and what would unblock it. Track transfer and payment approvals separately.
- **Next** — `- [ ]` in execution order, first actionable item first. Move completed items to Done. Date cancellations and explain why.

Before finishing, verify links and the next step. Keep journals and materials local under `projects/`. Never record keys, tokens or private URLs. A task entry does not authorize transfer, payment or publication.
