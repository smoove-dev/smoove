---
"@smoove/renderer": patch
---

MP4 export works in slim Linux containers with no GPU, on arm64 and x64. It used to stop with `Encoder 'h264_rkmpp' cannot be used for quantizer-based encoding` on arm64, and crash the process on x64.

The renderer no longer looks for a GPU unless you ask it to, and H.264 is encoded with libx264. This applies on every machine, so a Mac that used to encode with its GPU now uses the CPU. To go back, turn hardware on in the first setup call:

```ts
import { setupServerRendering } from "@smoove/renderer";

setupServerRendering({ hardwareAcceleration: true });
```

With a quality preset, current Mediabunny versions only encode on NVIDIA GPUs. For any other GPU, also pass a number as `quality.videoBitrate`.

Make the setup call in place of `import "@smoove/renderer/register"`, which sets up with the defaults.
