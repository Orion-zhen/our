import {
	createGesture,
	dragAction,
	wheelAction,
	type FullGestureState
} from '@use-gesture/vanilla';
import * as THREE from 'three';
import type { SoftwarePackage } from './catalog';
import { FrameClock } from './frame-clock';
import { loadVaultModel, type VaultCard } from './vault-model';
import { createVaultRenderer } from './vault-renderer';
import { createVaultViewer, type ViewerFrame, type VaultViewer } from './vault-viewer';
import { ArchiveVisibility } from './rhine/visibility';
import { ArchivePlaneMomentum, trackProjection } from './rhine/drag';
import { SCAN_FROM, SCAN_TO, SCAN_CORNERS } from './rhine/decryption';
import { ArchiveSequence } from './vault-sequence';
import { ArchiveCamera } from './vault-camera';
import {
	LANE_SPACING,
	ROW_SPACING,
	PREVIEW_LIFT,
	INSPECTION_LIFT,
	packageSlot,
	cellKey,
	settleHeight,
	idleWave,
	selectionWave,
	spring,
	advance,
	smooth,
	returnStep,
	type Cell,
	type Spring
} from './vault-motion';

const { clamp } = THREE.MathUtils;
const bindGestures = createGesture([dragAction, wheelAction]);

export interface VaultFrame {
	directory: number;
	number: number;
	info: number;
	clarity: number;
	inspection: 'preview' | 'lifting' | 'ready' | 'aligning';
	phase:
		| 'arrival'
		| 'locating'
		| 'indexed'
		| 'lifting'
		| 'scanning'
		| 'revealing'
		| 'read'
		| 'returning';
}
type Point = [number, number];
export interface ScanOverlay {
	from: Point;
	to: Point;
	corners: Point[];
	opacity: number;
	markers: number;
	point: number;
	intervals: [number, number][];
}
interface MovingCard extends VaultCard {
	index: number;
	cell: Cell;
	lift: Spring;
	hover: number;
	clarity: number;
	rotation: number;
	targetRotation: number;
	returnY: number | null;
}
interface Options {
	modelUrl: string;
	engaged: () => boolean;
	onSelect: (id: string, open: boolean) => void;
	onHover: (id: string) => void;
	onNavigate: (direction: number) => void;
	onFrame: (frame: VaultFrame) => void;
	onScan: (scan: ScanOverlay | null) => void;
	pin: HTMLElement;
	readingStage: HTMLElement;
}

