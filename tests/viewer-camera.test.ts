import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { createViewerCamera } from '../src/lib/rhine/viewer-camera.ts';

// camera-controls reads the canvas bounds and listens for drag events on its owner document.
Object.assign(globalThis, {
	DOMRect: class {
		left = 0;
		top = 0;
		width = 1;
		height = 1;
	}
});

const home = new Vector3(7.2, 3.8, 12);
const reading = new Vector3(-0.277, 0.238, 0.931).normalize();

function setup() {
	const camera = new PerspectiveCamera(34, 1, 0.3, 120);
	const canvas = Object.assign(new EventTarget(), {
		ownerDocument: new EventTarget(),
		style: {},
		setAttribute() {},
		removeAttribute() {},
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
	});
	let wakes = 0;
	const view = createViewerCamera(camera, canvas as unknown as HTMLCanvasElement, () => wakes++);
	function drag(dx: number, dy: number, button = 1) {
		const pointer = { pointerType: 'mouse', pointerId: 1, buttons: button, clientX: 0, clientY: 0 };
		canvas.dispatchEvent(Object.assign(new Event('pointerdown'), pointer));
		pointer.clientX += dx;
		pointer.clientY += dy;
		canvas.ownerDocument.dispatchEvent(Object.assign(new Event('pointermove'), pointer));
		canvas.ownerDocument.dispatchEvent(Object.assign(new Event('pointerup'), pointer));
	}
	function wheel(deltaY: number, ctrlKey = false) {
		canvas.dispatchEvent(Object.assign(new Event('wheel'), { deltaY, deltaMode: 0, ctrlKey }));
	}
	function settle(spread = 0) {
		for (let i = 0; i < 600; i++) {
			if (!view.update(1 / 60, spread, false)) return;
		}
		assert.fail('Camera motion did not settle within ten seconds');
	}
	return { camera, view, drag, wheel, settle, wakes: () => wakes };
}

test('entry starts in the reading direction and orbits to the oblique assembly view', () => {
	const { camera, view, settle } = setup();
	assert.equal(view.update(0, 0, false), true);
	assert.ok(camera.position.clone().normalize().distanceTo(reading) < 1e-10);
	view.update(0.1, 0, false);
	assert.ok(camera.position.x > reading.x * home.length() && camera.position.x < home.x);
	assert.ok(Math.abs(camera.position.length() - home.length()) < 1e-10);
	settle();
	assert.ok(camera.position.distanceTo(home) < 1e-10);
	assert.equal(view.update(0, 0, false), false);
});

test('assembly framing fits the available space, survives reset and sleeps', () => {
	const { camera, view, settle } = setup();
	camera.aspect = 0.5;
	settle(1);
	const zoom = camera.zoom;
	function bounds(spread: number) {
		camera.updateMatrixWorld();
		const points = [];
		for (const x of [-2.5, 2.5])
			for (const y of [-1.85, 1.85])
				for (const z of [-2.05 * spread - 0.26, 2.75 * spread + 0.26])
					points.push(new Vector3(x, y, z).project(camera));
		return Math.max(...points.flatMap((point) => [Math.abs(point.x), Math.abs(point.y)]));
	}
	assert.ok(bounds(1) <= 1 && bounds(1) > 0.7);
	view.zoom(-1);
	settle(1);
	view.reset();
	settle(1);
	assert.equal(camera.zoom, zoom);
	assert.ok(camera.position.distanceTo(home) < 1e-10);
	camera.aspect = 1.5;
	settle(1);
	assert.ok(bounds(1) <= 1 && bounds(1) > 0.7);
	settle(0);
	assert.ok(bounds(0) <= 1 && bounds(0) > 0.75);
});

test('zoom accumulates within the distance limits and keyboard pan stays in the focus sphere', () => {
	const { camera, view, settle } = setup();
	settle();
	for (let i = 0; i < 12; i++) view.zoom(-1);
	settle();
	assert.ok(Math.abs(camera.position.length() - 5) < 1e-10);
	for (let i = 0; i < 15; i++) view.zoom(1);
	settle();
	assert.ok(Math.abs(camera.position.length() - 28) < 1e-10);
	const before = camera.position.clone();
	for (let i = 0; i < 10; i++) {
		view.pan(1, 0);
		view.pan(0, 1);
	}
	settle();
	const offset = camera.position.clone().sub(before);
	assert.ok(Math.abs(offset.length() - 5) < 1e-10);
	assert.ok(offset.x > 0 && offset.y > 0);
	view.reset();
	settle();
	assert.ok(camera.position.distanceTo(home) < 1e-10);
});

test('input takes over entry and reset from the displayed pose, not the destination', () => {
	const { camera, view, wheel, settle } = setup();
	view.update(0.08, 0, false);
	const duringEntry = camera.position.clone().normalize();
	wheel(-100);
	settle();
	assert.ok(camera.position.length() < home.length());
	assert.ok(camera.position.clone().normalize().distanceTo(duringEntry) < 1e-10);
	view.reset();
	view.update(0.08, 0, false);
	const duringReset = camera.position.clone();
	view.pan(1, 0);
	settle();
	assert.ok(
		Math.abs(camera.position.distanceTo(duringReset) - duringReset.length() * 0.025) < 1e-10
	);
});

test('reduced motion skips entry, finishes active motion and applies gestures in one frame', () => {
	const { camera, view, drag, wheel } = setup();
	const snap = () => assert.equal(view.update(0, 0, true), false);
	snap();
	const frameZoom = camera.zoom;
	assert.ok(camera.position.distanceTo(home) < 1e-10);
	view.zoom(-1);
	view.update(0.05, 0, false);
	snap();
	assert.ok(Math.abs(camera.position.length() - home.length() * Math.exp(-0.14)) < 1e-10);
	drag(150, 0);
	snap();
	assert.ok(camera.position.x < 0);
	wheel(-5000, true);
	snap();
	assert.ok(Math.abs(camera.position.length() - 5) < 1e-10);
	assert.equal(camera.zoom, frameZoom);
	view.reset();
	snap();
	assert.ok(camera.position.distanceTo(home) < 1e-10);
	assert.equal(view.update(0, 0, false), false);
});

test('drag, wheel and keyboard wake a sleeping camera and disposal detaches gestures', () => {
	const { camera, view, drag, wheel, wakes, settle } = setup();
	settle();
	for (const action of [
		() => drag(50, 10),
		() => wheel(100),
		() => drag(400, 200, 2),
		() => view.pan(-1, 0),
		view.reset
	]) {
		const previous = camera.position.clone();
		const count = wakes();
		action();
		assert.ok(wakes() > count);
		assert.equal(view.update(0, 0, false), true);
		settle();
		assert.ok(camera.position.distanceTo(previous) > 0.01);
	}
	view.dispose();
	const count = wakes();
	wheel(100);
	drag(30, 10);
	assert.equal(wakes(), count);
});
