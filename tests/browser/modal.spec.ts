import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.route('**/packages.json', (route) => route.fulfill({ json: [] }));
	// Keep the scene loading so WebGL work cannot delay input during the transition.
	await page.route('**/*.glb', () => {});
	await page.goto('/');
	await expect(page.getByRole('button', { name: /接入 OUR/ })).toBeEnabled();
});

test('changing system motion during entry settles the about dialog without moving focus', async ({
	page
}) => {
	const trigger = page.getByRole('button', { name: /关于 \/ 许可/ });
	const dialog = page.getByRole('dialog', { name: '关于 / 许可' });
	const license = dialog.getByRole('link', { name: /RhineLabUI · MIT/ });
	const backdrop = () =>
		dialog.evaluate((el) => Number(getComputedStyle(el, '::backdrop').opacity));
	await trigger.click();
	await expect(dialog.getByRole('button', { name: '关闭关于 / 许可' })).toBeFocused();
	expect(await backdrop()).toBeLessThan(1);
	await license.focus();
	for (const reducedMotion of ['reduce', 'no-preference', 'reduce'] as const) {
		await page.emulateMedia({ reducedMotion });
		await expect(dialog).toHaveCSS('opacity', '1');
		await expect(dialog).toHaveCSS('transform', 'none');
		expect(await backdrop()).toBe(1);
		await expect(license).toBeFocused();
	}
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
});

test('reversing an exit keeps the same dialog and restores keyboard focus', async ({ page }) => {
	const trigger = page.getByRole('button', { name: /接入 OUR/ });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: '接入说明' });
	await expect(dialog).toHaveCSS('transform', 'none');
	const reused = await trigger.evaluate(async (button: HTMLButtonElement) => {
		const panel = document.querySelector<HTMLDialogElement>('dialog:modal')!;
		panel.requestClose();
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
		button.click();
		await Promise.resolve();
		return panel === document.querySelector('dialog:modal');
	});
	expect(reused).toBe(true);
	const close = dialog.getByRole('button', { name: '关闭接入说明' });
	await expect(close).toBeFocused();
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(close).toBeFocused();
});

test('the drawer owns focus and shortcuts until its exit completes', async ({ page }) => {
	const trigger = page.getByRole('navigation').getByRole('button', { name: /软件目录/ });
	await trigger.focus();
	await page.keyboard.press('/');
	const drawer = page.locator('dialog.drawer[open]');
	await expect(drawer.getByRole('searchbox')).toBeFocused();
	await expect(drawer).toHaveCSS('transform', 'none');
	await expect(drawer).toHaveCSS('display', 'flex');
	const exiting = await drawer.evaluate(async (dialog: HTMLDialogElement) => {
		dialog.requestClose();
		await Promise.resolve();
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
		return dialog.matches(':modal');
	});
	expect(exiting).toBe(true);
	await expect(drawer).toHaveCount(0);
	await expect(trigger).toBeFocused();
});