export async function createVaultScene(
	canvas: HTMLCanvasElement,
	options: Options,
	signal: AbortSignal
) {
	const library = await loadVaultModel(options.modelUrl);
	if (signal.aborted) {
		library.dispose();
		throw signal.reason;
	}
	const shot = new ArchiveCamera();
	const camera = shot.camera;
	let rig: ReturnType<typeof createVaultRenderer>;
	try {
		rig = createVaultRenderer(canvas, camera);
	} catch (error) {
		library.dispose();
		throw error;
	}
	const { renderer, scene } = rig;
	const events = new AbortController();
	const floor = new THREE.Mesh(
		new THREE.PlaneGeometry(200, 200),
		new THREE.MeshStandardMaterial({ color: '#d8c9b9', roughness: 0.95 })
	);
	floor.rotation.x = -Math.PI / 2;
	floor.position.y = -4.63;
	floor.receiveShadow = true;
	scene.add(floor);
	const visibility = new ArchiveVisibility();
	const field = library.createField(renderer, scene);
	const drawnCells: Cell[] = [];
	const hidden = new Set<string>();
	const dummy = new THREE.Object3D();
	const cards = new Map<number, MovingCard>();
	let focus: MovingCard | undefined;
	let reindexing = false,
		expanded = false,
		directory = 0;
	const signalX = spring(),
		signalY = spring();
	let viewer: VaultViewer | undefined;
	const aligning: MovingCard[] = [];
	let packages: SoftwarePackage[] = [];
	let slots = new Map<string, number>();
	let selected = '',
		hovered = '',
		opened = false,
		reduced = false;
	let active = true,
		disposed = false,
		running = false;
	const clock = new FrameClock();
	let time = 0,
		lastInteraction = 0;
	let width = 1,
		height = 1;
	let idleGain = 0,
		pulseGain = 1;
	let returning = false,
		skip = false;
	let lastFrame: VaultFrame | undefined;
	let pulses: (Cell & { time: number })[] = [];
	const laneTrack = spring(packageSlot(0).lane),
		rowTrack = spring();
	const laneFocus = spring(laneTrack.value),
		rowFocus = spring();
	const sequence = new ArchiveSequence();
	const { scan } = sequence;
	const projectionPoint = new THREE.Vector3();
	let canInspect = false;

	function ensureCard(index: number) {
		const p = packages[index];
		let card = cards.get(index);
		if (!card) {
			card = {
				...library.createCard(renderer, p.name, index + 1),
				index,
				cell: packageSlot(index),
				lift: spring(),
				hover: 0,
				clarity: 0,
				rotation: 0,
				targetRotation: 0,
				returnY: null
			};
			card.cover.userData.index = index;
			cards.set(index, card);
			scene.add(card.group);
		} else card.setLabel(p.name);
		return card;
	}
	function interact() {
		lastInteraction = time;
		wake();
	}
	function setHover(id: string) {
		if (opened || expanded || reindexing) id = '';
		if (hovered === id) return;
		hovered = id;
		if (id) ensureCard(packages.findIndex((p) => p.filename === id));
		options.onHover(id);
		wake();
	}
	function setContent(next: SoftwarePackage[], id: string, read: boolean, flat: boolean) {
		expanded = flat;
		if (expanded && directory === 1) return;
		const open = read && !flat;
		if (packages !== next) {
			// Finish putting the old index away before assigning its slots to new packages.
			reindexing =
				!reduced &&
				directory < 1 &&
				(reindexing ||
					[...cards.values()].some(
						(card) =>
							card.lift.value > 0.06 &&
							packages[card.index]?.filename !== next[card.index]?.filename
					));
			packages = next;
			slots = new Map(packages.map((_, i) => [cellKey(packageSlot(i)), i]));
			hovered = '';
			cancelPointer();
		}
		const old = focus;
		const index = packages.findIndex((p) => p.filename === id);
		const changed = reindexing || selected !== id || old?.index !== index;
		if (old && (changed || !open)) {
			if (old.rotation !== 0) old.returnY = old.group.position.y;
			old.targetRotation = 0;
		}
		if (changed) {
			selected = id;
			scan.select();
			focus = index === -1 || reindexing ? undefined : ensureCard(index);
			if (focus) {
				if (focus !== old) focus.returnY = null;
				if (old && !reduced && !open) pulses.push({ ...focus.cell, time });
			}
		}
		if (open !== opened || changed) {
			returning = opened && !open && !changed;
			skip = false;
			if (open) scan.enter();
			else scan.leave();
		}
		opened = open;
		if (directory === 1) resize();
		if (open && focus) focus.returnY = null;
		if (open || flat) {
			setHover('');
			cancelPointer();
		}
		interact();
	}
	function fieldHeight(lane: number, row: number) {
		let wave = 0;
		if (pulseGain > 0.001)
			for (const pulse of pulses)
				wave += selectionWave(lane, row, pulse.lane, pulse.row, time - pulse.time);
		return (
			-4.6 +
			settleHeight(lane, row, laneFocus.value, rowFocus.value) +
			sequence.offset(lane - laneFocus.value, row - rowFocus.value) +
			(idleGain > 0.001 ? idleWave(lane, row, time) * idleGain : 0) +
			clamp(wave, -0.6, 0.6) * pulseGain
		);
	}
	function projectOnCover(card: MovingCard, point: readonly [number, number]): [number, number] {
		projectionPoint
			.set(point[0], point[1], 0.26)
			.applyMatrix4(card.cover.matrixWorld)
			.project(camera);
		return [((projectionPoint.x + 1) * width) / 2, ((1 - projectionPoint.y) * height) / 2];
	}
	function publish(locating: boolean, dt: number, instant: boolean) {
		if (focus) {
			const [x, y] = projectOnCover(focus, [-2.06, 3.49]);
			const travel = !instant && !opened && (locating || lastFrame?.phase === 'locating');
			advance(signalX, clamp(x, 0, width), 20, dt, !travel);
			advance(signalY, clamp(y, 0, height), 20, dt, !travel);
			if (travel && Math.hypot(signalX.value - x, signalY.value - y) > 1) locating = true;
			options.pin.style.transform = `translate3d(${signalX.value}px,${signalY.value}px,0)`;
		}
		const inspection =
			focus && focus.returnY !== null
				? 'aligning'
				: canInspect
					? 'ready'
					: opened
						? 'lifting'
						: 'preview';
		const phase = opened
			? !canInspect
				? 'lifting'
				: scan.phase === 'clear'
					? 'read'
					: scan.phase === 'revealing'
						? 'revealing'
						: 'scanning'
			: sequence.arriving
				? 'arrival'
				: returning || reindexing
					? 'returning'
					: locating
						? 'locating'
						: 'indexed';
		const { info } = sequence.arrival;
		const number = focus && !locating ? focus.index + 1 : (lastFrame?.number ?? 0);
		const clarity = Math.round((focus?.clarity ?? 0) * 1000) / 1000;
		if (
			lastFrame?.phase !== phase ||
			lastFrame.directory !== directory ||
			lastFrame.number !== number ||
			lastFrame.inspection !== inspection ||
			lastFrame.info !== info ||
			lastFrame.clarity !== clarity
		) {
			lastFrame = { phase, inspection, info, clarity, number, directory };
			options.onFrame(lastFrame);
		}
		const cover = focus;
		if (cover && scan.phase !== 'clear' && (canInspect || scan.phase !== 'waiting')) {
			options.onScan({
				...scan.frame,
				from: projectOnCover(cover, SCAN_FROM),
				to: projectOnCover(cover, SCAN_TO),
				corners: SCAN_CORNERS.map((point) => projectOnCover(cover, point))
			});
		} else options.onScan(null);
	}

	function render(now: number) {
		if (disposed) return;
		const dt = clock.step(now);
		time += dt;
		const instant = reduced || skip || (!lastFrame && expanded);
		skip = false;
		if (reindexing && (instant || [...cards.values()].every((card) => card.lift.value < 0.06))) {
			reindexing = false;
			const index = packages.findIndex((p) => p.filename === selected);
			if (index !== -1) focus = ensureCard(index);
		}
		const engaged = expanded || opened || options.engaged();
		const intro = sequence.advanceIntro(dt, instant, engaged);
		if (intro) canvas.style.opacity = String(intro.light);
		if (momentum) {
			momentum.step(dt);
			applyTrack(momentum.value.lane, momentum.value.row);
			if (momentum.phase === 'idle') momentum = null;
		}
		if (focus) {
			const align = instant || directory === 1;
			advance(laneFocus, focus.cell.lane, 6, dt, align);
			advance(rowFocus, focus.cell.row, 6, dt, align);
			if (!drag?.motion && !momentum) {
				advance(laneTrack, focus.cell.lane, 6.6, dt, align);
				advance(rowTrack, focus.cell.row, 6.6, dt, align);
			}
		}
		const locating =
			!!focus &&
			(Math.abs(laneTrack.value - focus.cell.lane) > 0.045 ||
				Math.abs(rowTrack.value - focus.cell.row) > 0.1);
		if (instant) directory = Number(expanded);
		else if (!expanded || (!locating && !reindexing && !returning))
			directory = clamp(directory + (expanded ? dt : -dt) / 0.9, 0, 1);
		if (instant || expanded) pulses.length = 0;
		while (pulses.length && time - pulses[0].time > 3.2) pulses.shift();
		aligning.length = 0;
		for (const card of cards.values()) if (card.returnY !== null) aligning.push(card);
		const idle =
			!intro &&
			!instant &&
			!opened &&
			!expanded &&
			sequence.detail < 0.01 &&
			!aligning.length &&
			time - lastInteraction > 2.5;
		const ease = (value: number, target: number, rate: number) =>
			instant ? target : THREE.MathUtils.damp(value, target, rate, dt);
		idleGain = ease(idleGain, Number(idle), idle ? 0.65 : 5);
		pulseGain = ease(pulseGain, opened || aligning.length || instant ? 0 : 1, 9);
		for (const card of cards.values()) {
			const chosen = card === focus;
			card.rotation =
				chosen && opened
					? ease(card.rotation, card.targetRotation, 9)
					: returnStep(card.rotation, dt, instant);
			const base = fieldHeight(card.cell.lane, card.cell.row);
			if (card.returnY !== null && card.rotation !== 0) {
				card.lift.value = card.returnY - base;
				card.lift.velocity = 0;
			} else {
				card.returnY = null;
				const blocked =
					!instant &&
					aligning.some(
						(c) =>
							c !== card &&
							c.returnY !== null &&
							c.cell.lane === card.cell.lane &&
							Math.abs(c.cell.row - card.cell.row) < 5
					);
				const preview = intro && !engaged ? intro.lift : PREVIEW_LIFT;
				const extract = chosen && opened && directory === 0;
				advance(
					card.lift,
					!chosen || blocked ? 0 : extract ? INSPECTION_LIFT : preview * (1 - smooth(directory)),
					extract ? 5 : intro ? 12 : 6,
					dt,
					instant || directory === 1
				);
			}
			const highlighting = packages[card.index]?.filename === hovered && !chosen;
			card.hover = ease(card.hover, highlighting ? 0.32 : 0, 14);
			card.group.position.set(
				(card.cell.lane - laneTrack.value) * LANE_SPACING,
				base + card.lift.value + card.hover,
				(card.cell.row - rowTrack.value) * ROW_SPACING - 2.17
			);
			const quality = smooth(card.lift.value / PREVIEW_LIFT);
			const slope =
				fieldHeight(card.cell.lane, card.cell.row + 0.5) -
				fieldHeight(card.cell.lane, card.cell.row - 0.5);
			card.group.rotation.set(
				slope * 0.024 * (1 - sequence.detail) * (1 - quality),
				card.rotation,
				0
			);
			if (!chosen) {
				card.clarity = ease(card.clarity, 0, 9);
				card.setAppearance(quality, card.clarity);
			}
			if (
				!chosen &&
				!highlighting &&
				card.lift.value < 0.0001 &&
				card.hover < 0.0001 &&
				card.rotation === 0
			) {
				scene.remove(card.group);
				card.dispose();
				cards.delete(card.index);
			}
		}
		sequence.follow(
			dt,
			focus?.lift.value ?? 0,
			opened,
			aligning.some((card) => card.returnY !== null),
			instant
		);
		const { detail, arrival } = sequence;
		if (returning && focus && detail < 0.08 && focus.lift.value < PREVIEW_LIFT + 0.15) {
			returning = false;
			if (!instant && !expanded) pulses.push({ ...focus.cell, time });
		}
		const fog = scene.fog as THREE.Fog;
		const drift = Math.tanh(laneTrack.velocity * 0.09 + rowTrack.velocity * 0.025);
		const retreat = smooth((directory - 0.35) / 0.65);
		const actualDistance = shot.update(detail, arrival.approach, drift, fog, retreat);
		let neighborTop = -Infinity;
		if (focus && opened) {
			for (let row = focus.cell.row - 5; row <= focus.cell.row + 5; row++)
				if (row !== focus.cell.row)
					neighborTop = Math.max(neighborTop, fieldHeight(focus.cell.lane, row) + 3.76);
			for (const card of cards.values())
				if (
					card !== focus &&
					card.cell.lane === focus.cell.lane &&
					Math.abs(card.cell.row - focus.cell.row) <= 5
				)
					neighborTop = Math.max(neighborTop, card.group.position.y + 3.76);
		}
		canInspect =
			!!focus &&
			opened &&
			!locating &&
			detail > 0.9 &&
			pulseGain < 0.01 &&
			focus.group.position.y - neighborTop > 0.3;
		scan.update(viewer ? dt * 5 : dt, canInspect, instant);
		if (focus) focus.clarity = Math.max(scan.clarity, ease(focus.clarity, 0, 9));
		if (directory === 1) {
			publish(locating, dt, true);
			if (expanded) pause();
			return;
		}
		const observing = viewer?.update(dt, reduced, actualDistance);
		const cells =
			viewer?.state.progress === 1
				? []
				: visibility.update(
						camera,
						fog.far,
						laneTrack.value * LANE_SPACING,
						-rowTrack.value * ROW_SPACING - 2.17
					);
		field.reserve(cells.length);
		hidden.clear();
		for (const card of cards.values()) hidden.add(cellKey(card.cell));
		drawnCells.length = 0;
		for (const cell of cells) {
			if (hidden.has(cellKey(cell))) continue;
			const x = (cell.lane - laneTrack.value) * LANE_SPACING;
			const y = fieldHeight(cell.lane, cell.row);
			const z = (cell.row - rowTrack.value) * ROW_SPACING - 2.17;
			if (!visibility.intersects(x, y, z)) continue;
			dummy.position.set(x, y, z);
			dummy.rotation.x =
				(fieldHeight(cell.lane, cell.row + 0.5) - fieldHeight(cell.lane, cell.row - 0.5)) *
				0.024 *
				(1 - detail);
			dummy.updateMatrix();
			field.setMatrixAt(drawnCells.length, dummy.matrix);
			drawnCells.push(cell);
		}
		field.commit(drawnCells.length);
		focus?.group.updateMatrixWorld();
		if (focus)
			focus.setAppearance(
				smooth(focus.lift.value / PREVIEW_LIFT),
				viewer?.state.clarity ?? focus.clarity
			);
		publish(locating, dt, instant);
		let focal = actualDistance;
		if (focus) {
			if (directory > 0) {
				const row = document.querySelector('.flat-view .package-row.selected')!;
				shot.dockLabel(
					focus.label,
					row.getBoundingClientRect(),
					canvas.getBoundingClientRect(),
					directory
				);
				focus.label.getWorldPosition(projectionPoint);
			} else
				projectionPoint.copy(focus.group.position).addScaledVector(THREE.Object3D.DEFAULT_UP, 2);
			focal = -projectionPoint.applyMatrix4(camera.matrixWorldInverse).z;
		}
		const light = arrival.light + idleGain * 0.045 * Math.sin((time * Math.PI) / 5);
		rig.render(detail, focal, light, viewer?.state.progress ?? retreat);
		if (viewer) {
			viewer.onFrame(viewer.state);
			if (viewer.state.returned) releaseViewer();
		}
		if (
			reduced ||
			(!observing &&
				focus &&
				canInspect &&
				focus.clarity === 1 &&
				detail === 1 &&
				Math.abs(focus.rotation - focus.targetRotation) < 0.0001 &&
				Math.abs(focus.lift.velocity) < 0.001 &&
				cards.size === 1)
		)
			pause();
	}
	function releaseViewer() {
		if (!viewer) return;
		observer.unobserve(viewer.stage);
		viewer.dispose();
		viewer = undefined;
	}
	function wake() {
		if (running || !active || disposed || document.hidden || (expanded && directory === 1)) return;
		clock.reset();
		running = true;
		renderer.setAnimationLoop(render);
	}
	function pause() {
		running = false;
		renderer.setAnimationLoop(null);
	}
	function resize() {
		if (!active || (expanded && directory === 1)) return;
		const rect = canvas.getBoundingClientRect();
		const stage = options.readingStage.getBoundingClientRect();
		if (!rect.width || !rect.height || !stage.width || !stage.height) return;
		if (width !== rect.width || height !== rect.height) {
			width = rect.width;
			height = rect.height;
			rig.resize(width, height);
		}
		viewer?.resize(rect);
		stage.x -= rect.x;
		stage.y -= rect.y;
		shot.resize(width, height, stage, opened);
		wake();
	}
	const observer = new ResizeObserver(resize);
	observer.observe(canvas);
	observer.observe(options.readingStage);
	const raycaster = new THREE.Raycaster(),
		pointer = new THREE.Vector2();
	function pick({ clientX, clientY }: PointerEvent) {
		const rect = canvas.getBoundingClientRect();
		pointer.set(((clientX - rect.left) / width) * 2 - 1, (-(clientY - rect.top) / height) * 2 + 1);
		raycaster.setFromCamera(pointer, camera);
		const cardHit = raycaster.intersectObjects(
			[...cards.values()].map((c) => c.cover),
			false
		)[0];
		field.cover.computeBoundingSphere();
		const fieldHit = raycaster.intersectObject(field.cover, false)[0];
		if (cardHit && (!fieldHit || cardHit.distance <= fieldHit.distance + 0.01))
			return packages[cardHit.object.userData.index]?.filename ?? '';
		if (fieldHit?.instanceId !== undefined) {
			const index = slots.get(cellKey(drawnCells[fieldHit.instanceId]));
			if (index !== undefined) return packages[index].filename;
		}
		return '';
	}
	let momentum: ArchivePlaneMomentum | null = null;
	let drag: {
		start: Cell;
		project: ReturnType<typeof trackProjection>;
		motion?: FullGestureState<'drag'>;
		tap: boolean;
		cancel: () => void;
	} | null = null;
	function cancelPointer() {
		drag?.cancel();
		drag = null;
		momentum = null;
	}
	function applyTrack(lane: number, row: number) {
		laneTrack.value = clamp(lane, -2, 2);
		rowTrack.value = clamp(row, 0, Math.max(0, Math.ceil(packages.length / 5) - 1));
		laneTrack.velocity = rowTrack.velocity = 0;
		if (!packages.length) return;
		const index = clamp(
			Math.round(rowTrack.value) * 5 + Math.round(laneTrack.value) + 2,
			0,
			packages.length - 1
		);
		if (packages[index].filename !== selected) options.onSelect(packages[index].filename, false);
		interact();
	}
	let wheelTotal = 0,
		wheelTime = 0;
	const gestures = bindGestures(
		canvas,
		{
			onPointerDown({ event }) {
				if (!event.isPrimary || event.button !== 0) cancelPointer();
			},
			onPointerMove({ event, dragging }) {
				if (!dragging && !opened) setHover(pick(event));
			},
			onPointerLeave({ dragging }) {
				if (!dragging) setHover('');
			},
			onDragStart({ cancel }) {
				if (opened && !canInspect) return;
				drag = {
					start: { lane: laneTrack.value, row: rowTrack.value },
					project: trackProjection(camera, width, height),
					tap: !momentum,
					cancel
				};
				momentum = null;
			},
			onDrag(state) {
				if (!drag) return;
				interact();
				if (state.last) return;
				const { movement, delta } = state;
				if (opened) {
					if (canInspect && focus)
						focus.targetRotation = clamp(focus.targetRotation + delta[0] * 0.004, -0.8, 0.8);
					return;
				}
				const distance = Math.hypot(...movement);
				if (distance > 7) drag.tap = false;
				if (!drag.motion && distance < 10) return;
				if (delta[0] || delta[1]) drag.motion = state;
				setHover('');
				const offset = drag.project(...movement);
				applyTrack(drag.start.lane + offset.lane, drag.start.row + offset.row);
			},
			onDragEnd({ event }) {
				const current = drag;
				drag = null;
				if (!current || opened || event.type !== 'pointerup') return;
				if (current.tap) {
					const id = pick(event as PointerEvent);
					if (id) options.onSelect(id, id === selected);
				} else if (current.motion && !reduced) {
					const { velocity, direction, timeStamp } = current.motion;
					const scale = event.timeStamp - timeStamp > 80 ? 0 : 1000;
					momentum = new ArchivePlaneMomentum(
						{ lane: laneTrack.value, row: rowTrack.value },
						current.project(velocity[0] * direction[0] * scale, velocity[1] * direction[1] * scale)
					);
				}
			},
			onWheel({ event, delta: [x, y], last }) {
				if (last || opened || event.ctrlKey || Math.abs(x) > Math.abs(y)) return;
				event.preventDefault();
				momentum = null;
				if (event.timeStamp - wheelTime > 180 || y * wheelTotal < 0) wheelTotal = 0;
				wheelTime = event.timeStamp;
				wheelTotal += event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? event.deltaY * height : y;
				const steps = clamp(Math.trunc(wheelTotal / 100), -3, 3);
				if (steps) {
					setHover('');
					wheelTotal -= steps * 100;
					options.onNavigate(steps);
				}
			}
		},
		{
			drag: { pointer: { keys: false } },
			wheel: { eventOptions: { passive: false } }
		}
	);
	const listen = { signal: events.signal };
	document.addEventListener(
		'visibilitychange',
		() => {
			cancelPointer();
			if (document.hidden) pause();
			else wake();
		},
		listen
	);
	window.addEventListener('blur', cancelPointer, listen);
	resize();
	return {
		setContent,
		setHover,
		cancelPointer,
		observe(stage: HTMLElement, onFrame: (frame: ViewerFrame) => void) {
			cancelPointer();
			viewer = createVaultViewer(stage, focus!, camera, scene.fog as THREE.Fog, wake, onFrame);
			observer.observe(stage);
			resize();
			return viewer;
		},
		setReduced(value: boolean) {
			reduced = value;
			if (value) cancelPointer();
			wake();
		},
		deactivate() {
			active = false;
			releaseViewer();
			cancelPointer();
			pause();
		},
		reveal() {
			skip = true;
			wake();
		},
		dispose() {
			disposed = true;
			pause();
			gestures.destroy();
			events.abort();
			releaseViewer();
			observer.disconnect();
			for (const card of cards.values()) card.dispose();
			field.dispose();
			floor.geometry.dispose();
			floor.material.dispose();
			library.dispose();
			rig.dispose();
		}
	};
}
