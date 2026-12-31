import assert from 'node:assert/strict';
import test from 'node:test';
import { ArchiveSequence } from '../src/lib/vault-sequence.ts';
import { INSPECTION_LIFT, PREVIEW_LIFT } from '../src/lib/vault-motion.ts';

test('the waking front travels out from the selection, then can be skipped permanently', () => {
	const sequence = new ArchiveSequence();
	sequence.advanceIntro(0.2, false);
	assert.ok(sequence.arrival.light > 0 && sequence.arrival.light < 1);
	assert.equal(sequence.arrival.sweep, 0);
	assert.equal(sequence.arrival.approach, 0);
	sequence.advanceIntro(0.6, false);
	assert.ok(sequence.offset(0, 0) > sequence.offset(3, 7));
	assert.ok(sequence.arrival.approach > 0 && sequence.arrival.approach < 1);
	assert.equal(sequence.arrival.lift, 0);
	assert.equal(sequence.arrival.info, 0);
	sequence.advanceIntro(0, true);
	sequence.advanceIntro(0.1, false);
	assert.equal(sequence.arriving, false);
	assert.equal(sequence.offset(12, 25), 0);
	assert.equal(sequence.arrival.approach, 1);
	assert.equal(sequence.arrival.light, 1);
	assert.equal(sequence.arrival.lift, PREVIEW_LIFT);
	assert.equal(sequence.arrival.info, 1);
});

test('arrival and scan keep the same duration on high refresh displays', () => {
	for (const fps of [30, 60, 120, 144]) {
		const sequence = new ArchiveSequence();
		sequence.scan.enter();
		sequence.scan.update(0, true, false);
		for (let i = 0; i < fps * 3.56; i++) {
			sequence.advanceIntro(1 / fps, false);
			sequence.scan.update(1 / fps, true, false);
			if (i + 1 === Math.ceil(fps * 1.5)) {
				assert.ok(sequence.arrival.sweep < 1);
				assert.ok(sequence.arrival.lift > 0 && sequence.arrival.lift < PREVIEW_LIFT);
				assert.equal(sequence.arrival.info, 0);
			}
			if (i + 1 === Math.ceil(fps * 1.9)) {
				assert.equal(sequence.arrival.sweep, 1);
				assert.ok(sequence.arrival.info > 0 && sequence.arrival.info < 1);
			}
			if (i + 1 === Math.ceil(fps * 2.11)) assert.equal(sequence.arriving, false);
		}
		assert.equal(sequence.scan.clarity, 1);
	}
});

test('extraction reverses with momentum and holds framing until the cover is aligned', () => {
	const sequence = new ArchiveSequence();
	sequence.follow(0.08, 3.6, true, false, false);
	const detail = sequence.detail;
	assert.ok(detail > 0 && detail < 1);
	sequence.follow(0.001, 2, false, false, false);
	assert.ok(sequence.detail > detail);
	sequence.follow(0, INSPECTION_LIFT, true, false, true);
	sequence.follow(0.25, 3.8, false, true, false);
	assert.equal(sequence.detail, 1);
	sequence.follow(0.1, PREVIEW_LIFT, false, false, false);
	assert.ok(sequence.detail > 0 && sequence.detail < 1);
	sequence.follow(0, PREVIEW_LIFT, false, false, true);
	assert.equal(sequence.detail, 0);
});
