import * as THREE from 'three';
import { createViewerCamera } from './rhine/viewer-camera';
import { advance, CELL_HEIGHT, smooth, spring, type Spring } from './vault-motion';
import type { VaultCard } from './vault-model';

export interface ViewerFrame {
	progress: number;
	spread: number;
	clarity: number;
	returned: boolean;
}

function follow(state: Spring, target: number, rate: number, dt: number, reduced: boolean) {
	advance(state, target, rate, dt, reduced);
	if (Math.abs(state.value - target) >= 0.0005 || Math.abs(state.velocity) >= 0.005) return true;
	state.value = target;
	state.velocity = 0;
	return false;
}

export function createVaultViewer(
	stage: HTMLElement,
	card: VaultCard & { clarity: number },
	camera: THREE.PerspectiveCamera,
	fog: THREE.Fog,
	wake: () => void,
	onFrame: (frame: ViewerFrame) => void
) {
	// Controls describe an orbit around the box. Only the archive camera renders it.
	const orbit = new THREE.PerspectiveCamera(34);
	const view = createViewerCamera(orbit, stage, wake);
	const orientation = new THREE.Quaternion();
	const displayed = card.group.quaternion.clone();
	const center = new THREE.Vector3();
	const spread = spring(),
		clarity = spring(1);
	let targetSpread = 0,
		targetClarity = 1;
	let position = 0,
		leaving = false;
	let frame: DOMRect, bounds: DOMRect;
	const state: ViewerFrame = { progress: 0, spread: 0, clarity: 1, returned: false };

	function compose(distance: number, previous: number) {
		const t = state.progress;
		const { width, height } = bounds;
		const span = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
		const framed =
			(2 *
				view.distance *
				Math.tan(THREE.MathUtils.degToRad(orbit.getEffectiveFOV()) / 2) *
				height) /
			frame.height;
		const depth = THREE.MathUtils.lerp(distance, view.distance, t);
		const size = THREE.MathUtils.lerp(span, framed, t);
		// Keep the rack below the widest view, including portrait and exploded framing.
		const lift = (Math.max(span, size) + 8) * smooth(position / 0.78);
		const { group } = card;
		// Follow the last displayed pose so a drag across 180° cannot flip the whole arc.
		orientation.copy(orbit.quaternion).invert().premultiply(camera.quaternion);
		if (t === 0) displayed.copy(group.quaternion);
		else if (t === 1) displayed.copy(orientation);
		else if (leaving) displayed.slerp(group.quaternion, (previous - t) / previous);
		else displayed.slerp(orientation, (t - previous) / (1 - previous));
		group.quaternion.copy(displayed);

		// Rotate around the centre of the cassette, not its bottom edge in the rack.
		const { x, y } = view.focalOffset;
		center.set(-x, y, -distance).applyMatrix4(camera.matrixWorld);
		group.position.y += CELL_HEIGHT / 2;
		group.position.lerp(center, t);
		group.position.y += lift + 0.16 * size * t * (1 - t);
		group.translateY(-CELL_HEIGHT / 2);

		camera.position.y += lift;
		camera.translateZ(depth - distance);
		camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(size / (2 * depth)));
		camera.near = THREE.MathUtils.lerp(5, 0.3, t);
		camera.setViewOffset(
			width,
			height,
			((width - frame.width) / 2 - frame.left + bounds.left) * t,
			((height - frame.height) / 2 - frame.top + bounds.top) * t,
			width,
			height
		);
		camera.updateMatrixWorld();
		fog.near += depth - distance + 4 * t;
		fog.far += depth - distance;
	}

	return {
		stage,
		state,
		onFrame,
		resize(rect: DOMRect) {
			bounds = rect;
			frame = stage.getBoundingClientRect();
			orbit.aspect = frame.width / frame.height;
		},
		update(dt: number, reduced: boolean, distance: number) {
			position = reduced
				? Number(!leaving)
				: THREE.MathUtils.clamp(position + (leaving ? -dt : dt) / 0.96, 0, 1);
			const previous = state.progress;
			state.progress = smooth(position);
			state.returned = leaving && position === 0;
			const clearing = follow(clarity, targetClarity, 9, dt, reduced);
			// Pause the spring on exit. The return curve closes the gaps by the halfway point.
			const spreading = !leaving && follow(spread, targetSpread, 4.2, dt, reduced);
			state.spread = spread.value * smooth((position - 0.5) / 0.5);
			state.clarity = card.clarity * THREE.MathUtils.lerp(1, clarity.value, state.progress);
			card.setSpread(state.spread);
			const framing = 1 - (1 - state.spread) ** 2;
			const moving = view.update(dt, framing, reduced);
			compose(distance, previous);
			return position < 1 || leaving || spreading || clearing || moving;
		},
		setLeaving(value: boolean) {
			leaving = value;
			view.setEnabled(!leaving);
			wake();
		},
		setExploded(value: boolean) {
			targetSpread = Number(value);
			wake();
		},
		setClear(value: boolean) {
			targetClarity = Number(value);
			wake();
		},
		reset: view.reset,
		zoom: view.zoom,
		pan: view.pan,
		dispose: view.dispose
	};
}
export type VaultViewer = ReturnType<typeof createVaultViewer>;
