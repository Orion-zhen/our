import { test, expect, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });
const packages = Array.from({ length: 31 }, (_, i) => {
	const name = `tool-${String(i + 1).padStart(2, '0')}${i % 3 === 0 ? '-git' : i % 3 === 1 ? '-bin' : ''}`;
	return {
		name,
		version: '1.2.3-1',
		arch: i % 2 ? 'any' : 'x86_64',
		filename: `${name}-1.2.3-1-x86_64.pkg.tar.zst`,
		size: (i + 1) * 1024,
		pkgdesc: `Utility ${i + 1} for a Linux desktop`,
		license: 'MIT',
		depend: ['glibc', 'gcc-libs'],
		url: 'https://example.org/',
		installed_size: 4096,
		builddate: 1700000000 + i * 86400
	};
});

async function openVault(page: Page) {
	await page.route('**/packages.json', (route) => route.fulfill({ json: packages }));
	await page.goto('/');
	await expect(page.locator('.selection-title h2')).toContainText(packages[0].name);
}
async function catalog(page: Page) {
	await page
		.getByRole('navigation', { name: '主导航' })
		.getByRole('button', { name: /软件目录/ })
		.click();
	await expect(page.getByRole('searchbox')).toBeFocused();
	await expect(page.locator('.package-row')).toHaveCount(24);
}

// Capture console errors as well: a shader compile failure is not a pageerror.
test('renders reference glass without shader errors, then extracts into a left/right reading view', async ({
	page
}) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(message.text());
	});
	await openVault(page);
	await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
	const box = (await page.locator('.world-backdrop canvas').boundingBox())!;
	expect(box.width).toBe(1440);
	expect(box.height).toBe(1000);
	await expect(page.getByRole('searchbox')).not.toBeVisible();
	await catalog(page);
	await page.locator('.package-row').nth(2).click();
	await expect(page.getByRole('dialog', { name: '软件目录', exact: true })).not.toBeVisible();
	await expect(page.locator('#reader-title')).toHaveText(packages[2].name);
	await expect(page.locator('.reader-wrap')).toHaveAttribute('data-inspection', 'ready');
	await expect(page.locator('.reader-wrap')).toHaveAttribute('data-clarity', '1.000');
	await expect(page.locator('.reader .command code')).toHaveText(
		`sudo pacman -S -- ${packages[2].name}`
	);
	await expect(page.getByRole('link', { name: '下载软件包' })).toHaveAttribute(
		'href',
		`/x86_64/${packages[2].filename}`
	);
	const model = (await page.locator('.model-stage').boundingBox())!;
	const reader = (await page.locator('.reader-wrap').boundingBox())!;
	expect(reader.x).toBeGreaterThan(model.x + model.width);
	await page.keyboard.press('Escape');
	await expect(page.locator('.reader-wrap')).not.toHaveClass(/open/);
	await expect(page.locator('.access-button')).toBeFocused();
	await expect(page.locator('.selection-title h2')).toContainText(packages[2].name);
	await page.locator('.world-backdrop canvas').screenshot();
	expect(errors).toEqual([]);
});

test('picking a visible physical cartridge selects its real package', async ({ page }) => {
	await openVault(page);
	await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
	let name = '';
	for (const [x, y] of [
		[0.36, 0.31],
		[0.33, 0.36],
		[0.4, 0.32],
		[0.3, 0.42],
		[0.45, 0.38],
		[0.25, 0.45],
		[0.4, 0.45]
	]) {
		await page.mouse.move(1440 * x, 1000 * y);
		await page.waitForTimeout(100);
		const title = page.locator('.hover-label .sr-only');
		if (await title.count()) {
			name = (await title.textContent())!;
			await page.mouse.click(1440 * x, 1000 * y);
			break;
		}
	}
	expect(name).not.toBe('');
	if (await page.locator('.reader-wrap.open').count())
		await expect(page.locator('#reader-title')).toHaveText(name);
	else {
		await expect(page.locator('.selection-title h2')).toContainText(name);
		await page.locator('.access-button').click();
		await expect(page.locator('#reader-title')).toHaveText(name);
	}
});

