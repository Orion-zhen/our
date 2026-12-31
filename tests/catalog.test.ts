import assert from 'node:assert/strict';
import test from 'node:test';
import {
	parsePackages,
	queryPackages,
	formatBytes,
	formatDate,
	repositoryConfig,
	keyCommand
} from '../src/lib/catalog.ts';

const raw = [
	{
		name: 'alpha-git',
		version: '1-1',
		arch: 'x86_64',
		size: 2048,
		filename: 'alpha-git-1-1-x86_64.pkg.tar.zst',
		pkgdesc: 'A clipboard tool',
		license: 'MIT',
		depend: 'glibc',
		builddate: 1700000000
	},
	{
		name: 'beta-bin',
		version: '2-1',
		arch: 'any',
		size: 512,
		filename: 'beta-bin-2-1-any.pkg.tar.zst',
		pkgdesc: 'A desktop tool',
		license: ['MIT', 'BSD'],
		depend: ['glibc', 'gtk4'],
		builddate: 1800000000
	},
	{
		name: 'gamma',
		version: '3-1',
		arch: 'x86_64',
		size: 4096,
		filename: 'gamma-3-1-x86_64.pkg.tar.zst',
		url: 'javascript:alert(1)'
	}
];

test('normalizes package metadata produced by the repository builder', () => {
	const packages = parsePackages(raw);
	assert.deepEqual(packages[0].license, ['MIT']);
	assert.deepEqual(packages[0].depend, ['glibc']);
	assert.deepEqual(packages[1].license, ['MIT', 'BSD']);
	assert.equal(packages[2].installed_size, null);
	assert.equal(packages[2].url, '');
	assert.deepEqual(packages[2].depend, []);
});

test('searches all packages by case-insensitive name, description and architecture', () => {
	const packages = parsePackages(raw);
	assert.deepEqual(
		queryPackages(packages, 'CLIPBOARD x86', 'all', 'name').map((p) => p.name),
		['alpha-git']
	);
	assert.deepEqual(
		queryPackages(packages, '  beta  ', 'all', 'name').map((p) => p.name),
		['beta-bin']
	);
	assert.equal(queryPackages(packages, 'not-found', 'all', 'name').length, 0);
});

test('filters real package suffixes and sorts without mutating the source', () => {
	const packages = parsePackages(raw);
	assert.deepEqual(
		queryPackages(packages, '', 'git', 'name').map((p) => p.name),
		['alpha-git']
	);
	assert.deepEqual(
		queryPackages(packages, '', 'bin', 'name').map((p) => p.name),
		['beta-bin']
	);
	assert.deepEqual(
		queryPackages(packages, '', 'all', 'size').map((p) => p.name),
		['gamma', 'alpha-git', 'beta-bin']
	);
	assert.deepEqual(
		queryPackages(packages, '', 'all', 'newest').map((p) => p.name),
		['beta-bin', 'alpha-git', 'gamma']
	);
	assert.deepEqual(
		packages.map((p) => p.name),
		['alpha-git', 'beta-bin', 'gamma']
	);
});

test('rejects unsafe package names and paths at the JSON boundary', () => {
	for (const invalid of [
		null,
		{},
		[null],
		[{ ...raw[0], name: '$(touch owned)' }],
		[{ ...raw[0], filename: '../file.pkg.tar.zst' }],
		[{ ...raw[0], size: -1 }],
		[raw[0], raw[0]]
	]) {
		assert.throws(() => parsePackages(invalid));
	}
	assert.deepEqual(parsePackages([]), []);
});

test('formats zero sizes and UTC dates accurately', () => {
	assert.equal(formatBytes(0), '0 B');
	assert.equal(formatBytes(1024), '1.0 KiB');
	assert.equal(formatBytes(1024 ** 2), '1.0 MiB');
	assert.equal(formatBytes(1024 ** 3), '1.00 GiB');
	assert.equal(formatDate(1700000000), '2023-11-14');
});

test('repository setup preserves architecture interpolation and signature verification', () => {
	assert.ok(repositoryConfig.includes('/our/$arch'));
	assert.ok(!repositoryConfig.includes('TrustAll'));
	assert.ok(keyCommand.includes('--recv-keys A3FDD6FAAEE2C0D0'));
	assert.ok(keyCommand.includes('--lsign-key A3FDD6FAAEE2C0D0'));
});
