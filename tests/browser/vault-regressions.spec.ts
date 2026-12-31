import { test, expect, type Page } from '@playwright/test';

const packages = Array.from({ length: 31 }, (_, i) => ({
	name: `tool-${String(i + 1).padStart(2, '0')}`,
	version: '1-1',
	arch: 'any',
	filename: `tool-${String(i + 1).padStart(2, '0')}-1-1-any.pkg.tar.zst`,
	size: 1024,
	pkgdesc: 'A package for a Linux desktop'
}));

async function openIndex(page: Page) {
	await page.route('**/packages.json', (route) => route.fulfill({ json: packages }));
	await page.goto('/');
	await expect(page.locator('.selection-title h2')).toContainText(packages[0].name);
}

async function holdModel(page: Page) {
	let release!: () => void;
	const pending = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/*.glb', async (route) => {
		await pending;
		await route.continue();
	});
	return release;
}

for (const [width, height] of [
	[320, 568],
	[375, 667],
	[390, 844]
]) {
	test(`small-screen reading button is not covered at ${width}x${height}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		const release = await holdModel(page);
		try {
			await openIndex(page);
			const button = page.locator('.access-button');
			await button.scrollIntoViewIfNeeded();
			const box = (await button.boundingBox())!;
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
			await expect(page.locator('.reader-wrap')).toHaveClass(/open/);
			await expect(page.locator('#reader-title')).toHaveText(packages[0].name);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
				true
			);
		} finally {
			release();
			await page.unrouteAll({ behavior: 'wait' });
		}
	});
}

test('mobile directory selection brings its detail into view and focuses the title', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const release = await holdModel(page);
	try {
		await openIndex(page);
		await page
			.getByRole('navigation')
			.getByRole('button', { name: /软件目录/ })
			.click();
		await page.getByRole('button', { name: /展开目录/ }).click();
		await page.locator('.package-row').first().click();
		await expect(page.locator('#reader-title')).toBeFocused();
		await expect(page.locator('#reader-title')).toBeInViewport();
		await page.keyboard.press('Escape');
		await expect(page.locator('.package-row.selected')).toBeFocused();
	} finally {
		release();
		await page.unrouteAll({ behavior: 'wait' });
	}
});

test('unavailable WebGL cannot leave the usable directory for a broken scene', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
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
	await expect(page.locator('.flat-notice')).toBeVisible();
	await expect(page.getByRole('button', { name: /返回空间视图/ })).toBeDisabled();
	await expect(page.locator('.package-row')).toHaveCount(24);
});

test('a skip requested before model loading is retained, then reset on returning', async ({
	page
}) => {
	test.setTimeout(120000);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(() => {
		let drawn = false;
		const request = window.requestAnimationFrame.bind(window);
		window.requestAnimationFrame = (callback) =>
			request((time) => {
				if (!drawn) callback(time);
			});
		const draw = WebGL2RenderingContext.prototype.drawElementsInstanced;
		WebGL2RenderingContext.prototype.drawElementsInstanced = function (...args) {
			if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('.scene-ready'))
				drawn = true;
			return Reflect.apply(draw, this, args);
		};
	});
	const release = await holdModel(page);
	try {
		await openIndex(page);
		await page.locator('.access-button').click();
		await page.getByRole('button', { name: /跳过模型动效/ }).click();
		await expect(page.getByRole('button', { name: /跳过模型动效/ })).not.toBeVisible();
		await page.keyboard.press('Escape');
		await page.locator('.access-button').click();
		await expect(page.getByRole('button', { name: /跳过模型动效/ })).toBeVisible();
		await page.getByRole('button', { name: /跳过模型动效/ }).click();
		release();
		await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
		// Inspect the first frame so a naturally completed reveal cannot satisfy this assertion.
		await expect(page.locator('.reader-wrap')).toHaveAttribute('data-clarity', '1.000', {
			timeout: 30000
		});
	} finally {
		release();
		await page.unrouteAll({ behavior: 'wait' });
	}
});
