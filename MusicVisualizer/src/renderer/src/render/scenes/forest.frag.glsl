#version 300 es
// Forest scene: a night forest you conduct with your body.
//
// Built back to front in one pass, like layers of cut paper:
//   sky + moonlight → far mist → three rows of tree trunks (far to near)
//   → leaf canopy along the top → fireflies → ground mist → the hand lights.
//
// Mostly black on purpose: on a projector, black is "no light on the wall",
// so only the things that react to you actually glow.
//
// Cost: each fbm is only computed in the band of the screen where it can show
// (mist low down, leaves up top). Those branches split the screen into big
// regions, so the GPU doesn't pay for both sides. Measured in SwiftShader at
// 960×540 it costs about the same as the lake.

precision highp float;

uniform vec2 uResolution;
uniform float uTime;       // scene time, already scaled by drift speed on the JS side
uniform float uTrees;      // tree density
uniform float uMoon;       // 0..1 how open the sky is (right hand height)
uniform float uMist;       // 0..1 mist density
uniform float uWind;       // tree sway + leaf motion (movement energy)
uniform float uFireflies;  // 0..~2 how many fireflies are out
uniform float uFireflyY;   // 0..1 height the fireflies gather around (left hand)
uniform float uWake;       // 0..1 someone is in the room
uniform float uCanopy;     // 0..1 the canopy layer is sounding: leaves glow
uniform float uPulse;      // beat / bar pulse, 0..~1.3, decays on its own
uniform float uPan;        // -0.5..0.5 where you stand left↔right (parallax)
uniform float uHue;        // palette rotation
uniform float uBrightness;
uniform float uWispSize;   // radius of a hand light's core, in screen heights
// Hand lights: xy = screen position (0..1, y up), z = strength 0..1.
uniform vec3 uRight;
uniform vec3 uLeft;

out vec4 outColor;

// ---- noise (same helpers as the lake) -----------------------------------

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROTATE = mat2(0.8, 0.6, -0.6, 0.8);

// Fixed 4 octaves: enough for soft leaves and mist, cheap enough for a laptop GPU.
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * noise(p);
    p = ROTATE * p * 2.03;
    amplitude *= 0.5;
  }
  return value / 0.9375; // sum of the amplitudes, so the result stays in ~0..1
}

// ---- color ----------------------------------------------------------------

// Rotate a color's hue by `turns` around the gray axis (Rodrigues' rotation).
// Cheap, and it leaves black black, which matters for projection.
vec3 hueRotate(vec3 color, float turns) {
  float angle = turns * 6.28318530718;
  vec3 k = vec3(0.57735);
  float c = cos(angle);
  return color * c + cross(k, color) * sin(angle) + k * dot(k, color) * (1.0 - c);
}

const vec3 MOON = vec3(0.45, 0.6, 0.75);       // cold blue moonlight
const vec3 MIST = vec3(0.35, 0.5, 0.55);
const vec3 RIGHT_LIGHT = vec3(1.0, 0.62, 0.25); // warm lantern
const vec3 LEFT_LIGHT = vec3(0.35, 1.0, 0.75);  // cool spirit-green
const vec3 FIREFLY = vec3(0.85, 1.0, 0.35);
const vec3 LEAF_GLOW = vec3(0.2, 0.95, 0.6);

// ---- hand lights ----------------------------------------------------------

// Light from one hand reaching point p: a soft falloff that lights up mist and
// the edges of trunks. `aspect` converts the light's 0..1 x into scene units.
vec3 handLight(vec2 p, vec3 hand, vec3 tint, float aspect) {
  vec2 d = p - vec2(hand.x * aspect, hand.y);
  float falloff = 1.0 / (1.0 + dot(d, d) * 40.0);
  return tint * hand.z * falloff;
}

// The glowing core you see at the hand itself, flickering slightly like a flame.
vec3 handCore(vec2 p, vec3 hand, vec3 tint, float aspect, float flicker) {
  vec2 d = p - vec2(hand.x * aspect, hand.y);
  float r = uWispSize * (1.0 + 0.25 * uPulse);
  float core = exp(-dot(d, d) / (r * r * 0.15));
  float halo = exp(-dot(d, d) / (r * r * 1.5));
  return tint * hand.z * (core * 1.4 + halo * 0.45) * flicker;
}

// ---- trees ----------------------------------------------------------------