test('all real packages remain navigable beyond one catalog page', async ({ page }) => {
	const glErrors: string[] = [];
	page.on('console', (message) => {
		if (message.text().includes('GL_INVALID')) glErrors.push(message.text());
	});
	await openVault(page);
	await expect(page.locator('.index-pin.locked')).toBeAttached({ timeout: 30000 });
	await page.getByRole('button', { name: `选择 ${packages[23].name}`, exact: true }).click();
	for (let i = 0; i < 3; i++)
		await page.getByRole('button', { name: '下一个软件包', exact: true }).click();
	await expect(page.locator('.selection-title h2')).toContainText(packages[26].name);
	await page.locator('.access-button').click();
	await expect(page.locator('#reader-title')).toHaveText(packages[26].name);
	await page.keyboard.press('Escape');
	await page.keyboard.press('/');
	await expect(page.locator('.package-row')).toHaveCount(7);
	await expect(page.locator('.package-row.selected .row-name')).toHaveText(packages[26].name);
	expect(glErrors).toEqual([]);
});

test('search, filtering, sorting, paging and pure directory share the same real index', async ({
	page
}) => {
	await openVault(page);
	await catalog(page);
	await page.getByRole('button', { name: '下一页' }).click();
	await expect(page.locator('.package-row')).toHaveCount(7);
	await page.getByRole('searchbox').fill('tool-31');
	await expect(page.locator('.package-row')).toHaveCount(1);
	await expect(page.locator('.row-name')).toHaveText(packages[30].name);
	await expect(page.getByRole('button', { name: '上一页' })).toBeDisabled();
	await page.getByRole('searchbox').fill('');
	await page.getByRole('button', { name: 'Git 构建', exact: true }).click();
	await expect(page.locator('.package-row')).toHaveCount(11);
	await page.getByRole('combobox', { name: '排序方式' }).selectOption('size');
	await expect(page.locator('.row-name').first()).toHaveText(packages[30].name);
	await page.getByRole('button', { name: /展开目录/ }).click();
	await expect(page.locator('.world-backdrop')).not.toBeVisible();
	await page.locator('.package-row').first().click();
	await expect(page.locator('#reader-title')).toHaveText(packages[30].name);
	await page.getByRole('searchbox').fill('no-such-package');
	await expect(page.getByText('没有匹配的软件包')).toBeVisible();
	await page.getByRole('button', { name: /清除筛选/ }).click();
	await expect(page.locator('.package-row')).toHaveCount(24);
	await page.getByRole('button', { name: /返回空间视图/ }).click();
	await expect(page.locator('.world-backdrop')).toBeVisible();
	await expect(page.locator('.selection-title h2')).toContainText(packages[30].name);
});

test('keyboard, modal focus and clipboard preserve repository commands', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await openVault(page);
	await page.keyboard.press('/');
	await expect(page.getByRole('searchbox')).toBeFocused();
	await page.locator('.package-row').first().focus();
	await page.keyboard.press('ArrowDown');
	await expect(page.locator('.package-row').nth(1)).toBeFocused();
	await page.keyboard.press('Enter');
	await page.getByRole('button', { name: '复制安装命令', exact: true }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
		`sudo pacman -S -- ${packages[1].name}`
	);
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: /接入 OUR/ }).click();
	await expect(page.getByRole('dialog', { name: '接入说明', exact: true })).toBeVisible();
	await page.getByRole('button', { name: '复制配置', exact: true }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
		'Server = https://orion-zhen.github.io/our/$arch'
	);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: /接入 OUR/ })).toBeFocused();
});

