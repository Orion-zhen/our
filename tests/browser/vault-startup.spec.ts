import { test, expect } from '@playwright/test';

interface StartupProbe {
	firstBatch: number | null;
	invalidMatrices: number;
}

for (const timestampLag of [0, 400]) {
	test(`first scene frame stays valid across reloads with a ${timestampLag}ms timestamp lag`, async ({
		page
	}) => {
		test.setTimeout(120000);
		await page.setViewportSize({ width: 2294, height: 1329 });
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await page.route('**/packages.json', (route) =>
			route.fulfill({
				json: [
					{
						name: 'startup-tool',
						version: '1-1',
						arch: 'any',
						filename: 'startup-tool-1-1-any.pkg.tar.zst',
						size: 1024
					}
				]
			})
		);
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		page.on('console', (message) => {
			if (message.type() === 'error') errors.push(message.text());
		});
		await page.addInitScript((lag) => {
			const probe: StartupProbe = { firstBatch: null, invalidMatrices: 0 };
			Object.defineProperty(window, 'startupProbe', { value: probe });
			const request = window.requestAnimationFrame.bind(window);
			// Hold the first rendered frame for inspection instead of letting later frames hide it.
			window.requestAnimationFrame = (callback) =>
				request((timestamp) => {
					if (probe.firstBatch === null) callback(Math.max(0, timestamp - lag));
				});
			const gl = WebGL2RenderingContext.prototype;
			const draw = gl.drawElementsInstanced;
			gl.drawElementsInstanced = function (mode, count, type, offset, instances) {
				if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('.scene-ready'))
					probe.firstBatch ??= instances;
				return draw.call(this, mode, count, type, offset, instances);
			};
			const matrix = gl.uniformMatrix4fv;
			gl.uniformMatrix4fv = function (location, transpose, data, ...range) {
				if (Array.from(data).some((value) => !Number.isFinite(value))) probe.invalidMatrices++;
				return matrix.call(this, location, transpose, data, ...range);
			};
		}, timestampLag);
		for (let reload = 0; reload < 4; reload++) {
			if (reload === 0) await page.goto('/');
			else await page.reload();
			await expect(page.locator('.scene-ready')).toBeVisible({ timeout: 30000 });
			await page.waitForFunction(
				() =>
					(window as typeof window & { startupProbe: StartupProbe }).startupProbe.firstBatch !==
					null,
				undefined,
				{ polling: 50 }
			);
			const probe = await page.evaluate(
				() => (window as typeof window & { startupProbe: StartupProbe }).startupProbe
			);
			expect(probe.firstBatch).toBeGreaterThan(200);
			expect(probe.firstBatch).toBeLessThan(512);
			expect(probe.invalidMatrices).toBe(0);
			await expect(page.locator('.selection-title h2')).toContainText('startup-tool');
		}
		expect(errors).toEqual([]);
	});
}
