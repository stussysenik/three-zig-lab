const ORDER_TO_CODE = Object.freeze( {
	XYZ: 0,
	YXZ: 1,
	ZXY: 2,
	ZYX: 3,
	YZX: 4,
	XZY: 5
} );

let runtimePromise = null;
let runtimeBindings = null;
let runtimeEnabled = false;
let telemetryEnabled = false;

function createOperationTelemetry() {

	return {
		calls: 0,
		totalMs: 0,
		maxMs: 0,
		lastMs: 0,
		unitsProcessed: 0
	};

}

function createTelemetryState() {

	return {
		runtimeInitializations: 0,
		runtimeEnables: 0,
		runtimeDisables: 0,
		operations: {
			composeMatrix: createOperationTelemetry(),
			multiplyMatrices: createOperationTelemetry(),
			applyMatrix4: createOperationTelemetry(),
			setQuaternionFromEuler: createOperationTelemetry(),
			composeMatricesBatch: createOperationTelemetry(),
			propagateWorldMatricesBatch: createOperationTelemetry()
		}
	};

}

let telemetryState = createTelemetryState();

function nowMs() {

	if ( typeof performance !== 'undefined' && typeof performance.now === 'function' ) {

		return performance.now();

	}

	return Date.now();

}

function recordTelemetry( operation, startedAt, unitsProcessed = 1 ) {

	if ( telemetryEnabled !== true ) return;

	const telemetry = telemetryState.operations[ operation ];
	const duration = nowMs() - startedAt;

	telemetry.calls ++;
	telemetry.totalMs += duration;
	telemetry.lastMs = duration;
	telemetry.maxMs = Math.max( telemetry.maxMs, duration );
	telemetry.unitsProcessed += unitsProcessed;

}

function isNodeRuntime() {

	return typeof process !== 'undefined' && process.versions != null && process.versions.node != null;

}

function getDefaultWasmUrl() {

	if ( isNodeRuntime() ) {

		return './build/zig/three-wasm-core.wasm';

	}

	return '/build/zig/three-wasm-core.wasm';

}

async function readNodeFile( url ) {

	const dynamicImport = new Function( 'specifier', 'return import( specifier );' );
	const { readFile } = await dynamicImport( 'node:fs/promises' );
	const { resolve } = await dynamicImport( 'node:path' );

	if ( url instanceof URL ) {

		return readFile( url );

	}

	return readFile( resolve( url ) );

}

async function loadWasmBytes( options ) {

	if ( options.wasmBinary != null ) {

		return options.wasmBinary;

	}

	const wasmUrl = options.wasmUrl !== undefined ? options.wasmUrl : getDefaultWasmUrl();

	if ( isNodeRuntime() && ( wasmUrl instanceof URL && wasmUrl.protocol === 'file:' || typeof wasmUrl === 'string' && wasmUrl.startsWith( 'http' ) === false && wasmUrl.startsWith( '/' ) === false ) ) {

		return readNodeFile( wasmUrl );

	}

	if ( typeof fetch !== 'function' ) {

		throw new Error( 'ThreeZigRuntime: fetch() is unavailable and no wasmBinary was provided.' );

	}

	const response = await fetch( wasmUrl );

	if ( response.ok !== true ) {

		throw new Error( `ThreeZigRuntime: failed to load WASM core from ${ wasmUrl }.` );

	}

	return response.arrayBuffer();

}

function copyMatrix( target, source ) {

	for ( let i = 0; i < 16; i ++ ) {

		target[ i ] = source[ i ];

	}

}

