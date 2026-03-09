import process from 'node:process';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = resolve( dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const sourceFile = resolve( rootDir, 'src/zig/three-wasm-core.zig' );
const scalarOutputFile = resolve( rootDir, 'build/zig/three-wasm-core.wasm' );
const simdOutputFile = resolve( rootDir, 'build/zig/three-wasm-core-simd.wasm' );

await mkdir( dirname( scalarOutputFile ), { recursive: true } );

function buildWasm( outputFile, extraArgs = [] ) {

	const result = spawnSync( 'zig', [
		'build-exe',
		sourceFile,
		'-target', 'wasm32-freestanding',
		'-O', 'ReleaseSmall',
		'-fno-entry',
		'-rdynamic',
		...extraArgs,
		`-femit-bin=${ outputFile }`
	], {
		cwd: rootDir,
		stdio: 'inherit'
	} );

	if ( result.error ) {

		throw result.error;

	}

	if ( result.status !== 0 ) {

		process.exit( result.status ?? 1 );

	}

}

buildWasm( scalarOutputFile );
buildWasm( simdOutputFile, [ '-mcpu', 'baseline+simd128' ] );
