import console from 'node:console';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import * as THREE from '../../src/Three.Core.js';

const objectLoops = 200000;
const batchCount = 8192;
const batchRounds = 120;
const hierarchyCount = 8192;
const hierarchyRounds = 120;

function median( values ) {

	const sorted = [ ...values ].sort( ( a, b ) => a - b );
	const mid = Math.floor( sorted.length / 2 );

	return sorted.length % 2 === 0 ? ( sorted[ mid - 1 ] + sorted[ mid ] ) / 2 : sorted[ mid ];

}

function benchmark( fn, samples = 7 ) {

	const timings = [];

	for ( let i = 0; i < samples; i ++ ) {

		const start = performance.now();
		fn();
		timings.push( performance.now() - start );

	}

	return {
		bestMs: Math.min( ...timings ),
		medianMs: median( timings )
	};

}

function reportRow( name, jsStats, zigStats ) {

	const speedup = jsStats.medianMs / zigStats.medianMs;
	const delta = ( ( zigStats.medianMs - jsStats.medianMs ) / jsStats.medianMs ) * 100;
	const direction = speedup >= 1 ? 'x faster' : 'x slower';

	console.log(
		`${ name.padEnd( 24 ) } JS ${ jsStats.medianMs.toFixed( 2 ) }ms` +
		` | Zig ${ zigStats.medianMs.toFixed( 2 ) }ms` +
		` | ${ Math.abs( speedup ).toFixed( 2 ) } ${ direction }` +
		` | delta ${ delta.toFixed( 1 ) }%`
	);

}

function classifyDelta( jsStats, zigStats, neutralBandPct = 5 ) {

	const deltaPct = ( ( zigStats.medianMs - jsStats.medianMs ) / jsStats.medianMs ) * 100;

	if ( deltaPct <= - neutralBandPct ) return 'boost';
	if ( deltaPct >= neutralBandPct ) return 'regression';

	return 'neutral';

}

function parseArgs( argv ) {

	const options = {
		jsonPath: null,
		baselinePath: null,
		maxRegressionPct: 5
	};

	for ( let i = 0; i < argv.length; i ++ ) {

		const arg = argv[ i ];

		if ( arg === '--json' ) {

			options.jsonPath = argv[ i + 1 ] !== undefined ? argv[ i + 1 ] : null;
			i ++;

		} else if ( arg === '--baseline' ) {

			options.baselinePath = argv[ i + 1 ] !== undefined ? argv[ i + 1 ] : null;
			i ++;

		} else if ( arg === '--max-regression-pct' ) {

			options.maxRegressionPct = Number( argv[ i + 1 ] );
			i ++;

		}

	}

	return options;

}

async function writeJsonReport( filePath, payload ) {

	const resolved = resolve( filePath );
	await mkdir( dirname( resolved ), { recursive: true } );
	await writeFile( resolved, `${ JSON.stringify( payload, null, 2 ) }\n` );

}

async function readJsonReport( filePath ) {

	const content = await readFile( resolve( filePath ), 'utf8' );
	return JSON.parse( content );

}

function benchmarkResult( jsStats, zigStats ) {

	return {
		js: jsStats,
		zig: zigStats,
		classification: classifyDelta( jsStats, zigStats ),
		deltaPct: ( ( zigStats.medianMs - jsStats.medianMs ) / jsStats.medianMs ) * 100,
		speedup: jsStats.medianMs / zigStats.medianMs
	};

}

function compareAgainstBaseline( currentReport, baselineReport, maxRegressionPct ) {

	const regressions = [];

	for ( const [ name, current ] of Object.entries( currentReport.benchmarks ) ) {

		const baseline = baselineReport.benchmarks[ name ];

		if ( baseline === undefined ) continue;

		const baselineMedian = baseline.zig.medianMs;
		const currentMedian = current.zig.medianMs;
		const regressionPct = ( ( currentMedian - baselineMedian ) / baselineMedian ) * 100;

		if ( regressionPct > maxRegressionPct ) {

			regressions.push( {
				name,
				baselineMedianMs: baselineMedian,
				currentMedianMs: currentMedian,
				regressionPct
			} );

		}

	}

	return regressions;

}

