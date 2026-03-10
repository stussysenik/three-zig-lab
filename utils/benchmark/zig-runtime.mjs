import console from 'node:console';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as THREE from '../../src/Three.Core.js';

const objectLoops = 200000;
const batchCount = 8192;
const batchRounds = 120;
const hierarchyCount = 8192;
const hierarchyRounds = 120;
const cullingScenarios = [
	{ name: 'all-visible-8192', count: 8192, rounds: 40 },
	{ name: 'mostly-culled-8192', count: 8192, rounds: 40 },
	{ name: 'clustered-32768', count: 32768, rounds: 20 },
	{ name: 'mostly-culled-131072', count: 131072, rounds: 8 },
	{ name: 'plane-boundary-8192', count: 8192, rounds: 40 }
];
const renderPrepScenarios = [
	{ name: 'opaque-heavy-32768', count: 32768, rounds: 16 },
	{ name: 'mixed-buckets-32768', count: 32768, rounds: 14 },
	{ name: 'skip-heavy-131072', count: 131072, rounds: 6 }
];

function median( values ) {

	const sorted = [ ...values ].sort( ( a, b ) => a - b );
	const mid = Math.floor( sorted.length / 2 );

	return sorted.length % 2 === 0 ? ( sorted[ mid - 1 ] + sorted[ mid ] ) / 2 : sorted[ mid ];

}

function mean( values ) {

	let total = 0;

	for ( const value of values ) total += value;

	return values.length > 0 ? total / values.length : 0;

}

function percentile( values, ratio ) {

	const sorted = [ ...values ].sort( ( a, b ) => a - b );
	const index = Math.min( sorted.length - 1, Math.max( 0, Math.floor( ratio * ( sorted.length - 1 ) ) ) );

	return sorted[ index ];

}

function benchmark( fn, { samples = 7, warmups = 1 } = {} ) {

	for ( let i = 0; i < warmups; i ++ ) fn();

	const timings = [];

	for ( let i = 0; i < samples; i ++ ) {

		const start = performance.now();
		fn();
		timings.push( performance.now() - start );

	}

	return {
		samples,
		bestMs: Math.min( ...timings ),
		medianMs: median( timings ),
		meanMs: mean( timings ),
		p95Ms: percentile( timings, 0.95 )
	};

}

function reportRow( name, jsStats, zigStats ) {

	const speedup = jsStats.medianMs / zigStats.medianMs;
	const delta = ( ( zigStats.medianMs - jsStats.medianMs ) / jsStats.medianMs ) * 100;
	const direction = speedup >= 1 ? 'x faster' : 'x slower';

	console.log(
		`${ name.padEnd( 34 ) } JS ${ jsStats.medianMs.toFixed( 2 ) }ms` +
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
		markdownPath: null,
		baselinePath: null,
		maxRegressionPct: 5,
		scenario: 'all'
	};

	for ( let i = 0; i < argv.length; i ++ ) {

		const arg = argv[ i ];

		if ( arg === '--json' ) {

			options.jsonPath = argv[ i + 1 ] !== undefined ? argv[ i + 1 ] : null;
			i ++;

		} else if ( arg === '--markdown' ) {

			options.markdownPath = argv[ i + 1 ] !== undefined ? argv[ i + 1 ] : null;
			i ++;

		} else if ( arg === '--baseline' ) {

			options.baselinePath = argv[ i + 1 ] !== undefined ? argv[ i + 1 ] : null;
			i ++;

		} else if ( arg === '--max-regression-pct' ) {

			options.maxRegressionPct = Number( argv[ i + 1 ] );
			i ++;

		} else if ( arg === '--scenario' ) {

			options.scenario = argv[ i + 1 ] !== undefined ? argv[ i + 1 ] : 'all';
			i ++;

		}

	}

	return options;

}

async function writeTextFile( filePath, content ) {

	const resolved = resolve( filePath );
	await mkdir( dirname( resolved ), { recursive: true } );
	await writeFile( resolved, content );

}

async function writeJsonReport( filePath, payload ) {

	await writeTextFile( filePath, `${ JSON.stringify( payload, null, 2 ) }\n` );

}

async function readJsonReport( filePath ) {

	const content = await readFile( resolve( filePath ), 'utf8' );
	return JSON.parse( content );

}

function spawnValue( command, args ) {

	const result = spawnSync( command, args, {
		encoding: 'utf8',
		stdio: [ 'ignore', 'pipe', 'ignore' ]
	} );

	if ( result.error || result.status !== 0 ) return null;

	return result.stdout.trim();

}

async function getFileSizeOrNull( filePath ) {

	try {

		const info = await stat( filePath );
		return info.size;

	} catch {

		return null;

	}

}

function benchmarkResult( jsStats, zigStats, extra = {} ) {

	return {
		js: jsStats,
		zig: zigStats,
		classification: classifyDelta( jsStats, zigStats ),
		deltaPct: ( ( zigStats.medianMs - jsStats.medianMs ) / jsStats.medianMs ) * 100,
		speedup: jsStats.medianMs / zigStats.medianMs,
		...extra
	};

}

