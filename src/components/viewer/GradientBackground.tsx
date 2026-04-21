"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const FRAG = `
varying vec2 vUv;
vec3 C0 = vec3(1.000, 0.910, 0.769);
vec3 C1 = vec3(0.961, 0.847, 0.722);
vec3 C2 = vec3(0.878, 0.741, 0.659);
vec3 C3 = vec3(0.769, 0.651, 0.608);
vec3 C4 = vec3(0.620, 0.518, 0.475);
void main() {
  vec2 p = vUv - vec2(0.5, 0.45);
  p.x *= 1.15;
  float r = length(p) * 1.05;
  r = clamp(r, 0.0, 1.0);
  vec3 col;
  if (r < 0.25)      col = mix(C0, C1, r / 0.25);
  else if (r < 0.55) col = mix(C1, C2, (r - 0.25) / 0.30);
  else if (r < 0.85) col = mix(C2, C3, (r - 0.55) / 0.30);
  else               col = mix(C3, C4, (r - 0.85) / 0.15);
  gl_FragColor = vec4(col, 1.0);
}`;

export function GradientBackground() {
  const emptyUniforms = useMemo(() => ({}), []);
  return (
    <mesh frustumCulled={false} renderOrder={-1}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={emptyUniforms}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  );
}
