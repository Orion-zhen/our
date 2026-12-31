<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import {
		formatBytes,
		PAGE_SIZE,
		type SoftwarePackage,
		type PackageFilter,
		type PackageSort
	} from '$lib/catalog';
	let {
		packages,
		total,
		loading,
		error,
		query = $bindable(),
		filter = $bindable(),
		sort = $bindable(),
		page = $bindable(),
		selected,
		onquery,
		onselect,
		onhover,
		onretry,
		expanded,
		sceneUnavailable,
		onexpand
	} = $props<{
		packages: SoftwarePackage[];
		total: number;
		loading: boolean;
		error: string;
		query: string;
		filter: PackageFilter;
		sort: PackageSort;
		page: number;
		selected: string;
		onquery: () => void;
		onselect: (id: string) => void;
		onhover: (id: string) => void;
		onretry: () => void;
		expanded: boolean;
		sceneUnavailable: boolean;
		onexpand: () => void;
	}>();
	const id = $props.id();
	const pageCount = $derived(Math.ceil(packages.length / PAGE_SIZE));
	const visible = $derived(packages.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE));
	const selectedRow = $derived(visible.findIndex((p: SoftwarePackage) => p.filename === selected));
	const sheet = $derived(loading ? 'loading' : error ? 'error' : packages.length ? page : 'empty');
	let rows: HTMLDivElement;
	let search: HTMLInputElement;
	onMount(() => {
		search.focus({ preventScroll: true });
		const current = rows.querySelector<HTMLElement>('.package-row.selected');
		if (current && current.offsetTop + current.offsetHeight > rows.clientHeight)
			rows.scrollTop = current.offsetTop - (rows.clientHeight - current.offsetHeight) / 2;
	});
	$effect.pre(() => {
		visible;
		if (!rows || prefersReducedMotion.current) return;
		const scrollClamp = `max(0px, ${rows.scrollTop + rows.clientHeight}px - 100%)`;
		const active = rows.querySelectorAll<HTMLElement>(
			'.catalog-sheet:not([inert]) .package-row:not([inert])'
		);
		const positions = Array.from(active, (row) => row.offsetTop);
		active.forEach((row, i) => (row.style.top = `calc(${positions[i]}px - ${scrollClamp})`));
	});
	function animateRow(node: HTMLElement) {
		if (prefersReducedMotion.current) return false;
		const y = node.offsetTop - rows.scrollTop;
		return y < rows.clientHeight && y + node.offsetHeight > 0;
	}
	function rowFade(node: HTMLElement) {
		const duration = animateRow(node) ? 150 : 0;
		return () => ({ duration, css: (t: number) => `opacity: ${t}` });
	}
	function reindex(node: HTMLElement, { from, to }: { from: DOMRect; to: DOMRect }) {
		const dy = from.top - to.top;
		if (!dy || !animateRow(node)) return { duration: 0 };
		const shift = Math.max(-16, Math.min(16, dy));
		return {
			duration: 190,
			easing: cubicOut,
			css: (_: number, u: number) =>
				`translate: 0 ${shift * u}px; opacity: ${1 - (Math.abs(shift) * u) / 32}`
		};
	}
	function rowKey(event: KeyboardEvent, index: number) {
		if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
		event.preventDefault();
		const next = visible[index + (event.key === 'ArrowDown' ? 1 : -1)];
		if (next)
			rows
				.querySelector<HTMLButtonElement>(
					`.catalog-sheet:not([inert]) [data-package="${CSS.escape(next.filename)}"]`
				)
				?.focus();
	}
	async function changePage(next: number) {
		page = next;
		await tick();
		rows.scrollTop = 0;
	}
</script>

