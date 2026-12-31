import {
	Color,
	MathUtils,
	Object3D,
	PerspectiveCamera,
	Quaternion,
	Vector3,
	type Fog
} from 'three';
import type { VaultCard } from './vault-model';
import {
	ARRAY_DISTANCE,
	ARRAY_ELEVATION,
	ARRAY_YAW,
	CELL_HEIGHT,
	INSPECTION_LIFT,
	PREVIEW_LIFT,
	settleHeight,
	smooth,
	viewSpan
} from './vault-motion';

const browse = new Vector3(
	-Math.sin(ARRAY_YAW) * Math.cos(ARRAY_ELEVATION),
	Math.sin(ARRAY_ELEVATION),
	Math.cos(ARRAY_YAW) * Math.cos(ARRAY_ELEVATION)
);
const inspect = new Vector3(-0.277, 0.238, 0.931).normalize();
const orange = new Color('#ad542b');
const baseY = -4.6 + settleHeight(0, 0, 0, 0) + CELL_HEIGHT / 2;

export class ArchiveCamera {
	readonly camera = new PerspectiveCamera(3, 1, 5, 300);
	private origin = new Vector3();
	private destination = new Vector3();
	private direction = new Vector3();
	private right = new Vector3();
	private up = new Vector3();
	private aim = new Vector3();
	private labelRotation = new Quaternion();
	private span = 0;
	private readableSpan = 0;
	private portrait = false;

	resize(width: number, height: number, frame: DOMRect, opened: boolean) {
		const aspect = width / height;
		this.camera.aspect = aspect;
		this.portrait = frame.width > width * 0.7;
		const x = ((width - frame.width) / 2 - frame.left) / height;
		const y = (frame.top + (frame.height - height) / 2) / height;
		const { right, up } = this;
		// Preserve the outgoing composition while the grid reflows for the next shot.
		if (!opened || !this.span) {
			this.span = viewSpan(aspect);
			right.crossVectors(Object3D.DEFAULT_UP, browse).normalize();
			up.crossVectors(browse, right);
			this.origin
				.set(0, baseY + PREVIEW_LIFT, -2.17)
				.addScaledVector(right, x * this.span)
				.addScaledVector(up, (y + (frame.height * 0.12) / height) * this.span);
		}
		if (opened || !this.readableSpan) {
			this.readableSpan = Math.max(
				viewSpan(aspect, 1),
				(CELL_HEIGHT * 1.15 * height) / frame.height,
				(5.5 * height) / frame.width
			);
			right.crossVectors(Object3D.DEFAULT_UP, inspect).normalize();
			up.crossVectors(inspect, right);
			this.destination
				.set(0, baseY + INSPECTION_LIFT, -2.17)
				.addScaledVector(right, x * this.readableSpan)
				.addScaledVector(up, y * this.readableSpan);
		}
	}

	// Fly the cover's actual printed label into the rule beneath its directory row.
	dockLabel(label: VaultCard['label'], row: DOMRect, bounds: DOMRect, progress: number) {
		const lift = smooth(progress / 0.55);
		const fold = smooth((progress - 0.5) / 0.2);
		const width = MathUtils.lerp(176, row.width, fold);
		const height = MathUtils.lerp(82, 1, fold);
		const depth = ARRAY_DISTANCE - 16;
		const unit = (2 * depth * Math.tan(MathUtils.degToRad(this.camera.fov / 2))) / bounds.height;
		const x = row.left + width / 2 - bounds.left - bounds.width / 2;
		const y = row.top + ((1 + fold) * row.height) / 2 - bounds.top - bounds.height / 2;
		const target = this.aim.set(x * unit, -y * unit, -depth).applyMatrix4(this.camera.matrixWorld);
		const parent = label.parent!;
		label.position.lerp(parent.worldToLocal(target), lift);
		parent.getWorldQuaternion(this.labelRotation).invert().multiply(this.camera.quaternion);
		label.quaternion.slerp(this.labelRotation, lift);
		const plane = label.geometry.parameters;
		label.scale.lerp(
			this.direction.set((width * unit) / plane.width, (height * unit) / plane.height, 1),
			lift
		);
		label.material.color.lerp(orange, fold);
		label.material.opacity =
			MathUtils.lerp(label.material.opacity, 1, smooth(progress / 0.18)) *
			(1 - smooth((progress - 0.7) / 0.14));
	}

	update(detail: number, approach: number, drift: number, fog: Fog, retreat: number) {
		const { camera, aim, direction } = this;
		const entry = (1 - approach) * (this.portrait ? 0.5 : 1);
		const span = MathUtils.lerp(this.span, this.readableSpan, detail) * (1 + 0.08 * entry);
		const distance = MathUtils.lerp(ARRAY_DISTANCE, 72, detail);
		direction.lerpVectors(browse, inspect, detail);
		direction.y += 0.04 * entry;
		direction.x += (1 - detail) * drift * 0.045;
		direction.normalize();
		aim.lerpVectors(this.origin, this.destination, detail);
		aim.y += (span + 8) * retreat;
		camera.position.copy(aim).addScaledVector(direction, distance);
		camera.lookAt(aim);
		camera.fov = MathUtils.radToDeg(2 * Math.atan(span / (2 * distance)));
		camera.near = 5;
		camera.clearViewOffset();
		camera.updateMatrixWorld();
		fog.near = distance + MathUtils.lerp(3, 0, detail);
		fog.far = distance + MathUtils.lerp(22, 11, detail);
		return distance;
	}
}