test('viewer can clear/frost, explode/reassemble, zoom, reset and return without resetting the detail', async ({
	page
}) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	await openVault(page);
	await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
	await page.locator('.access-button').click();
	await page.getByRole('button', { name: /360° 查看软件匣/ }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-state', 'ready', {
		timeout: 30000
	});
	await expect(page.locator('.viewer-parts')).toBeInViewport({ ratio: 1 });
	await page.getByRole('button', { name: /拆解软件匣/ }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-spread', '1.000');
	await page.getByRole('button', { name: '磨砂', exact: true }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-clarity', '0.000');
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-spread', '1.000');
	await page.getByRole('button', { name: '清晰', exact: true }).click();
	await page.getByRole('button', { name: '放大模型', exact: true }).click();
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Home');
	await page.getByRole('button', { name: /一键重组/ }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-spread', '0.000');
	await page.keyboard.press('Escape');
	await expect(
		page.getByRole('dialog', { name: '360° 软件匣查看器', exact: true })
	).not.toBeVisible();
	await expect(page.getByRole('button', { name: /360° 查看软件匣/ })).toBeFocused();
	await expect(page.locator('.reader-wrap')).toHaveAttribute('data-clarity', '1.000');
	await page.getByRole('button', { name: /360° 查看软件匣/ }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-state', 'ready', {
		timeout: 30000
	});
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-spread', '0.000');
	expect(errors).toEqual([]);
});

test('motion survives rapid selection, keeps text unmasked, and returns from a rotated card', async ({
	page
}) => {
	test.setTimeout(180000);
	await page.addInitScript(() => {
		const phases: string[] = [];
		Object.defineProperty(window, 'motionPhases', { value: phases });
		new MutationObserver(() => {
			if (document.querySelector('.scan-overlay') && !phases.includes('scan')) phases.push('scan');
			if (
				document.querySelector('.reader-wrap.open .document-redaction-window') &&
				!phases.includes('masked')
			)
				phases.push('masked');
		}).observe(document, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['class']
		});
	});
	await page.setViewportSize({ width: 960, height: 640 });
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await openVault(page);
	await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
	await page.mouse.click(5, 5);
	for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
	await expect(page.locator('.selection-title h2')).toContainText(packages[2].name);
	await page.locator('.access-button').click();
	await expect(page.locator('.reader-wrap')).not.toHaveAttribute('inert');
	await expect(page.locator('.reader-wrap')).toHaveCSS('opacity', '1');
	await expect(page.locator('#reader-title')).toHaveText(packages[2].name);
	await expect(page.locator('#reader-title')).toHaveCSS('opacity', '1');
	await expect(page.getByRole('button', { name: '复制安装命令', exact: true })).toBeEnabled();
	await expect(page.locator('.reader-wrap')).toHaveAttribute('data-inspection', 'ready', {
		timeout: 30000
	});
	await expect(page.locator('.reader-wrap')).toHaveAttribute('data-clarity', '1.000', {
		timeout: 30000
	});
	const phases = await page.evaluate(
		() => (window as typeof window & { motionPhases: string[] }).motionPhases
	);
	expect(phases).toContain('scan');
	expect(phases).not.toContain('masked');
	await expect(page.locator('.document-redaction-window')).toHaveCount(0, { timeout: 15000 });
	const box = (await page.locator('.model-stage').boundingBox())!;
	await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 1 });
	await page.mouse.up();
	await page.waitForTimeout(500);
	// Reverse the return before the next draw, while the cover is still rotated.
	await page.evaluate(async () => {
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await Promise.resolve();
		document.querySelector<HTMLButtonElement>('.access-button')!.click();
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
	});
	await expect(page.locator('.viewer-open')).toBeEnabled({ timeout: 15000 });
	await page.keyboard.press('Escape');
	await expect(page.locator('.reader-wrap')).toHaveAttribute('data-inspection', 'preview', {
		timeout: 15000
	});
	await expect(page.locator('.selection-title h2')).toContainText(packages[2].name);
});

