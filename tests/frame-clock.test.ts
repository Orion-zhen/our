import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameClock } from '../src/lib/frame-clock.ts';
import { advance, spring } from '../src/lib/vault-motion.ts';

test('the first animation timestamp establishes a baseline without advancing motion', () => {
	const clock = new FrameClock();
	assert.equal(clock.step(1200), 0);
	assert.equal(clock.step(1216), 0.016);
	assert.equal(clock.step(1216), 0);
});

test('a late first callback does not run the spring backwards', () => {
	const clock = new FrameClock();
	const receivedAt = 1600;
	const frameTimestamp = 1203;
	const oldElapsed = (frameTimestamp - (receivedAt - 16)) / 1000;
	const oldLift = spring();
	advance(oldLift, 0.4, 4.2, oldElapsed, false);
	assert.ok(oldLift.value > 0.4);
	const lift = spring();
	advance(lift, 0.4, 4.2, clock.step(frameTimestamp), false);
	assert.equal(lift.value, 0);
	assert.equal(lift.velocity, 0);
	advance(lift, 0.4, 4.2, clock.step(receivedAt + 16), false);
	assert.ok(lift.value > 0 && lift.value < 0.4);
});

test('resuming starts a new frame baseline instead of simulating the hidden interval', () => {
	const clock = new FrameClock();
	clock.step(100);
	clock.step(116);
	clock.reset();
	assert.equal(clock.step(10000), 0);
	assert.equal(clock.step(10016), 0.016);
});

test('slow visible frames retain elapsed time rather than turning into slow motion', () => {
	const clock = new FrameClock();
	clock.step(1000);
	assert.equal(clock.step(9000), 8);
});
