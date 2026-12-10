# MusicVisualizer

A music visualizer for live guitar, built to be projected onto an amp. Desktop app (Electron + TypeScript + WebGL2), Windows-first.

Two looks so far, picked with **Look** at the top of the controls:

- **Ink pond** (default): colored ink on still water. Playing momentum and body movement (from [MusicSuite](https://github.com/mbieniek101/MusicSuite)) build it into a raging, wind-streaked gale over a couple of seconds; stop, and it settles back to a calm pond. Your hands drag the ink where they are. (It will later break up like a failing VHS tape, too.)
- **Forest**: a night forest conducted by MusicSuite's body tracking. A light follows each hand, fireflies and wind follow your movement, and the forest wakes when you walk in.

### Calm → gale (ink pond)

Everything stormy follows one value, the **storm** (0 = glassy calm, 1 = full gale), so speed, turbulence, fine ripples, wind streaks and wave crests rise and fall together. It's fed by playing momentum, MusicSuite's movement energy and how fast your hands move; when MusicSuite's engine sends its own `/engine/storm`, that is used for body movement so the pond and the sound share one storm. The **Weather** folder has:

- **Storm**: a manual floor, to see a gale without moving.
- **Gale strength**: how wild a full storm gets.
- **Builds over / Calms over**: seconds to get 90% of the way to a gale, and back to calm (defaults 2.5 s and 5 s).

The logic is in `src/renderer/src/mapping/weather.ts` (the storm) and `lakeMapping.ts` (what the storm does).

## Running it

```bash
npm install
npm run dev
```

Two windows open:

- **Controls**: output display and fullscreen, audio input, live audio meters, and sliders for every visual parameter.
- **Output**: the visuals. With a projector or second monitor connected, it opens fullscreen there automatically. In the output window, <kbd>F</kbd> or double-click toggles fullscreen and <kbd>Esc</kbd> exits it.

Closing either window quits the app. Slider values and audio settings are saved and restored next launch (on Windows, in `%APPDATA%\musicvisualizer\settings.json`; delete it to reset).

## Hooking up audio

In **Audio input**, pick a **Source**:

- **A recording device**: your amp's USB output, an audio interface, a line in. The browser's voice-call processing (echo cancellation, noise suppression, auto gain) is turned off so your dynamics come through untouched.
- **System audio (Windows)**: whatever the computer is playing, e.g. a backing track. You can listen on headphones at the same time. If you switch playback devices (connect Bluetooth headphones, plug in HDMI), the capture follows the new device automatically; the status line shows which device it's listening through. **Reconnect input** restarts the source if it ever gets stuck.
- **Audio file**: click **Load audio file…** to loop a recording through the speakers. Handy for tuning at a desk without your rig.

Then watch **Audio meters** while you play:

1. **Input (dBFS)** should sit well below 0 when you play hard, and **Clipping** should stay false. If it clips, turn down the amp's output or **Input gain**.
2. Raise **Noise gate** until the meters stay flat when you're not playing (hum and hiss shouldn't move the visuals).
3. Set **Attack sensitivity** so **Attacks** spikes once per pick stroke: lower it if it fires on its own, raise it if it misses notes.

Loudness and the band meters auto-level, so your loudest recent playing reads as ~1 whatever your levels. The **Reactivity** sliders set how strongly each audio feature moves the visuals; 0 turns a connection off.

The visuals respond in three layers:

- **The sound right now**: loudness spreads color, lows stir the liquid, tone shifts the palette, and each pick attack flares the colors.
- **Surge**: each attack shoves the lake forward and it coasts to a stop. Attacks that land before it stops stack up, so a fast run builds into a big rush while a single note is a nudge.
- **Momentum**: playing hard and busy builds up over a couple of seconds and makes everything faster, more turbulent, more colorful and snappier, then winds down a few seconds after you stop. A quiet intro stays calm; a heavy section takes the lake with it.

- **Bends**: bending a string winds a whirlpool into the middle of the pond, one way for bending up and the other for bending down, and slides the colors along the palette. It follows your finger as you bend, vibrato makes it wobble, and it unwinds when you release. Chords don't trigger it, only single notes. **Swirl** (in Shape) sets a resting whirlpool that bends add to.

Watch **Surge**, **Momentum** and **Bend** in Audio meters to see them working. **Momentum → intensity** and **Attack → surge** set how much they do.

**Smoothness** (top of Reactivity) sets how quickly the visuals travel to where the audio sends them; momentum shortens it while you're playing hard. Lower it for punchier response; 0 turns the easing off entirely. The per-parameter timings are in `lakeGlide` in `src/renderer/src/mapping/lakeMapping.ts`, and the momentum tuning is at the top of `src/renderer/src/audio/momentum.ts`.

## Hooking up MusicSuite

The visualizer listens for [MusicSuite](https://github.com/mbieniek101/MusicSuite) on UDP **127.0.0.1:9001** as soon as it starts; there's nothing to configure. Start MusicSuite's pose sensor (`sense/pose.py`) or its simulator (`sense/simulate.py`) and its body-tracking and beat messages arrive in the output window. The message list is in MusicSuite's `docs/PROTOCOL.md`.

Both looks use them: the ink pond for its storm and hand stirring (above), the forest for everything below. What each gesture does (it mirrors what MusicSuite's engine does with the same gesture, so picture and sound agree):

| You do                                                     | Forest does                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Move your hands                                            | A light follows each hand (right = warm lantern, left = cool green) and lights up nearby bark and mist |
| Raise / lower right hand (opens the drone's filter)        | Moonlight opens up and the mist thins                                                                  |
| Raise / lower left hand (moves the canopy calls' register) | Fireflies drift up / down                                                                              |
| Move more                                                  | Wind in the trees, more fireflies, faster drift                                                        |
| Walk left ↔ right                                          | Tree rows slide past at different speeds (parallax)                                                    |
| Enter / leave the room                                     | The forest wakes up / dozes off                                                                        |
| Engine beat / bar                                          | Fireflies and lights pulse                                                                             |
| Engine canopy cue lands                                    | Glowing leaves come out in the canopy                                                                  |
| Engine key change lands                                    | Colors shift                                                                                           |
| `/sys/slate`                                               | One white flash (~100 ms) for lining up video                                                          |

**Mirror camera** (on by default, under MusicSuite in the controls) makes it behave like a mirror, assuming you face the projection with the camera near it. Each connection has an amount slider under Forest → Reactivity; 0 turns it off. The mapping lives in `src/renderer/src/mapping/forestMapping.ts`.

To check messages are arriving, open **Stats** in the controls:

- **Camera → pixels**: how long a movement takes from the camera grabbing the frame to the visualizer drawing a frame with it (average, 95th percentile, worst, over the last second). It stops when the frame is handed to the GPU, so the display's next refresh (~17 ms at 60 Hz) and the projector's own lag come on top.
- **Camera → app**: the part of that spent before the visualizer received the message (pose detection plus the network hop). The difference is IPC to the output window and waiting for the next frame.
- **Sense msgs/s**: should be about the camera's frame rate. "no data on port 9001" means nothing is arriving: MusicSuite isn't running, or another program already has the port.

## How the code is organized

```
src/
├─ main/          Electron main process: lifecycle, windows, IPC relay, audio permissions, settings file,
│                 MusicSuite OSC bridge (musicSuite.ts, osc.ts)
├─ preload/       The only bridge between pages and Electron (window.api)
├─ shared/        IPC channel names and types, audio settings, MusicSuite messages; used by all three processes
└─ renderer/      The two pages
   ├─ control.html, output.html
   └─ src/
      ├─ control/     the settings panel, one file per folder (Tweakpane)
      ├─ output/      WebGL canvas, render loop, audio wiring
      ├─ audio/       input sources + feature extraction (loudness, bands, tone, attacks)
      ├─ mapping/     audio features + MusicSuite body tracking → visual parameters
      ├─ modes/       a scene + its sliders + its mapping, bundled
      ├─ musicsuite/  MusicSuite state (latest hands, energy, presence, beat, cues) + camera → pixels latency
      ├─ params/      slider definitions
      └─ render/      WebGL helpers, scenes (forest, lake), fx (milestone 2), output (milestone 6)
```

Each frame in the output window:

```
audio input ──▶ FeatureExtractor ──▶ features ─┐
MusicSuite (via main) ──▶ SenseState.snapshot() ┼─▶ mode.map() ──▶ glide ──▶ scene.render()
slider values (from the control window) ───────┘
```

Nothing crosses IPC per frame: slider changes arrive occasionally, audio is analyzed in the output window itself, and MusicSuite messages only update the latest values, which the loop reads once per frame. Each folder under `src/renderer/src` has a README with more detail.

## Roadmap

1. ✅ Two windows, slider-driven lake shader
2. Feedback trails + first VHS passes
3. ✅ Audio input (device dropdown, system audio, files) + feature extraction
4. ✅ Mapping layer: first playable version
5. Remaining VHS passes, onset-spawned blobs, presets
6. Projection: corner-pin, amp mask
7. Fluid-sim scene and more modes

## Other commands

```bash
npm test            # unit tests (audio analysis and mapping)
npm run test:watch  # re-run tests as you edit
npm run typecheck   # TypeScript check for main/preload and renderer
npm run lint        # ESLint + Prettier
npm run build:win   # Windows installer (also build:mac, build:linux)
```