function createBindings( instance ) {

	const { exports } = instance;

	function getFloat64View( ptr, length ) {

		return new Float64Array( exports.memory.buffer, ptr, length );

	}

	function getInt32View( ptr, length ) {

		return new Int32Array( exports.memory.buffer, ptr, length );

	}

	let matrixA = getFloat64View( exports.get_matrix_a_ptr(), 16 );
	let matrixB = getFloat64View( exports.get_matrix_b_ptr(), 16 );
	let matrixOut = getFloat64View( exports.get_matrix_out_ptr(), 16 );
	let vectorOut = getFloat64View( exports.get_vector_out_ptr(), 4 );
	let quaternionOut = getFloat64View( exports.get_quaternion_out_ptr(), 4 );
	let batchPositions = getFloat64View( exports.get_batch_positions_ptr(), exports.get_batch_capacity() * 3 );
	let batchQuaternions = getFloat64View( exports.get_batch_quaternions_ptr(), exports.get_batch_capacity() * 4 );
	let batchScales = getFloat64View( exports.get_batch_scales_ptr(), exports.get_batch_capacity() * 3 );
	let batchMatrices = getFloat64View( exports.get_batch_matrices_ptr(), exports.get_batch_capacity() * 16 );
	let batchParentIndices = getInt32View( exports.get_batch_parent_indices_ptr(), exports.get_batch_capacity() );
	let batchLocalMatrices = getFloat64View( exports.get_batch_local_matrices_ptr(), exports.get_batch_capacity() * 16 );
	let batchWorldMatrices = getFloat64View( exports.get_batch_world_matrices_ptr(), exports.get_batch_capacity() * 16 );

	function refreshViews() {

		if ( matrixA.buffer === exports.memory.buffer ) return;

		matrixA = getFloat64View( exports.get_matrix_a_ptr(), 16 );
		matrixB = getFloat64View( exports.get_matrix_b_ptr(), 16 );
		matrixOut = getFloat64View( exports.get_matrix_out_ptr(), 16 );
		vectorOut = getFloat64View( exports.get_vector_out_ptr(), 4 );
		quaternionOut = getFloat64View( exports.get_quaternion_out_ptr(), 4 );
		batchPositions = getFloat64View( exports.get_batch_positions_ptr(), exports.get_batch_capacity() * 3 );
		batchQuaternions = getFloat64View( exports.get_batch_quaternions_ptr(), exports.get_batch_capacity() * 4 );
		batchScales = getFloat64View( exports.get_batch_scales_ptr(), exports.get_batch_capacity() * 3 );
		batchMatrices = getFloat64View( exports.get_batch_matrices_ptr(), exports.get_batch_capacity() * 16 );
		batchParentIndices = getInt32View( exports.get_batch_parent_indices_ptr(), exports.get_batch_capacity() );
		batchLocalMatrices = getFloat64View( exports.get_batch_local_matrices_ptr(), exports.get_batch_capacity() * 16 );
		batchWorldMatrices = getFloat64View( exports.get_batch_world_matrices_ptr(), exports.get_batch_capacity() * 16 );

	}

	return Object.freeze( {
		composeMatrix( position, quaternion, scale, target ) {

			const startedAt = nowMs();
			refreshViews();
			exports.compose_matrix(
				position.x, position.y, position.z,
				quaternion._x, quaternion._y, quaternion._z, quaternion._w,
				scale.x, scale.y, scale.z
			);

			copyMatrix( target, matrixOut );
			recordTelemetry( 'composeMatrix', startedAt );

		},

		multiplyMatrices( left, right, target ) {

			const startedAt = nowMs();
			refreshViews();
			matrixA.set( left );
			matrixB.set( right );
			exports.multiply_matrices();

			copyMatrix( target, matrixOut );
			recordTelemetry( 'multiplyMatrices', startedAt );

		},

		applyMatrix4( x, y, z, matrix, target ) {

			const startedAt = nowMs();
			refreshViews();
			matrixA.set( matrix );
			exports.apply_matrix4( x, y, z );
			target.x = vectorOut[ 0 ];
			target.y = vectorOut[ 1 ];

			target.z = vectorOut[ 2 ];
			recordTelemetry( 'applyMatrix4', startedAt );

		},

		setQuaternionFromEuler( euler, quaternion ) {

			const startedAt = nowMs();
			refreshViews();

			const order = ORDER_TO_CODE[ euler._order ];

			if ( order === undefined ) return false;

			const ok = exports.set_quaternion_from_euler( euler._x, euler._y, euler._z, order );

			if ( ok !== true && ok !== 1 ) return false;

			quaternion._x = quaternionOut[ 0 ];
			quaternion._y = quaternionOut[ 1 ];
			quaternion._z = quaternionOut[ 2 ];
			quaternion._w = quaternionOut[ 3 ];

			recordTelemetry( 'setQuaternionFromEuler', startedAt );

			return true;

		},

		composeMatricesBatch( positions, quaternions, scales, output, count ) {

			const startedAt = nowMs();
			refreshViews();

			if ( count > exports.get_batch_capacity() ) {

				throw new Error( `ThreeZigRuntime: batch size ${ count } exceeds capacity ${ exports.get_batch_capacity() }.` );

			}

			batchPositions.set( positions.subarray( 0, count * 3 ) );
			batchQuaternions.set( quaternions.subarray( 0, count * 4 ) );
			batchScales.set( scales.subarray( 0, count * 3 ) );

			const ok = exports.compose_matrices_batch( count );

			if ( ok !== true && ok !== 1 ) {

				throw new Error( 'ThreeZigRuntime: compose_matrices_batch failed.' );

			}

			output.set( batchMatrices.subarray( 0, count * 16 ) );
			recordTelemetry( 'composeMatricesBatch', startedAt, count );

		},

		propagateWorldMatricesBatch( parentIndices, localMatrices, output, count ) {

			const startedAt = nowMs();
			refreshViews();

			if ( count > exports.get_batch_capacity() ) {

				throw new Error( `ThreeZigRuntime: batch size ${ count } exceeds capacity ${ exports.get_batch_capacity() }.` );

			}

			if ( parentIndices.length < count ) {

				throw new Error( `ThreeZigRuntime: parentIndices length ${ parentIndices.length } is smaller than count ${ count }.` );

			}

			if ( localMatrices.length < count * 16 ) {

				throw new Error( `ThreeZigRuntime: localMatrices length ${ localMatrices.length } is smaller than ${ count * 16 }.` );

			}

			if ( output.length < count * 16 ) {

				throw new Error( `ThreeZigRuntime: output length ${ output.length } is smaller than ${ count * 16 }.` );

			}

			batchParentIndices.set( parentIndices.subarray( 0, count ) );
			batchLocalMatrices.set( localMatrices.subarray( 0, count * 16 ) );

			const ok = exports.propagate_world_matrices_batch( count );

			if ( ok !== true && ok !== 1 ) {

				throw new Error( 'ThreeZigRuntime: propagate_world_matrices_batch failed because parent indices were invalid or not topologically ordered.' );

			}

			output.set( batchWorldMatrices.subarray( 0, count * 16 ) );
			recordTelemetry( 'propagateWorldMatricesBatch', startedAt, count );

		}
	} );

}

