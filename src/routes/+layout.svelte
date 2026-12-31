<script lang="ts">
	import './layout.css';
	import { asset } from '$app/paths';
	let { children } = $props();
</script>

<svelte:head>
	<title>OUR — 光学档案库 · Arch Linux 软件仓库</title>
	<meta
		name="description"
		content="Orion User's Repository：为 Arch Linux 提供预构建的 AUR 软件包。浏览软件目录，查阅包信息，接入 OUR。"
	/>
	<meta name="theme-color" content="#f3f0e9" />
	<link rel="icon" href={asset('/favicon.svg')} type="image/svg+xml" />
</svelte:head>

{@render children()}
