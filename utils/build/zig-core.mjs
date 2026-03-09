import process from 'node:process';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = resolve( dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const sourceFile = resolve( rootDir, 'src/zig/three-wasm-core.zig' );
const outputFile = resolve( rootDir, 'build/zig/three-wasm-core.wasm' );

await mkdir( dirname( outputFile ), { recursive: true } );

const result = spawnSync( 'zig', [
	'build-exe',
	sourceFile,
	'-target', 'wasm32-freestanding',
	'-O', 'ReleaseSmall',
	'-fno-entry',
	'-rdynamic',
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
