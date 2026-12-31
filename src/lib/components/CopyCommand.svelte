<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { slide } from 'svelte/transition';

	let {
		code,
		label = '复制',
		dark = false
	} = $props<{ code: string; label?: string; dark?: boolean }>();
	let feedback = $state<'idle' | 'copied' | 'failed'>('idle');
	let timeout: ReturnType<typeof setTimeout>;
	$effect(() => {
		code;
		feedback = 'idle';
		return () => clearTimeout(timeout);
	});
	async function copy() {
		try {
			await navigator.clipboard.writeText(code);
			feedback = 'copied';
		} catch {
			feedback = 'failed';
		}
		clearTimeout(timeout);
		if (feedback === 'copied') timeout = setTimeout(() => (feedback = 'idle'), 2000);
	}
</script>

<div class="command" class:dark>
	<pre><code>{code}</code></pre>
	<button onclick={copy} aria-label={label} class:copied={feedback === 'copied'}>
		<span>{label} ↗</span><span>已复制 ✓</span>
	</button>
</div>
{#if feedback === 'failed'}
	<p
		class="copy-error"
		role="status"
		transition:slide={{ duration: prefersReducedMotion.current ? 0 : 170 }}
	>
		无法访问剪贴板，请选中命令手动复制。
	</p>
{/if}

<style>
	.command {
		display: flex;
		align-items: center;
		gap: 16px;
		border: 1px solid var(--line);
		background: #e8e7df;
		padding: 16px 18px;
	}
	.command.dark {
		background: var(--ink);
		color: #f1f0e7;
		border-color: transparent;
	}
	pre {
		flex: 1;
		margin: 0;
		overflow-x: auto;
		font: 12px/1.9 var(--mono);
		white-space: pre;
	}
	button {
		display: grid;
		flex-shrink: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font-size: 11px;
		padding: 8px 0 8px 10px;
		cursor: pointer;
		opacity: 0.75;
	}
	button:hover,
	button.copied {
		opacity: 1;
		color: var(--accent);
	}
	button span,
	button::after {
		grid-area: 1 / 1;
	}
	button::after {
		content: '';
		align-self: end;
		height: 1px;
		background: var(--accent);
		transform: translateY(4px) scaleX(0);
		transform-origin: left;
	}
	button.copied::after {
		transform: translateY(4px) scaleX(1);
	}
	button.copied span:first-child,
	button:not(.copied) span:last-child {
		opacity: 0;
		visibility: hidden;
	}
	@media (prefers-reduced-motion: no-preference) {
		button {
			transition:
				color 140ms,
				opacity 140ms;
		}
		button span {
			transition:
				opacity 130ms,
				visibility 130ms,
				translate 190ms var(--ease);
		}
		button.copied span:first-child {
			translate: 0 -4px;
		}
		button:not(.copied) span:last-child {
			translate: 0 4px;
		}
		button::after {
			transition: transform 240ms var(--ease);
		}
	}
	.copy-error {
		font-size: 12px;
		color: var(--accent);
	}
	@media (max-width: 600px) {
		.command {
			padding: 12px;
			gap: 5px;
		}
		pre {
			font-size: 11px;
		}
	}
</style>
