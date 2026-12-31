import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './tests/browser',
	fullyParallel: true,
	timeout: 60000,
	workers: 1,
	use: {
		baseURL: 'http://127.0.0.1:4173',
		viewport: { width: 1440, height: 1000 },
		launchOptions: { args: ['--enable-unsafe-swiftshader'] },
		trace: { mode: 'retain-on-failure', screenshots: false }
	},
	webServer: {
		command: 'npm run dev -- --host 127.0.0.1 --port 4173',
		url: 'http://127.0.0.1:4173',
		reuseExistingServer: !process.env.CI
	}
});
