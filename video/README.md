# The film

38 seconds, 1920×1080 at 60 frames a second, with sound. It's a Blood program: [Bloodshot](https://github.com/anomalyco/bloodshot) traces the light, simulates the splash, sets the type and computes every sound. There are no recordings, stock files or pictures in it, only the fonts of the site.

![Eight frames of the film](frames.jpg)

## Render it

On Ubuntu 24.04 (x86-64). It needs no GPU and no screen, about 5 GB of disk and some hours: 2,307 frames, about 3 to 8 seconds each on four cores.

```bash
video/setup.sh ~/film      # Bloodshot at a fixed commit, Blood 0.0.23, FFmpeg 8.1.3 and wgpu-native 29.0.1.1, with their checksums
video/render.sh ~/film     # ~/film/blood-runes.mp4
video/render.sh ~/film 3   # only scene 3 again, then once more without a number to join them
```

Everything goes into that folder, so the Blood 0.0.26 in `~/.blood` stays as it is. The first run also simulates the splash, about 10 minutes, and keeps it on disk.

To look at frames without a render, from `~/film/bloodshot` after `. ~/film/env.sh`:

```bash
target/runes --stills target/look --at f255,f700,f1300 --size 960x540 --scale 1   # add BLOODSHOT_SPP=4 in front for a quick one
target/runes --lint        # what the verifier finds, see below
```

The verifier fails the film, and `render.sh` goes past it (`--no-verify`). Nearly all of its findings are type that lands on a beat: it's there at once, too large, and its size changes with each frame while it settles ("pop-in", "text_size_step"). The jumps at the first clock are labels that get another number, nothing moves there. Contrast, overlaps, overflow and sound have no findings; keep it so.

With `RUNES_DRAFT=1` it takes the frames of the splash that are there, and doesn't simulate the others.

## Where things are

| File | What |
|---|---|
| `main.blood` | the scenes in order, the cuts |
| `look.blood` | the beats, matter, grade |
| `stone.blood` | the stone: the planes of `site/src/lib/rune.js` as a solid, with the drop cut into it |
| `dots.blood` | the dots of the site, as a kernel that reads the traced light, and the red dots of a cut |
| `type.blood` | OpenMono |
| `wait.blood`, `splash.blood`, `rune.blood`, `race.blood`, `field.blood`, `keys.blood`, `sort.blood` | the scenes, `rune.blood` also has the end |
| `sound.blood` | the score and the noises |

The film is on a grid of 128 beats a minute, and each scene begins on a beat of `look.blood`. `render.sh` has the same cuts as frames.

## What it may say

The numbers are measured, and they are in the README of the repository with how they were measured. A clock that doesn't run in real time says "time-lapse"; the others say "real time" and do. The sorting pillars show the proportion of 4.2 to 1, not a measurement.
