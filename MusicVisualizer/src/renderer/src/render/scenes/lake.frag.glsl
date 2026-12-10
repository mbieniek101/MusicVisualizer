#version 300 es
// Ink pond scene: domain-warped fractal noise.
//
// The idea: fbm(p) gives smooth clouds. If you look up fbm at a position that
// was itself pushed around by another fbm (and that one by a third), the
// clouds fold into swirling, liquid shapes, like oil drifting on water.
// See https://iquilezles.org/articles/warp/ for the original write-up.

precision highp float;

uniform vec2 uResolution;    // canvas size in pixels
uniform float uTime;         // already scaled by flow speed on the JS side
uniform float uZoom;         // higher = closer in: fewer, bigger blobs
uniform float uWarp;         // how strongly each noise layer pushes the next
uniform float uDetail;       // fbm detail layers; fractional, so detail fades in smoothly
uniform float uHue;          // rotates the palette
uniform float uColorSpread;  // how many colors appear across the frame
uniform float uSaturation;
uniform float uBrightness;
uniform float uBlackLevel;   // noise value below which everything is black
uniform float uSoftness;     // width of the fade from black into a blob
uniform float uTwist;        // whirlpool at the surface: radians of twist at the center (sign = direction)
uniform float uTwistDeep;    // the same whirlpool in the deep currents, which lag behind the surface
uniform float uSwell;        // deep currents pushed outward from the middle (attack surges)

// Weather (mapping/weather.ts): calm pond 0 → gale.
uniform float uStretch;      // ink dragged into long streaks along the wind
uniform float uChop;         // small fast waves with bright crests on top
uniform float uDrift;        // how far the wind has carried the surface (accumulated on the JS side)

// Hands (MusicSuite): xy = screen position 0..1 (y up), z = 0..1 present.
// Vel = how fast the hand is moving, in screen heights per second.
uniform vec3 uHandR;
uniform vec2 uHandRVel;
uniform vec3 uHandL;
uniform vec2 uHandLVel;

out vec4 outColor;

const int MAX_OCTAVES = 8;
const float TAU = 6.28318530718;

// ---- noise ---------------------------------------------------------------

// Pseudo-random number in [0,1) for a 2D lattice point ("hash without sine", Dave Hoskins).
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Value noise: random values on a grid, smoothly interpolated between.
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f); // smoothstep curve hides the grid
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Rotating each octave stops the layers lining up into visible grid streaks.
const mat2 ROTATE = mat2(0.8, 0.6, -0.6, 0.8);

// Fractal Brownian motion: several octaves of noise, each twice the frequency
// and half the strength of the last. Normalized so the result stays in ~0..1
// whatever the octave count, so the Detail slider doesn't change brightness.
// uDetail can be fractional (the storm raises it smoothly): the last octave is
// faded in by the fraction, so new ripples appear gradually instead of popping.
float fbm(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  float total = 0.0;
  for (int i = 0; i < MAX_OCTAVES; i++) {
    float weight = clamp(uDetail - float(i), 0.0, 1.0);
    if (weight <= 0.0) break;
    value += amplitude * weight * noise(p);
    total += amplitude * weight;
    p = ROTATE * p * 2.02;
    amplitude *= 0.5;
  }
  return value / max(total, 1e-4);
}

// ---- color ---------------------------------------------------------------

// Cosine palette (iquilezles.org/articles/palettes): one formula, endless gradients.
// These coefficients cycle through magenta, cyan and yellow, the classic VHS colors.
vec3 palette(float t) {
  vec3 a = vec3(0.5);
  vec3 b = vec3(0.5);
  vec3 c = vec3(1.0);
  vec3 d = vec3(0.0, 0.33, 0.67);
  return a + b * cos(TAU * (c * t + d));
}

vec3 adjustSaturation(vec3 color, float amount) {
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  return mix(vec3(luma), color, amount);
}

// ---- moving the liquid ----------------------------------------------------

// Stirring. Rotates a point around the center by an angle that's largest in the
// middle and fades out toward the edges. Because the angle changes with distance,
// the pattern doesn't turn as a whole: it gets wound into a spiral, like stirring
// the middle of a pond. "give" (around 1) stretches the reach of the stir.
vec2 stir(vec2 uv, float angle, float give) {
  float a = angle * give * exp(-dot(uv, uv) * 3.0 / give);
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c) * uv;
}

// Swelling. Sampling closer to the center spreads the middle outward, like water
// welling up from below and pushing out toward the banks; fades toward the edges.
vec2 swell(vec2 uv, float amount, float give) {
  return uv * (1.0 - amount * give * exp(-dot(uv, uv) * 2.0));
}

// Dragging. A moving hand pulls the ink near it along with it: points near the
// hand sample from slightly "upstream", so the pattern appears to follow the
// hand. `depth` (0..1) is how much this layer feels it: the surface the most.
// Radius ~0.15 screen heights; a brisk sweep pulls the ink ~0.15 at the center.
vec2 drag(vec2 uv, vec3 hand, vec2 vel, float depth) {
  float aspect = uResolution.x / uResolution.y;
  vec2 d = uv - vec2((hand.x - 0.5) * aspect, hand.y - 0.5);
  float reach = exp(-dot(d, d) / 0.022);
  return uv - vel * (0.1 * reach * hand.z * depth);
}

vec2 dragBoth(vec2 uv, float depth) {
  return drag(drag(uv, uHandR, uHandRVel, depth), uHandL, uHandLVel, depth);
}

// The wind. Its direction meanders slowly as the wind carries the surface, so
// a long gale doesn't blow in one fixed direction forever.
vec2 windDir() {
  float angle = 0.5 + 0.6 * sin(uDrift * 0.11) + 0.3 * sin(uDrift * 0.047 + 1.3);
  return vec2(cos(angle), sin(angle));
}

