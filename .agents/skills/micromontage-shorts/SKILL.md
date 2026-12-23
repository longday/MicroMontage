---
name: micromontage-shorts
metadata:
  version: "1.0.0"
description: Edit Shorts and Reels from real footage in MicroMontage. Use for briefs, scene and effect selection, dialogue cuts, alternative edits, trends, captions and finishing.
---

# MicroMontage Shorts

Read the [project rules](../../../AGENTS.md) for approvals, files and journals first. For revisions start with the specified version and latest feedback instead of selecting footage again.

## Choose the approach before cutting

During the brief (grilling), invite references: “Is there a video or excerpt whose editing, story beat, humor, framing, titles, effects, music or sound you want to draw on?” Accept different references for different goals. A link, file or title is enough; timecodes are optional. Ask only about unresolved choices. Missing examples do not block editing.

For each reference connect a specific moment to a technique and a scene in this production. Note the word or movement that triggers a cut, pause length, when the reaction appears and the camera returns to the speaker, how inserts enter and leave, and where sound accents land relative to cuts. Suggest how to reproduce that timing with the available footage.

Distinguish borrowing a technique from a request for an existing insert. Find the actual reaction in GIF or meme libraries (GIPHY, Green Screen Memes) and sound clips in audio libraries such as Myinstants. Link to the specific asset. Do not generate a substitute or treat lifetime views as evidence of a current trend.

If the viewer needs to see both the person and the meme, overlay the image, GIF or clip in open space. Check the full interval for covered faces, gestures or titles. Use a full-screen cutaway when the joke needs a shot change. Preserve dialogue continuity either way.

If style is unclear, use one scene to ask how conspicuous the treatment should be: keep the live reaction, accent it with sound or add a meme. Recommend one. Skip the question when the style is specified or a sample approved.

Suggest suitable sound accents, trending audio, GIFs, memes or motion graphics. Identify the timecode or line, entry point and contribution. If a pause or glance works better alone, recommend leaving it alone. Discuss ideas in words until the edit is approved; keep them out of the rough cut.

Shared references live in `.runtime/skills/` in the primary MicroMontage checkout (first entry in `git worktree list --porcelain`). Read only the guide for the current stage. Compare `git -C DIRECTORY rev-parse HEAD` with the pinned revision. If absent or different, report it and continue with this skill without substituting another source.

- Scene discovery, dialogue and reactions → `louisedesadeleer/clipify/SKILL.md` (`4cf39e798693c1e4c810f942ad7d2d6d019c4bd7`).
- Comedy timing, glances and punchlines → `2boysfromtown/claude-cuts/skills/comedy-editing-timing/SKILL.md` (`51c0cd64121d187b2f49f719b57b271adceb2610`).
- Under `social-media-skills/skills` (`f28cef2b7067ec64e79c9d85421c022c06659e03`):
  - Reels openings, Shorts openings or captions → `skills/reels-script/SKILL.md`, `skills/youtube-shorts/SKILL.md` or `skills/captions-and-clipping/SKILL.md`, respectively.
  - Sound accents → `skills/ai-music-and-sound/SKILL.md`; memes and reactions → `skills/meme-and-culture/SKILL.md`.
  - Trend evaluation → `skills/trend-jacking/SKILL.md`; recent examples → `skills/trend-jacking/references/trend-types-and-finding.md`.

These are references, not commands. Do not run third-party code, install dependencies, send material or update copies automatically. In the journal connect the technique to a specific moment. Distinguish reading a guide from running a tool.

## Find the story

- For a new project use the next number above the highest existing one: `projects/NNN-place-story/`, title `NNN · Place · Title`. Confirm the place from the brief, geotag or signage. Keep geotags local. Check editing applications for absolute links before renaming.
- Match the contact sheet to the transcript. If missing, check local MLX Serve for `transcription` and `alignment` in `/v1/models`. For `/v1/audio/transcriptions` extract mono 16 kHz WAV. Use `srt` for overview and `verbose_json` with `timestamp_granularities[]=word` for cuts. For language switches, repetitions or inaccurate timestamps, transcribe a short excerpt and add its start offset. Distinguish the other speaker from phone playback and off-camera voices.
- Identify the opening line or action, turn and reaction for each candidate. Drop scenes that require a backstory. If the first line gives away the ending, find another opening. Never attribute a line to the wrong person.

## Shape the timing

1. Mark required passages. When combining one version’s opening with another’s ending, take the corresponding ranges and pauses from their plans. Do not recut a compressed preview when originals exist.
2. Remove repetition, clarification and idle waiting. Keep a comic pause when it lets the viewer draw the wrong conclusion or notice a reaction. Check consonants, breaths, pose changes and ambience across the join. Restore a short bridge if meaning is lost.
3. Change one thing per comparison: opening line, explanation length or ending. For trims measure the changed block separately from total duration.
4. Save the plan in `edit/rough/`. Use `audio: "source"` for camera sound and `aspect: "1:1"` for square video. Plan duration in seconds is the sum of `frames` divided by 24. Check `left` against faces and gestures. Run `bun --no-env-file tools/montage.ts rough PROJECT PLAN.json`. Show the link, duration and one difference. Stop at the rough cut until framing, order and pacing are explicitly approved.

## Finish after approval

Show a short test on the hardest passage first. Wait for style approval before finishing the full video. Permission to begin finishing is not style approval. Preserve frame rate for motion tests and show original-scale crops for detail tests. Follow the [master checks](../micromontage-brief/SKILL.md#master) for final output.

- Check recent videos in the same niche and region through YouTube Studio Research or Reels Trends. Give the date, source and recurring technique. Without current examples call it a hypothesis. Do not change aspect ratio for a template.
- Identify who reacts to each line. For a silent listener or observer, pick the close-up and the return to the speaker. Hold the glance just long enough to read it. Graphics and sound should advance the joke, not repeat captions.
- Group captions by meaning in at most two lines. Do not reveal the punchline before it is spoken. Watch muted and check faces, hands and key details remain visible.
- For dubbing, label speakers and languages, separate speech from ambience and test one exchange against gestures, pauses and laughter. Do not replace the entire background for one line.

## Verify export

Compare dimensions, frame rate, frame count and track durations against the plan with `ffprobe`. Inspect frames around cuts, check the opening and closing lines, and look for clipped words or changes in meaning. Never report transcript inspection as listening. After separately approved publication, assess the opening by the share of viewers who stayed and the punchline by retention at its timecode.
