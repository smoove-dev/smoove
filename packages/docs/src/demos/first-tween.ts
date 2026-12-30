import { Circle, Composition, Easing, interpolate, Rect, Sequence } from "@smoove/core";

// The smallest thing that runs: one composition, one sequence, one shape whose
// position and opacity are a function of the current frame.
const width = 1280;
const height = 720;
const fps = 60;
const duration = fps * 3;

const comp = new Composition({
  id: "first-tween",
  fps,
  durationInFrames: duration,
  width,
  height,
  loop: true,
});

const scene = new Sequence();
scene.add(new Rect({ x: 0, y: 0, width, height, fill: "#0d1117" }));

const ball = new Circle({ x: 0, y: height / 2, radius: 64, fill: "#4ea1ff" });
scene.add(ball);

scene.register((frame) => {
  // "Where is the ball at frame N?" The whole mental model in one line.
  ball.x(
    interpolate(frame, [0, duration - 1], [160, width - 160], {
      easing: Easing.inOut(Easing.cubic),
    }),
  );
  ball.opacity(interpolate(frame, [0, 30, duration - 30, duration - 1], [0, 1, 1, 0]));
});

comp.add(scene);

// In an app you'd hand it to the player on your page:
//   document.querySelector("smoove-player").composition = comp;
export default comp;
