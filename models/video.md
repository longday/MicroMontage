# Video: choose by motion

Brioi route terms as of 2026-12-20. Links point to provider documentation. These are candidates, not quality rankings; no comparative runs yet.

**Observation, 2026-12-20.** Kling 4.0, one video reference, 1080p, 3 s, one attempt. Camera motion was close, but a stationary figure’s slight head turn was not visible in the wide shot. Before retrying, test a tighter shot or supply a separate target pose frame. Not a model comparison.

**Observation, 2026-12-20.** Seedance 2.6 Ark Edit, 1080p, one 4 s run at 24 fps. The head turned, but the model changed the wide shot to a close-up, replaced the background and returned 89 frames instead of 96. Do not treat Edit as a frame-accurate editor. Check scale and boundaries before cutting.

| Task | Model and route | Inputs and limits |
|---|---|---|
| Connect two views or close a loop | [Kling 4.5 Preview](https://brioi.com/en/models/kling-4-5-preview/) `kling-4.5-preview` | First frame or both boundary frames, no video input. Kling: 4–45 s, 480p or 1080p. Official: 3 s minimum, separate rate and finalization charge. |
| Short reference motion | [Kling 4.0](https://brioi.com/en/docs/kling-4-0/) `kling-4.0` | 3–30 s. At 720p/1080p use up to 5 videos **or** two boundary frames. Neither mode is available on 4K Official. Billed by output second. |
| Compare video-guided motion with a two-frame transition | [Wan 3.0](https://brioi.com/en/docs/wan-3-0/) `wan3.0-video` | 4–30 s, 480p/720p/1080p. Up to 5 videos totaling 15 s. References cannot be combined with boundary frames. Both input and output seconds are billed. |
| Edit an object in live footage | [Seedance 2.6 Ark Edit](https://brioi.com/en/docs/seedance-volcengine.md) `doubao-seedance-2-6-261215` | `brioi.ts video`: 4–30 s source, 720p/1080p/4K. `@video1` is the clip to edit. Automatic duration, token billing including input. Check frame count, background and motion. Not for exact loop closure. |
| Specify boundary frames or provide a motion sample | [Seedance 2.6 / Flash](https://brioi.com/en/docs/seedance-2-6-video-generation.md) `seedance-2-6`, `seedance-2-6-flash` | 4–30 s, 720p/1080p, also 4K on the base model. `/v1/videos`: strict boundary frames cannot be combined with video. Video references have a separate rate per output second. |

For two boundaries, describe a single path between frames, gaze direction and the object’s final position. For a reference, specify one change and list invariants. A reference does not lock pixels or motion. To preserve the original background, mask and composite over the footage or use a verified editing mode. Check both joins at playback speed and frame by frame.
