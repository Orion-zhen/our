import { test, expect, type Page } from '@playwright/test';

interface DrawProbe {
	calls: number;
	lastDraw: number;
}

async function drawCount(page: Page) {
	return page.evaluate(
		() => (window as typeof window & { viewerDraws: DrawProbe }).viewerDraws.calls
	);
}

async function idle(page: Page) {
	await page.waitForFunction(
		() => {
			const probe = (window as typeof window & { viewerDraws: DrawProbe }).viewerDraws;
			return probe.calls > 0 && performance.now() - probe.lastDraw > 750;
		},
		undefined,
		{ polling: 100, timeout: 30000 }
	);
	const calls = await drawCount(page);
	await page.waitForTimeout(500);
	expect(await drawCount(page)).toBe(calls);
}

test('viewer sleeps when settled and redraws for camera, material, assembly and size changes', async ({
	page
}) => {
	test.setTimeout(120000);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript(() => {
		const probe: DrawProbe = { calls: 0, lastDraw: 0 };
		Object.defineProperty(window, 'viewerDraws', { value: probe });
		const draw = WebGL2RenderingContext.prototype.drawElements;
		WebGL2RenderingContext.prototype.drawElements = function (...args) {
			if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('.viewer-stage')) {
				probe.calls++;
				probe.lastDraw = performance.now();
			}
			return Reflect.apply(draw, this, args);
		};
	});
	await page.route('**/packages.json', (route) =>
		route.fulfill({
			json: [
				{
					name: 'viewer-tool',
					version: '1-1',
					arch: 'any',
					size: 1024,
					filename: 'viewer-tool-1-1-any.pkg.tar.zst'
				}
			]
		})
	);
	await page.goto('/');
	await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
	await page.locator('.access-button').click();
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.getByRole('button', { name: /360° 查看软件匣/ }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-state', 'ready', {
		timeout: 30000
	});
	await idle(page);

	let calls = await drawCount(page);
	await page.getByRole('button', { name: '放大模型', exact: true }).click();
	await expect.poll(() => drawCount(page)).toBeGreaterThan(calls);
	await idle(page);

	await page.getByRole('button', { name: '磨砂', exact: true }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-clarity', '0.000', {
		timeout: 30000
	});
	await idle(page);
	await page.getByRole('button', { name: /拆解软件匣/ }).click();
	await expect(page.locator('.viewer-content')).toHaveAttribute('data-spread', '1.000', {
		timeout: 30000
	});
	await idle(page);

	calls = await drawCount(page);
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Home');
	await expect.poll(() => drawCount(page)).toBeGreaterThan(calls);
	await idle(page);

	calls = await drawCount(page);
	const canvas = (await page.locator('.viewer-stage canvas').boundingBox())!;
	await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
	await page.mouse.down();
	await page.mouse.move(canvas.x + canvas.width / 2 + 30, canvas.y + canvas.height / 2, {
		steps: 2
	});
	await page.mouse.up();
	await expect.poll(() => drawCount(page)).toBeGreaterThan(calls);
	await idle(page);

	calls = await drawCount(page);
	await page.mouse.wheel(0, -120);
	await expect.poll(() => drawCount(page)).toBeGreaterThan(calls);
	await idle(page);

	calls = await drawCount(page);
	await page.setViewportSize({ width: 390, height: 780 });
	await expect.poll(() => drawCount(page)).toBeGreaterThan(calls);
	await idle(page);
});
