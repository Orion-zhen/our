import { createTimeline } from 'animejs/timeline';
import { DecryptionController } from './rhine/decryption.ts';
import { advance, detailProgress, PREVIEW_LIFT, smooth, spring } from './vault-motion.ts';

// Both timelines are scrubbed by the renderer's clock. They never run behind a paused scene.
export class ArchiveSequence {
	readonly scan = new DecryptionController();
	readonly arrival = { light: 0, sweep: 0, approach: 0, lift: 0, info: 0 };
	private intro = createTimeline({ autoplay: false })
		.add(this.arrival, { light: 1, duration: 500, ease: 'inOutSine' }, 0)
		.add(this.arrival, { sweep: 1, duration: 1550, ease: 'linear' }, 200)
		.add(this.arrival, { approach: 1, duration: 1550, ease: 'inOutSine' }, 400)
		.add(this.arrival, { lift: PREVIEW_LIFT, duration: 950, ease: smooth }, 1050)
		.add(this.arrival, { info: 1, duration: 450, ease: 'inOutSine' }, 1650);
	private framing = spring();

	get arriving() {
		return this.intro.progress < 1;
	}
	get detail() {
		return this.framing.value;
	}
	advanceIntro(dt: number, skip: boolean, engaged = false) {
		if (!this.arriving) return;
		const duration = engaged ? 360 : this.intro.duration;
		this.intro.progress = skip ? 1 : this.intro.progress + (dt * 1000) / duration;
		return this.arrival;
	}
	offset(lane: number, row: number) {
		if (this.arrival.sweep === 1) return 0;
		const distance = Math.hypot(lane * 0.23, row * 0.06);
		const swell = Math.sin(row * 0.64 + lane * 1.7);
		const drift = Math.sin(row * 0.29 - lane * 1.1);
		const delay = Math.tanh(distance) * (0.32 + 0.08 * swell);
		const t = (this.arrival.sweep - delay) / (0.56 + 0.04 * drift);
		const rise = smooth(t / 0.66);
		const settle = smooth((t - 0.55) / 0.45);
		return -1.15 * (1 - rise) + (0.06 + 0.025 * drift) * (rise - settle);
	}
	follow(dt: number, lift: number, opened: boolean, aligning: boolean, instant: boolean) {
		// A rotated card holds its clearance until it is safe to descend.
		const target = aligning ? 1 : detailProgress(lift, opened);
		advance(this.framing, target, 12, dt, instant);
		if (Math.abs(this.detail - target) < 0.0001 && Math.abs(this.framing.velocity) < 0.001)
			advance(this.framing, target, 12, dt, true);
	}
}