export async function initThreeZigRuntime( options = {} ) {

	if ( runtimePromise === null ) {

		runtimePromise = ( async () => {

			const wasmBytes = await loadWasmBytes( options );
			const { instance } = await WebAssembly.instantiate( wasmBytes, {} );

			runtimeBindings = createBindings( instance );
			telemetryState.runtimeInitializations ++;

			return runtimeBindings;

		} )();

	}

	const bindings = await runtimePromise;

	runtimeEnabled = options.enabled !== false;

	return bindings;

}

export function enableThreeZigRuntime() {

	if ( runtimeBindings === null ) {

		throw new Error( 'ThreeZigRuntime: initialize the runtime before enabling it.' );

	}

	runtimeEnabled = true;
	telemetryState.runtimeEnables ++;

}

export function disableThreeZigRuntime() {

	runtimeEnabled = false;
	telemetryState.runtimeDisables ++;

}

export function isThreeZigRuntimeActive() {

	return runtimeEnabled === true && runtimeBindings !== null;

}

export function getActiveThreeZigRuntime() {

	return isThreeZigRuntimeActive() ? runtimeBindings : null;

}

export function composeMatricesBatchWithZig( positions, quaternions, scales, output, count ) {

	if ( runtimeBindings === null ) {

		throw new Error( 'ThreeZigRuntime: initialize the runtime before using batched Zig helpers.' );

	}

	runtimeBindings.composeMatricesBatch( positions, quaternions, scales, output, count );

}

export function propagateWorldMatricesBatchWithZig( parentIndices, localMatrices, output, count ) {

	if ( runtimeBindings === null ) {

		throw new Error( 'ThreeZigRuntime: initialize the runtime before using batched Zig helpers.' );

	}

	runtimeBindings.propagateWorldMatricesBatch( parentIndices, localMatrices, output, count );

}

export function setThreeZigTelemetryEnabled( enabled ) {

	telemetryEnabled = enabled === true;

}

export function resetThreeZigTelemetry() {

	telemetryState = createTelemetryState();

}

export function getThreeZigTelemetrySnapshot() {

	const operations = {};

	for ( const [ name, telemetry ] of Object.entries( telemetryState.operations ) ) {

		operations[ name ] = {
			calls: telemetry.calls,
			totalMs: telemetry.totalMs,
			averageMs: telemetry.calls > 0 ? telemetry.totalMs / telemetry.calls : 0,
			maxMs: telemetry.maxMs,
			lastMs: telemetry.lastMs,
			unitsProcessed: telemetry.unitsProcessed
		};

	}

	return {
		enabled: telemetryEnabled,
		runtimeInitializations: telemetryState.runtimeInitializations,
		runtimeEnables: telemetryState.runtimeEnables,
		runtimeDisables: telemetryState.runtimeDisables,
		operations
	};

}
