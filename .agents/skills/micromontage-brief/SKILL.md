---
name: micromontage-brief
metadata:
  version: "1.1.0"
description: Run a short MicroMontage brief before the first edit in any format. Also use when choosing language tracks, changing audience, platform, format or quality requirements, or preparing a master.
---

# Short production brief

Gather known decisions from the request, `project.json` and the journal. Inspect sources with `ffprobe`: dimensions, orientation, exact frame rate and variability, bit depth, color tags, sample rate and channels. Before import distinguish requested settings from measurements. Check again after import.

## Ask only about decisions

Usually one to three short questions suffice. Use the interactive form, one question at a time. Recommend an option and explain what the viewer would notice. Skip settled questions. Choose technical parameters yourself unless they involve a trade-off.

1. **Where will this run, and for whom?** Clarify platform and audience. Check current platform limits yourself.
2. **Which languages should viewers hear?** For dialogue, offer to keep the original and add a separate mix per audience language over the same picture. For [YouTube Shorts](https://support.google.com/youtube/answer/13338784?hl=en), check channel access to multilingual audio or mark it unknown. Do not promise selection by country. Skip localization if there is no speech or the original suffices.
3. **What must stay in frame?** Recommend an aspect ratio and duration. If cropping would cut off a person or gesture, compare crops on the same frame. Clarify live sound only if undecided.
4. **Where is a compromise needed?** For incompatible frame rates, HDR and SDR, file size limits or conflicting platform requirements, propose one master and separate delivery versions. Name the specific loss. Skip this question when there is no conflict.

Summarize in one line: purpose · framing and duration · dimensions and exact fps · color · sound and languages · delivery versions. Confirm only new decisions. Save agreed settings in `project.json` and decisions in the journal per [project rules](../../../AGENTS.md). Resume from them next time. The brief does not authorize the edit, transfer, payment or publication.

## Language versions

For each mix record the audience language, who speaks which language and which original audio stays. When misunderstanding a language is the joke, adapt language references in the dialogue too. Check meaning by back-translation. Offer separate subtitle tracks rather than burning one audience’s translation into the shared picture.

After edit approval, compare isolated voices and the full mix on the same exchange. Prepare each selected language as a complete mix with ambience and any approved music. Match the video start and duration. Check speech, pauses and reactions for sync. If the platform cannot accept extra tracks, agree on separate exports.

## Master

- Work from originals. Preserve usable resolution after cropping, source timing, bit depth, color range and audio quality. Upscaling and interpolated frames do not restore detail. For mixed sources check motion and color at a join first.
- Check tool capabilities against the brief. If a preset limits quality, offer another local workflow. When changing fps, convert cumulative boundaries to seconds, then round each boundary once to a master frame. For example, 48 frames at 24 fps means two seconds, not 48 master frames.
- Check settings against the brief before rendering. Afterward use `ffprobe` to verify video, audio, track durations and frame count. Watch the cuts and check sync at the start and end. Report discrepancies before delivering the final file.
