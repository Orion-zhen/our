import * as v from 'valibot';

const bytes = v.pipe(v.number(), v.finite(), v.minValue(0));
const strings = v.pipe(
	v.fallback(v.union([v.string(), v.array(v.string())]), () => []),
	v.transform((value) => (typeof value === 'string' ? [value] : value))
);
const packageSchema = v.object({
	name: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9@_+][a-zA-Z0-9@._+-]*$/)),
	version: v.string(),
	arch: v.string(),
	size: bytes,
	filename: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9@._+:-]+\.pkg\.tar\.zst$/)),
	pkgdesc: v.fallback(v.string(), ''),
	url: v.fallback(v.pipe(v.string(), v.regex(/^https?:\/\//i)), ''),
	license: strings,
	depend: strings,
	installed_size: v.fallback(v.nullable(bytes), null),
	builddate: v.fallback(
		v.nullable(v.pipe(v.number(), v.gtValue(0), v.ltValue(8640000000000))),
		null
	)
});

export type SoftwarePackage = v.InferOutput<typeof packageSchema>;

export type PackageFilter = 'all' | 'git' | 'bin';
export type PackageSort = 'name' | 'size' | 'newest';
export const PAGE_SIZE = 24;

export const parsePackages = v.parser(
	v.pipe(
		v.array(packageSchema, '软件包索引不是有效的数组。'),
		v.check(
			(packages) => new Set(packages.map((p) => p.filename)).size === packages.length,
			'软件包索引包含重复文件名。'
		)
	),
	{ abortEarly: true, message: '软件包索引包含无效条目。' }
);

export function queryPackages(
	packages: SoftwarePackage[],
	query: string,
	filter: PackageFilter,
	sort: PackageSort
): SoftwarePackage[] {
	const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
	return packages
		.filter((p) => {
			const text = `${p.name} ${p.pkgdesc} ${p.arch}`.toLocaleLowerCase();
			return (
				terms.every((term) => text.includes(term)) &&
				(filter === 'all' || p.name.endsWith(`-${filter}`))
			);
		})
		.sort((a, b) => {
			if (sort === 'size') return b.size - a.size || a.name.localeCompare(b.name);
			if (sort === 'newest')
				return (b.builddate ?? 0) - (a.builddate ?? 0) || a.name.localeCompare(b.name);
			return a.name.localeCompare(b.name);
		});
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KiB`;
	if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
	return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
}

export function formatDate(timestamp: number): string {
	return new Date(timestamp * 1000).toISOString().slice(0, 10);
}

export const keyCommand = `sudo pacman-key --recv-keys A3FDD6FAAEE2C0D0 --keyserver keyserver.ubuntu.com
sudo pacman-key --lsign-key A3FDD6FAAEE2C0D0`;
export const repositoryConfig = `[our]
Server = https://orion-zhen.github.io/our/$arch`;
