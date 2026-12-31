import { expect, test } from '@playwright/test';

const name = 'adaptive-archive-toolkit-with-a-long-package-name-development-bin';

test('long package content reflows between stacked and side-by-side reading on resize', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('**/*.glb', () => {});
	await page.route('**/packages.json', (route) =>
		route.fulfill({
			json: [
				{
					name,
					arch: 'any',
					size: 1024,
					version: '2026.10.24.r1200.0ad111-3',
					filename: `${name}-1-1-any.pkg.tar.zst`,
					pkgdesc: 'Archive metadata and command line utilities. '.repeat(6)
				}
			]
		})
	);
	await page.setViewportSize({ width: 320, height: 568 });
	await page.goto('/');
	await expect(page.locator('.selection-title h2')).toHaveText(name);
	const title = page.locator('.selection-title h2');
	expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
	const access = page.locator('.access-button');
	const navigation = page.locator('.array-navigation');
	const button = (await access.boundingBox())!;
	expect((await navigation.boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height);
	await access.click();
	for (const [width, height] of [
		[320, 568],
		[390, 844],
		[844, 390],
		[768, 1024],
		[1280, 720]
	]) {
		await page.setViewportSize({ width, height });
		const stage = (await page.locator('.model-stage').boundingBox())!;
		const reader = (await page.locator('.reader-wrap.open').boundingBox())!;
		const controls = (await page.locator('.detail-model-controls').boundingBox())!;
		expect(stage.height).toBeGreaterThan(0);
		expect(controls.y).toBeGreaterThanOrEqual(stage.y + stage.height);
		if (width <= 390) expect(reader.y).toBeGreaterThanOrEqual(controls.y + controls.height);
		else expect(reader.x).toBeGreaterThan(stage.x + stage.width);
		await expect(page.locator('footer')).toBeInViewport({ ratio: 0.98 });
		const link = page.getByRole('link', { name: '下载软件包' });
		await link.scrollIntoViewIfNeeded();
		await expect(link).toBeInViewport();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	}
});
