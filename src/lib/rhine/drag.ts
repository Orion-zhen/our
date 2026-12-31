import { Matrix3, Vector2, Vector3, type Camera } from 'three';
import { damp, LANE_SPACING, ROW_SPACING, type Cell } from '../vault-motion.ts';

/** Freeze the projected tracks at press time for both movement and release velocity. */
export function trackProjection(camera: Camera, width: number, height: number) {
	const origin = new Vector3(0, 0, -2.17).project(camera);
	const projected = (x: number, z: number) => {
		const p = new Vector3(x, 0, z - 2.17).project(camera).sub(origin);
		return { x: (p.x * width) / 2, y: (-p.y * height) / 2 };
	};
	const lane = projected(-LANE_SPACING, 0);
	const row = projected(0, -ROW_SPACING);
	const inverse = new Matrix3().set(lane.x, row.x, 0, lane.y, row.y, 0, 0, 0, 1).invert();
	return (x: number, y: number): Cell => {
		const offset = new Vector2(x, y).applyMatrix3(inverse);
		return { lane: offset.x, row: offset.y };
	};
}

/** Free scrolling first, then a short spring to the nearest resting cell. */
export class ArchiveMomentum {
	value: number;
	velocity: number;
	phase: 'coasting' | 'snapping' | 'idle';
	target: number;
	private readonly friction = 2.4;

	constructor(value: number, velocity: number) {
		this.value = value;
		this.velocity = velocity;
		this.phase = Math.abs(velocity) >= 0.75 ? 'coasting' : 'snapping';
		this.target = Math.round(value);
	}

	step(dt: number, coasting = this.phase === 'coasting') {
		if (coasting) {
			const decay = Math.exp(-this.friction * dt);
			this.value += (this.velocity * (1 - decay)) / this.friction;
			this.velocity *= decay;
			if (Math.abs(this.velocity) < 0.6) {
				this.target = Math.round(this.value + this.velocity / this.friction);
				this.phase = 'snapping';
			}
		} else if (this.phase === 'snapping') {
			damp(this, this.target, 10, dt);
			if (Math.abs(this.value - this.target) < 0.0001 && Math.abs(this.velocity) < 0.005) {
				this.value = this.target;
				this.velocity = 0;
				this.phase = 'idle';
			}
		}
	}
}

/** Both components coast together, preserving the released screen direction. */
export class ArchivePlaneMomentum {
	readonly lane: ArchiveMomentum;
	readonly row: ArchiveMomentum;
	constructor(value: Cell, velocity: Cell) {
		this.lane = new ArchiveMomentum(value.lane, velocity.lane);
		this.row = new ArchiveMomentum(value.row, velocity.row);
	}
	get phase() {
		return this.lane.phase === 'coasting' || this.row.phase === 'coasting'
			? 'coasting'
			: this.lane.phase === 'idle' && this.row.phase === 'idle'
				? 'idle'
				: 'snapping';
	}
	get value(): Cell {
		return { lane: this.lane.value, row: this.row.value };
	}
	get velocity(): Cell {
		return { lane: this.lane.velocity, row: this.row.velocity };
	}
	step(dt: number) {
		const coasting = this.phase === 'coasting';
		this.lane.step(dt, coasting);
		this.row.step(dt, coasting);
	}
}
