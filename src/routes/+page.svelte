<script lang="ts">
	import { getAbortSignal, tick } from 'svelte';
	import { euclideanModulo } from 'three/src/math/MathUtils.js';
	import { prefersReducedMotion } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { fly, slide, fade } from 'svelte/transition';
	import { asset, base } from '$app/paths';
	import VaultScene from '$lib/components/VaultScene.svelte';
	import VaultViewer from '$lib/components/VaultViewer.svelte';
	import PackageCatalog from '$lib/components/PackageCatalog.svelte';
	import CopyCommand from '$lib/components/CopyCommand.svelte';
	import RollingText from '$lib/components/RollingText.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import type { VaultFrame } from '$lib/vault-scene';
	import {
		parsePackages,
		queryPackages,
		formatBytes,
		formatDate,
		PAGE_SIZE,
		keyCommand,
		repositoryConfig,
		type SoftwarePackage,
		type PackageFilter,
		type PackageSort
	} from '$lib/catalog';

	let packages = $state.raw<SoftwarePackage[]>([]);
	let loading = $state(true),
		error = $state(''),
		mounted = $state(false);
	let query = $state(''),
		filter = $state<PackageFilter>('all'),
		sort = $state<PackageSort>('name');
	let page = $state(0),
		selectedId = $state(''),
		hovered = $state('');
	let opened = $state(false),
		expanded = $state(false);
	const reduced = $derived(prefersReducedMotion.current);
	let catalogOpen = $state(false),
		setupOpen = $state(false),
		aboutOpen = $state(false),
		viewerOpen = $state(false),
		observation = $state(0);
	let sceneStatus = $state<'loading' | 'ready' | 'unavailable'>('loading');
	let readingStage = $state<HTMLDivElement>();
	let skipReveal = $state(false);
	let vault: VaultScene;
	let frame = $state.raw<VaultFrame>({
		info: 0,
		directory: 0,
		number: 0,
		clarity: 0,
		inspection: 'preview',
		phase: 'arrival'
	});
	const directory = $derived(
		sceneStatus === 'ready' && !reduced ? frame.directory : Number(expanded)
	);
	const flat = $derived(expanded && directory === 1);
	const phases = {
		arrival: '唤醒阵列',
		locating: '索引定位',
		indexed: '阵列待命',
		lifting: '抽取介质',
		scanning: '光学扫描',
		revealing: '玻璃显影',
		read: '拖动旋转',
		returning: '介质归档'
	};
	const filtered = $derived(queryPackages(packages, query, filter, sort));
	const selected = $derived(filtered.find((p) => p.filename === selectedId) ?? filtered[0]);
	let recordHeight = $state(0);
	const recordKey = $derived(selected?.filename ?? (loading ? 'loading' : error));
	const rail = $derived({ duration: reduced ? 0 : 380, easing: cubicOut });
	const signal = $derived({ duration: reduced ? 0 : 220, y: 5, easing: cubicOut });
	const selectedNumber = $derived(
		selected ? filtered.findIndex((p) => p.filename === selected.filename) + 1 : 0
	);
	const hoveredPackage = $derived(filtered.find((p) => p.filename === hovered));
	const latestBuild = $derived(
		packages.reduce((latest, p) => Math.max(latest, p.builddate ?? 0), 0)
	);
	$effect(() => {
		opened;
		selected?.filename;
		skipReveal = false;
	});

	$effect(() => {
		mounted = true;
		if (loading) void loadPackages(getAbortSignal());
	});
	async function loadPackages(signal: AbortSignal) {
		error = '';
		try {
			const response = await fetch(asset('/packages.json'), { signal });
			if (!response.ok) throw new Error(`无法读取软件包索引（HTTP ${response.status}）。`);
			packages = parsePackages(await response.json());
		} catch (cause) {
			if (signal.aborted) return;
			error = (cause as Error).message;
		}
		loading = false;
	}
	function resetQuery() {
		page = 0;
		selectedId = '';
		hovered = '';
		opened = false;
	}
	function select(id: string, read = false) {
		vault.cancelDrag();
		applySelection(id, read);
	}
	function applySelection(id: string, read: boolean) {
		selectedId = id;
		opened = read;
		page = Math.floor(filtered.findIndex((p) => p.filename === id) / PAGE_SIZE);
	}
	function navigate(direction: number) {
		if (!filtered.length) return;
		const index = euclideanModulo(selectedNumber - 1 + direction, filtered.length);
		select(filtered[index].filename, false);
	}
	async function openSelected() {
		opened = true;
		await tick();
		document.getElementById('reader-title')!.focus({ preventScroll: true });
	}
	async function readPackage(id: string) {
		select(id, true);
		catalogOpen = false;
		hovered = '';
		if (expanded) {
			await tick();
			const heading = document.querySelector<HTMLElement>('.flat-reader #reader-title')!;
			heading.focus({ preventScroll: true });
			heading.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
		}
	}
	async function returnPackage() {
		opened = false;
		await tick();
		const trigger = document.querySelector<HTMLButtonElement>(
			expanded ? '.package-row.selected' : '.access-button'
		);
		trigger?.focus({ preventScroll: true });
		if (expanded)
			trigger?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
	}
	function openCatalog() {
		if (expanded)
			document.querySelector<HTMLInputElement>('.flat-view input[type="search"]')?.focus();
		else catalogOpen = true;
	}
	$effect(() => {
		if (flat) openCatalog();
	});
	async function expandCatalog() {
		expanded = !expanded;
		if (selected) page = Math.floor((selectedNumber - 1) / PAGE_SIZE);
		catalogOpen = false;
		hovered = '';
		if (!expanded) {
			await tick();
			document
				.querySelector<HTMLElement>(opened ? '#reader-title' : '.catalog-trigger')
				?.focus({ preventScroll: true });
		}
	}
	function sceneState(status: typeof sceneStatus) {
		sceneStatus = status;
		if (status === 'unavailable') {
			viewerOpen = false;
			observation = 0;
			expanded = true;
			catalogOpen = false;
		}
	}
	function shortcut(event: KeyboardEvent) {
		if (document.querySelector('dialog[open]')) return;
		if (event.key === 'Escape' && directory !== Number(expanded)) {
			event.preventDefault();
			void expandCatalog();
			return;
		}
		const target = event.target as HTMLElement;
		if (
			target.closest('input,textarea,select,[contenteditable]') ||
			event.ctrlKey ||
			event.metaKey ||
			event.altKey
		)
			return;
		if (event.key === '/') {
			event.preventDefault();
			openCatalog();
		} else if (event.key === 'Escape' && opened) {
			event.preventDefault();
			void returnPackage();
		} else if (!expanded) {
			if (event.key === 'Enter' && selected && !target.closest('button,a')) {
				event.preventDefault();
				void openSelected();
			}
			const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[event.key];
			if (direction) {
				event.preventDefault();
				navigate(direction);
			}
		}
	}
