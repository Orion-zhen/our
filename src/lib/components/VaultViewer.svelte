<script lang="ts">
	import { onMount } from 'svelte';
	import { ASSEMBLY_PARTS, partProgress } from '$lib/vault-motion';
	import type { VaultViewer, ViewerFrame } from '$lib/vault-viewer';

	let {
		name,
		number,
		reduced,
		observe,
		progress = $bindable(),
		onclose
	}: {
		name: string;
		number: number;
		reduced: boolean;
		observe: (stage: HTMLElement, onFrame: (frame: ViewerFrame) => void) => VaultViewer;
		progress: number;
		onclose: () => void;
	} = $props();
	let dialog: HTMLDialogElement;
	let stage: HTMLDivElement;
	let controller: VaultViewer;
	let leaving = $state(false),
		exploded = $state(false),
		clear = $state(true),
		resetting = $state(false);
	let spread = $state(0),
		clarity = $state(1);

	onMount(() => {
		dialog.showModal();
		controller = observe(stage, (frame) => {
			progress = frame.progress;
			spread = frame.spread;
			clarity = frame.clarity;
			if (frame.returned) {
				dialog.close();
				onclose();
			}
		});
	});
	function leave(value: boolean) {
		leaving = value;
		dialog.closedBy = value ? 'none' : 'closerequest';
		controller.setLeaving(value);
	}
	function reset() {
		controller.reset();
		resetting = !reduced;
	}
	function keyboard(event: KeyboardEvent) {
		if (leaving) return;
		if (event.key === 'Home') reset();
		else if (event.key === '+' || event.key === '=') controller.zoom(-1);
		else if (event.key === '-') controller.zoom(1);
		else if (event.key.startsWith('Arrow'))
			controller.pan(
				event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0,
				event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
			);
		else return;
		event.preventDefault();
	}
</script>

<svelte:window onkeydown={keyboard} />
<dialog
	bind:this={dialog}
	class="viewer-modal"
	class:reduced-motion={reduced}
	style:--observe={progress}
	aria-label="360° 软件匣查看器"
	oncancel={(event) => {
		event.preventDefault();
		leave(true);
	}}
>
	<div
		class="viewer-content"
		data-state={leaving ? 'returning' : progress === 1 ? 'ready' : 'entering'}
		data-spread={spread.toFixed(3)}
		data-clarity={clarity.toFixed(3)}
	>
		<div class="viewer-bar">
			<span class="eyebrow">360° 观察 / {String(number).padStart(3, '0')}</span>
			<button
				class="icon-button"
				aria-label={leaving ? '继续查看软件匣' : '关闭360° 软件匣查看器'}
				onclick={() => leave(!leaving)}>{leaving ? '↗' : '×'}</button
			>
		</div>
		<div class="viewer-title">
			<h2>{name}</h2>
			<p>拖动旋转 · 双指或滚轮缩放 · 方向键平移</p>
		</div>
		<div class="viewer-frame" bind:this={stage} inert={leaving}></div>
		<div class="viewer-tools" inert={leaving || progress < 0.45}>
			<div class="segmented" style:--frost={1 - clarity}>
				<button aria-pressed={clear} onclick={() => controller.setClear((clear = true))}
					>清晰</button
				>
				<button aria-pressed={!clear} onclick={() => controller.setClear((clear = false))}
					>磨砂</button
				>
			</div>
			<button
				class="line-button"
				style:--spread={spread}
				onclick={() => controller.setExploded((exploded = !exploded))}
			>
				<span aria-hidden={exploded}>拆解软件匣</span>
				<span aria-hidden={!exploded}>一键重组</span>
				<span class="direction" aria-hidden="true">↗</span>
			</button>
			<button
				class="text-button"
				class:resetting
				aria-keyshortcuts="Home"
				onclick={reset}
				onanimationend={() => (resetting = false)}
			>
				复位视角 <kbd>Home</kbd>
			</button>
			<div class="zoom-tools">
				<button aria-label="缩小模型" onclick={() => controller.zoom(1)}>−</button>
				<button aria-label="放大模型" onclick={() => controller.zoom(-1)}>＋</button>
			</div>
		</div>
		<div class="viewer-parts" aria-label="模型装配结构">
			{#each ASSEMBLY_PARTS as part, i}
				{@const amount = partProgress(spread, i)}
				<div style:--progress={amount} style:--light={4 * amount * (1 - amount)}>
					<span>{String(i + 1).padStart(2, '0')}</span>{part.label}
				</div>
			{/each}
		</div>
	</div>
</dialog>

<style>
	.viewer-bar span::before,
	.viewer-parts > div::after {
		content: '';
		display: inline-block;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 6px #da713777;
	}
	.viewer-bar span::before {
		margin-right: 0.65rem;
		vertical-align: middle;
	}
	.viewer-tools button {
		position: relative;
		transition:
			color 0.2s,
			border-color 0.2s,
			opacity 0.24s,
			scale 0.24s var(--ease);
	}
	.viewer-tools button:active:enabled {
		scale: 0.96;
	}
	.segmented {
		position: relative;
		isolation: isolate;
		background: var(--paper);
	}
	.segmented::before {
		content: '';
		position: absolute;
		inset: 0 50% 0 0;
		background: var(--ink);
		border-bottom: 2px solid var(--accent);
		translate: calc(100% * var(--frost)) 0;
	}
	.segmented button[aria-pressed] {
		background: none;
		color: white;
		mix-blend-mode: difference;
	}
	.line-button {
		display: grid;
		grid-template-columns: 1fr auto;
	}
	.line-button:is(:hover, :focus-visible):enabled {
		border-color: var(--accent);
	}
	.line-button span:not(.direction) {
		grid-area: 1 / 1;
		transition:
			opacity 0.18s,
			translate 0.32s var(--ease);
	}
	.line-button span:not(.direction)[aria-hidden='true'] {
		opacity: 0;
		translate: 0 -0.35em;
	}
	.direction {
		rotate: calc(var(--spread) * 180deg);
		color: var(--accent);
	}
	.line-button::after,
	.text-button::after,
	.zoom-tools button::after,
	.viewer-parts > div::before {
		content: '';
		position: absolute;
		inset: auto 0 -1px;
		height: 1px;
		background: var(--accent);
		transform-origin: left;
	}
	.line-button::after {
		scale: var(--spread) 1;
	}
	.text-button::after,
	.zoom-tools button::after {
		scale: 0 1;
		transform-origin: center;
		transition: scale 0.32s var(--ease);
	}
	.text-button:is(:hover, :focus-visible):enabled::after,
	.zoom-tools button:is(:hover, :focus-visible):enabled::after {
		scale: 0.65 1;
	}
	.resetting kbd {
		animation: refocus 0.65s;
	}
	@keyframes refocus {
		25% {
			color: var(--accent);
			border-color: currentColor;
			box-shadow: 0 0 7px #da713744;
		}
	}
	.viewer-parts > div {
		--track: 3.25rem;
		position: relative;
		align-items: center;
		color: color-mix(in srgb, var(--accent) calc(100% * var(--light)), var(--ink));
	}
	.viewer-parts > div::before {
		inset: -0.5rem auto auto 0;
		width: var(--track);
		scale: var(--progress) 1;
		opacity: calc(0.4 + 0.6 * var(--light));
	}
	.viewer-parts > div::after {
		position: absolute;
		inset: -0.5rem auto auto 0;
		translate: calc(var(--track) * 100%) -40%;
		opacity: calc(0.6 * var(--progress) + 0.65 * var(--light));
		scale: calc(1 + 0.3 * var(--light));
	}
</style>
