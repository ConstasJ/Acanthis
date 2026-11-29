import type { Volume } from "./types";

const RANGE_TOKEN_PATTERN = /^(\d+)-(\d+)$/;
const INTEGER_TOKEN_PATTERN = /^\d+$/;

export class VolumeSelectionError extends Error {
	readonly exitCode = 2;

	constructor(message: string, options?: { cause?: unknown }) {
		super(
			message,
			options?.cause !== undefined ? { cause: options.cause } : undefined,
		);
		this.name = "VolumeSelectionError";
	}
}

export function parseVolumeSelection(
	spec: string | undefined,
	volumes: readonly Volume[],
): Volume[] {
	if (spec === undefined) {
		return [...volumes];
	}
	if (spec.trim() === "") {
		throw new VolumeSelectionError("Volume selection cannot be empty");
	}

	const tokens = spec.split(",");
	const selectedIndices = new Set<number>();

	for (const rawToken of tokens) {
		const token = rawToken.trim();
		if (!token) {
			throw new VolumeSelectionError(
				`Invalid volume selection "${spec}": empty token`,
			);
		}

		const rangeMatch = RANGE_TOKEN_PATTERN.exec(token);
		if (rangeMatch?.[1] && rangeMatch[2]) {
			const start = Number.parseInt(rangeMatch[1], 10);
			const end = Number.parseInt(rangeMatch[2], 10);
			if (start < 1 || end < 1 || start > end || end > volumes.length) {
				throw new VolumeSelectionError(
					volumes.length > 0
						? `Volume range "${token}" is out of bounds (available: 1-${volumes.length})`
						: `Volume range "${token}" is out of bounds (novel has no volumes)`,
				);
			}
			for (let idx = start - 1; idx <= end - 1; idx += 1) {
				selectedIndices.add(idx);
			}
			continue;
		}

		if (INTEGER_TOKEN_PATTERN.test(token)) {
			const indexOneBased = Number.parseInt(token, 10);
			if (indexOneBased >= 1 && indexOneBased <= volumes.length) {
				selectedIndices.add(indexOneBased - 1);
				continue;
			}
			const matchedById = volumes.findIndex((volume) => volume.id === token);
			if (matchedById !== -1) {
				selectedIndices.add(matchedById);
				continue;
			}
			throw new VolumeSelectionError(
				volumes.length > 0
					? `Volume "${token}" is out of range (available: 1-${volumes.length})`
					: `Volume "${token}" is out of range (novel has no volumes)`,
			);
		}

		const matchedById = volumes.findIndex((volume) => volume.id === token);
		if (matchedById !== -1) {
			selectedIndices.add(matchedById);
			continue;
		}

		throw new VolumeSelectionError(
			`Invalid or unknown volume selection "${token}"`,
		);
	}

	const result: Volume[] = [];
	for (let i = 0; i < volumes.length; i += 1) {
		if (selectedIndices.has(i)) {
			const volume = volumes[i];
			if (volume) {
				result.push(volume);
			}
		}
	}
	return result;
}
