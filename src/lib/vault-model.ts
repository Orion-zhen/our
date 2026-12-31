// Model/material adaptation of LBEILC/RhineLabUI (ee57797), MIT.
// The original geometry is shared by array instances and extracted cards.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { glassRevealGLSL, frostedTransmissionGLSL, FROSTED_ROUGHNESS } from './rhine/glass-reveal';

import { ASSEMBLY_PARTS, partProgress, type AssemblyPart } from './vault-motion';
interface Surface {
	name: string;
	geometry: THREE.BufferGeometry;
	high: THREE.MeshPhysicalMaterial;
	low?: THREE.MeshPhysicalMaterial;
	part: AssemblyPart;
}
export interface VaultCard {
	group: THREE.Group;
	cover: THREE.Mesh;
	label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
	setSpread: (spread: number) => void;
	setLabel: (name: string) => void;
	setAppearance: (quality: number, clarity: number) => void;
	dispose: () => void;
}

function coverShader(
	material: THREE.MeshPhysicalMaterial,
	quality: { value: number },
	clarity: { value: number }
) {
	material.onBeforeCompile = (shader) => {
		shader.uniforms.archiveQuality = quality;
		shader.uniforms.archiveClarity = clarity;
		shader.vertexShader =
			'varying float vArchiveHeight;\nvarying vec2 vArchiveProjectedAxis;\n' + shader.vertexShader;
		shader.vertexShader = shader.vertexShader.replace(
			'#include <begin_vertex>',
			'#include <begin_vertex>\nvArchiveHeight = position.y / 3.7;'
		);
		shader.vertexShader = shader.vertexShader.replace(
			'#include <project_vertex>',
			'#include <project_vertex>\nvArchiveProjectedAxis = 1.85 * vec2(projectionMatrix[0][0] * modelViewMatrix[1][0], projectionMatrix[1][1] * modelViewMatrix[1][1]) / max(0.0001, abs(mvPosition.z));'
		);
		shader.fragmentShader =
			'uniform float archiveQuality;\nuniform float archiveClarity;\nvarying float vArchiveHeight;\nvarying vec2 vArchiveProjectedAxis;\n' +
			glassRevealGLSL +
			'\n' +
			shader.fragmentShader;
		shader.fragmentShader = shader.fragmentShader.replace(
			'#include <transmission_pars_fragment>',
			frostedTransmissionGLSL +
				'\n' +
				THREE.ShaderChunk.transmission_pars_fragment.replace(
					'float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );',
					'float lod = archiveTransmissionLod(roughness, ior, transmissionSamplerSize);'
				)
		);
		shader.fragmentShader = shader.fragmentShader.replace(
			'#include <color_fragment>',
			'#include <color_fragment>\ndiffuseColor.rgb *= mix(mix(vec3(0.40, 0.30, 0.20), vec3(1.0, 0.98, 0.94), smoothstep(0.1, 1.0, vArchiveHeight)), vec3(1.0), archiveQuality);'
		);
		shader.fragmentShader = shader.fragmentShader.replace(
			'#include <emissivemap_fragment>',
			`#include <emissivemap_fragment>
			float reveal = glassRevealAtHeight(archiveClarity, vArchiveHeight);
			totalEmissiveRadiance += vec3(0.18, 0.08, 0.02) * 4.0 * reveal * (1.0 - reveal);`
		);
		shader.fragmentShader = shader.fragmentShader.replace(
			'#include <roughnessmap_fragment>',
			`#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.28, ${FROSTED_ROUGHNESS}, archiveQuality), 0.025, glassRevealAtHeight(archiveClarity, vArchiveHeight));`
		);
	};
	material.customProgramCacheKey = () => 'our-cover-reveal-r186';
}