</script>

<svelte:window onkeydown={shortcut} />

<button class="skip-link" disabled={!mounted} onclick={openCatalog}>跳到软件目录</button>
<div
	class="terminal"
	class:reduced-motion={reduced}
	class:reading={opened}
	class:flat
	class:docking={directory > 0 && !flat}
	style:--directory={directory}
	style:--observe={observation}
	style:--wake={frame.info}
	data-phase={frame.phase}
>
	<div
		class="world-backdrop"
		class:world-hidden={directory === 1}
		inert={expanded || directory > 0}
		class:viewer-stage={viewerOpen}
	>
		<VaultScene
			bind:this={vault}
			packages={filtered}
			selected={selected?.filename ?? ''}
			{hovered}
			{opened}
			{skipReveal}
			{reduced}
			{expanded}
			onselect={applySelection}
			onhover={(id) => (hovered = id)}
			onnavigate={(direction) => navigate(direction * 5)}
			onframe={(value) => (frame = value)}
			onstatus={sceneState}
			readingStage={readingStage!}
			phase={frame.phase}
			number={frame.number}
		/>
	</div>
	<div class="atmosphere" aria-hidden="true"></div>
	<header class="masthead">
		<a href={base || '/'} class="brand" aria-label="OUR 首页">
			<svg
				class="brand-mark"
				aria-hidden="true"
				viewBox="0 0 48 40"
				fill="none"
				stroke="currentColor"
			>
				<circle cx="19" cy="21" r="16" stroke-width="4" />
				<circle cx="19" cy="21" r="10" stroke-width="1.3" />
				<circle cx="37" cy="10" r="8" stroke="var(--paper)" stroke-width="4" fill="var(--accent)" />
				<circle cx="37" cy="10" r="3" fill="var(--paper)" stroke="none" />
			</svg>
			<strong>OUR</strong><span>ORION USER’S REPOSITORY<br />ARCH LINUX 软件仓库</span>
		</a>
		<nav class="header-nav" aria-label="主导航">
			<button class="catalog-trigger" disabled={!mounted} onclick={openCatalog}
				><svg viewBox="0 0 20 20" aria-hidden="true"
					><circle cx="8" cy="8" r="6" /><path d="m12.5 12.5 5 5" /></svg
				>
				软件目录 <kbd>/</kbd></button
			><button disabled={!mounted} onclick={() => (setupOpen = true)}
				>接入 OUR <span aria-hidden="true">↗</span></button
			>
		</nav>
	</header>

	<div class="workspace">
		<div class="space-view" inert={expanded}>
			<main class="archive-stage" aria-label="软件介质库">
				<div class="visual-bay">
					<div class="model-stage" bind:this={readingStage}>
						{#if sceneStatus === 'loading'}
							<div class="scene-loading" transition:fade={{ duration: reduced ? 0 : 320 }}>
								<div role="status" class="scene-message micro">
									<span aria-hidden="true"></span> 正在载入光学介质库
								</div>
							</div>
						{:else if !opened && !reduced && frame.phase === 'arrival'}
							<button
								class="skip-arrival micro"
								transition:fly={signal}
								onclick={() => vault.skipArrival()}>跳过入场 →</button
							>
						{:else if hoveredPackage && !opened}
							<div class="hover-label" transition:fly={signal}>
								<span class="micro"
									>NO. {String(filtered.indexOf(hoveredPackage) + 1).padStart(3, '0')}</span
								>
								<RollingText value={hoveredPackage.name} {reduced} /><small
									>点击选中 · 再次点击读取</small
								>
							</div>
						{/if}
					</div>
					{#if opened}
						<div class="detail-model-controls" transition:slide={rail}>
							<button class="text-button return-button" onclick={returnPackage}
								>← 返回阵列 <kbd>ESC</kbd></button
							>
							<span class="micro">{@render phaseLabel()}</span>
							<button
								class="viewer-open text-button"
								disabled={sceneStatus !== 'ready' || frame.inspection !== 'ready'}
								onclick={() => (viewerOpen = true)}>360° 查看软件匣 ↗</button
							>
						</div>
					{/if}
				</div>
				<div class="information">
					<div class="selection-panel" inert={opened}>
						<div class="selection-info">
							<h1 class="eyebrow">
								<span class="optical-glyph" aria-hidden="true"></span> 光学档案库 <span>/</span> OPTICAL
								ARCHIVE
							</h1>
							<div class="record-height" style:height={recordHeight ? `${recordHeight}px` : 'auto'}>
								<div class="record-stack" bind:offsetHeight={recordHeight}>
									<div class="selection-title">
										<h2>
											{#key recordKey}
												<span class="record" transition:fly={signal}>
													{selected?.name ??
														(loading
															? '正在读取软件索引'
															: error
																? '暂时无法读取目录'
																: '暂无匹配软件包')}
												</span>
											{/key}
										</h2>
									</div>
									<div class="record-data">
										{#key recordKey}
											<div class="record" transition:fly={signal}>
												{#if selected}
													<div class="package-stamp micro">
														<span>{selected.version}</span><span>{selected.arch}</span><span
															>{formatBytes(selected.size)}</span
														>
													</div>
												{/if}
												<div class="selection-rule" aria-hidden="true"><span></span></div>
												{#if selected?.pkgdesc || error}
													<p class="selection-description">{selected?.pkgdesc || error}</p>
												{/if}
											</div>
										{/key}
									</div>
								</div>
							</div>
							<button
								class="access-button"
								disabled={!mounted}
								onclick={selected ? openSelected : openCatalog}
							>
								{selected ? '读取软件包' : '打开软件目录'} <span aria-hidden="true">⟶</span>
							</button>
						</div>
					</div>
					<div
						class="reader-wrap"
						class:open={opened && !!selected}
						inert={!opened || !selected}
						data-inspection={frame.inspection}
						data-clarity={frame.clarity.toFixed(3)}
					>
						{@render reader(false)}
					</div>
				</div>
			</main>
			{#if !opened}
				<div class="array-navigation" transition:slide={rail}>
					<div class="array-counter">
						<span class="micro">PACKAGE INDEX</span>
						<div>
							<RollingText value={selectedNumber} {reduced} /><span
								>/ {String(filtered.length).padStart(3, '0')}</span
							>
						</div>
					</div>
					<div class="array-controls">
						<button aria-label="上一个软件包" disabled={!selected} onclick={() => navigate(-1)}
							>←</button
						>
						<div
							class="selection-ticks"
							aria-label="当前页软件包"
							style:--cursor={selectedNumber - 1 - page * PAGE_SIZE}
							style:--count={Math.min(PAGE_SIZE, filtered.length - page * PAGE_SIZE)}
						>
							{#if selected}<i aria-hidden="true"></i>{/if}
							{#each filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) as pkg}<button
									class:active={selected?.filename === pkg.filename}
									aria-label={`选择 ${pkg.name}`}
									aria-pressed={selected?.filename === pkg.filename}
									onclick={() => select(pkg.filename)}><span></span></button
								>{/each}
						</div>
						<button aria-label="下一个软件包" disabled={!selected} onclick={() => navigate(1)}
							>→</button
						>
					</div>
					<div class="array-help micro">
						拖动阵列 · 滚轮翻阅<br />← → 切换　↑ ↓ 同列　ENTER 读取
					</div>
				</div>
			{/if}
		</div>
		{#if expanded || directory > 0}
			<main class="flat-view" class:has-reader={opened && !!selected} inert={!flat}>
				{#if sceneStatus === 'unavailable'}<p class="flat-notice" role="status">
						三维场景暂不可用。
					</p>{/if}
				{@render catalog(true)}
				<div class="flat-slot" inert={!opened || !selected}>
					<div class="flat-reader">{@render reader(true)}</div>
				</div>
			</main>
		{/if}
	</div>
	<footer>
		<span class="phase-label"><span class="status-dot"></span>{@render phaseLabel()}</span>
		<span
			>{loading
				? 'CONNECTING TO REPOSITORY'
				: error
					? 'INDEX UNAVAILABLE'
					: `${packages.length} PACKAGES AVAILABLE`}</span
		><span class="footer-build"
			>{latestBuild
				? `${formatDate(latestBuild)} / LAST BUILD UTC`
				: 'ORION USER’S REPOSITORY'}</span
		><a href="https://github.com/Orion-zhen/our" target="_blank" rel="noreferrer">GitHub ↗</a
		><button disabled={!mounted} onclick={() => (aboutOpen = true)}>关于 / 许可 ↗</button>
	</footer>
</div>

{#snippet phaseLabel()}
	{@const label =
		directory === 1 ? '目录视图' : sceneStatus === 'loading' ? '载入中' : phases[frame.phase]}
	<span class="phase-text"
		>{#key label}<span transition:fly={signal}>{label}</span>{/key}</span
	>
{/snippet}

{#snippet catalog(flat: boolean)}
	<PackageCatalog
		packages={filtered}
		total={packages.length}
		{loading}
		{error}
		bind:query
		bind:filter
		bind:sort
		bind:page
		selected={selected?.filename ?? ''}
		onquery={resetQuery}
		onselect={readPackage}
		onhover={(id) => (hovered = id)}
		onretry={() => (loading = true)}
		expanded={flat}
		sceneUnavailable={sceneStatus === 'unavailable'}
		onexpand={expandCatalog}
	/>
{/snippet}

{#snippet reader(flat: boolean)}
	{#if selected}
		{@const active = flat === expanded}
		{#key selected.filename}
			<section
				in:fly={signal}
				class="reader"
				id={active ? 'package-reader' : undefined}
				aria-labelledby={active ? 'reader-title' : undefined}
			>
				<div class="reader-topline">
					<span class="micro">OPTICAL ARCHIVE / {String(selectedNumber).padStart(3, '0')}</span
					><button class="text-button" onclick={returnPackage}>归位 / ESC ↙</button>
				</div>
				<div class="reader-heading">
					<h2 id={active ? 'reader-title' : undefined} tabindex="-1">{selected.name}</h2>
					<p class="reader-subtitle">{selected.version} <span>/ {selected.arch}</span></p>
				</div>
				<dl class="reader-meta">
					<div>
						<dt>下载 / DOWNLOAD</dt>
						<dd>{formatBytes(selected.size)}</dd>
					</div>
					<div>
						<dt>安装后 / INSTALLED</dt>
						<dd>
							{selected.installed_size === null ? '未提供' : formatBytes(selected.installed_size)}
						</dd>
					</div>
					<div>
						<dt>许可证 / LICENSE</dt>
						<dd>{selected.license.join(', ') || '未提供'}</dd>
					</div>
					<div>
						<dt>构建日期 / UTC</dt>
						<dd>
							{selected.builddate ? formatDate(selected.builddate) : '未提供'}
						</dd>
					</div>
				</dl>
				{#if selected.pkgdesc}
					<div class="reader-summary">
						<span class="micro">ABSTRACT / 软件简介</span>
						<p>{selected.pkgdesc}</p>
					</div>
				{/if}
				{#if selected.depend.length}<details class="dependencies">
						<summary>运行依赖 <span>{selected.depend.length}</span></summary>
						<div>
							{#each selected.depend as dependency}<span>{dependency}</span>{/each}
						</div>
					</details>{/if}
				<div class="reader-actions">
					<CopyCommand code={`sudo pacman -S -- ${selected.name}`} label="复制安装命令" dark />
					<div class="reader-links">
						<button class="text-button" onclick={() => (setupOpen = true)}
							>尚未接入？配置终端 ↗</button
						><a href={`${base}/x86_64/${encodeURIComponent(selected.filename)}`} download
							>下载软件包 ↓</a
						>{#if selected.url}<a href={selected.url} target="_blank" rel="noreferrer">上游项目 ↗</a
							>{/if}
					</div>
				</div>
				{#if !flat && !reduced}<button
						class="skip-reveal text-button"
						disabled={frame.phase === 'read' || skipReveal}
						onclick={() => (skipReveal = true)}>跳过模型动效 ⟶</button
					>{/if}
			</section>
		{/key}
	{/if}
{/snippet}

<Modal
	open={catalogOpen}
	onclose={() => {
		catalogOpen = false;
		hovered = '';
	}}
	onvisibility={(visible) => {
		if (!visible && expanded) openCatalog();
	}}
	title="软件目录"
	variant="drawer"
	{reduced}
>
	{@render catalog(false)}
</Modal>

{#if viewerOpen && selected}
	<VaultViewer
		name={selected.name}
		number={selectedNumber}
		observe={(stage, onFrame) => vault.observe(stage, onFrame)}
		{reduced}
		bind:progress={observation}
		onclose={() => (viewerOpen = false)}
	/>
{/if}

<Modal open={aboutOpen} onclose={() => (aboutOpen = false)} title="关于 / 许可" {reduced}>
	<div class="about-block">
		<p>OUR 为 Arch Linux 收集、构建与分发预编译软件包。</p>
		<p>
			模型与部分动效改编自 <a
				href="https://github.com/LBEILC/RhineLabUI"
				target="_blank"
				rel="noreferrer">LBEILC / RhineLabUI ↗</a
			>。
		</p>
		<div class="reader-links">
			<a href={asset('/licenses/RhineLabUI.txt')} target="_blank" rel="noreferrer"
				>RhineLabUI · MIT 许可 ↗</a
			><a href={asset('/licenses/animejs.txt')} target="_blank" rel="noreferrer"
				>Anime.js · MIT 许可 ↗</a
			>
			<a href={asset('/licenses/camera-controls.txt')} target="_blank" rel="noreferrer"
				>camera-controls · MIT 许可 ↗</a
			>
			<a href={asset('/licenses/rolling-number.txt')} target="_blank" rel="noreferrer"
				>Rolling Number · MIT 许可 ↗</a
			>
			<a href={asset('/licenses/use-gesture.txt')} target="_blank" rel="noreferrer"
				>use-gesture · MIT 许可 ↗</a
			>
			<a href={asset('/licenses/valibot.txt')} target="_blank" rel="noreferrer"
				>Valibot · MIT 许可 ↗</a
			><a
				href="https://github.com/Orion-zhen/our/blob/main/LICENSE"
				target="_blank"
				rel="noreferrer">OUR · GPL-3.0 ↗</a
			><a href="https://github.com/Orion-zhen/our/issues" target="_blank" rel="noreferrer"
				>申请软件包 ↗</a
			>
		</div>
	</div>
</Modal>

<Modal open={setupOpen} onclose={() => (setupOpen = false)} title="接入说明" {reduced}>
	<div class="setup-content">
		<h2>把仓库接入你的终端<span class="accent">。</span></h2>
		<p class="dialog-intro">
			适用于 Arch Linux。OUR 是非官方软件源，请在信任维护者和签名密钥后添加。
		</p>
		<div class="setup-step">
			<span class="step-number">01</span>
			<div>
				<h3>导入并信任签名密钥</h3>
				<p>
					请先通过<a href="https://github.com/Orion-zhen/our#usage" target="_blank" rel="noreferrer"
						>项目说明 ↗</a
					>核对密钥信息，再本地签名。
				</p>
				<CopyCommand code={keyCommand} label="复制密钥命令" />
			</div>
		</div>
		<div class="setup-step">
			<span class="step-number">02</span>
			<div>
				<h3>添加软件源</h3>
				<p>将以下内容追加到 <code>/etc/pacman.conf</code>。保留默认签名校验。</p>
				<CopyCommand code={repositoryConfig} label="复制配置" />
			</div>
		</div>
		<div class="setup-step">
			<span class="step-number">03</span>
			<div>
				<h3>同步索引并升级系统</h3>
				<CopyCommand code="sudo pacman -Syu" label="复制同步命令" />
			</div>
		</div>
		<div class="dialog-footer">
			<button class="line-button" onclick={() => (setupOpen = false)}>回到软件库 ↗</button>
		</div>
	</div>
</Modal>
