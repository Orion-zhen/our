import { createTimeline } from 'animejs/timeline';

// The scan stays on the cover even when the user rotates the cassette.
export const SCAN_FROM = [-1.6, 0.5] as const;
export const SCAN_TO = [1.98, 3.24] as const;
export const SCAN_CORNERS = [
	[-2.27, 3.47],
	[2.27, 3.47],
	[-2.27, 0.23],
	[2.27, 0.23]
] as const;

const join = 90,
	connected = 1120,
	retract = 2020,
	reveal = 2910;

export class DecryptionController {
	private tracks = { lock: 0, grow: 0, collapse: 0, flash: 0, clear: 0 };
	private timeline = createTimeline({ autoplay: false })
		.add(this.tracks, { lock: 1, duration: 300, ease: 'outQuad' }, 0)
		.add(this.tracks, { grow: 1, duration: connected - join, ease: 'inOutCubic' }, join)
		.add(this.tracks, { collapse: 1, duration: reveal - retract, ease: 'inOutCubic' }, retract)
		.add(this.tracks, { flash: 1, duration: 180, ease: 'inQuad' }, reveal - 220)
		.add(this.tracks, { clear: 1, duration: 640, ease: 'outQuad' }, reveal);
	private state: 'inactive' | 'waiting' | 'playing' = 'inactive';
	private exposure = 1;

	get opacity() {
		return this.exposure * this.exposure * (3 - 2 * this.exposure);
	}
	get clarity() {
		return this.tracks.clear * this.opacity;
	}

	get phase() {
		const time = this.timeline.currentTime;
		if (time < join) return 'waiting';
		if (time < connected) return 'joining';
		if (time < retract) return 'connected';
		if (time < reveal) return 'retracting';
		return this.timeline.progress < 1 ? 'revealing' : 'clear';
	}

	get frame() {
		const { lock, grow, collapse, flash, clear } = this.tracks;
		const intervals: [number, number][] = [];
		if (grow > 0 && grow < 1) intervals.push([0, grow / 2], [1 - grow / 2, 1]);
		else if (grow === 1 && collapse < 1) intervals.push([collapse / 2, 1 - collapse / 2]);
		return {
			phase: this.phase,
			opacity: this.opacity,
			intervals,
			markers: lock * (1 - collapse),
			point: flash * (1 - clear)
		};
	}

	enter() {
		this.state = 'waiting';
	}
	leave() {
		this.state = 'inactive';
	}
	select() {
		this.leave();
		this.timeline.seek(0);
		this.exposure = 1;
	}
	finish() {
		this.state = 'playing';
		this.timeline.seek(this.timeline.duration);
		this.exposure = 1;
	}
	update(dt: number, ready: boolean, reduced: boolean) {
		if (this.state === 'inactive') {
			if (this.timeline.progress > 0) {
				this.exposure = Math.max(0, this.exposure - dt / 0.36);
				if (reduced || !this.exposure) this.select();
			}
			return;
		}
		if (reduced) return this.finish();
		this.exposure = Math.min(1, this.exposure + dt / 0.36);
		if (this.state === 'waiting') {
			if (ready) this.state = 'playing';
		} else if (this.phase !== 'clear') {
			// Anime.js rounds currentTime to milliseconds. Advance fractional frames via progress.
			this.timeline.progress += (dt * 1000) / this.timeline.duration;
		}
	}
}