function compareAgainstBaseline( currentReport, baselineReport, maxRegressionPct ) {

	const regressions = [];

	for ( const [ name, current ] of Object.entries( currentReport.benchmarks ) ) {

		const baseline = baselineReport.benchmarks[ name ];

		if ( baseline === undefined || current.zig == null || baseline.zig == null ) continue;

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

function createBenchmarkFrustum() {

	return new THREE.Frustum(
		new THREE.Plane( new THREE.Vector3( 1, 0, 0 ), 1 ),
		new THREE.Plane( new THREE.Vector3( - 1, 0, 0 ), 1 ),
		new THREE.Plane( new THREE.Vector3( 0, 1, 0 ), 1 ),
		new THREE.Plane( new THREE.Vector3( 0, - 1, 0 ), 1 ),
		new THREE.Plane( new THREE.Vector3( 0, 0, 1 ), 1 ),
		new THREE.Plane( new THREE.Vector3( 0, 0, - 1 ), 1 )
	);

}

function fillAllVisibleScenario( centersX, centersY, centersZ, radii ) {

	for ( let i = 0; i < centersX.length; i ++ ) {

		const angle = i * 0.013;

		centersX[ i ] = Math.sin( angle ) * 0.6;
		centersY[ i ] = Math.cos( angle * 1.3 ) * 0.6;
		centersZ[ i ] = Math.sin( angle * 1.7 ) * 0.6;
		radii[ i ] = 0.08 + ( i % 5 ) * 0.01;

	}

}

function fillMostlyCulledScenario( centersX, centersY, centersZ, radii ) {

	for ( let i = 0; i < centersX.length; i ++ ) {

		if ( i % 10 === 0 ) {

			const angle = i * 0.017;

			centersX[ i ] = Math.sin( angle ) * 0.75;
			centersY[ i ] = Math.cos( angle * 1.1 ) * 0.75;
			centersZ[ i ] = Math.sin( angle * 0.9 ) * 0.75;
			radii[ i ] = 0.12;

		} else {

			const ring = 2.5 + ( i % 37 ) * 0.07;
			const sign = i % 2 === 0 ? 1 : - 1;

			centersX[ i ] = ring * sign;
			centersY[ i ] = ( ( i % 11 ) - 5 ) * 0.4;
			centersZ[ i ] = ( ( i % 17 ) - 8 ) * 0.35;
			radii[ i ] = 0.08;

		}

	}

}

function fillClusteredScenario( centersX, centersY, centersZ, radii ) {

	for ( let i = 0; i < centersX.length; i ++ ) {

		const cluster = i % 4;
		const offset = ( i % 97 ) * 0.01;

		if ( cluster < 2 ) {

			centersX[ i ] = cluster === 0 ? - 0.35 + offset * 0.2 : 0.4 - offset * 0.2;
			centersY[ i ] = cluster === 0 ? 0.2 + offset * 0.15 : - 0.25 + offset * 0.1;
			centersZ[ i ] = cluster === 0 ? - 0.15 + offset * 0.08 : 0.18 - offset * 0.07;
			radii[ i ] = 0.06 + ( i % 3 ) * 0.015;

		} else {

			centersX[ i ] = cluster === 2 ? 3.5 + offset : - 3.2 - offset;
			centersY[ i ] = cluster === 2 ? 2.2 + offset * 0.3 : - 2.4 - offset * 0.25;
			centersZ[ i ] = cluster === 2 ? 1.9 + offset * 0.2 : - 1.8 - offset * 0.2;
			radii[ i ] = 0.08;

		}

	}

}

function fillPlaneBoundaryScenario( centersX, centersY, centersZ, radii ) {

	for ( let i = 0; i < centersX.length; i ++ ) {

		const radius = i % 2 === 0 ? 0.1 : 0.05;
		const side = i % 6;

		radii[ i ] = radius;
		centersX[ i ] = 0;
		centersY[ i ] = 0;
		centersZ[ i ] = 0;

		if ( side === 0 ) centersX[ i ] = 1 - radius * 0.95;
		if ( side === 1 ) centersX[ i ] = - 1 + radius * 0.95;
		if ( side === 2 ) centersY[ i ] = 1 - radius * 1.05;
		if ( side === 3 ) centersY[ i ] = - 1 + radius * 1.05;
		if ( side === 4 ) centersZ[ i ] = 1 - radius * 0.98;
		if ( side === 5 ) centersZ[ i ] = - 1 + radius * 0.98;

	}

}

function createCullingScenario( name, count ) {

	const frustum = createBenchmarkFrustum();
	const planes = THREE.ZigLab.extractFrustumPlanes( frustum );
	const centersX = new Float32Array( count );
	const centersY = new Float32Array( count );
	const centersZ = new Float32Array( count );
	const radii = new Float32Array( count );
	const objects = new Array( count );

	if ( name.startsWith( 'all-visible' ) ) {

		fillAllVisibleScenario( centersX, centersY, centersZ, radii );

	} else if ( name.startsWith( 'mostly-culled' ) ) {

		fillMostlyCulledScenario( centersX, centersY, centersZ, radii );

	} else if ( name.startsWith( 'clustered' ) ) {

		fillClusteredScenario( centersX, centersY, centersZ, radii );

	} else if ( name.startsWith( 'plane-boundary' ) ) {

		fillPlaneBoundaryScenario( centersX, centersY, centersZ, radii );

	} else {

		throw new Error( `Unknown culling scenario: ${ name }` );

	}

	for ( let i = 0; i < count; i ++ ) {

		objects[ i ] = {
			geometry: {
				boundingSphere: new THREE.Sphere( new THREE.Vector3(), radii[ i ] )
			},
			matrixWorld: new THREE.Matrix4().makeTranslation( centersX[ i ], centersY[ i ], centersZ[ i ] )
		};

	}

	return {
		name,
		count,
		frustum,
		planes,
		centersX,
		centersY,
		centersZ,
		radii,
		objects
	};

}

function jsCullObjectsWithFrustum( frustum, objects, visibleIndices ) {

	let visibleCount = 0;

	for ( let i = 0; i < objects.length; i ++ ) {

		if ( frustum.intersectsObject( objects[ i ] ) ) {

			visibleIndices[ visibleCount ] = i;
			visibleCount ++;

		}

	}

	return visibleCount;

}

function jsCullBoundingSpheresTypedBatch( planes, centersX, centersY, centersZ, radii, visibleIndices, count ) {

	let visibleCount = 0;

	for ( let i = 0; i < count; i ++ ) {

		const x = centersX[ i ];
		const y = centersY[ i ];
		const z = centersZ[ i ];
		const negRadius = - radii[ i ];
		let visible = true;

		for ( let planeIndex = 0; planeIndex < 24; planeIndex += 4 ) {

			const distance =
				planes[ planeIndex + 0 ] * x +
				planes[ planeIndex + 1 ] * y +
				planes[ planeIndex + 2 ] * z +
				planes[ planeIndex + 3 ];

			if ( distance < negRadius ) {

				visible = false;
				break;

			}

		}

		if ( visible ) {

			visibleIndices[ visibleCount ] = i;
			visibleCount ++;

		}

	}

	return visibleCount;

}

function checksum( values, stride = 97 ) {

	let total = 0;

	for ( let i = 0; i < values.length; i += stride ) {

		total += values[ i ];

	}

	return total;

}

function checksumIndices( values, count, stride = 31 ) {

	let total = 0;

	for ( let i = 0; i < count; i += stride ) {

		total += values[ i ];

	}

	return total;

}

function painterSortStable( a, b ) {

	if ( a.groupOrder !== b.groupOrder ) {

		return a.groupOrder - b.groupOrder;

	} else if ( a.renderOrder !== b.renderOrder ) {

		return a.renderOrder - b.renderOrder;

	} else if ( a.material.id !== b.material.id ) {

		return a.material.id - b.material.id;

	} else if ( a.materialVariant !== b.materialVariant ) {

		return a.materialVariant - b.materialVariant;

	} else if ( a.z !== b.z ) {

		return a.z - b.z;

	}

	return a.id - b.id;

}

function reversePainterSortStable( a, b ) {

	if ( a.groupOrder !== b.groupOrder ) {

		return a.groupOrder - b.groupOrder;

	} else if ( a.renderOrder !== b.renderOrder ) {

		return a.renderOrder - b.renderOrder;

	} else if ( a.z !== b.z ) {

		return b.z - a.z;

	}

	return a.id - b.id;

}

function compareOpaqueIndices( input, leftIndex, rightIndex ) {

	if ( input.groupOrders[ leftIndex ] !== input.groupOrders[ rightIndex ] ) {

		return input.groupOrders[ leftIndex ] - input.groupOrders[ rightIndex ];

	} else if ( input.renderOrders[ leftIndex ] !== input.renderOrders[ rightIndex ] ) {

		return input.renderOrders[ leftIndex ] - input.renderOrders[ rightIndex ];

	} else if ( input.materialIds[ leftIndex ] !== input.materialIds[ rightIndex ] ) {

		return input.materialIds[ leftIndex ] - input.materialIds[ rightIndex ];

	} else if ( input.materialVariants[ leftIndex ] !== input.materialVariants[ rightIndex ] ) {

		return input.materialVariants[ leftIndex ] - input.materialVariants[ rightIndex ];

	} else if ( input.depths[ leftIndex ] !== input.depths[ rightIndex ] ) {

		return input.depths[ leftIndex ] - input.depths[ rightIndex ];

	}

	return input.objectIds[ leftIndex ] - input.objectIds[ rightIndex ];

}

function compareTransparentIndices( input, leftIndex, rightIndex ) {

	if ( input.groupOrders[ leftIndex ] !== input.groupOrders[ rightIndex ] ) {

		return input.groupOrders[ leftIndex ] - input.groupOrders[ rightIndex ];

	} else if ( input.renderOrders[ leftIndex ] !== input.renderOrders[ rightIndex ] ) {

		return input.renderOrders[ leftIndex ] - input.renderOrders[ rightIndex ];

	} else if ( input.depths[ leftIndex ] !== input.depths[ rightIndex ] ) {

		return input.depths[ rightIndex ] - input.depths[ leftIndex ];

	}

	return input.objectIds[ leftIndex ] - input.objectIds[ rightIndex ];

}

function createRenderPrepInputBuffers( count ) {

	return {
		count,
		includeFlags: new Uint8Array( count ),
		bucketCodes: new Uint8Array( count ),
		groupOrders: new Int32Array( count ),
		renderOrders: new Int32Array( count ),
		materialIds: new Uint32Array( count ),
		materialVariants: new Uint8Array( count ),
		depths: new Float32Array( count ),
		objectIds: new Uint32Array( count )
	};

}

function createRenderPrepOutputBuffers( count ) {

	return {
		opaqueIndices: new Uint32Array( count ),
		transmissiveIndices: new Uint32Array( count ),
		transparentIndices: new Uint32Array( count )
	};

}

function createRenderPrepIndexScratch() {

	return {
		opaqueIndices: [],
		transmissiveIndices: [],
		transparentIndices: []
	};

}

function createObjectRenderListScratch() {

	return {
		opaque: [],
		transmissive: [],
		transparent: []
	};

}

function computeRenderPrepSignatureFromObjects( output ) {

	let total = output.opaque.length * 11 + output.transmissive.length * 17 + output.transparent.length * 23;

	for ( let i = 0; i < output.opaque.length; i += 17 ) total += output.opaque[ i ].id * 3;
	for ( let i = 0; i < output.transmissive.length; i += 17 ) total += output.transmissive[ i ].id * 5;
	for ( let i = 0; i < output.transparent.length; i += 17 ) total += output.transparent[ i ].id * 7;

	return total;

}

function computeRenderPrepSignatureFromTyped( result, input ) {

	let total = result.opaqueCount * 11 + result.transmissiveCount * 17 + result.transparentCount * 23;

	for ( let i = 0; i < result.opaqueCount; i += 17 ) total += input.objectIds[ result.opaqueIndices[ i ] ] * 3;
	for ( let i = 0; i < result.transmissiveCount; i += 17 ) total += input.objectIds[ result.transmissiveIndices[ i ] ] * 5;
	for ( let i = 0; i < result.transparentCount; i += 17 ) total += input.objectIds[ result.transparentIndices[ i ] ] * 7;

	return total;

}

function jsPrepareRenderListObjects( items, output ) {

	output.opaque.length = 0;
	output.transmissive.length = 0;
	output.transparent.length = 0;

	for ( let i = 0; i < items.length; i ++ ) {

		const item = items[ i ];

		if ( item.include !== true || item.material.visible !== true ) continue;

		if ( item.material.transmission > 0 ) {

			output.transmissive.push( item );

		} else if ( item.material.transparent === true ) {

			output.transparent.push( item );

		} else {

			output.opaque.push( item );

		}

	}

	output.opaque.sort( painterSortStable );
	output.transmissive.sort( reversePainterSortStable );
	output.transparent.sort( reversePainterSortStable );

	return {
		opaqueCount: output.opaque.length,
		transmissiveCount: output.transmissive.length,
		transparentCount: output.transparent.length,
		signature: computeRenderPrepSignatureFromObjects( output )
	};

}

function extractRenderPrepInput( items, output ) {

	for ( let i = 0; i < items.length; i ++ ) {

		const item = items[ i ];
		const include = item.include === true && item.material.visible === true;

		output.includeFlags[ i ] = include ? 1 : 0;
		output.bucketCodes[ i ] = item.material.transmission > 0 ? 1 : item.material.transparent === true ? 2 : 0;
		output.groupOrders[ i ] = item.groupOrder;
		output.renderOrders[ i ] = item.renderOrder;
		output.materialIds[ i ] = item.material.id;
		output.materialVariants[ i ] = item.materialVariant;
		output.depths[ i ] = item.z;
		output.objectIds[ i ] = item.id;

	}

	return output;

}

function jsPrepareRenderListTypedBatch( input, output ) {

	const count = input.count;

	output.opaqueIndices.length = 0;
	output.transmissiveIndices.length = 0;
	output.transparentIndices.length = 0;

	for ( let i = 0; i < count; i ++ ) {

		if ( input.includeFlags[ i ] === 0 ) continue;

		const bucket = input.bucketCodes[ i ];

		if ( bucket === 0 ) {

			output.opaqueIndices.push( i );

		} else if ( bucket === 1 ) {

			output.transmissiveIndices.push( i );

		} else if ( bucket === 2 ) {

			output.transparentIndices.push( i );

		} else {

			throw new Error( `Unsupported render prep bucket code: ${ bucket }` );

		}

	}

	output.opaqueIndices.sort( ( left, right ) => compareOpaqueIndices( input, left, right ) );
	output.transmissiveIndices.sort( ( left, right ) => compareTransparentIndices( input, left, right ) );
	output.transparentIndices.sort( ( left, right ) => compareTransparentIndices( input, left, right ) );

	const opaqueCount = output.opaqueIndices.length;
	const transmissiveCount = output.transmissiveIndices.length;
	const transparentCount = output.transparentIndices.length;

	return {
		opaqueCount,
		transmissiveCount,
		transparentCount,
		opaqueIndices: output.opaqueIndices,
		transmissiveIndices: output.transmissiveIndices,
		transparentIndices: output.transparentIndices,
		signature: computeRenderPrepSignatureFromTyped( {
			opaqueCount,
			transmissiveCount,
			transparentCount,
			opaqueIndices: output.opaqueIndices,
			transmissiveIndices: output.transmissiveIndices,
			transparentIndices: output.transparentIndices
		}, input )
	};

}

function createRenderPrepScenario( name, count ) {

	const items = new Array( count );

	for ( let i = 0; i < count; i ++ ) {

		const objectId = i + 1;
		const groupOrderBase = ( i % 11 ) - 5;
		const renderOrderBase = ( i % 23 ) - 11;
		const depth = Math.sin( i * 0.013 ) * 12 + ( i % 7 ) * 0.15;
		const materialId = ( i % 4096 ) + 1;
		const materialVariant = i % 4;
		let transparent = false;
		let transmission = 0;
		let include = true;

		if ( name === 'opaque-heavy-32768' ) {

			const mod = i % 20;
			transparent = mod >= 17 && mod < 19;
			transmission = mod === 19 ? 0.65 : 0;

		} else if ( name === 'mixed-buckets-32768' ) {

			const mod = i % 8;
			transparent = mod === 2 || mod === 5 || mod === 7;
			transmission = mod === 1 || mod === 6 ? 0.8 : 0;

		} else if ( name === 'skip-heavy-131072' ) {

			const mod = i % 12;
			include = mod === 0 || mod === 4 || mod === 7 || mod === 9;
			transparent = mod === 4 || mod === 9;
			transmission = mod === 7 ? 0.75 : 0;

		} else {

			throw new Error( `Unknown renderer-prep scenario: ${ name }` );

		}

		items[ i ] = {
			sourceIndex: i,
			id: objectId,
			groupOrder: name === 'skip-heavy-131072' ? groupOrderBase * 2 : groupOrderBase,
			renderOrder: name === 'mixed-buckets-32768' ? renderOrderBase * 2 : renderOrderBase,
			materialVariant,
			z: depth,
			include,
			material: {
				id: materialId,
				visible: include,
				transparent,
				transmission
			}
		};

	}

	const extractedInput = extractRenderPrepInput( items, createRenderPrepInputBuffers( count ) );
	const objectOutput = createObjectRenderListScratch();
	const reference = jsPrepareRenderListObjects( items, objectOutput );

	return {
		name,
		count,
		items,
		extractedInput,
		referenceCounts: {
			opaque: reference.opaqueCount,
			transmissive: reference.transmissiveCount,
			transparent: reference.transparentCount
		},
		referenceSignature: reference.signature
	};

}

function selectCullingScenarios( scenarioName ) {

	if ( scenarioName === 'all' || scenarioName === 'culling' || scenarioName === 'foundation' || scenarioName === 'renderer-prep' ) {

		return cullingScenarios;

	}

	const match = cullingScenarios.find( ( scenario ) => scenario.name === scenarioName );

	if ( match === undefined ) {

		throw new Error( `Unknown culling scenario "${ scenarioName }".` );

	}

	return [ match ];

}

function selectRenderPrepScenarios( scenarioName ) {

	if ( scenarioName === 'all' || scenarioName === 'renderer-prep' || scenarioName === 'foundation' || scenarioName === 'culling' ) {

		return renderPrepScenarios;

	}

	const match = renderPrepScenarios.find( ( scenario ) => scenario.name === scenarioName );

	if ( match === undefined ) {

		throw new Error( `Unknown renderer-prep scenario "${ scenarioName }".` );

	}

	return [ match ];

}

function renderMarkdownReport( report ) {

	const lines = [
		'# Zig Benchmark Report',
		'',
		`Generated: ${ report.generatedAt }`,
		'',
		'## Environment',
		'',
		`- Node: \`${ report.environment.node }\``,
		`- Platform: \`${ report.environment.platform }\``,
		`- Arch: \`${ report.environment.arch }\``,
		`- Git SHA: \`${ report.environment.gitSha !== null ? report.environment.gitSha : 'unknown' }\``,
		`- Zig: \`${ report.environment.zigVersion !== null ? report.environment.zigVersion : 'unknown' }\``,
		`- Scalar wasm size: \`${ report.artifacts.scalarWasmBytes !== null ? report.artifacts.scalarWasmBytes : 'unknown' }\` bytes`,
		`- SIMD wasm size: \`${ report.artifacts.simdWasmBytes !== null ? report.artifacts.simdWasmBytes : 'unknown' }\` bytes`,
		''
	];

	if ( report.foundation !== undefined ) {

		lines.push( '## Foundation workloads', '' );
		lines.push( '| Benchmark | JS median | Zig median | Outcome |', '| --- | ---: | ---: | --- |' );

		for ( const [ name, result ] of Object.entries( report.foundation ) ) {

			lines.push(
				`| ${ name } | \`${ result.js.medianMs.toFixed( 2 ) } ms\` | \`${ result.zig.medianMs.toFixed( 2 ) } ms\` | \`${ result.speedup.toFixed( 2 ) }x\` / ${ result.classification } |`
			);

		}

		lines.push( '' );

	}

	if ( Object.keys( report.culling ).length > 0 ) {

		lines.push( '## Frustum culling scenarios', '' );
		lines.push( '| Scenario | Count | Object JS | Typed JS | Zig scalar | Zig SIMD | Object→SIMD | Typed→SIMD |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |' );

		for ( const scenario of Object.values( report.culling ) ) {

			lines.push(
				`| ${ scenario.name } | \`${ scenario.count }\` | \`${ scenario.object.medianMs.toFixed( 2 ) } ms\` | \`${ scenario.typed.medianMs.toFixed( 2 ) } ms\` | ` +
				`\`${ scenario.zigScalar.medianMs.toFixed( 2 ) } ms\` | \`${ scenario.zigSimd.medianMs.toFixed( 2 ) } ms\` | ` +
				`\`${ scenario.objectToSimd.speedup.toFixed( 2 ) }x\` | \`${ scenario.typedToSimd.speedup.toFixed( 2 ) }x\` |`
			);

		}

		lines.push( '' );

	}

	if ( Object.keys( report.rendererPrep ).length > 0 ) {

		lines.push( '## Renderer-prep scenarios', '' );
		lines.push( '| Scenario | Count | Object JS | Extract | Typed JS | End-to-end JS | Zig scalar | Zig SIMD | End-to-end Zig SIMD | Object→SIMD | Typed→SIMD |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |' );

		for ( const scenario of Object.values( report.rendererPrep ) ) {

			lines.push(
				`| ${ scenario.name } | \`${ scenario.count }\` | \`${ scenario.object.medianMs.toFixed( 2 ) } ms\` | \`${ scenario.extract.medianMs.toFixed( 2 ) } ms\` | ` +
				`\`${ scenario.typed.medianMs.toFixed( 2 ) } ms\` | \`${ scenario.endToEndTyped.medianMs.toFixed( 2 ) } ms\` | ` +
				`\`${ scenario.zigScalar.medianMs.toFixed( 2 ) } ms\` | \`${ scenario.zigSimd.medianMs.toFixed( 2 ) } ms\` | ` +
				`\`${ scenario.endToEndZigSimd.medianMs.toFixed( 2 ) } ms\` | \`${ scenario.objectToSimd.speedup.toFixed( 2 ) }x\` | \`${ scenario.typedToSimd.speedup.toFixed( 2 ) }x\` |`
			);

		}

		lines.push( '' );

	}

	lines.push( '## Telemetry sample', '', '```json', JSON.stringify( report.telemetry, null, 2 ), '```', '' );

	return `${ lines.join( '\n' ) }\n`;

}

async function benchmarkFoundationWorkloads( report ) {

	await THREE.initThreeZigRuntime( { variant: 'auto', reload: true } );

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

	report.foundation = {
		'Quaternion.setFromEuler': benchmarkResult( jsObjectBenchmarks.setFromEuler, zigObjectBenchmarks.setFromEuler ),
		'Matrix4.compose': benchmarkResult( jsObjectBenchmarks.compose, zigObjectBenchmarks.compose ),
		'Matrix4.multiplyMatrices': benchmarkResult( jsObjectBenchmarks.multiplyMatrices, zigObjectBenchmarks.multiplyMatrices ),
		'Vector3.applyMatrix4': benchmarkResult( jsObjectBenchmarks.applyMatrix4, zigObjectBenchmarks.applyMatrix4 ),
		'composeMatricesBatchWithZig': benchmarkResult( jsBatch, zigBatch ),
		'propagateWorldMatricesBatchWithZig': benchmarkResult( jsHierarchyBatch, zigHierarchyBatch )
	};

	report.benchmarks[ 'Quaternion.setFromEuler' ] = report.foundation[ 'Quaternion.setFromEuler' ];
	report.benchmarks[ 'Matrix4.compose' ] = report.foundation[ 'Matrix4.compose' ];
	report.benchmarks[ 'Matrix4.multiplyMatrices' ] = report.foundation[ 'Matrix4.multiplyMatrices' ];
	report.benchmarks[ 'Vector3.applyMatrix4' ] = report.foundation[ 'Vector3.applyMatrix4' ];
	report.benchmarks[ 'composeMatricesBatchWithZig' ] = report.foundation[ 'composeMatricesBatchWithZig' ];
	report.benchmarks[ 'propagateWorldMatricesBatchWithZig' ] = report.foundation[ 'propagateWorldMatricesBatchWithZig' ];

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

}

async function benchmarkCullingScenarios( report, scenarioSelection ) {

	const scenarios = selectCullingScenarios( scenarioSelection );
	const runAllCulling = scenarioSelection === 'all' || scenarioSelection === 'culling';

	if ( scenarioSelection !== 'all' && scenarioSelection !== 'culling' && ! runAllCulling ) {

		console.log( `\nCulling benchmark: ${ scenarioSelection }` );

	} else {

		console.log( '\nFrustum culling benchmark' );

	}

	for ( const scenarioSpec of scenarios ) {

		const scenario = createCullingScenario( scenarioSpec.name, scenarioSpec.count );
		const objectVisibleIndices = new Uint32Array( scenario.count );
		const typedVisibleIndices = new Uint32Array( scenario.count );
		const zigScalarVisibleIndices = new Uint32Array( scenario.count );
		const zigSimdVisibleIndices = new Uint32Array( scenario.count );

		const referenceVisibleCount = jsCullObjectsWithFrustum( scenario.frustum, scenario.objects, objectVisibleIndices );
		const referenceChecksum = checksumIndices( objectVisibleIndices, referenceVisibleCount );
		const typedReferenceVisibleCount = jsCullBoundingSpheresTypedBatch(
			scenario.planes,
			scenario.centersX,
			scenario.centersY,
			scenario.centersZ,
			scenario.radii,
			typedVisibleIndices,
			scenario.count
		);
		const typedReferenceChecksum = checksumIndices( typedVisibleIndices, typedReferenceVisibleCount );

		if ( typedReferenceVisibleCount !== referenceVisibleCount || typedReferenceChecksum !== referenceChecksum ) {

			throw new Error( `Typed-array culling baseline diverged from object baseline for ${ scenario.name }.` );

		}

		const objectStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					jsCullObjectsWithFrustum( scenario.frustum, scenario.objects, objectVisibleIndices );

				}

			},
			{ samples: 5, warmups: 1 }
		);
		const typedStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					jsCullBoundingSpheresTypedBatch(
						scenario.planes,
						scenario.centersX,
						scenario.centersY,
						scenario.centersZ,
						scenario.radii,
						typedVisibleIndices,
						scenario.count
					);

				}

			},
			{ samples: 5, warmups: 1 }
		);

		await THREE.initThreeZigRuntime( { variant: 'scalar', reload: true } );
		const zigScalarStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					const visibleCount = THREE.ZigLab.cullBoundingSpheresFrustumBatch(
						scenario.planes,
						scenario.centersX,
						scenario.centersY,
						scenario.centersZ,
						scenario.radii,
						zigScalarVisibleIndices,
						scenario.count
					);

					if ( visibleCount !== referenceVisibleCount ) {

						throw new Error( `Scalar Zig culling count mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);
		const zigScalarInfo = THREE.getThreeZigRuntimeInfo();

		await THREE.initThreeZigRuntime( { variant: 'simd', reload: true } );
		const zigSimdStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					const visibleCount = THREE.ZigLab.cullBoundingSpheresFrustumBatch(
						scenario.planes,
						scenario.centersX,
						scenario.centersY,
						scenario.centersZ,
						scenario.radii,
						zigSimdVisibleIndices,
						scenario.count
					);

					if ( visibleCount !== referenceVisibleCount ) {

						throw new Error( `SIMD Zig culling count mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);
		const zigSimdInfo = THREE.getThreeZigRuntimeInfo();

		const zigScalarChecksum = checksumIndices( zigScalarVisibleIndices, referenceVisibleCount );
		const zigSimdChecksum = checksumIndices( zigSimdVisibleIndices, referenceVisibleCount );

		if ( zigScalarChecksum !== referenceChecksum || zigSimdChecksum !== referenceChecksum ) {

			throw new Error( `Zig culling checksum mismatch for ${ scenario.name }.` );

		}

		const scenarioReport = {
			name: scenario.name,
			count: scenario.count,
			rounds: scenarioSpec.rounds,
			referenceVisibleCount,
			referenceChecksum,
			object: objectStats,
			typed: typedStats,
			zigScalar: {
				...zigScalarStats,
				runtimeVariant: zigScalarInfo.variant
			},
			zigSimd: {
				...zigSimdStats,
				runtimeVariant: zigSimdInfo.variant
			},
			objectToScalar: benchmarkResult( objectStats, zigScalarStats, {
				baseline: 'object',
				runtimeVariant: zigScalarInfo.variant
			} ),
			objectToSimd: benchmarkResult( objectStats, zigSimdStats, {
				baseline: 'object',
				runtimeVariant: zigSimdInfo.variant
			} ),
			typedToScalar: benchmarkResult( typedStats, zigScalarStats, {
				baseline: 'typed',
				runtimeVariant: zigScalarInfo.variant
			} ),
			typedToSimd: benchmarkResult( typedStats, zigSimdStats, {
				baseline: 'typed',
				runtimeVariant: zigSimdInfo.variant
			} )
		};

		report.culling[ scenario.name ] = scenarioReport;
		report.benchmarks[ `cull/object->scalar/${ scenario.name }` ] = scenarioReport.objectToScalar;
		report.benchmarks[ `cull/object->simd/${ scenario.name }` ] = scenarioReport.objectToSimd;
		report.benchmarks[ `cull/typed->scalar/${ scenario.name }` ] = scenarioReport.typedToScalar;
		report.benchmarks[ `cull/typed->simd/${ scenario.name }` ] = scenarioReport.typedToSimd;

		reportRow( `object->scalar ${ scenario.name }`, objectStats, zigScalarStats );
		reportRow( `object->simd ${ scenario.name }`, objectStats, zigSimdStats );
		reportRow( `typed->scalar ${ scenario.name }`, typedStats, zigScalarStats );
		reportRow( `typed->simd ${ scenario.name }`, typedStats, zigSimdStats );
		console.log( `visible count: ${ referenceVisibleCount }, checksum: ${ referenceChecksum }` );

	}

}

