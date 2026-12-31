<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { asset } from '$app/paths';
	import type { SoftwarePackage } from '$lib/catalog';
	import type { ViewerFrame } from '$lib/vault-viewer';
	import type { createVaultScene, VaultFrame, ScanOverlay } from '$lib/vault-scene';
	let {
		packages,
		selected,
		hovered,
		opened,
		skipReveal,
		reduced,
		expanded,
		onselect,
		onhover,
		onnavigate,
		onframe,
		onstatus,
		readingStage,
		phase,
		number
	} = $props<{
		packages: SoftwarePackage[];
		selected: string;
		hovered: string;
		opened: boolean;
		skipReveal: boolean;
		reduced: boolean;
		expanded: boolean;
		onselect: (id: string, open: boolean) => void;
		onhover: (id: string) => void;
		onnavigate: (direction: number) => void;
		onframe: (frame: VaultFrame) => void;
		onstatus: (status: 'loading' | 'ready' | 'unavailable') => void;
		readingStage: HTMLDivElement;
		phase: VaultFrame['phase'];
		number: number;
	}>();
	let canvas: HTMLCanvasElement;
	let pin: HTMLDivElement;
	let scan = $state.raw<ScanOverlay | null>(null);
	export function observe(stage: HTMLElement, onFrame: (frame: ViewerFrame) => void) {
		return controller!.observe(stage, onFrame);
	}
	export function cancelDrag() {
		controller?.cancelPointer();
	}
	let interrupted = false;
	export function skipArrival() {
		interrupted = true;
	}
	let controller = $state<Awaited<ReturnType<typeof createVaultScene>>>();
	let status = $state<'loading' | 'ready' | 'unavailable'>('loading');
	onMount(() => {
		const lifecycle = new AbortController();
		void import('$lib/vault-scene')
			.then(({ createVaultScene }) => {
				if (lifecycle.signal.aborted) return;
				return createVaultScene(
					canvas,
					{
						modelUrl: asset('/models/archive-assembly.glb'),
						engaged: () => interrupted,
						onSelect: onselect,
						onHover: onhover,
						onNavigate: onnavigate,
						onFrame: onframe,
						onScan: (value) => (scan = value),
						pin,
						readingStage
					},
					lifecycle.signal
				);
			})
			.then((value) => {
				if (!value) return;
				if (lifecycle.signal.aborted) {
					value.dispose();
					return;
				}
				controller = value;
				status = 'ready';
			})
			.catch((error) => {
				if (lifecycle.signal.aborted) return;
				console.error('三维介质库无法初始化', error);
				status = 'unavailable';
			});
		const lost = () => {
			status = 'unavailable';
			controller?.deactivate();
		};
		canvas.addEventListener('webglcontextlost', lost);
		return () => {
			lifecycle.abort();
			canvas.removeEventListener('webglcontextlost', lost);
			controller?.dispose();
		};
	});
	$effect(() => {
		onstatus(status);
	});
	$effect(() => {
		controller?.setReduced(reduced);
	});
	$effect(() => {
		controller?.setContent(packages, selected, opened, expanded);
		if (!expanded && opened && skipReveal) controller?.reveal();
	});
	$effect(() => {
		if (!expanded) controller?.setHover(hovered);
	});
</script>

<svelte:window onkeydown={skipArrival} onpointerdown={skipArrival} onwheel={skipArrival} />

<div class="vault-canvas" class:scene-ready={status === 'ready'}>
	<canvas
		bind:this={canvas}
		aria-hidden="true"
		class:interactive={status === 'ready' && (!opened || phase !== 'lifting')}
		class:pointing={!opened && !!hovered}
	></canvas>
	<div
		class="index-pin"
		bind:this={pin}
		class:tracking={!!selected && !opened && phase === 'locating'}
		class:locked={!!selected && !opened && phase === 'indexed'}
		aria-hidden="true"
	>
		<svg width="72" height="62" viewBox="0 0 72 62" fill="none">
			<path d="M2 6H30L66 56" pathLength="1" />
			<circle cx="66" cy="56" r="5" fill="var(--paper)" />
			<circle cx="66" cy="56" r="2" fill="var(--accent)" stroke="none" />
		</svg>
		<span>NO.{String(number).padStart(3, '0')}</span>
	</div>
	{#if scan && !reduced && !skipReveal}
		<svg
			class="scan-overlay"
			aria-hidden="true"
			out:fade={{ duration: reduced ? 0 : 120 }}
			style:opacity={scan.opacity}
		>
			<g opacity={scan.markers}>
				{#each scan.corners as [x, y], i}
					<path
						d="M0 11V0H11"
						transform={`translate(${x} ${y}) scale(${i % 2 ? -1 : 1} ${i > 1 ? -1 : 1})`}
					/>
				{/each}
			</g>
			{#each scan.intervals as [start, end]}
				<line
					x1={scan.from[0] + (scan.to[0] - scan.from[0]) * start}
					y1={scan.from[1] + (scan.to[1] - scan.from[1]) * start}
					x2={scan.from[0] + (scan.to[0] - scan.from[0]) * end}
					y2={scan.from[1] + (scan.to[1] - scan.from[1]) * end}
				/>
			{/each}
			<circle
				cx={(scan.from[0] + scan.to[0]) / 2}
				cy={(scan.from[1] + scan.to[1]) / 2}
				r={4 + 8 * (1 - scan.point)}
				opacity={scan.point}
			/>
		</svg>
	{/if}
</div>

<style>
	.vault-canvas {
		position: absolute;
		inset: 0;
	}
	canvas {
		width: 100%;
		height: 100%;
		display: block;
		opacity: 0;
		touch-action: none;
	}
	canvas.interactive {
		cursor: grab;
	}
	canvas.pointing {
		cursor: pointer;
	}
	canvas.interactive:active {
		cursor: grabbing;
	}
	.index-pin {
		position: absolute;
		left: 0;
		top: 0;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.14s;
		color: var(--accent);
	}
	.index-pin.locked,
	.index-pin.tracking {
		opacity: calc(1 - var(--detach));
		transition-duration: 0.42s;
	}
	.index-pin svg {
		position: absolute;
		width: clamp(2.8rem, 9svh, 4.5rem);
		height: auto;
		translate: -91.67% -90.32%;
		stroke: currentColor;
	}
	.index-pin path {
		stroke-dasharray: 1;
		stroke-dashoffset: -1;
		transition: stroke-dashoffset 240ms var(--ease);
	}
	.locked path {
		stroke-dashoffset: 0;
		transition-duration: 460ms;
	}
	.index-pin span {
		opacity: 0;
		translate: 0.6rem 0;
		transition:
			opacity 140ms,
			translate 250ms var(--ease);
		position: absolute;
		right: min(2.8rem, 9vw);
		bottom: clamp(2.25rem, 7.25svh, 3.625rem);
		padding: 3px 6px;
		letter-spacing: 0.09em;
		font: 10px var(--mono);
		color: #fff;
		background: var(--accent);
	}
	.locked span {
		opacity: 1;
		translate: 0;
		transition-delay: 100ms;
	}
	.tracking circle:last-child {
		filter: drop-shadow(0 0 3px var(--accent));
	}
	.scan-overlay {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		fill: none;
		stroke: var(--accent);
		stroke-width: 1.5;
	}
	.scan-overlay line,
	.scan-overlay circle {
		filter: drop-shadow(0 0 2px var(--accent));
	}
	.scan-overlay line {
		stroke: #fff2ce;
	}
	.scan-overlay circle {
		fill: #fff5d7;
	}
</style>