function labelTexture(name: string, number: number) {
	const canvas = document.createElement('canvas');
	canvas.width = 1024;
	canvas.height = 440;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#eae5dc';
	ctx.fillRect(0, 0, 1024, 440);
	ctx.fillStyle = '#282922';
	ctx.fillRect(0, 6, 1024, 5);
	ctx.font = 'bold 82px sans-serif';
	ctx.fillText('OUR', 28, 114);
	ctx.font = '32px sans-serif';
	ctx.fillText('SOFTWARE REPOSITORY', 265, 110);
	ctx.font = '38px monospace';
	ctx.fillText(name, 30, 215, 960);
	ctx.font = '95px sans-serif';
	ctx.fillText(`NO.${String(number).padStart(3, '0')}`, 28, 357);
	ctx.font = '31px monospace';
	ctx.fillText('ARCH / LINUX', 730, 353, 255);
	ctx.fillRect(0, 427, 1024, 4);
	ctx.fillStyle = '#ad542b';
	for (let x = 870; x < 990; x += 32) ctx.fillRect(x, 48, 15, 64);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 8;
	return texture;
}

export async function loadVaultModel(url: string) {
	const gltf = await new GLTFLoader().loadAsync(url);
	gltf.scene.updateMatrixWorld(true);
	const surfaces: Surface[] = [];
	const originalMaterials = new Set<THREE.Material>();
	const originalGeometry = new Set<THREE.BufferGeometry>();
	gltf.scene.traverse((child) => {
		if (!(child instanceof THREE.Mesh)) return;
		const source = child.material as THREE.MeshStandardMaterial;
		originalMaterials.add(source);
		originalGeometry.add(child.geometry);
		const name = source.name.replace(/\.\d+$/, '');
		if (name === 'Moulded_Lettering') return;
		const high = new THREE.MeshPhysicalMaterial({
			name,
			color: source.color,
			roughness: source.roughness,
			metalness: source.metalness,
			envMapIntensity: 0.6
		});
		if (name === 'Frosted_Polymer') {
			high.color.set('#fffdfa');
			high.transmission = 0.9;
			high.thickness = 0.12;
			high.roughness = 0.42;
			high.ior = 1.46;
			high.attenuationColor.set('#eee6df');
			high.attenuationDistance = 2;
		}
		if (name === 'Internal_Ceramic') {
			high.color.set('#c7beb6');
			high.roughness = 0.6;
		}
		if (name === 'Printed_Label') high.color.set('#eae5dc');
		if (name === 'Ivory_Edges') {
			high.color.set('#f0e7df');
			high.roughness = 0.31;
		}
		if (name === 'Optical_Diffuser') {
			high.color.set('#e2dad4');
			high.roughness = 0.7;
		}
		if (name === 'Subsurface_Optics') {
			high.color.set('#b9aba1');
			high.roughness = 0.48;
			high.metalness = 0.05;
		}
		// Internal rings must be in the outer cover's opaque transmission capture.
		if (name === 'Optical_Edges') {
			high.color.set('#d4c7be');
			high.roughness = 0.26;
			high.metalness = 0.08;
		}
		let low: THREE.MeshPhysicalMaterial | undefined;
		if (
			[
				'Frosted_Polymer',
				'Ivory_Edges',
				'Titanium_Fasteners',
				'Index_Inlay',
				'Optical_Diffuser'
			].includes(name)
		) {
			low = high.clone();
			if (name === 'Frosted_Polymer') {
				low.transmission = 0.78;
				low.color.set('#fff7ed');
				low.roughness = 0.28;
				low.clearcoat = 0.3;
				low.clearcoatRoughness = 0.25;
			}
			if (name === 'Optical_Diffuser') low.color.set('#806447');
			if (name === 'Ivory_Edges') {
				low.color.set('#fff5e9');
				low.roughness = 0.38;
			}
			if (name === 'Index_Inlay') {
				low.color.set('#e4d6c5');
				low.metalness = 0.05;
			}
		}
		surfaces.push({
			name,
			high,
			low,
			geometry: child.geometry.clone().applyMatrix4(child.matrixWorld),
			part: child.userData.assemblyPart
		});
	});
	for (const mat of originalMaterials) mat.dispose();
	for (const geom of originalGeometry) geom.dispose();

	const pending = new Set(surfaces);
	function upload(renderer: THREE.WebGLRenderer, batch: Surface[]) {
		if (!pending.size) return;
		renderer.resetState();
		const gl = renderer.getContext();
		function bind(attribute: THREE.BufferAttribute, target: number, type: number, size: 2 | 4) {
			const buffer = gl.createBuffer()!;
			gl.bindBuffer(target, buffer);
			gl.bufferData(target, attribute.array.buffer, gl.STATIC_DRAW);
			// Keep the CPU attribute for raycasting and let Three own the GPU buffer.
			Object.assign(
				attribute,
				new THREE.GLBufferAttribute(buffer, type, attribute.itemSize, size, attribute.count)
			);
		}
		for (const surface of batch) {
			if (!pending.delete(surface)) continue;
			const { index, attributes } = surface.geometry;
			bind(index!, gl.ELEMENT_ARRAY_BUFFER, gl.UNSIGNED_SHORT, 2);
			bind(attributes.position as THREE.BufferAttribute, gl.ARRAY_BUFFER, gl.FLOAT, 4);
			bind(attributes.normal as THREE.BufferAttribute, gl.ARRAY_BUFFER, gl.FLOAT, 4);
		}
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
		gl.bindBuffer(gl.ARRAY_BUFFER, null);
	}

	return {
		createField(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
			let matrices = new Float32Array();
			const transforms = new THREE.Uniform<THREE.DataTexture | null>(null);
			function fieldShader(shader: THREE.WebGLProgramParametersWithUniforms) {
				shader.uniforms.archiveTransforms = transforms;
				if (!shader.instancing) return;
				shader.vertexShader = shader.vertexShader.replace(
					'void main() {',
					`
					uniform highp sampler2D archiveTransforms;
					void main() {
						mat4 instanceMatrix = mat4(
							texelFetch(archiveTransforms, ivec2(0, gl_InstanceID), 0),
							texelFetch(archiveTransforms, ivec2(1, gl_InstanceID), 0),
							texelFetch(archiveTransforms, ivec2(2, gl_InstanceID), 0),
							texelFetch(archiveTransforms, ivec2(3, gl_InstanceID), 0)
						);`
				);
			}
			// Depth and normal passes replace the surface materials.
			scene.onBeforeRender = () => {
				if (scene.overrideMaterial) scene.overrideMaterial.onBeforeCompile = fieldShader;
			};
			const depth = new THREE.MeshDepthMaterial();
			depth.onBeforeCompile = fieldShader;
			const batch = surfaces.filter((s) => s.low);
			upload(renderer, batch);
			const meshes = batch.map((s) => {
				const material = s.low!.clone();
				if (s.name === 'Frosted_Polymer') coverShader(material, { value: 0 }, { value: 0 });
				const surfaceShader = material.onBeforeCompile;
				material.onBeforeCompile = (shader, renderer) => {
					surfaceShader.call(material, shader, renderer);
					fieldShader(shader);
				};
				const mesh = new THREE.InstancedMesh(s.geometry, material, 0);
				// Sorting and raycasting read the same matrices as the vertex shader.
				mesh.getMatrixAt = (index, matrix) => matrix.fromArray(matrices, index * 16);
				mesh.name = s.name;
				mesh.customDepthMaterial = depth;
				mesh.castShadow = s.name === 'Optical_Diffuser';
				mesh.receiveShadow = true;
				mesh.frustumCulled = false;
				return mesh;
			});
			scene.add(...meshes);
			return {
				cover: meshes[0],
				reserve(count: number) {
					if (count * 16 <= matrices.length) return;
					const capacity = THREE.MathUtils.ceilPowerOfTwo(count);
					matrices = new Float32Array(capacity * 16);
					transforms.value?.dispose();
					transforms.value = new THREE.DataTexture(
						matrices,
						4,
						capacity,
						THREE.RGBAFormat,
						THREE.FloatType
					);
				},
				setMatrixAt(index: number, matrix: THREE.Matrix4) {
					matrix.toArray(matrices, index * 16);
				},
				commit(count: number) {
					for (const mesh of meshes) mesh.count = count;
					if (count) transforms.value!.needsUpdate = true;
				},
				dispose() {
					transforms.value?.dispose();
					depth.dispose();
					for (const mesh of meshes) {
						mesh.material.dispose();
						mesh.dispose();
					}
				}
			};
		},
		createCard(renderer: THREE.WebGLRenderer, name: string, number: number): VaultCard {
			upload(renderer, surfaces);
			const group = new THREE.Group();
			const parts = new Map(ASSEMBLY_PARTS.map(({ id }) => [id, new THREE.Group()]));
			// Each layer travels with its inner neighbour, opening only the gap between them.
			const layers = ASSEMBLY_PARTS.map(({ id, depth }, i) => {
				const layer = parts.get(id)!;
				const inner = ASSEMBLY_PARTS[i + Math.sign(depth)];
				if (inner.depth * depth > 0) {
					parts.get(inner.id)!.add(layer);
					return { layer, gap: depth - inner.depth };
				}
				group.add(layer);
				return { layer, gap: depth };
			});
			const quality = { value: -1 },
				clarity = { value: 0 };
			let cover!: THREE.Mesh;
			const meshes = surfaces.map((s) => {
				const mat = s.high.clone();
				if (s.name === 'Frosted_Polymer') coverShader(mat, quality, clarity);
				else if (!s.low) {
					mat.onBeforeCompile = (shader) => {
						shader.uniforms.archiveQuality = quality;
						shader.fragmentShader = 'uniform float archiveQuality;\n' + shader.fragmentShader;
						shader.fragmentShader = shader.fragmentShader.replace(
							'#include <color_fragment>',
							'#include <color_fragment>\nfloat coverage = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\nif (archiveQuality <= coverage) discard;'
						);
					};
					mat.customProgramCacheKey = () => 'our-internal-coverage';
				}
				const mesh = new THREE.Mesh(s.geometry, mat);
				mesh.name = s.name;
				mesh.castShadow = s.name === 'Optical_Diffuser';
				mesh.receiveShadow = true;
				if (s.name === 'Frosted_Polymer') cover = mesh;
				parts.get(s.part)!.add(mesh);
				return { s, mat };
			});
			let texture = labelTexture(name, number);
			const labelMaterial = new THREE.MeshBasicMaterial({
				map: texture,
				transparent: true,
				depthWrite: false,
				toneMapped: false
			});
			const labelGeometry = new THREE.PlaneGeometry(0.99, 0.46);
			const label = new THREE.Mesh(labelGeometry, labelMaterial);
			const labelHome = new THREE.Vector3(-1.36, 3.04, 0.255);
			parts.get('cover')!.add(label);
			return {
				group,
				cover,
				label,
				setSpread(spread) {
					layers.forEach(({ layer, gap }, i) => {
						layer.position.z = gap * partProgress(spread, i);
					});
				},
				setLabel(next) {
					if (name === next) return;
					name = next;
					texture.dispose();
					labelMaterial.map = texture = labelTexture(name, number);
				},
				setAppearance(q, c) {
					label.position.copy(labelHome);
					label.quaternion.identity();
					label.scale.setScalar(1);
					labelMaterial.opacity = q;
					labelMaterial.color.setScalar(1);
					if (q === quality.value && c === clarity.value) return;
					quality.value = q;
					clarity.value = c;
					for (const { s, mat } of meshes) {
						if (!s.low) continue;
						mat.color.copy(s.low.color).lerp(s.high.color, q);
						for (const key of [
							'roughness',
							'metalness',
							'clearcoat',
							'clearcoatRoughness'
						] as const)
							mat[key] = THREE.MathUtils.lerp(s.low[key], s.high[key], q);
						if (s.name === 'Frosted_Polymer') {
							const transmission = THREE.MathUtils.lerp(s.low.transmission, s.high.transmission, q);
							mat.thickness = THREE.MathUtils.lerp(s.high.thickness, 0.018, c);
							mat.transmission = THREE.MathUtils.lerp(transmission, 0.985, c);
							mat.attenuationDistance = THREE.MathUtils.lerp(2, 8, c);
						}
					}
				},
				dispose() {
					for (const { mat } of meshes) mat.dispose();
					labelGeometry.dispose();
					labelMaterial.dispose();
					texture.dispose();
				}
			};
		},
		dispose() {
			for (const s of surfaces) {
				s.geometry.dispose();
				s.high.dispose();
				s.low?.dispose();
			}
		}
	};
}
export type VaultModel = Awaited<ReturnType<typeof loadVaultModel>>;
