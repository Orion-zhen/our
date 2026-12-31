// Motion and camera proportions adapted from LBEILC/RhineLabUI, revision ee57797.
// Copyright (c) 2026 LBEILC. MIT license: static/licenses/RhineLabUI.txt.
import * as MathUtils from 'three/src/math/MathUtils.js';

export const CELL_WIDTH = 5;
export const CELL_HEIGHT = 3.7;
export const LANE_SPACING = 5.2;
export const ROW_SPACING = 0.62;
export const ARRAY_SPAN = 7.33;
export const ARRAY_DISTANCE = 140;
export const ARRAY_YAW = MathUtils.degToRad(59);
export const ARRAY_ELEVATION = MathUtils.degToRad(19);
export const PREVIEW_LIFT = 0.88;
export const INSPECTION_LIFT = 4.05;
export const ASSEMBLY_PARTS = [
	{ id: 'fasteners', label: '紧固件', depth: 2.75 },
	{ id: 'cover', label: '透明盖板', depth: 1.85 },
	{ id: 'optical-lenses', label: '折射环组', depth: 0.75 },
	{ id: 'optical-core', label: '光学核心', depth: -0.15 },
	{ id: 'substrate', label: '信息基板', depth: -1.1 },
	{ id: 'carrier', label: '背板与框架', depth: -2.05 }
] as const;
export type AssemblyPart = (typeof ASSEMBLY_PARTS)[number]['id'];
export interface Cell {
	lane: number;
	row: number;
}
export interface Spring {
	value: number;
	velocity: number;
}
export const spring = (value = 0): Spring => ({ value, velocity: 0 });
export const cellKey = ({ lane, row }: Cell) => `${lane}:${row}`;
export const smooth = (value: number) => MathUtils.smootherstep(value, 0, 1);
export function partProgress(spread: number, index: number) {
	const stagger = 0.11;
	const travel = 1 - stagger * (ASSEMBLY_PARTS.length - 1);
	const start = index * stagger;
	return MathUtils.smoothstep(spread, start, start + travel);
}
const bell = (x: number, width: number) => Math.exp(-0.5 * (x / width) ** 2);

export function damp(s: Spring, target: number, rate: number, dt: number) {
	const delta = s.value - target;
	const impulse = s.velocity + rate * delta;
	const decay = Math.exp(-rate * dt);
	s.value = target + (delta + impulse * dt) * decay;
	s.velocity = (s.velocity - rate * impulse * dt) * decay;
}
export function advance(s: Spring, target: number, rate: number, dt: number, reduced: boolean) {
	if (reduced) {
		s.value = target;
		s.velocity = 0;
	} else damp(s, target, rate, dt);
}
export function viewSpan(aspect: number, detail = 0) {
	const span = MathUtils.lerp(ARRAY_SPAN, 5.9, detail);
	const portrait = 8.4 - 2.1 * detail;
	const width = MathUtils.lerp(
		portrait,
		(span * 16) / 9,
		MathUtils.smootherstep(aspect, 0.82, 1.28)
	);
	return Math.max(span, width / aspect);
}
export function packageSlot(index: number): Cell {
	return { lane: (index % 5) - 2, row: Math.floor(index / 5) };
}
export function settleHeight(lane: number, row: number, focusLane: number, focusRow: number) {
	const distance = row - focusRow;
	const envelope = Math.max(-0.42, 2.15 - 0.17 * (Math.sqrt(distance * distance + 1) - 1));
	return envelope * (0.25 + 0.75 * bell(lane - focusLane, 0.55));
}
export function idleWave(lane: number, row: number, time: number) {
	return (
		0.075 * Math.sin((time * Math.PI * 2) / 8 + row * 0.3 - lane * 0.45) +
		0.027 * Math.sin((time * Math.PI * 2) / 13 - row * 0.17 + lane * 0.3)
	);
}
export function selectionWave(
	lane: number,
	row: number,
	originLane: number,
	originRow: number,
	age: number
) {
	if (age < 0 || age > 3.2) return 0;
	const distance = Math.hypot(row - originRow, (lane - originLane) * 2.2);
	return (
		0.8 *
		smooth(age / 0.2) *
		Math.exp(-age * 1.15) *
		Math.cos((distance - age * 8) * 0.58) *
		bell(distance - age * 8, 3.4)
	);
}
export function returnStep(angle: number, dt: number, reduced = false) {
	const next = reduced ? 0 : MathUtils.damp(angle, 0, 7, dt);
	return Math.abs(next) <= 0.001 ? 0 : next;
}
export function detailProgress(lift: number, opening: boolean) {
	return MathUtils.smootherstep(lift, PREVIEW_LIFT, opening ? 3.25 : INSPECTION_LIFT);
}
