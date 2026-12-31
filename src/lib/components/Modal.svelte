<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import type { TransitionConfig } from 'svelte/transition';

	let {
		open,
		onclose,
		title,
		variant = 'panel',
		reduced,
		children,
		onvisibility
	} = $props<{
		open: boolean;
		onclose: () => void;
		title: string;
		variant?: 'panel' | 'drawer';
		reduced: boolean;
		children: Snippet;
		onvisibility?: (visible: boolean) => void;
	}>();

	// Re-enabling motion must not reveal the rest of an interrupted intro.
	let intro = $state<'playing' | 'skipped' | 'done'>('done');
	$effect(() => {
		if (reduced && intro === 'playing') intro = 'skipped';
	});

	function initialFocus(dialog: HTMLDialogElement) {
		const selector = variant === 'drawer' ? 'input[type="search"]' : '.icon-button';
		return dialog.querySelector<HTMLElement>(selector)!;
	}

	function show(dialog: HTMLDialogElement) {
		initialFocus(dialog).autofocus = true;
		dialog.showModal();
		onvisibility?.(true);
	}

	function surface(_dialog: HTMLDialogElement): TransitionConfig {
		if (reduced) return { duration: 0 };
		const entering = open;
		if (entering) intro = 'playing';
		const drawer = variant === 'drawer';
		const duration = drawer ? 420 : 320;
		return {
			easing: cubicOut,
			css: (t, u) =>
				`opacity: ${t}; --modal-shade: ${t}; transform: ${drawer ? `translateX(${14 * u}%)` : `translateY(${18 * u}px) scale(${1 - 0.025 * u})`}`,
			// Svelte reuses this config when an intro reverses into an outro.
			get duration() {
				return reduced || intro === 'skipped' ? 0 : entering ? duration : duration * 0.75;
			}
		};
	}
</script>

{#if open}
	<dialog
		{@attach show}
		transition:surface
		class="modal"
		class:reduced-motion={reduced}
		class:skip-intro={intro === 'skipped'}
		class:drawer={variant === 'drawer'}
		aria-label={title}
		onintrostart={({ currentTarget: dialog }) => {
			if (!open) return;
			// Reversing an outro clears inert but does not repeat showModal().
			dialog.closedBy = 'closerequest';
			if (!dialog.contains(document.activeElement)) initialFocus(dialog).focus();
		}}
		onintroend={() => (intro = 'done')}
		onoutroend={(event) => {
			event.currentTarget.close();
			onvisibility?.(false);
		}}
		oncancel={(event) => {
			event.preventDefault();
			// A second Escape can dispatch a non-cancelable request before the outro ends.
			event.currentTarget.closedBy = 'none';
			if (open) onclose();
		}}
	>
		<div class="modal-heading">
			<span class="eyebrow">{title}</span><button
				class="icon-button"
				aria-label={`关闭${title}`}
				onclick={onclose}>×</button
			>
		</div>
		{@render children()}
	</dialog>
{/if}

<style>
	.modal::backdrop {
		opacity: var(--modal-shade, 1);
	}
	.skip-intro {
		transform: none !important;
		opacity: 1 !important;
		--modal-shade: 1 !important;
	}
</style>
