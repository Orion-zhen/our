<script lang="ts">
	import { onMount } from 'svelte';
	import { createRollingNumber, createRollingText } from '@kitlangton/rolling-number';
	import '@kitlangton/rolling-number/styles.css';
	let {
		value,
		reduced,
		digits = 3
	} = $props<{ value: string | number; reduced: boolean; digits?: number }>();
	let host: HTMLSpanElement;
	let update = $state<() => void>();
	onMount(() => {
		const options = {
			duration: 460,
			motionBlur: true,
			animated: !reduced,
			direction: 'up' as const,
			stagger: 'none' as const
		};
		if (typeof value === 'number') {
			const controller = createRollingNumber(host, {
				...options,
				value,
				locales: 'en-US',
				format: { minimumIntegerDigits: digits, useGrouping: false }
			});
			update = () => {
				controller.update({ value: value as number, animated: !reduced });
				if (reduced) controller.finish();
			};
			return () => controller.destroy();
		}
		const controller = createRollingText(host, { ...options, text: value, transition: 'direct' });
		update = () => {
			controller.update({ text: value as string, animated: !reduced });
			if (reduced) controller.finish();
		};
		return () => controller.destroy();
	});
	$effect(() => {
		value;
		reduced;
		update?.();
	});
</script>

<span class="rolling-text"
	><span bind:this={host} aria-hidden="true"></span><span class="sr-only"
		>{typeof value === 'number' ? String(value).padStart(digits, '0') : value}</span
	></span
>