<section class="catalog" aria-labelledby={id}>
	<div class="catalog-heading">
		<div>
			<p class="eyebrow">REPOSITORY INDEX</p>
			<h2 {id}>
				软件目录 {#key packages.length}<span>{loading ? '—' : packages.length}</span>{/key}
			</h2>
		</div>
		<button class="text-button" disabled={expanded && sceneUnavailable} onclick={onexpand}
			>{expanded ? '返回空间视图 ↗' : '展开目录 ↗'}</button
		>
	</div>
	<div class="search-field">
		<span aria-hidden="true">⌕</span><input
			bind:this={search}
			bind:value={query}
			oninput={onquery}
			type="search"
			aria-label="搜索软件包"
			placeholder="搜索名称、描述、架构…"
		/><kbd>/</kbd>
	</div>
	<div class="catalog-controls">
		<div class="filter-tabs" aria-label="软件包类型">
			{#each [['all', '全部'], ['git', 'Git 构建'], ['bin', '二进制']] as [value, label]}<button
					class:chosen={filter === value}
					aria-pressed={filter === value}
					onclick={() => {
						filter = value as PackageFilter;
						onquery();
					}}>{label}</button
				>{/each}
		</div>
		<select aria-label="排序方式" bind:value={sort} onchange={onquery}
			><option value="name">名称 ↑</option><option value="size">体积 ↓</option><option
				value="newest">最新构建</option
			></select
		>
	</div>
	<div class="list-columns micro"><span>PACKAGE / 软件包</span><span>SIZE</span></div>
	<div class="package-rows" bind:this={rows} aria-busy={loading}>
		{#key sheet}
			<div
				class="catalog-sheet"
				transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150, easing: cubicOut }}
			>
				{#if sheet === 'loading'}<div class="catalog-state" role="status">
						<span class="loading-line"></span><strong>正在读取软件索引</strong>
					</div>
				{:else if sheet === 'error'}<div class="catalog-state" role="alert">
						<strong>暂时无法读取目录</strong>
						<p>{error}</p>
						<button class="text-button" onclick={onretry}>重新连接 ↻</button>
					</div>
				{:else if sheet === 'empty'}<div class="catalog-state" role="status">
						<span class="empty-symbol">∅</span><strong
							>{total ? '没有匹配的软件包' : '仓库中暂无软件包'}</strong
						>
						{#if total}<button
								class="text-button"
								onclick={() => {
									query = '';
									filter = 'all';
									onquery();
								}}>清除筛选 ↗</button
							>{/if}
					</div>
				{:else}
					{#each visible as pkg, index (pkg.filename)}
						<button
							class="package-row"
							transition:rowFade
							animate:reindex
							class:selected={selected === pkg.filename}
							style:--offset={index - selectedRow}
							data-package={pkg.filename}
							aria-pressed={selected === pkg.filename}
							onclick={() => onselect(pkg.filename)}
							onkeydown={(event) => rowKey(event, index)}
							onpointerenter={() => onhover(pkg.filename)}
							onpointerleave={() => onhover('')}
						>
							<span class="row-number">{String(page * PAGE_SIZE + index + 1).padStart(3, '0')}</span
							><span class="row-content"
								><span class="row-name">{pkg.name}</span><span class="row-description"
									>{expanded ? pkg.pkgdesc : pkg.version}</span
								></span
							><span class="row-size">{formatBytes(pkg.size)}</span><span
								class="row-arrow"
								aria-hidden="true">↗</span
							>
						</button>
					{/each}
				{/if}
			</div>
		{/key}
	</div>
	<div class="catalog-pagination">
		<span
			>{packages.length
				? `${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, packages.length)}`
				: '0'} / {packages.length} ITEMS</span
		>
		<div>
			<button
				aria-label="上一页"
				disabled={page === 0 || loading}
				onclick={() => changePage(page - 1)}>←</button
			>{#key page}<span>{String(pageCount ? page + 1 : 0).padStart(2, '0')}</span>{/key}<button
				aria-label="下一页"
				disabled={page + 1 >= pageCount || loading}
				onclick={() => changePage(page + 1)}>→</button
			>
		</div>
	</div>
</section>

<style>
	.package-rows {
		position: relative;
		overflow-anchor: none;
		scrollbar-gutter: stable;
	}
	.catalog-sheet {
		position: relative;
		min-height: 100%;
		overflow: clip;
	}
	.catalog-sheet:global([inert]) {
		position: absolute;
		inset: 0;
	}
	.catalog-sheet:global([inert]) .package-row,
	.package-row:global([inert]) {
		position: absolute;
		left: 0;
		transform: none !important;
	}
	.search-field,
	.filter-tabs button,
	.row-number,
	.loading-line {
		position: relative;
	}
	.search-field::after,
	.filter-tabs button::after {
		content: '';
		position: absolute;
		inset: auto 0 -1px;
		height: 1px;
		background: var(--accent);
		transform: scaleX(0);
		transform-origin: left;
	}
	.filter-tabs button {
		border-color: transparent;
	}
	.filter-tabs button::after {
		background: var(--ink);
	}
	.search-field:focus-within::after,
	.filter-tabs .chosen::after {
		transform: scaleX(1);
	}
	.search-field:focus-within > span,
	select:is(:hover, :focus-visible),
	.package-row:is(:hover, :focus-visible) .row-number {
		color: var(--accent);
	}
	.loading-line {
		justify-self: center;
		width: 72px;
		height: 1px;
		background: var(--rule);
	}
	.loading-line::after,
	.row-number::after {
		content: '';
		position: absolute;
		top: 50%;
		margin-top: -2px;
		width: 4px;
		height: 4px;
		background: var(--accent);
		border-radius: 50%;
	}
	.loading-line::after {
		left: -2px;
	}
	.row-number::after {
		left: calc(100% + 5px);
		transform: scale(0);
	}
	.package-row:is(:hover, :focus-visible) .row-number::after {
		transform: scale(0.7);
	}
	.package-row.selected .row-number::after {
		transform: scale(1);
	}
	.row-arrow {
		translate: -3px 2px;
	}
	.package-row:is(:hover, :focus-visible, .selected) .row-arrow {
		opacity: 1;
		translate: 0;
	}
	@media (prefers-reduced-motion: no-preference) {
		.search-field::after,
		.filter-tabs button::after,
		.row-number::after {
			transition: transform 210ms var(--ease);
		}
		.search-field > span,
		.filter-tabs button,
		select,
		.package-row,
		.row-number {
			transition: color 140ms;
		}
		.row-arrow,
		.catalog-pagination button {
			transition:
				color 140ms,
				opacity 140ms,
				translate 180ms var(--ease);
		}
		.catalog-pagination button:enabled:active {
			translate: 0 2px;
		}
		.catalog-heading h2 span,
		.catalog-pagination > div > span {
			display: inline-block;
			animation: index-in 160ms var(--ease);
		}
		.loading-line::after {
			animation: scan 1s ease-in-out infinite alternate;
		}
	}
	@keyframes scan {
		to {
			translate: 72px;
		}
	}
	@keyframes index-in {
		from {
			opacity: 0.5;
			translate: 0 3px;
		}
	}
</style>
