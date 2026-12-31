// Baseline lighting and post-processing adapted from RhineLabUI (MIT).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createVaultRenderer(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera) {
	const renderer = new THREE.WebGLRenderer({
		canvas,
		antialias: true,
		powerPreference: 'high-performance'
	});
	// Budget samplers against the WebGL 2 minimum instead of a device-specific limit.
	renderer.capabilities.maxTextures = 16;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.05;
	renderer.transmissionResolutionScale = 0.85;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	const scene = new THREE.Scene();
	const archive = new THREE.Color('#eae5e1');
	// Linear radiance that maps to the interface paper (#f3f0e9) under ACES.
	const paper = new THREE.Color(2.03, 1.69, 1.14);
	const background = archive.clone();
	scene.background = background;
	scene.fog = new THREE.Fog(scene.background, 145, 165);
	const room = new RoomEnvironment();
	const pmrem = new THREE.PMREMGenerator(renderer);
	const environment = pmrem.fromScene(room, 0.04);
	scene.environment = environment.texture;
	scene.environmentIntensity = 0.48;
	room.dispose();
	pmrem.dispose();
	scene.add(new THREE.HemisphereLight('#fffaf5', '#b4a18c', 0.65));
	const key = new THREE.DirectionalLight('#fff7ed', 1.4);
	key.position.set(-6, 14, -5);
	key.castShadow = true;
	key.shadow.mapSize.setScalar(1536);
	Object.assign(key.shadow.camera, {
		left: -16,
		right: 16,
		top: 15,
		bottom: -15,
		near: 0.1,
		far: 45
	});
	key.shadow.normalBias = 0.035;
	key.shadow.bias = -0.0003;
	key.shadow.radius = 4;
	const fill = new THREE.DirectionalLight('#ffffff', 0.6);
	fill.position.set(7, 8, -10);
	scene.add(key, fill);
	const composer = new EffectComposer(renderer);
	composer.addPass(new RenderPass(scene, camera));
	const ao = new SSAOPass(scene, camera, 1, 1, 16);
	const bokeh = new BokehPass(scene, camera, { focus: 140, aperture: 0.0003, maxblur: 0.011 });
	const output = new OutputPass();
	ao.ssaoMaterial.uniforms.cameraProjectionMatrix.value = camera.projectionMatrix;
	ao.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value = camera.projectionMatrixInverse;
	// Derive position and UV from the same fullscreen triangle corners in every pass.
	const vertex = `
			varying vec2 vUv;
			void main() {
				vUv = step(vec2(0.0), position.xy) * 2.0;
				gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
			}`;
	for (const material of [ao.ssaoMaterial, ao.blurMaterial, ao.copyMaterial, bokeh.materialBokeh])
		material.vertexShader = vertex;
	output.material.vertexShader = `attribute vec3 position;\n${vertex}`;
	ao.kernelRadius = 0.38;
	ao.minDistance = 0.001;
	ao.maxDistance = 0.09;
	composer.addPass(ao);
	composer.addPass(bokeh);
	composer.addPass(output);
	function resize(width: number, height: number) {
		const scale = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(4_194_304 / (width * height)));
		if (renderer.getPixelRatio() !== scale) renderer.setPixelRatio(scale);
		renderer.setSize(width, height, false);
		composer.setSize(canvas.width, canvas.height);
	}
	return {
		renderer,
		scene,
		resize,
		render(detail: number, focus: number, light: number, progress: number) {
			key.intensity = 0.75 + light * 0.65;
			key.shadow.intensity = 1 - THREE.MathUtils.smoothstep(progress, 0, 0.5);
			renderer.shadowMap.autoUpdate = key.shadow.intensity > 0;
			scene.environmentIntensity = 0.28 + 0.2 * light;
			background.lerpColors(archive, paper, progress);
			scene.fog!.color.copy(background);
			ao.ssaoMaterial.uniforms.cameraNear.value = camera.near;
			bokeh.enabled = progress < 1;
			const uniforms = bokeh.uniforms as {
				focus: THREE.IUniform<number>;
				aperture: THREE.IUniform<number>;
			};
			uniforms.focus.value = focus;
			uniforms.aperture.value = THREE.MathUtils.lerp(0.0003, 0.0008, detail) * (1 - progress);
			composer.render();
		},
		dispose() {
			for (const pass of composer.passes) pass.dispose();
			composer.dispose();
			key.shadow.dispose();
			environment.dispose();
			renderer.dispose();
		}
	};
}