for (const width of [1440, 390]) {
	test(`detail stays readable while the model is loading at ${width}px`, async ({
		page,
		context
	}, testInfo) => {
		await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		let release!: () => void;
		const modelPending = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/*.glb', async (route) => {
			await modelPending;
			await route.continue();
		});
		try {
			await openVault(page);
			await page.locator('.access-button').click();
			const reader = page.locator('.reader-wrap');
			await expect(reader).toHaveAttribute('data-clarity', '0.000');
			await expect(reader).not.toHaveAttribute('inert');
			await expect(reader).toHaveCSS('opacity', '1');
			await expect(reader).toHaveCSS('translate', '0px');
			await expect(page.locator('#reader-title')).toHaveText(packages[0].name);
			await expect(page.locator('.document-redaction-window')).toHaveCount(0);
			await expect(page.getByRole('link', { name: '下载软件包' })).toHaveAttribute(
				'href',
				`/x86_64/${packages[0].filename}`
			);
			await page.getByRole('button', { name: '复制安装命令', exact: true }).click();
			expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
				`sudo pacman -S -- ${packages[0].name}`
			);
			await page.locator('#reader-title').scrollIntoViewIfNeeded();
			await reader.screenshot({ path: testInfo.outputPath('readable-detail.png') });
			const height = await reader.evaluate((el) => el.scrollHeight);
			const skip = page.getByRole('button', { name: /跳过模型动效/ });
			await skip.click();
			await expect(skip).toBeHidden();
			await expect(reader).toHaveJSProperty('scrollHeight', height);
			await page.keyboard.press('Escape');
			await expect(reader).toHaveAttribute('inert');
			await page.locator('.access-button').click();
			await expect(reader).toHaveCSS('opacity', '1');
			await expect(page.locator('.document-redaction-window')).toHaveCount(0);
		} finally {
			release();
			await page.unrouteAll({ behavior: 'wait' });
		}
	});
}

test('HTTP errors can be retried and differ from an empty index', async ({ page }) => {
	let first = true;
	await page.route('**/packages.json', (route) => {
		if (first) {
			first = false;
			return route.fulfill({ status: 503, body: 'Unavailable' });
		}
		return route.fulfill({ json: [] });
	});
	await page.goto('/');
	await page
		.getByRole('navigation', { name: '主导航' })
		.getByRole('button', { name: /软件目录/ })
		.click();
	await expect(page.getByRole('alert')).toContainText('暂时无法读取目录');
	await page.getByRole('button', { name: /重新连接/ }).click();
	await expect(page.getByText('仓库中暂无软件包')).toBeVisible();
	await expect(page.getByRole('button', { name: '下一页', exact: true })).toBeDisabled();
});

test('unsupported WebGL retains a usable pure directory and detail view', async ({ page }) => {
	await page.addInitScript(() => {
		const original = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (
			this: HTMLCanvasElement,
			type: string,
			...args: unknown[]
		) {
			if (type.startsWith('webgl')) return null;
			return Reflect.apply(original, this, [type, ...args]);
		} as typeof original;
	});
	await page.route('**/packages.json', (route) => route.fulfill({ json: packages }));
	await page.goto('/');
	await expect(page.locator('.flat-notice')).toContainText('三维场景暂不可用');
	await expect(page.locator('.package-row')).toHaveCount(24);
	await page.locator('.package-row').first().click();
	await expect(page.locator('#reader-title')).toHaveText(packages[0].name);
	await expect(page.getByRole('button', { name: '复制安装命令', exact: true })).toBeVisible();
});

test('mobile retains a model above readable content, and dialogs do not overflow', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openVault(page);
	await catalog(page);
	const drawer = (await page.getByRole('dialog', { name: '软件目录', exact: true }).boundingBox())!;
	const pagination = (await page.locator('.catalog-pagination').boundingBox())!;
	expect(drawer.x).toBe(0);
	expect(drawer.width).toBe(390);
	expect(pagination.y + pagination.height).toBeLessThanOrEqual(844);
	await page.getByRole('searchbox').fill('tool-02');
	await page.locator('.package-row').first().click();
	await expect(page.locator('#reader-title')).toHaveText(packages[1].name);
	const model = (await page.locator('.model-stage').boundingBox())!;
	const reader = (await page.locator('.reader-wrap').boundingBox())!;
	expect(reader.y).toBeGreaterThan(model.y + model.height);
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	await page.getByRole('button', { name: /接入 OUR/ }).click();
	const dialog = page.getByRole('dialog', { name: '接入说明', exact: true });
	await expect(dialog).toBeVisible();
	expect(await dialog.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false);
});