function createBatchInputs( count ) {

	const positions = new Float64Array( count * 3 );
	const quaternions = new Float64Array( count * 4 );
	const scales = new Float64Array( count * 3 );
	const output = new Float64Array( count * 16 );

	for ( let i = 0; i < count; i ++ ) {

		const pi = i * 3;
		const qi = i * 4;
		const angle = i * 0.001;
		const euler = new THREE.Euler( angle, angle * 0.5, - angle * 0.25, 'ZYX' );
		const quaternion = new THREE.Quaternion().setFromEuler( euler );

		positions[ pi + 0 ] = Math.sin( angle ) * 10;
		positions[ pi + 1 ] = Math.cos( angle ) * 5;
		positions[ pi + 2 ] = angle * 0.1;

		quaternions[ qi + 0 ] = quaternion.x;
		quaternions[ qi + 1 ] = quaternion.y;
		quaternions[ qi + 2 ] = quaternion.z;
		quaternions[ qi + 3 ] = quaternion.w;

		scales[ pi + 0 ] = 1 + ( i % 7 ) * 0.1;
		scales[ pi + 1 ] = 1 + ( i % 5 ) * 0.2;
		scales[ pi + 2 ] = 1 + ( i % 3 ) * 0.3;

	}

	return { positions, quaternions, scales, output };

}

function jsComposeBatch( positions, quaternions, scales, output, count ) {

	const matrix = new THREE.Matrix4();
	const position = new THREE.Vector3();
	const quaternion = new THREE.Quaternion();
	const scale = new THREE.Vector3();

	for ( let i = 0; i < count; i ++ ) {

		const pi = i * 3;
		const qi = i * 4;
		const mi = i * 16;

		position.set( positions[ pi + 0 ], positions[ pi + 1 ], positions[ pi + 2 ] );
		quaternion.set( quaternions[ qi + 0 ], quaternions[ qi + 1 ], quaternions[ qi + 2 ], quaternions[ qi + 3 ] );
		scale.set( scales[ pi + 0 ], scales[ pi + 1 ], scales[ pi + 2 ] );
		matrix.compose( position, quaternion, scale );
		output.set( matrix.elements, mi );

	}

}

function copyMatrixRange( output, outputOffset, input, inputOffset ) {

	for ( let i = 0; i < 16; i ++ ) {

		output[ outputOffset + i ] = input[ inputOffset + i ];

	}

}

function multiplyMatrixRanges( output, outputOffset, left, leftOffset, right, rightOffset ) {

	const a11 = left[ leftOffset + 0 ];
	const a12 = left[ leftOffset + 4 ];
	const a13 = left[ leftOffset + 8 ];
	const a14 = left[ leftOffset + 12 ];
	const a21 = left[ leftOffset + 1 ];
	const a22 = left[ leftOffset + 5 ];
	const a23 = left[ leftOffset + 9 ];
	const a24 = left[ leftOffset + 13 ];
	const a31 = left[ leftOffset + 2 ];
	const a32 = left[ leftOffset + 6 ];
	const a33 = left[ leftOffset + 10 ];
	const a34 = left[ leftOffset + 14 ];
	const a41 = left[ leftOffset + 3 ];
	const a42 = left[ leftOffset + 7 ];
	const a43 = left[ leftOffset + 11 ];
	const a44 = left[ leftOffset + 15 ];

	const b11 = right[ rightOffset + 0 ];
	const b12 = right[ rightOffset + 4 ];
	const b13 = right[ rightOffset + 8 ];
	const b14 = right[ rightOffset + 12 ];
	const b21 = right[ rightOffset + 1 ];
	const b22 = right[ rightOffset + 5 ];
	const b23 = right[ rightOffset + 9 ];
	const b24 = right[ rightOffset + 13 ];
	const b31 = right[ rightOffset + 2 ];
	const b32 = right[ rightOffset + 6 ];
	const b33 = right[ rightOffset + 10 ];
	const b34 = right[ rightOffset + 14 ];
	const b41 = right[ rightOffset + 3 ];
	const b42 = right[ rightOffset + 7 ];
	const b43 = right[ rightOffset + 11 ];
	const b44 = right[ rightOffset + 15 ];

	output[ outputOffset + 0 ] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
	output[ outputOffset + 4 ] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
	output[ outputOffset + 8 ] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
	output[ outputOffset + 12 ] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;

	output[ outputOffset + 1 ] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
	output[ outputOffset + 5 ] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
	output[ outputOffset + 9 ] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
	output[ outputOffset + 13 ] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;

	output[ outputOffset + 2 ] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
	output[ outputOffset + 6 ] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
	output[ outputOffset + 10 ] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
	output[ outputOffset + 14 ] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;

	output[ outputOffset + 3 ] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
	output[ outputOffset + 7 ] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
	output[ outputOffset + 11 ] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
	output[ outputOffset + 15 ] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;

}