// Streaks. Squeezing the sample position along the wind (and leaving it alone
// across the wind) stretches every shape into a streak lying along the wind,
// like ink dragged across the water by a gale.
vec2 streak(vec2 uv, vec2 wind, float amount) {
  float along = dot(uv, wind) / (1.0 + 2.5 * amount);
  float across = dot(uv, vec2(-wind.y, wind.x));
  return wind * along + vec2(-wind.y, wind.x) * across;
}

// Screen position -> noise position. Dividing by zoom means a bigger value shows
// less of the pattern, i.e. zooms in; at zoom 1 the screen height spans 3 units.
// The offset keeps us away from the noise origin, where hashes tend to come out
// low; without it the center of the screen (the middle of the amp) stays dark.
vec2 toNoise(vec2 uv) {
  return uv * (3.0 / uZoom) + vec2(37.2, 17.9);
}

// ---- main ----------------------------------------------------------------

void main() {
  // Centered coordinates where the screen height spans 1 unit, so blobs stay
  // round on any aspect ratio (a 16:9 projector, a square test window...).
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  float t = uTime;

  // Gestures act on the liquid, never on the frame. Each warp layer below is a
  // different depth of the same liquid, and each gets its own amount of stirring
  // and swelling: the fine surface follows your hand closely, the broad currents
  // underneath catch up later and settle later. That lag between depths is what
  // makes it read as water rather than a rotating, zooming window.
  // "give" varies slowly across the pond, so the vortex has no perfect circle
  // and some patches yield more than others, like water over an uneven bed.
  float give = 0.6 + 0.8 * noise(uv * 1.7 + vec2(3.1, 7.4) + 0.05 * t);
  // Your hands drag each depth too, the surface most, the deep current least.
  vec2 deepUv = swell(stir(dragBoth(uv, 0.3), uTwistDeep, give), uSwell, give);
  vec2 midUv = swell(stir(dragBoth(uv, 0.65), mix(uTwistDeep, uTwist, 0.5), give), 0.4 * uSwell, give);
  vec2 surfaceUv = stir(dragBoth(uv, 1.0), uTwist, give);

  // The wind: streaks get stronger toward the surface, and the wind carries
  // the surface further than the depths (uDrift is distance, not speed, so a
  // gale dying down just slows the drift; nothing jumps).
  vec2 wind = windDir();
  deepUv = streak(deepUv, wind, 0.4 * uStretch);
  midUv = streak(midUv, wind, 0.7 * uStretch);
  surfaceUv = streak(surfaceUv, wind, uStretch);
  vec2 deepDrift = wind * uDrift * 0.3;
  vec2 midDrift = wind * uDrift * 0.6;
  vec2 surfaceDrift = wind * uDrift;

  // Layer 1: a slowly drifting 2D offset field, the deepest current.
  vec2 p = toNoise(deepUv) + deepDrift;
  vec2 q = vec2(
    fbm(p + vec2(0.0, 0.0) + 0.10 * t),
    fbm(p + vec2(5.2, 1.3) - 0.08 * t)
  );

  // Layer 2: noise sampled at positions pushed around by layer 1.
  p = toNoise(midUv) + midDrift;
  vec2 r = vec2(
    fbm(p + uWarp * q + vec2(1.7, 9.2) + 0.15 * t),
    fbm(p + uWarp * q + vec2(8.3, 2.8) + 0.126 * t)
  );

  // Final value: the surface, pushed around by layer 2.
  p = toNoise(surfaceUv) + surfaceDrift;
  float f = fbm(p + uWarp * r);

  // Chop: in a gale, small fast waves ride on the ink, and their crests catch
  // the light. Ridged noise (1 - |2n - 1|) has thin sharp peaks: the crests.
  // They're sampled through the same warp as the ink, so they follow its folds,
  // and they run downwind faster than the ink itself.
  float crest = 0.0;
  if (uChop > 0.001) {
    vec2 cp = p * 2.6 + uWarp * r * 0.8 + wind * uDrift * 1.5;
    float n = 0.65 * noise(cp) + 0.35 * noise(ROTATE * cp * 2.3 + 5.1);
    float ridge = 1.0 - abs(2.0 * n - 1.0);
    f += (ridge - 0.5) * 0.1 * uChop;
    crest = pow(ridge, 10.0) * uChop;
  }

  // Color comes from the warp fields, not just f, so neighboring blobs pick up
  // different colors as they fold into each other: the oil-slick look.
  // The mix below averages about 0.8, so subtracting it centers the colors on
  // palette position 0.33 (blue), spreading out toward magenta and cyan.
  float variation = 0.6 * f + 0.5 * length(q) + 0.3 * r.x - 0.8;
  float colorIndex = 0.33 + uHue + uColorSpread * variation;
  vec3 color = adjustSaturation(palette(colorIndex), uSaturation);

  // Blob mask: low values go to true black, so on the amp only the blobs carry light.
  float mask = smoothstep(uBlackLevel, uBlackLevel + uSoftness, f);

  // A slight boost toward each blob's core gives them some depth.
  float core = smoothstep(uBlackLevel + uSoftness, uBlackLevel + uSoftness + 0.25, f);
  color *= mask * (0.85 + 0.35 * core) * uBrightness;

  // Crests: a pale glint, strongest on the ink but faintly on the dark water
  // too, so a gale's waves show even between the blobs.
  color += vec3(0.85, 0.9, 1.0) * crest * (0.12 + 0.5 * mask) * uBrightness;

  outColor = vec4(color, 1.0);
}
