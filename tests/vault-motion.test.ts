import assert from 'node:assert/strict';
import test from 'node:test';
import {
	CELL_WIDTH,
	CELL_HEIGHT,
	LANE_SPACING,
	ROW_SPACING,
	ARRAY_DISTANCE,
	ARRAY_YAW,
	ARRAY_ELEVATION,
	viewSpan,
	packageSlot,
	selectionWave,
	damp,
	spring,
	settleHeight,
	idleWave,
	returnStep,
	detailProgress
} from '../src/lib/vault-motion.ts';

test('preserves the reference proportions and compressed perspective', () => {
	assert.equal(CELL_WIDTH, 5);
	assert.equal(CELL_HEIGHT, 3.7);
	assert.equal(LANE_SPACING, 5.2);
	assert.equal(ROW_SPACING, 0.62);
	assert.equal(viewSpan(16 / 9), 7.33);
	assert.ok(-Math.sin(ARRAY_YAW) * Math.cos(ARRAY_ELEVATION) < 0);
	const fov = (2 * Math.atan(viewSpan(16 / 9) / (2 * ARRAY_DISTANCE)) * 180) / Math.PI;
	assert.ok(fov > 2.9 && fov < 3.1);
	assert.ok(viewSpan(0.46) > viewSpan(16 / 9));
});

test('maps an arbitrary real index to unique adjacent slots, not a fixed 24/40-record archive', () => {
	const slots = Array.from({ length: 501 }, (_, i) => packageSlot(i));
	assert.equal(new Set(slots.map((s) => `${s.lane}:${s.row}`)).size, 501);
	assert.deepEqual(slots[0], { lane: -2, row: 0 });
	assert.deepEqual(slots[5], { lane: -2, row: 1 });
});

test('critical damping is frame-rate independent and preserves velocity on reversal', () => {
	const simulate = (fps: number) => {
		const s = spring(0);
		for (let i = 0; i < fps; i++) damp(s, 4.05, 4.2, 1 / fps);
		return s;
	};
	assert.ok(Math.abs(simulate(30).value - simulate(120).value) < 1e-10);
	assert.ok(Math.abs(simulate(2).value - simulate(120).value) < 1e-10);
	const s = spring(0);
	damp(s, 4.05, 4.2, 0.2);
	const before = { ...s };
	damp(s, 0, 4.2, 0.001);
	assert.ok(s.value > before.value, 'a fast reversal retains the outgoing velocity');
	for (let i = 0; i < 600; i++) damp(s, 0, 4.2, 1 / 60);
	assert.ok(Math.abs(s.value) < 1e-10);
});

test('shoulders follow the actual selection and retain lower neighboring crests', () => {
	assert.equal(settleHeight(4, 10, 4, 10), settleHeight(-2, -7, -2, -7));
	assert.ok(settleHeight(4, 10, 4, 10) > settleHeight(3, 10, 4, 10));
	assert.ok(settleHeight(3, 10, 4, 10) > 0.25 * settleHeight(4, 10, 4, 10));
	assert.ok(Math.abs(idleWave(4, 3, 4)) <= 0.102);
});

test('selection emits a bounded travelling crest and trough which settles', () => {
	assert.equal(selectionWave(0, 0, 0, 0, -1), 0);
	assert.equal(selectionWave(0, 0, 0, 0, 0), 0);
	assert.equal(selectionWave(0, 0, 0, 0, 4), 0);
	const heights = Array.from({ length: 30 }, (_, row) => selectionWave(0, row, 0, 0, 0.8));
	assert.ok(heights.some((h) => h > 0.1));
	assert.ok(heights.some((h) => h < 0));
	assert.ok(heights.every((h) => Math.abs(h) <= 0.8));
});

test('camera follows actual lift on return and rotation reaches exact alignment', () => {
	assert.equal(detailProgress(0.4, false), 0);
	assert.equal(detailProgress(4.05, false), 1);
	assert.ok(detailProgress(2, false) > 0);
	assert.equal(detailProgress(0.4, true), 0);
	let angle = 0.8;
	for (let i = 0; i < 120; i++) angle = returnStep(angle, 1 / 60);
	assert.equal(angle, 0);
});