function createHierarchyInputs( count ) {

	const parentIndices = new Int32Array( count );
	const { positions, quaternions, scales } = createBatchInputs( count );
	const localMatrices = new Float64Array( count * 16 );
	const output = new Float64Array( count * 16 );

	jsComposeBatch( positions, quaternions, scales, localMatrices, count );
	parentIndices[ 0 ] = - 1;

	for ( let i = 1; i < count; i ++ ) {

		parentIndices[ i ] = Math.floor( ( i - 1 ) / 4 );

	}

	return { parentIndices, localMatrices, output };

}

function jsPropagateWorldMatricesBatch( parentIndices, localMatrices, output, count ) {

	for ( let i = 0; i < count; i ++ ) {

		const matrixOffset = i * 16;
		const parentIndex = parentIndices[ i ];

		if ( parentIndex < 0 ) {

			copyMatrixRange( output, matrixOffset, localMatrices, matrixOffset );

		} else {

			multiplyMatrixRanges( output, matrixOffset, output, parentIndex * 16, localMatrices, matrixOffset );

		}

	}

}

function checksum( values, stride = 97 ) {

	let total = 0;

	for ( let i = 0; i < values.length; i += stride ) {

		total += values[ i ];

	}

	return total;

}

async function main() {

	const options = parseArgs( process.argv.slice( 2 ) );
	await THREE.initThreeZigRuntime();
	const zigRuntime = THREE.isThreeZigRuntimeActive() ? THREE : null;

	if ( zigRuntime === null ) {

		throw new Error( 'Zig runtime failed to initialize.' );

	}

	const euler = new THREE.Euler( 0.31, - 0.74, 1.28, 'ZYX' );
	const position = new THREE.Vector3( 2.5, - 4.25, 1.75 );
	const scale = new THREE.Vector3( 1.5, 0.75, 2.25 );
	const probe = new THREE.Vector3( - 3, 1.5, 0.25 );
	const left = new THREE.Matrix4().makeRotationFromEuler( new THREE.Euler( 0.2, 0.4, - 0.1, 'XYZ' ) );
	const right = new THREE.Matrix4().compose( position, new THREE.Quaternion().setFromEuler( euler ), scale );

	const jsObjectBenchmarks = {};
	const zigObjectBenchmarks = {};

	THREE.disableThreeZigRuntime();
	jsObjectBenchmarks.setFromEuler = benchmark( () => {

		const quaternion = new THREE.Quaternion();
		for ( let i = 0; i < objectLoops; i ++ ) quaternion.setFromEuler( euler );

	} );
	jsObjectBenchmarks.compose = benchmark( () => {

		const quaternion = new THREE.Quaternion().setFromEuler( euler );
		const matrix = new THREE.Matrix4();
		for ( let i = 0; i < objectLoops; i ++ ) matrix.compose( position, quaternion, scale );

	} );
	jsObjectBenchmarks.multiplyMatrices = benchmark( () => {

		const matrix = new THREE.Matrix4();
		for ( let i = 0; i < objectLoops; i ++ ) matrix.multiplyMatrices( left, right );

	} );
	jsObjectBenchmarks.applyMatrix4 = benchmark( () => {

		const vector = probe.clone();
		for ( let i = 0; i < objectLoops; i ++ ) vector.set( - 3, 1.5, 0.25 ).applyMatrix4( right );

	} );

	THREE.enableThreeZigRuntime();
	zigObjectBenchmarks.setFromEuler = benchmark( () => {

		const quaternion = new THREE.Quaternion();
		for ( let i = 0; i < objectLoops; i ++ ) quaternion.setFromEuler( euler );

	} );
	zigObjectBenchmarks.compose = benchmark( () => {

		const quaternion = new THREE.Quaternion().setFromEuler( euler );
		const matrix = new THREE.Matrix4();
		for ( let i = 0; i < objectLoops; i ++ ) matrix.compose( position, quaternion, scale );

	} );
	zigObjectBenchmarks.multiplyMatrices = benchmark( () => {

		const matrix = new THREE.Matrix4();
		for ( let i = 0; i < objectLoops; i ++ ) matrix.multiplyMatrices( left, right );

	} );
	zigObjectBenchmarks.applyMatrix4 = benchmark( () => {

		const vector = probe.clone();
		for ( let i = 0; i < objectLoops; i ++ ) vector.set( - 3, 1.5, 0.25 ).applyMatrix4( right );

	} );

	const batchInputs = createBatchInputs( batchCount );
	const hierarchyInputs = createHierarchyInputs( hierarchyCount );
	const jsBatch = benchmark( () => {

		THREE.disableThreeZigRuntime();
		for ( let i = 0; i < batchRounds; i ++ ) {

			jsComposeBatch( batchInputs.positions, batchInputs.quaternions, batchInputs.scales, batchInputs.output, batchCount );

		}

	} );

	THREE.enableThreeZigRuntime();
	const zigBatch = benchmark( () => {

		for ( let i = 0; i < batchRounds; i ++ ) {

			THREE.composeMatricesBatchWithZig(
				batchInputs.positions,
				batchInputs.quaternions,
				batchInputs.scales,
				batchInputs.output,
				batchCount
			);

		}

	} );

	const jsHierarchyBatch = benchmark( () => {

		for ( let i = 0; i < hierarchyRounds; i ++ ) {

			jsPropagateWorldMatricesBatch(
				hierarchyInputs.parentIndices,
				hierarchyInputs.localMatrices,
				hierarchyInputs.output,
				hierarchyCount
			);

		}

	} );

	const zigHierarchyBatch = benchmark( () => {

		for ( let i = 0; i < hierarchyRounds; i ++ ) {

			THREE.propagateWorldMatricesBatchWithZig(
				hierarchyInputs.parentIndices,
				hierarchyInputs.localMatrices,
				hierarchyInputs.output,
				hierarchyCount
			);

		}

	} );

	THREE.resetThreeZigTelemetry();
	THREE.setThreeZigTelemetryEnabled( true );
	THREE.enableThreeZigRuntime();

	const telemetryVector = probe.clone();
	const telemetryQuaternion = new THREE.Quaternion();
	const telemetryMatrix = new THREE.Matrix4();
	telemetryQuaternion.setFromEuler( euler );
	telemetryMatrix.compose( position, telemetryQuaternion, scale );
	telemetryMatrix.multiplyMatrices( left, right );
	telemetryVector.applyMatrix4( right );
	THREE.composeMatricesBatchWithZig(
		batchInputs.positions,
		batchInputs.quaternions,
		batchInputs.scales,
		batchInputs.output,
		batchCount
	);
	THREE.propagateWorldMatricesBatchWithZig(
		hierarchyInputs.parentIndices,
		hierarchyInputs.localMatrices,
		hierarchyInputs.output,
		hierarchyCount
	);

	const telemetry = THREE.getThreeZigTelemetrySnapshot();
	THREE.setThreeZigTelemetryEnabled( false );

	const report = {
		generatedAt: new Date().toISOString(),
		environment: {
			node: process.version,
			platform: process.platform,
			arch: process.arch
		},
		config: {
			objectLoops,
			batchCount,
			batchRounds,
			hierarchyCount,
			hierarchyRounds
		},
		benchmarks: {
			'Quaternion.setFromEuler': benchmarkResult( jsObjectBenchmarks.setFromEuler, zigObjectBenchmarks.setFromEuler ),
			'Matrix4.compose': benchmarkResult( jsObjectBenchmarks.compose, zigObjectBenchmarks.compose ),
			'Matrix4.multiplyMatrices': benchmarkResult( jsObjectBenchmarks.multiplyMatrices, zigObjectBenchmarks.multiplyMatrices ),
			'Vector3.applyMatrix4': benchmarkResult( jsObjectBenchmarks.applyMatrix4, zigObjectBenchmarks.applyMatrix4 ),
			'composeMatricesBatchWithZig': benchmarkResult( jsBatch, zigBatch ),
			'propagateWorldMatricesBatchWithZig': benchmarkResult( jsHierarchyBatch, zigHierarchyBatch )
		},
		telemetry
	};

	console.log( '\nPer-call hot path benchmark' );
	reportRow( 'Quaternion.setFromEuler', jsObjectBenchmarks.setFromEuler, zigObjectBenchmarks.setFromEuler );
	reportRow( 'Matrix4.compose', jsObjectBenchmarks.compose, zigObjectBenchmarks.compose );
	reportRow( 'Matrix4.multiplyMatrices', jsObjectBenchmarks.multiplyMatrices, zigObjectBenchmarks.multiplyMatrices );
	reportRow( 'Vector3.applyMatrix4', jsObjectBenchmarks.applyMatrix4, zigObjectBenchmarks.applyMatrix4 );

	console.log( '\nBatched compose benchmark' );
	reportRow( `compose ${ batchCount } x ${ batchRounds }`, jsBatch, zigBatch );
	console.log( `batch checksum: ${ checksum( batchInputs.output ).toFixed( 4 ) }` );

	console.log( '\nBatched hierarchy benchmark' );
	reportRow( `propagate ${ hierarchyCount } x ${ hierarchyRounds }`, jsHierarchyBatch, zigHierarchyBatch );
	console.log( `hierarchy checksum: ${ checksum( hierarchyInputs.output ).toFixed( 4 ) }` );
	console.log( `telemetry sample calls: ${ JSON.stringify( telemetry.operations ) }` );

	if ( options.jsonPath !== null ) {

		await writeJsonReport( options.jsonPath, report );
		console.log( `wrote benchmark report to ${ resolve( options.jsonPath ) }` );

	}

	if ( options.baselinePath !== null ) {

		const baseline = await readJsonReport( options.baselinePath );
		const regressions = compareAgainstBaseline( report, baseline, options.maxRegressionPct );

		if ( regressions.length > 0 ) {

			console.error( '\nRegression check failed:' );

			for ( const regression of regressions ) {

				console.error(
					`${ regression.name }: ${ regression.currentMedianMs.toFixed( 2 ) }ms vs baseline ${ regression.baselineMedianMs.toFixed( 2 ) }ms` +
					` (${ regression.regressionPct.toFixed( 1 ) }%)`
				);

			}

			process.exit( 1 );

		}

		console.log( `baseline check passed against ${ resolve( options.baselinePath ) }` );

	}
}

main().catch( ( error ) => {

	console.error( error );
	process.exit( 1 );

} );