async function benchmarkRendererPrepScenarios( report, scenarioSelection ) {

	const scenarios = selectRenderPrepScenarios( scenarioSelection );

	console.log( '\nRenderer-prep benchmark' );

	for ( const scenarioSpec of scenarios ) {

		const scenario = createRenderPrepScenario( scenarioSpec.name, scenarioSpec.count );
		const objectScratch = createObjectRenderListScratch();
		const extractScratch = createRenderPrepInputBuffers( scenario.count );
		const typedOutput = createRenderPrepIndexScratch();
		const zigScalarOutput = createRenderPrepOutputBuffers( scenario.count );
		const zigSimdOutput = createRenderPrepOutputBuffers( scenario.count );

		const typedReference = jsPrepareRenderListTypedBatch( scenario.extractedInput, typedOutput );

		if (
			typedReference.opaqueCount !== scenario.referenceCounts.opaque ||
			typedReference.transmissiveCount !== scenario.referenceCounts.transmissive ||
			typedReference.transparentCount !== scenario.referenceCounts.transparent ||
			typedReference.signature !== scenario.referenceSignature
		) {

			throw new Error( `Typed renderer-prep baseline diverged from object baseline for ${ scenario.name }.` );

		}

		const objectStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					jsPrepareRenderListObjects( scenario.items, objectScratch );

				}

			},
			{ samples: 5, warmups: 1 }
		);

		const extractStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					extractRenderPrepInput( scenario.items, extractScratch );

				}

			},
			{ samples: 5, warmups: 1 }
		);

		const typedStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					const result = jsPrepareRenderListTypedBatch( scenario.extractedInput, typedOutput );

					if (
						result.opaqueCount !== scenario.referenceCounts.opaque ||
						result.transmissiveCount !== scenario.referenceCounts.transmissive ||
						result.transparentCount !== scenario.referenceCounts.transparent ||
						result.signature !== scenario.referenceSignature
					) {

						throw new Error( `Typed renderer-prep mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);

		const endToEndTypedStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					extractRenderPrepInput( scenario.items, extractScratch );
					const result = jsPrepareRenderListTypedBatch( extractScratch, typedOutput );

					if ( result.signature !== scenario.referenceSignature ) {

						throw new Error( `End-to-end typed renderer-prep mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);

		await THREE.initThreeZigRuntime( { variant: 'scalar', reload: true } );
		const zigScalarStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					const result = THREE.ZigLab.prepareRenderListBatch( scenario.extractedInput, { output: zigScalarOutput } );
					const signature = computeRenderPrepSignatureFromTyped( result, scenario.extractedInput );

					if (
						result.opaqueCount !== scenario.referenceCounts.opaque ||
						result.transmissiveCount !== scenario.referenceCounts.transmissive ||
						result.transparentCount !== scenario.referenceCounts.transparent ||
						signature !== scenario.referenceSignature
					) {

						throw new Error( `Scalar Zig renderer-prep mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);
		const zigScalarInfo = THREE.getThreeZigRuntimeInfo();

		await THREE.initThreeZigRuntime( { variant: 'simd', reload: true } );
		const zigSimdStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					const result = THREE.ZigLab.prepareRenderListBatch( scenario.extractedInput, { output: zigSimdOutput } );
					const signature = computeRenderPrepSignatureFromTyped( result, scenario.extractedInput );

					if (
						result.opaqueCount !== scenario.referenceCounts.opaque ||
						result.transmissiveCount !== scenario.referenceCounts.transmissive ||
						result.transparentCount !== scenario.referenceCounts.transparent ||
						signature !== scenario.referenceSignature
					) {

						throw new Error( `SIMD Zig renderer-prep mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);
		const zigSimdInfo = THREE.getThreeZigRuntimeInfo();

		const endToEndZigSimdStats = benchmark(
			() => {

				for ( let round = 0; round < scenarioSpec.rounds; round ++ ) {

					extractRenderPrepInput( scenario.items, extractScratch );
					const result = THREE.ZigLab.prepareRenderListBatch( extractScratch, { output: zigSimdOutput } );
					const signature = computeRenderPrepSignatureFromTyped( result, extractScratch );

					if ( signature !== scenario.referenceSignature ) {

						throw new Error( `End-to-end Zig renderer-prep mismatch for ${ scenario.name }.` );

					}

				}

			},
			{ samples: 5, warmups: 1 }
		);

		const scenarioReport = {
			name: scenario.name,
			count: scenario.count,
			rounds: scenarioSpec.rounds,
			referenceCounts: scenario.referenceCounts,
			referenceSignature: scenario.referenceSignature,
			object: objectStats,
			extract: extractStats,
			typed: typedStats,
			endToEndTyped: endToEndTypedStats,
			zigScalar: {
				...zigScalarStats,
				runtimeVariant: zigScalarInfo.variant
			},
			zigSimd: {
				...zigSimdStats,
				runtimeVariant: zigSimdInfo.variant
			},
			endToEndZigSimd: {
				...endToEndZigSimdStats,
				runtimeVariant: zigSimdInfo.variant
			},
			objectToScalar: benchmarkResult( objectStats, zigScalarStats, {
				baseline: 'object',
				runtimeVariant: zigScalarInfo.variant
			} ),
			objectToSimd: benchmarkResult( objectStats, zigSimdStats, {
				baseline: 'object',
				runtimeVariant: zigSimdInfo.variant
			} ),
			typedToScalar: benchmarkResult( typedStats, zigScalarStats, {
				baseline: 'typed',
				runtimeVariant: zigScalarInfo.variant
			} ),
			typedToSimd: benchmarkResult( typedStats, zigSimdStats, {
				baseline: 'typed',
				runtimeVariant: zigSimdInfo.variant
			} ),
			endToEndTypedToSimd: benchmarkResult( endToEndTypedStats, endToEndZigSimdStats, {
				baseline: 'end-to-end-typed',
				runtimeVariant: zigSimdInfo.variant
			} )
		};

		report.rendererPrep[ scenario.name ] = scenarioReport;
		report.benchmarks[ `renderer-prep/object->scalar/${ scenario.name }` ] = scenarioReport.objectToScalar;
		report.benchmarks[ `renderer-prep/object->simd/${ scenario.name }` ] = scenarioReport.objectToSimd;
		report.benchmarks[ `renderer-prep/typed->scalar/${ scenario.name }` ] = scenarioReport.typedToScalar;
		report.benchmarks[ `renderer-prep/typed->simd/${ scenario.name }` ] = scenarioReport.typedToSimd;
		report.benchmarks[ `renderer-prep/end-to-end/${ scenario.name }` ] = scenarioReport.endToEndTypedToSimd;

		reportRow( `renderer object->scalar ${ scenario.name }`, objectStats, zigScalarStats );
		reportRow( `renderer object->simd ${ scenario.name }`, objectStats, zigSimdStats );
		reportRow( `renderer typed->scalar ${ scenario.name }`, typedStats, zigScalarStats );
		reportRow( `renderer typed->simd ${ scenario.name }`, typedStats, zigSimdStats );
		reportRow( `renderer e2e typed->simd ${ scenario.name }`, endToEndTypedStats, endToEndZigSimdStats );
		console.log(
			`reference counts: opaque ${ scenario.referenceCounts.opaque }, transmissive ${ scenario.referenceCounts.transmissive }, transparent ${ scenario.referenceCounts.transparent }, signature ${ scenario.referenceSignature }`
		);

	}

}