// One row of trunks. Returns the trunk's coverage at p (0..1) in .x and which
// side of the trunk p is on (-1 left edge … +1 right edge) in .y, for rim light.
vec2 trunks(vec2 p, float perUnit, float seed, float sway) {
  float x = p.x * perUnit;
  float cell = floor(x);
  float coverage = 0.0;
  float side = 0.0;
  // Check this cell and its neighbors: a swaying trunk can lean across a cell edge.
  for (int k = -1; k <= 1; k++) {
    float c = cell + float(k);
    float h1 = hash(vec2(c, seed));
    float h2 = hash(vec2(c, seed + 17.0));
    if (h2 > 0.78) continue; // some gaps between trees
    float width = 0.12 + 0.16 * h1;
    // Trunks are rooted at the bottom and sway more toward the top.
    float lean = sway * p.y * p.y * sin(uTime * 0.9 + c * 1.7 + seed) * 0.35;
    float center = c + 0.2 + 0.6 * hash(vec2(c, seed + 5.0)) + lean;
    float w = width * (1.0 - 0.3 * p.y); // taper a little toward the top
    float d = (x - center) / w;
    float m = smoothstep(1.0, 0.75, abs(d));
    if (m > coverage) {
      coverage = m;
      side = clamp(d, -1.0, 1.0);
    }
  }
  return vec2(coverage, side);
}

// ---- fireflies ------------------------------------------------------------

// One grid of fireflies at a given cell size. Each cell may hold one firefly
// that wanders inside its cell and blinks; whether it's lit depends on how many
// are out (uFireflies) and how close the cell is to the gathering height.
float fireflyGrid(vec2 p, float cellSize, float seed, float t) {
  vec2 g = p / cellSize;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  float h = hash(cell + seed);
  float h2 = hash(cell + seed + 31.0);
  // Wander: a slow loop inside the cell (kept away from its edges so we only
  // ever have to look at one cell).
  vec2 pos = vec2(0.5) + 0.22 * vec2(
    sin(t * (0.6 + h) + h2 * 6.28),
    cos(t * (0.5 + h2) + h * 6.28)
  );
  float d = length(f - pos) * cellSize;
  // Gather around the left hand's height.
  float y = (cell.y + 0.5) * cellSize;
  float band = exp(-pow((y - uFireflyY) / 0.22, 2.0));
  float alive = step(h, uFireflies * 0.6 * band);
  // Blink: mostly off, briefly bright, each on its own rhythm; the beat lights them all.
  float blink = pow(0.5 + 0.5 * sin(t * (1.5 + 2.0 * h2) + h * 40.0), 6.0);
  // The glow must fade out before the cell's edge (≥ 0.28 cells away), or the
  // neighbor cell would cut it off in a visible square.
  float glow = exp(-d * d / 0.00003) + 0.2 * exp(-d * d / 0.00012);
  return alive * glow * (blink + 0.6 * uPulse);
}

// ---- main ----------------------------------------------------------------

