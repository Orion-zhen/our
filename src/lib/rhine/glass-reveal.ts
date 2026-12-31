import { MathUtils } from 'three';

// A feathered clearing front travels from the top to the bottom of the cover.
// Progress endpoints are wholly frosted / wholly clear, including the rim.
const FEATHER = 0.12;
export const FROSTED_ROUGHNESS = 0.42;
export const CLEAR_ROUGHNESS = 0.025;
const FROST_SPAN = 0.016;

// Three's default mip rule grows blur relative to an object as the viewport
// shrinks. Bound the frosted footprint to 1.6% of the projected cover height.
export function frostedTransmissionLod(
	panelPixels: number,
	textureWidth: number,
	roughness: number,
	quality = 1,
	ior = 1.46
) {
	const strength = MathUtils.clamp(
		MathUtils.inverseLerp(CLEAR_ROUGHNESS, FROSTED_ROUGHNESS, roughness),
		0,
		1
	);
	const scale = Math.log2(textureWidth) * MathUtils.clamp(ior * 2 - 2, 0, 1);
	const native = scale * roughness;
	const clearLod = scale * CLEAR_ROUGHNESS;
	const bounded = Math.log2(
		Math.max(2 ** clearLod, panelPixels * FROST_SPAN * Math.pow(strength, 1.15))
	);
	return MathUtils.lerp(native, Math.min(native, bounded), quality);
}
export const frostedTransmissionGLSL = `
float archiveTransmissionLod(float roughness, float ior, vec2 samplerSize) {
  float nativeLod = log2(samplerSize.x) * roughness * clamp(ior * 2.0 - 2.0, 0.0, 1.0);
  float strength = clamp((roughness - ${CLEAR_ROUGHNESS}) / ${FROSTED_ROUGHNESS - CLEAR_ROUGHNESS}, 0.0, 1.0);
  float panelPixels = length(vArchiveProjectedAxis * samplerSize);
  float clearLod = log2(samplerSize.x) * ${CLEAR_ROUGHNESS} * clamp(ior * 2.0 - 2.0, 0.0, 1.0);
  float boundedLod = log2(max(exp2(clearLod), panelPixels * ${FROST_SPAN} * pow(strength, 1.15)));
  return mix(nativeLod, min(nativeLod, boundedLod), archiveQuality);
}`;
export function glassRevealAtHeight(progress: number, height: number) {
	const edge = 1 - (1 + 2 * FEATHER) * MathUtils.clamp(progress, 0, 1);
	return MathUtils.smoothstep(MathUtils.clamp(height, 0, 1), edge, edge + 2 * FEATHER);
}
export const glassRevealGLSL = `
float glassRevealAtHeight(float progress, float height) {
  float edge = 1.0 - ${1 + 2 * FEATHER} * clamp(progress, 0.0, 1.0);
  return smoothstep(edge, edge + ${2 * FEATHER}, clamp(height, 0.0, 1.0));
}`;
