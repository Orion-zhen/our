import { writeFile } from 'node:fs/promises';

const url = 'https://orion-zhen.github.io/our/packages.json';
const response = await fetch(url);
if (!response.ok) throw new Error(`Package index request failed: HTTP ${response.status}`);
const packages = await response.json();
if (!Array.isArray(packages)) throw new Error('Package index must be an array.');
await writeFile(
	new URL('../static/packages.json', import.meta.url),
	`${JSON.stringify(packages, null, 2)}\n`
);
console.log(
	`Downloaded ${packages.length} published packages to static/packages.json. This local snapshot is ignored by Git.`
);
