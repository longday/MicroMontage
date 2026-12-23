# Local generation on Apple silicon

Use this guide on M-series Macs, from base models to Ultra. Pick a **task, checkpoint, runtime and precision** together. A family name is not a compatibility claim. The shortlist dates from 2026-12-23; [refresh it before each choice](selection.md#local-inference). Only the explicitly marked audio trials below were run here. Other entries are candidates, not installation instructions or speed guarantees.

## Check the Mac before opening media

Run from a MicroMontage checkout. These commands inspect the host, not the contents of private media.

```sh
uname -m
sw_vers -productVersion
sysctl machdep.cpu.brand_string hw.memsize vm.swapusage
memory_pressure -Q
df -h .
git worktree list --porcelain
```

1. Confirm a native `arm64` process. If it says `x86_64`, distinguish Rosetta from an Intel Mac before choosing wheels or binaries. Record chip, macOS, total unified memory, current pressure, swap and space on the actual cache and output volumes. The CPU and GPU share memory; do not add their budgets.
2. Use the first worktree as the shared root. Check `.runtime/models/`, `~/.mlx-serve/models/` and existing environments before downloading. If MLX Serve is configured at the standard local address, inspect `GET http://127.0.0.1:11234/v1/models` for the exact model and task. A missing server does not rule out a local CLI.
3. Verify **local execution before importing** footage, prompts or voice references. Disable remote providers and automatic fallback. If the route is ambiguous, stop. A localhost UI can still call a cloud API. Follow the [approval and rough-cut rules](../AGENTS.md#editing-from-footage) even when running offline.
4. Check the release's OS floor, GPU features, memory guard and supported shape, including frames, aspect ratio, reference count and audio. Test one small job with non-sensitive input first. Confirm the backend in logs: native Metal, MLX, PyTorch MPS, Core ML or CPU. An available GPU does not prove every operation uses it. M5 GPU Neural Accelerators (NAX) are not the Apple Neural Engine (ANE). Do not force M5-only kernels on earlier chips.

### Choose a starting workload

These are trial sizes, not minimum system requirements. Start with one large model loaded. Leave room for macOS, the editor, encoders, decoder, activations, caches and export files.

| Unified memory | First trial | If it does not fit |
|---|---|---|
| 8–16 GB | Short speech segments, one still, frame sampling. At 16 GB consider a documented streaming or quantized video workflow such as [Vpipe](https://github.com/tgo-app-dev/vpipe). | Unload other models you started. Prefer a smaller checkpoint or staged processing. Do not infer video support at 8 GB from a 16 GB example. |
| 24–36 GB | One short 576p or 720p shot, then check the target aspect and fps. | Reduce the test window, batch size or context. Check the app's fixed cap before trying fewer frames. |
| 48–64 GB | Compare two short 720p/768p takes sequentially. Test 1080p or temporal restoration separately. | Split generation and finishing. Use supported overlapping windows or tiles and inspect seams. |
| 96–128 GB and above | Compare higher precision, multiple references or longer context one change at a time. Test a short native-resolution crop or shot before scaling up. | Measure peak usage, swap growth and wall time. Do not extrapolate from another chip, a multi-Mac run or an unloaded editor. |

Stop if pressure or swap keeps rising, output stalls, or the app switches routes. SSD weight streaming can lower residency, not eliminate I/O. Test cold and warm runs separately. Never disable memory guards, alter system limits or lower the agreed master quality to make a test fit.

## Choose by task

### Generate or edit video

| Need | First comparison | What to verify |
|---|---|---|
| Short shot from text or a still, including sound | [LTX-2.5](https://docs.ltx.io/open-source-model/getting-started/quick-start) via [LTX Desktop](https://github.com/Lightricks/LTX-Desktop) or the [Vpipe LTX plugin](https://github.com/tgo-app-dev/vpipe-ltx-2.5) | Try a draft for timing, then a quality pass with the same action. Check lip sync, motion and sound separately. |
| Bridge two shots or close a loop | [MiniMax H3](https://huggingface.co/MiniMaxAI/MiniMax-H3) first/last-frame mode (FL2VA) via [Vpipe](https://github.com/tgo-app-dev/vpipe/blob/main/docs/MINIMAX-H3.md) or a supported LTX two-frame workflow | Supply the actual boundary frames. Specify one path, gaze and final pose. Check direction and velocity on both joins; play a loop twice with audio. |
| Combine image, motion and sound references | H3 Omni / Ref2VA in a build that accepts the exact mix. Compare [FastH3 Omni](https://huggingface.co/FastVideo/FastVideo-FastH3-Omni-8-Step-V1) for iteration. | Verify per-type and total counts, duration, identity, timing and background. Reference guidance is not pixel locking. Check [H3 terms](https://huggingface.co/MiniMaxAI/MiniMax-H3/blob/main/LICENSE) for the intended use before downloading. |
| Explore many motion ideas quickly | Test FastH3, [π-H3](https://huggingface.co/Lakonik/pi-H3) or [HyperFlow H3 Flash](https://huggingface.co/VideoRebirthAI/hyperflow-h3-flash) against the original. Check [h3-metal](https://github.com/zuiho-kai/h3-metal) for short supported H3 jobs and [Valtz](https://github.com/tgo-app-dev/valtz) for a visual workflow. | Match the variant, step schedule and conditioning to the engine. Distilled weights and quantization are separate changes. Review flicker, small gestures and prompt adherence before choosing a final route. |
| Change part of a take or continue it | [LTX Retake, Extend or IC-LoRA](https://github.com/Lightricks/LTX-Desktop/blob/main/docs/tools-and-options.md). For an isolated object prefer a mask and composite if the rest must stay exact. | Retake replaces an interval; Extend adds frames and consumes source context. Verify the actual returned range, untouched areas and original audio. A tail reference alone does not preserve a shot. |
| Transfer motion or drive motion from speech | [Wan2.2](https://github.com/Wan-Video/Wan2.2) Animate for motion or S2V for speech, only with a compatible local workflow. | Check the exact checkpoint and Mac nodes before downloading. Do not assume joint audio or confuse these with the Wan 3.0 provider route. |

**Local-only trap:** the [LTX Desktop Mac guide](https://github.com/Lightricks/LTX-Desktop/blob/main/docs/hardware-compatibility.md#on-a-mac-apple-silicon) specifies macOS 26+ for local generation and reports automatic API routing on Macs with 16 GB or less. Do not use that route for local-only work. The app launching is not proof of local generation. Valtz lists macOS 26.2+. Recheck both for the installed release.

For a long sequence, plan short shots. Keep each accepted shot, its final frame, original audio and timecodes. Test one transition before rendering the rest. A 24 fps model output is not a reason to change the master timeline.

#### Choose a two-frame bridge

1. Define the missing motion, not just “image to video.” For a moving pan, require two different supplied endpoints, uninterrupted motion in one direction, matching speed at both cuts and stable geometry. Save adjacent frames to judge velocity. Distinguish the missing interval from the whole transition, which may include real footage.
2. Try [MiniMax H3 Base FL2VA](https://huggingface.co/MiniMaxAI/MiniMax-H3) first for this case: the checkpoint explicitly takes both endpoints. Check [h3.c](https://github.com/antirez/h3.c) for `--first-frame` and `--last-frame` in one invocation, or connect both VAE anchors in [Vpipe](https://github.com/tgo-app-dev/vpipe/blob/main/docs/MINIMAX-H3.md). A fast text-only benchmark does not validate this mode.
3. Compare LTX when the selected release and weights support two supplied images at explicit times. Verify the [interpolation command](https://github.com/dgrauet/ltx-2-mlx) against that checkpoint. A generated keyframe, a style reference or a single starting image does not constrain the exit. Do not infer LTX-2.5 support from an older CLI. Prefer LTX if it meets the constraints and wins the shot test, or if H3 exceeds the local budget.
4. Check the frame grid. For example, h3.c rounds up to `5 + 17n` frames at 24 fps. A 73-frame clip spans 72 intervals between anchors, not 73 new timeline frames. Align anchors with the original cuts, avoid duplicate holds and check actual frame counts. Match the input aspect before encoding; the two images may be resized differently.
5. Compare raw motion on identical endpoints, framing, duration and instructions before upscaling. Reject a dissolve, a frozen edge, warped lettering or a speed jump even if the endpoints match. Keep the original mix. Review two loops with sound. Compare Lanczos with temporal restoration on the same accepted take; reject invented texture or flicker. Report native and delivered sizes separately.

For a performance estimate, state the chip, mode, dimensions, frame count, steps, precision and reuse settings. Separate download, cold load, generation and finishing. Label other workloads as references, not predictions. If no comparable measurement exists, time a short two-anchor trial and record peak memory and swap before scaling up.

### Stills and image edits

- **Concepts and composition:** compare FLUX.2 klein, Z-Image or Krea 2 with the same brief and crop. Prefer [MFLUX](https://github.com/mflux-community/mflux) for a supported scripted workflow, Vpipe for native Metal, or Valtz for interactive selection. Confirm the exact model in that release.
- **Product, sign or localized edit:** try Qwen-Image 2.1 or Fibo 2.0 in Valtz where supported. Mask the region; compare outside the mask with the source. Check spelling, hands, object position, lighting and crop at delivery size. For exact typography composite the original artwork instead.
- **Image to video:** approve the keyframe first. Compare silhouettes and relative positions between adjacent frames. Pass the original approved file, not a compressed review copy.

### Speech, separation and dubbing

| Need | Model and runtime | Decision test |
|---|---|---|
| Multilingual transcript and word timing | Qwen3-ASR 1.7B + Qwen3 ForcedAligner through MLX Serve. Compare [GigaAM](https://github.com/salute-developers/GigaAM) for Russian or Whisper large-v3 via whisper.cpp as a baseline. | Use a short noisy excerpt per language. Check names, numbers and speaker attribution. For code-switching, transcribe short windows and add source offsets. Verify language support, especially Thai and Ukrainian, per checkpoint. |
| Clean a voice sample | MossFormer2 SE at 48 kHz via [MLX Audio](https://github.com/Neywa-Labs/mlx-audio); compare [DeepFilterNet](https://github.com/Rikorose/DeepFilterNet) for streaming. | Compare against the raw voice. Reject clipped consonants, metallic tails or changed timbre. Denoising is not source separation. |
| Preserve room tone, remove speech or isolate a sound | Mel-RoFormer via MLX Audio Separator for a vocal stem; [SAM Audio](https://github.com/facebookresearch/sam-audio) for a described target if its local port supports that mode. | Listen to both stems. Check residual words, laughter and transients. Keep the original bed outside replacement intervals. Do not assume a vocals stem separates individual speakers. |
| Clone an authorized voice across languages | [Qwen3-TTS Base](https://github.com/QwenLM/Qwen3-TTS) with audio and transcript through MLX Audio or `qwen-tts`; compare [Ming](https://github.com/inclusionAI/Ming-3.0-tts) with CAM++ if timbre is weak. | Verify the runtime uses the reference transcript and speaker encoder. Compare raw and cleaned references. Reject words copied from the prompt. |
| Fit a line into a fixed slot | [OmniVoice](https://github.com/k2-fsa/OmniVoice) on MPS with `duration`; compare [VoxCPM2](https://github.com/OpenBMB/VoxCPM) with reference audio alone and with prompt audio plus transcript. | Measure actual speech onset and end, not just WAV length. Compare like conditioning. Rewrite an overlong line before stretching it. |
| Expressive multi-speaker scene | [Fish Drama 3](https://huggingface.co/fishaudio/drama-3) with a verified local build, or individually timed lines. | Check memory, language, role swaps and long pauses. Audition an exchange before committing to a cast. |

**Local evidence, 2026-12-23, M5 Max, 128 GB.** MLX Audio 0.6.13 ran Qwen Base and Ming on four lines each. In separate Python 3.12 environments, OmniVoice 0.2.1 and VoxCPM 2.0.3 ran on PyTorch 2.8 MPS. Ming 0.5B at `c88c023e` used PyTorch 2.6, CAM++ and a local fix casting the speaker vector to the projection weight's dtype; `col2im` ran on CPU. Each of these three configurations produced one English and one Japanese line that passed transcription checks. VoxCPM2 used audio alone. This tests execution, not voice similarity, parity or performance on other Macs.

### Planning, frame analysis and OCR

- For shot lists, translation and structured notes, start with a small compatible instruction model already installed. Compare Qwen4 via MLX Serve, [oMLX](https://github.com/jundot/omlx) or [Splash](https://github.com/incoai/splash) where supported. Use llama.cpp with compatible GGUF weights as a baseline. Test actual languages, valid JSON, timecodes and total completion time, not just tokens per second.
- For visual continuity, test a supported video-capable model such as Muse Glimmer or Qwen through [MLX-VLM](https://github.com/Neywa-Labs/mlx-vlm) or the authors' runtime. Sample around cuts and changes in action. Keep timestamps; verify event order against playback. If the port accepts only stills, label the result as frame analysis.
- For signs and documents compare [GLM-OCR](https://github.com/zai-org/GLM-OCR) and [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) on a representative crop. Check local support for the exact revision. Keep OCR and speech timestamps separate; verify small text against the source.

## Finish without changing the story

| Material | Candidate | Check before scaling up |
|---|---|---|
| Long real footage | Compare Lanczos or bicubic with VideoToolbox AI via [metafx-upscale](https://github.com/tsonubin/metafx-upscale) where supported. | Check input limits and OS compatibility. Its `ml` engine may require a separate model download. Spatial MetalFX is not temporal super-resolution. |
| Short generated shot | [RelayVSR](https://huggingface.co/mlx-community/RelayVSR-bf16) in a verified 2× or 4× workflow; compare [FlashVSR](https://github.com/OpenImagingLab/FlashVSR) via a Mac port for difficult details. | Compare identical output dimensions, fps and codec. Inspect faces, water, foliage, text, flicker and window seams. Confirm the port supports the requested factor. |
| Damaged or archival footage | Try 1× restoration first. Compare SwiftVR and SeedVR2 3B/7B in [MLX-Gen](https://github.com/lpalbou/mlx-gen/blob/main/docs/upscaling.md). | Watch for invented detail, lost grain and temporal pulses. An image-only model applied frame by frame is not temporal restoration. |
| Explicit frame-rate conversion | Test RIFE in a supported workflow only when requested. | Split at cuts. Check occlusions, duplicated limbs, duration and audio sync. Never describe interpolated frames as captured frames. |

For a 4K delivery, compare a native render with high-quality 720p/1080p plus a separate upscale on the same difficult shot. Report native generation size, processing stages and delivery size separately. A resize is not learned detail. Preserve the original as the master source.

## Run and accept a trial

1. **Prepare once.** After approval, pin the runtime, checkpoint, tokenizer, adapters and dependencies. Verify provenance, hashes and usage terms. Keep environments separate from weights. Prefer a documented CLI or loopback API for repeatable jobs; use the GUI for visual review. Never install the entire shortlist.
2. **Run locally.** For Hugging Face clients use the shared `HF_HOME` and absolute snapshot paths from the [project rules](../AGENTS.md). Set `HF_HUB_OFFLINE=1` for inference after downloads. This only governs Hub access, not application telemetry or other network clients. Verify the selected local route independently.
3. **Compare one change.** For speech use the same authorized exchange, text, reference trims and loudness. For video use the same short shot, prompt, boundary frames, duration and output geometry. Hold seeds where supported; identical numbers across different engines do not guarantee the same noise. For restoration use identical source frames. Record cold start separately from warm generation.
4. **Verify the file.** Compare source and result with the following commands in a shell where `file` is the path to each local clip. Check timestamps around cuts and at the end; averages alone cannot establish constant frame rate.

```sh
ffprobe -v error -show_entries stream=codec_type,codec_name,width,height,pix_fmt,color_space,color_transfer,color_primaries,avg_frame_rate,r_frame_rate,nb_frames,sample_rate,channels,duration:format=duration -of json "$file"
ffmpeg -nostdin -v error -xerror -i "$file" -map '0:v?' -map '0:a?' -f null -
```

5. **Review at speed and frame by frame.** Check lips, hands, signs, camera motion, audio continuity and sync. Preserve source timecodes, VFR, HDR, creation time and private camera metadata locally or record any loss in a local sidecar. Do not expose geotags in review files or reports.
6. **Record and decide.** In `edit/` save input hashes, versions, precision, backend, hardware, settings, seed, dimensions, fps, frames, wall time, peak memory, swap, defects and acceptance. Use `null` for unknowns. Report processing seconds per output second as wall time divided by actual duration. Label local runs, upstream measurements, community reports and estimates separately. If a trial fails, keep the last accepted version and explain the trade-off before changing the route.