async function main() {

	const options = parseArgs( process.argv.slice( 2 ) );
	const runFoundation = options.scenario === 'all' || options.scenario === 'foundation';
	const runCulling = options.scenario === 'all' || options.scenario === 'culling' || cullingScenarios.some( ( scenario ) => scenario.name === options.scenario );
	const runRendererPrep = options.scenario === 'all' || options.scenario === 'renderer-prep' || renderPrepScenarios.some( ( scenario ) => scenario.name === options.scenario );
	const zigVersion = spawnValue( 'zig', [ 'version' ] );
	const gitSha = spawnValue( 'git', [ 'rev-parse', '--short', 'HEAD' ] );
	const scalarWasmPath = resolve( 'build/zig/three-wasm-core.wasm' );
	const simdWasmPath = resolve( 'build/zig/three-wasm-core-simd.wasm' );

	await THREE.initThreeZigRuntime( { variant: 'auto', reload: true } );

	if ( runFoundation !== true && runCulling !== true && runRendererPrep !== true ) {

		throw new Error( `Unknown scenario "${ options.scenario }".` );

	}

	const report = {
		generatedAt: new Date().toISOString(),
		environment: {
			node: process.version,
			platform: process.platform,
			arch: process.arch,
			gitSha,
			zigVersion
		},
		artifacts: {
			scalarWasmBytes: await getFileSizeOrNull( scalarWasmPath ),
			simdWasmBytes: await getFileSizeOrNull( simdWasmPath )
		},
		config: {
			objectLoops,
			batchCount,
			batchRounds,
			hierarchyCount,
			hierarchyRounds,
			scenario: options.scenario
		},
		benchmarks: {},
		foundation: undefined,
		culling: {},
		rendererPrep: {},
		telemetry: null
	};

	if ( runFoundation ) {

		await benchmarkFoundationWorkloads( report );

	}

	if ( runCulling ) {

		await benchmarkCullingScenarios( report, options.scenario );

	}

	if ( runRendererPrep ) {

		await benchmarkRendererPrepScenarios( report, options.scenario );

	}

	THREE.resetThreeZigTelemetry();
	THREE.setThreeZigTelemetryEnabled( true );
	await THREE.initThreeZigRuntime( { variant: 'simd', reload: true } );

	const telemetryScenario = createCullingScenario( 'mostly-culled-8192', 8192 );
	const telemetryVisibleIndices = new Uint32Array( telemetryScenario.count );
	const telemetryRenderPrepScenario = createRenderPrepScenario( 'mixed-buckets-32768', 32768 );
	const telemetryRenderPrepOutput = createRenderPrepOutputBuffers( telemetryRenderPrepScenario.count );

	THREE.ZigLab.cullBoundingSpheresFrustumBatch(
		telemetryScenario.planes,
		telemetryScenario.centersX,
		telemetryScenario.centersY,
		telemetryScenario.centersZ,
		telemetryScenario.radii,
		telemetryVisibleIndices,
		telemetryScenario.count
	);
	THREE.ZigLab.prepareRenderListBatch( telemetryRenderPrepScenario.extractedInput, { output: telemetryRenderPrepOutput } );

	report.telemetry = THREE.getThreeZigTelemetrySnapshot();
	THREE.setThreeZigTelemetryEnabled( false );

	const markdown = renderMarkdownReport( report );

	if ( options.jsonPath !== null ) {

		await writeJsonReport( options.jsonPath, report );
		console.log( `wrote benchmark report to ${ resolve( options.jsonPath ) }` );

	}

	if ( options.markdownPath !== null ) {

		await writeTextFile( options.markdownPath, markdown );
		console.log( `wrote markdown report to ${ resolve( options.markdownPath ) }` );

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