void main() {
  // Scene coordinates: y 0 (bottom) .. 1 (top), x 0 .. aspect.
  float aspect = uResolution.x / uResolution.y;
  vec2 p = gl_FragCoord.xy / uResolution.y;
  float t = uTime;
  float awake = 0.35 + 0.65 * uWake; // the forest never goes fully dark, it dozes

  // Light that every layer below can catch: your two hands.
  vec3 lightR = handLight(p, uRight, RIGHT_LIGHT, aspect);
  vec3 lightL = handLight(p, uLeft, LEFT_LIGHT, aspect);
  vec3 hands = lightR + lightL;

  // Sky: near black, opening into moonlight toward the top as the right hand rises.
  float moon = uMoon * awake;
  vec3 color = vec3(0.004, 0.01, 0.012) + MOON * moon * 0.22 * smoothstep(0.2, 1.0, p.y);

  // Far mist: a glowing haze behind the trees, so the trunks read as
  // silhouettes against it. Lit by the moon and your hands.
  if (p.y < 0.95) {
    float haze = 0.4 + 0.6 * fbm(vec2(p.x * 1.5 + t * 0.03, p.y * 2.5));
    float band = smoothstep(0.95, 0.3, p.y) * smoothstep(0.0, 0.25, p.y);
    color += haze * band * uMist * (MIST * (0.04 + 0.3 * moon) * awake + hands * 0.4);
  }

  // Three rows of trunks, far to near. Far rows are thinner, denser and paler
  // (atmospheric perspective); near rows are bigger and darker, slide further
  // when you walk, and catch more of your hands' light on their edges.
  for (int i = 0; i < 3; i++) {
    float layer = float(i);              // 0 far, 2 near
    float depth = 1.0 - layer * 0.35;    // 1 far .. 0.3 near
    float perUnit = uTrees * (5.0 - layer * 1.6);
    vec2 q = vec2(p.x + uPan * (0.15 + layer * 0.35) + layer * 13.7, p.y);
    vec2 tr = trunks(q, perUnit, layer * 7.1 + 1.0, uWind * (0.4 + 0.3 * layer));
    if (tr.x <= 0.0) continue;
    // Base trunk color: the far rows sit in the mist, the near ones are
    // near-black silhouettes against it.
    vec3 trunk = MIST * (0.03 * uMist * depth * depth) * (0.4 + moon);
    // Rim light: only the edge of the trunk that faces each hand, and only
    // close to the hand (squared falloff), so it reads as bark catching a lantern.
    float rimR = smoothstep(0.3, 1.0, tr.y * sign(uRight.x * aspect - p.x));
    float rimL = smoothstep(0.3, 1.0, tr.y * sign(uLeft.x * aspect - p.x));
    trunk += (lightR * lightR * rimR + lightL * lightL * rimL) * (0.6 + 0.4 * layer);
    trunk += hands * 0.04;
    // Moonlight catches the top edge of every trunk a little.
    trunk += MOON * moon * 0.06 * smoothstep(0.3, 1.0, abs(tr.y)) * p.y;
    color = mix(color, trunk, tr.x);
  }

  // Canopy: dark leaves hanging from the top, stirred by the wind. When the
  // canopy layer is sounding, glowing spots open up in the leaves and pulse on the beat.
  // (The leaves hang down to at most p.y = 0.4, so skip all of it below that.)
  float canopyMask = 0.0;
  if (p.y > 0.4) {
    vec2 leafP = vec2(p.x * 3.5 + uPan * 0.6 + sin(t * 0.4) * 0.05 * uWind, p.y * 4.0 - t * 0.02);
    float leaves = fbm(leafP + vec2(t * 0.05 * (0.3 + uWind), 0.0)) - 0.5;
    // A ragged lower edge: leaves hang down in clumps rather than a straight line.
    float hang = p.y + 0.5 * leaves;
    canopyMask = smoothstep(0.6, 0.72, hang);
    vec3 canopy = vec3(0.003, 0.008, 0.006) + MOON * moon * 0.03 + hands * 0.08;
    if (uCanopy > 0.001) {
      // Small glowing leaves: fine noise, thresholded hard, inside the leaf mass only.
      vec2 sp = leafP * 14.0 + vec2(0.0, t * 0.1);
      float spots = smoothstep(0.72, 0.9, noise(sp) * 0.6 + noise(sp * 2.3) * 0.4);
      float inner = smoothstep(0.66, 0.85, hang);
      canopy += LEAF_GLOW * spots * inner * uCanopy * awake * (0.35 + 0.5 * uPulse);
    }
    color = mix(color, canopy, canopyMask);
  }

  // Fireflies: two grids at different sizes read as near and far.
  float ff = fireflyGrid(p + vec2(uPan * 0.3, 0.0), 0.11, 3.0, t * 1.3)
           + 0.7 * fireflyGrid(p + vec2(uPan * 0.1, 0.0), 0.07, 9.0, t * 1.1);
  color += FIREFLY * ff * awake * (1.0 - 0.6 * canopyMask);

  // Ground mist rolling sideways across the bottom, lit by your hands.
  if (p.y < 0.45) {
    float ground = fbm(vec2(p.x * 2.0 - t * 0.08, p.y * 4.0 + t * 0.02));
    float groundMask = smoothstep(0.45, 0.0, p.y) * uMist * ground;
    color += groundMask * (MIST * (0.04 + 0.2 * moon) * awake + hands * 0.6);
  }

  // The hand lights themselves, on top of everything.
  float flicker = 0.9 + 0.1 * noise(vec2(t * 6.0, 1.0));
  color += handCore(p, uRight, RIGHT_LIGHT, aspect, flicker);
  color += handCore(p, uLeft, LEFT_LIGHT, aspect, flicker);

  color = hueRotate(color, uHue) * uBrightness * (1.0 + 0.12 * uPulse);
  outColor = vec4(max(color, 0.0), 1.0);
}
