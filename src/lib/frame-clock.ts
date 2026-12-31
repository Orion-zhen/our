export class FrameClock {
	private previous: number | null = null;

	step(timestamp: number) {
		const elapsed = this.previous === null ? 0 : (timestamp - this.previous) / 1000;
		this.previous = timestamp;
		return elapsed;
	}

	reset() {
		this.previous = null;
	}
}
