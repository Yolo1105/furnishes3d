"use client";

import { EffectComposer, Bloom, Vignette, N8AO } from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";
import { useStore } from "@/lib/store";

export function PostProcessing() {
  const enabled = useStore((s) => s.showPostEffects);
  if (!enabled) return null;
  return (
    <EffectComposer multisampling={4}>
      <N8AO intensity={2} aoRadius={0.5} distanceFalloff={1.0} />
      <Bloom intensity={0.35} luminanceThreshold={0.9} luminanceSmoothing={0.2} mipmapBlur />
      <Vignette offset={0.2} darkness={0.5} blendFunction={BlendFunction.NORMAL} />
    </EffectComposer>
  );
}
