import CameraControls from 'camera-controls';
import {
	Box3,
	Matrix4,
	Quaternion,
	Raycaster,
	Sphere,
	Spherical,
	Vector2,
	Vector3,
	Vector4,
	type PerspectiveCamera
} from 'three';

CameraControls.install({
	THREE: { Vector2, Vector3, Vector4, Quaternion, Matrix4, Spherical, Box3, Sphere, Raycaster }
});

const home = new Vector3(7.2, 3.8, 12);
const panRadius = 5;

export function createViewerCamera(
	camera: PerspectiveCamera,
	stage: HTMLElement,
	wake: () => void
) {
	camera.position.set(-0.277, 0.238, 0.931).setLength(home.length());
	const controls = new CameraControls(camera);
	const homeSpan = 2 * home.length() * Math.tan((camera.fov * Math.PI) / 360);
	controls.minDistance = 5;
	controls.maxDistance = 28;
	controls.dollyDragInverted = true;
	// Pan parallel to the screen so orbiting cannot turn a pan into a dolly.
	controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_OFFSET;
	controls.touches.three = CameraControls.ACTION.TOUCH_OFFSET;
	const offset = new Vector3();
	const orbit = new Spherical();
	let returning = false;
	let dragAction: number;

	function goHome() {
		returning = true;
		controls.setLookAt(home.x, home.y, home.z, 0, 0, 0, true);
		controls.normalizeRotations();
		controls.setFocalOffset(0, 0, 0, true);
	}
	function interrupt() {
		if (!returning) return;
		returning = false;
		// stop() snaps to the destination. Take over at the displayed pose instead.
		controls.rotateTo(controls.azimuthAngle, controls.polarAngle);
		controls.dollyTo(controls.distance);
		controls.getFocalOffset(offset, false);
		controls.setFocalOffset(offset.x, offset.y, 0);
		controls.update(0);
	}
	function onControl() {
		controls.getFocalOffset(offset);
		if (offset.lengthSq() > panRadius ** 2) {
			offset.setLength(panRadius);
			controls.setFocalOffset(offset.x, offset.y, 0, true);
		}
		wake();
	}
	function dolly(scale: number) {
		controls.dollyTo(controls.getSpherical(orbit).radius * scale, true);
		wake();
	}
	function pointerDown(event: PointerEvent) {
		const swap = event.ctrlKey || event.shiftKey || event.metaKey;
		const { ROTATE, OFFSET } = CameraControls.ACTION;
		controls.mouseButtons.left = swap ? OFFSET : ROTATE;
		controls.mouseButtons.right = swap ? ROTATE : OFFSET;
		interrupt();
	}
	function pointerMove() {
		const action = controls.currentAction;
		if (action === CameraControls.ACTION.NONE) return;
		interrupt();
		// Lifting one finger pauses dragging until update(), without firing controlend.
		if (dragAction !== action) {
			dragAction = action;
			controls.update(0);
		}
	}
	function wheel(event: WheelEvent) {
		interrupt();
		if (!event.ctrlKey) return;
		// Trackpad pinch otherwise changes optical zoom, which is reserved for portrait framing.
		event.preventDefault();
		event.stopImmediatePropagation();
		dolly(Math.exp(event.deltaY * 0.005));
	}
	stage.addEventListener('pointerdown', pointerDown);
	stage.ownerDocument.addEventListener('pointermove', pointerMove);
	stage.addEventListener('wheel', wheel, { passive: false });
	controls.connect(stage);
	controls.addEventListener('controlstart', () => {
		dragAction = controls.currentAction;
		wake();
	});
	controls.addEventListener('control', onControl);
	controls.addEventListener('controlend', wake);
	goHome();

	return {
		update(dt: number, spread: number, reduced: boolean) {
			// Fit the oblique silhouette in the space left by the title and controls.
			const span = Math.max(5.4 + 2.4 * spread, (6.05 + 3.05 * spread) / camera.aspect);
			const zoom = homeSpan / span;
			if (camera.zoom !== zoom) controls.zoomTo(zoom, false);
			if (reduced) controls.stop();
			const moving = controls.update(controls.enabled ? dt : 0) && !reduced;
			if (!moving) returning = false;
			return moving;
		},
		get distance() {
			return controls.distance;
		},
		get focalOffset() {
			return controls.getFocalOffset(offset, false);
		},
		setEnabled(value: boolean) {
			controls.enabled = value;
		},
		reset() {
			goHome();
			wake();
		},
		zoom(direction: number) {
			interrupt();
			dolly(Math.exp(direction * 0.14));
		},
		pan(x: number, y: number) {
			interrupt();
			const step = controls.getSpherical(orbit).radius * 0.025;
			controls.getFocalOffset(offset);
			controls.setFocalOffset(offset.x + x * step, offset.y - y * step, 0, true);
			onControl();
		},
		dispose() {
			stage.removeEventListener('pointerdown', pointerDown);
			stage.ownerDocument.removeEventListener('pointermove', pointerMove);
			stage.removeEventListener('wheel', wheel);
			controls.dispose();
		}
	};
}
