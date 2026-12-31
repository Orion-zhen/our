import assert from 'node:assert/strict';
import test from 'node:test';
import { DecryptionController } from '../src/lib/rhine/decryption.ts';
import {
	glassRevealAtHeight,
	frostedTransmissionLod,
	FROSTED_ROUGHNESS,
	CLEAR_ROUGHNESS
} from '../src/lib/rhine/glass-reveal.ts';
import { ArchivePlaneMomentum } from '../src/lib/rhine/drag.ts';

test('reading waits for clearance, then joins, holds, retracts and reveals', () => {
	const c = new DecryptionController();
	c.enter();
	c.update(20, false, false);
	assert.equal(c.clarity, 0);
	assert.equal(c.frame.phase, 'waiting');
	c.update(0, true, false);
	c.update(0.5, true, false);
	assert.equal(c.frame.phase, 'joining');
	assert.equal(c.frame.intervals.length, 2);
	c.update(1.4, true, false);
	assert.equal(c.frame.phase, 'connected');
	assert.equal(c.frame.intervals.length, 1);
	c.update(0.9, true, false);
	assert.equal(c.frame.phase, 'retracting');
	assert.equal(c.clarity, 0);
	c.update(1, true, false);
	assert.equal(c.frame.phase, 'clear');
	assert.equal(c.clarity, 1);
});

test('reduced motion and skipping reveal immediately; returning refrosts', () => {
	const c = new DecryptionController();
	c.enter();
	c.update(0, true, true);
	assert.equal(c.clarity, 1);
	c.leave();
	c.update(0.1, false, false);
	assert.ok(c.clarity > 0 && c.clarity < 1);
	c.enter();
	c.finish();
	assert.equal(c.frame.phase, 'clear');
	c.select();
	assert.equal(c.clarity, 0);
});

test('glass clears top-down and both endpoints cover the entire surface', () => {
	for (let h = 0; h <= 1; h += 0.1) {
		assert.equal(glassRevealAtHeight(0, h), 0);
		assert.equal(glassRevealAtHeight(1, h), 1);
	}
	assert.ok(glassRevealAtHeight(0.5, 0.8) > glassRevealAtHeight(0.5, 0.2));
	const c = new DecryptionController();
	c.enter();
	c.update(0, true, false);
	c.update(3.25, true, false);
	assert.ok(c.clarity > 0.5 && c.clarity < 1);
	c.update(0.38, true, false);
	assert.equal(c.clarity, 1);
});

test('seeking, skipping and changing packages do not leak markers into the next scan', () => {
	const c = new DecryptionController();
	for (let i = 0; i < 2; i++) {
		c.enter();
		c.update(0, true, false);
		c.update(1.5, true, false);
		assert.equal(c.frame.markers, 1);
		assert.deepEqual(c.frame.intervals, [[0, 1]]);
		c.finish();
		assert.equal(c.frame.markers, 0);
		assert.equal(c.frame.point, 0);
		c.select();
		assert.equal(c.frame.phase, 'waiting');
		assert.deepEqual(c.frame.intervals, []);
		assert.equal(c.clarity, 0);
	}
});

test('small-view frost does not blur the entire model', () => {
	const small = frostedTransmissionLod(160, 1024, FROSTED_ROUGHNESS);
	const native = frostedTransmissionLod(160, 1024, FROSTED_ROUGHNESS, 0);
	assert.ok(small < native);
	assert.ok(frostedTransmissionLod(160, 1024, CLEAR_ROUGHNESS) < small);
});

test('both drag axes coast together and finish on integer slots', () => {
	const motion = new ArchivePlaneMomentum({ lane: 0.2, row: 2.6 }, { lane: 3, row: 6 });
	motion.step(0.1);
	assert.ok(motion.value.lane > 0.2 && motion.value.row > 2.6);
	for (let i = 0; i < 600; i++) motion.step(1 / 60);
	assert.equal(motion.phase, 'idle');
	assert.equal(motion.value.lane, Math.round(motion.value.lane));
	assert.equal(motion.value.row, Math.round(motion.value.row));
});
