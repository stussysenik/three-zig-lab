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
let runtimeInfo = Object.freeze( {
	variant: 'uninitialized',
	wasmUrl: null
} );

function createOperationTelemetry() {

	return {
		calls: 0,
		totalMs: 0,
		maxMs: 0,
		lastMs: 0,
		unitsProcessed: 0,
		outputsProduced: 0,
		lastOutputsProduced: 0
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
			propagateWorldMatricesBatch: createOperationTelemetry(),
			cullBoundingSpheresFrustumBatch: createOperationTelemetry(),
			prepareRenderListBatch: createOperationTelemetry()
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

function recordTelemetry( operation, startedAt, unitsProcessed = 1, outputsProduced = 0 ) {

	if ( telemetryEnabled !== true ) return;

	const telemetry = telemetryState.operations[ operation ];
	const duration = nowMs() - startedAt;

	telemetry.calls ++;
	telemetry.totalMs += duration;
	telemetry.lastMs = duration;
	telemetry.maxMs = Math.max( telemetry.maxMs, duration );
	telemetry.unitsProcessed += unitsProcessed;
	telemetry.outputsProduced += outputsProduced;
	telemetry.lastOutputsProduced = outputsProduced;

}

function isNodeRuntime() {

	return typeof process !== 'undefined' && process.versions != null && process.versions.node != null;

}

function getDefaultWasmUrl( variant = 'scalar' ) {

	const suffix = variant === 'simd' ? '-simd' : '';

	if ( isNodeRuntime() ) {

		return `./build/zig/three-wasm-core${ suffix }.wasm`;

	}

	return `/build/zig/three-wasm-core${ suffix }.wasm`;

}

function createRuntimeInfo( variant, wasmUrl ) {

	return Object.freeze( {
		variant,
		wasmUrl
	} );

}

function shouldReadNodeFile( wasmUrl ) {

	return wasmUrl instanceof URL && wasmUrl.protocol === 'file:' || typeof wasmUrl === 'string' && wasmUrl.startsWith( 'http' ) === false && wasmUrl.startsWith( '/' ) === false;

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

async function loadWasmBytes( candidate ) {

	if ( candidate.wasmBinary != null ) {

		return candidate.wasmBinary;

	}

	const wasmUrl = candidate.wasmUrl;

	if ( isNodeRuntime() && shouldReadNodeFile( wasmUrl ) ) {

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

function getWasmCandidates( options ) {

	const variant = options.variant !== undefined ? options.variant : 'auto';

	if ( options.wasmBinary != null ) {

		return [ {
			variant: variant === 'auto' ? 'custom' : variant,
			wasmBinary: options.wasmBinary,
			wasmUrl: options.wasmUrl !== undefined ? options.wasmUrl : null
		} ];

	}

	if ( options.wasmUrl != null ) {

		return [ {
			variant: variant === 'auto' ? 'custom' : variant,
			wasmUrl: options.wasmUrl
		} ];

	}

	if ( variant === 'scalar' ) {

		return [ {
			variant: 'scalar',
			wasmUrl: getDefaultWasmUrl( 'scalar' )
		} ];

	}

	if ( variant === 'simd' ) {

		return [ {
			variant: 'simd',
			wasmUrl: getDefaultWasmUrl( 'simd' )
		} ];

	}

	return [
		{
			variant: 'simd',
			wasmUrl: getDefaultWasmUrl( 'simd' )
		},
		{
			variant: 'scalar',
			wasmUrl: getDefaultWasmUrl( 'scalar' )
		}
	];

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

	function getFloat32View( ptr, length ) {

		return new Float32Array( exports.memory.buffer, ptr, length );

	}

	function getUint8View( ptr, length ) {

		return new Uint8Array( exports.memory.buffer, ptr, length );

	}

	function getUint32View( ptr, length ) {

		return new Uint32Array( exports.memory.buffer, ptr, length );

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
	let cullPlanes = getFloat32View( exports.get_cull_planes_ptr(), 24 );
	let cullCentersX = getFloat32View( exports.get_cull_centers_x_ptr(), exports.get_cull_capacity() );
	let cullCentersY = getFloat32View( exports.get_cull_centers_y_ptr(), exports.get_cull_capacity() );
	let cullCentersZ = getFloat32View( exports.get_cull_centers_z_ptr(), exports.get_cull_capacity() );
	let cullRadii = getFloat32View( exports.get_cull_radii_ptr(), exports.get_cull_capacity() );
	let cullVisibleIndices = getUint32View( exports.get_cull_visible_indices_ptr(), exports.get_cull_capacity() );
	let renderPrepIncludeFlags = getUint8View( exports.get_render_prep_include_flags_ptr(), exports.get_render_prep_capacity() );
	let renderPrepBucketCodes = getUint8View( exports.get_render_prep_bucket_codes_ptr(), exports.get_render_prep_capacity() );
	let renderPrepGroupOrders = getInt32View( exports.get_render_prep_group_orders_ptr(), exports.get_render_prep_capacity() );
	let renderPrepRenderOrders = getInt32View( exports.get_render_prep_render_orders_ptr(), exports.get_render_prep_capacity() );
	let renderPrepMaterialIds = getUint32View( exports.get_render_prep_material_ids_ptr(), exports.get_render_prep_capacity() );
	let renderPrepMaterialVariants = getUint8View( exports.get_render_prep_material_variants_ptr(), exports.get_render_prep_capacity() );
	let renderPrepDepths = getFloat32View( exports.get_render_prep_depths_ptr(), exports.get_render_prep_capacity() );
	let renderPrepObjectIds = getUint32View( exports.get_render_prep_object_ids_ptr(), exports.get_render_prep_capacity() );
	let renderPrepOpaqueIndices = getUint32View( exports.get_render_prep_opaque_indices_ptr(), exports.get_render_prep_capacity() );
	let renderPrepTransmissiveIndices = getUint32View( exports.get_render_prep_transmissive_indices_ptr(), exports.get_render_prep_capacity() );
	let renderPrepTransparentIndices = getUint32View( exports.get_render_prep_transparent_indices_ptr(), exports.get_render_prep_capacity() );
	let renderPrepCounts = getUint32View( exports.get_render_prep_counts_ptr(), 3 );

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
		cullPlanes = getFloat32View( exports.get_cull_planes_ptr(), 24 );
		cullCentersX = getFloat32View( exports.get_cull_centers_x_ptr(), exports.get_cull_capacity() );
		cullCentersY = getFloat32View( exports.get_cull_centers_y_ptr(), exports.get_cull_capacity() );
		cullCentersZ = getFloat32View( exports.get_cull_centers_z_ptr(), exports.get_cull_capacity() );
		cullRadii = getFloat32View( exports.get_cull_radii_ptr(), exports.get_cull_capacity() );
		cullVisibleIndices = getUint32View( exports.get_cull_visible_indices_ptr(), exports.get_cull_capacity() );
		renderPrepIncludeFlags = getUint8View( exports.get_render_prep_include_flags_ptr(), exports.get_render_prep_capacity() );
		renderPrepBucketCodes = getUint8View( exports.get_render_prep_bucket_codes_ptr(), exports.get_render_prep_capacity() );
		renderPrepGroupOrders = getInt32View( exports.get_render_prep_group_orders_ptr(), exports.get_render_prep_capacity() );
		renderPrepRenderOrders = getInt32View( exports.get_render_prep_render_orders_ptr(), exports.get_render_prep_capacity() );
		renderPrepMaterialIds = getUint32View( exports.get_render_prep_material_ids_ptr(), exports.get_render_prep_capacity() );
		renderPrepMaterialVariants = getUint8View( exports.get_render_prep_material_variants_ptr(), exports.get_render_prep_capacity() );
		renderPrepDepths = getFloat32View( exports.get_render_prep_depths_ptr(), exports.get_render_prep_capacity() );
		renderPrepObjectIds = getUint32View( exports.get_render_prep_object_ids_ptr(), exports.get_render_prep_capacity() );
		renderPrepOpaqueIndices = getUint32View( exports.get_render_prep_opaque_indices_ptr(), exports.get_render_prep_capacity() );
		renderPrepTransmissiveIndices = getUint32View( exports.get_render_prep_transmissive_indices_ptr(), exports.get_render_prep_capacity() );
		renderPrepTransparentIndices = getUint32View( exports.get_render_prep_transparent_indices_ptr(), exports.get_render_prep_capacity() );
		renderPrepCounts = getUint32View( exports.get_render_prep_counts_ptr(), 3 );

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

		},

		cullBoundingSpheresFrustumBatch( planes, centersX, centersY, centersZ, radii, visibleIndices, count ) {

			const startedAt = nowMs();
			refreshViews();

			if ( count > exports.get_cull_capacity() ) {

				throw new Error( `ThreeZigRuntime: cull batch size ${ count } exceeds capacity ${ exports.get_cull_capacity() }.` );

			}

			if ( planes.length < 24 ) {

				throw new Error( `ThreeZigRuntime: planes length ${ planes.length } is smaller than 24.` );

			}

			if ( centersX.length < count || centersY.length < count || centersZ.length < count || radii.length < count ) {

				throw new Error( 'ThreeZigRuntime: culling inputs are smaller than count.' );

			}

			if ( visibleIndices.length < count ) {

				throw new Error( `ThreeZigRuntime: visibleIndices length ${ visibleIndices.length } is smaller than count ${ count }.` );

			}

			cullPlanes.set( planes.subarray( 0, 24 ) );
			cullCentersX.set( centersX.subarray( 0, count ) );
			cullCentersY.set( centersY.subarray( 0, count ) );
			cullCentersZ.set( centersZ.subarray( 0, count ) );
			cullRadii.set( radii.subarray( 0, count ) );

			const visibleCount = exports.cull_spheres_frustum_batch( count );
			visibleIndices.set( cullVisibleIndices.subarray( 0, visibleCount ), 0 );
			recordTelemetry( 'cullBoundingSpheresFrustumBatch', startedAt, count, visibleCount );

			return visibleCount;

		},

		prepareRenderListBatch( input, output, count ) {

			const startedAt = nowMs();
			refreshViews();

			if ( count > exports.get_render_prep_capacity() ) {

				throw new Error( `ThreeZigRuntime: render prep batch size ${ count } exceeds capacity ${ exports.get_render_prep_capacity() }.` );

			}

			if (
				input.includeFlags.length < count ||
				input.bucketCodes.length < count ||
				input.groupOrders.length < count ||
				input.renderOrders.length < count ||
				input.materialIds.length < count ||
				input.materialVariants.length < count ||
				input.depths.length < count ||
				input.objectIds.length < count
			) {

				throw new Error( 'ThreeZigRuntime: render prep inputs are smaller than count.' );

			}

			if (
				output.opaqueIndices.length < count ||
				output.transmissiveIndices.length < count ||
				output.transparentIndices.length < count
			) {

				throw new Error( 'ThreeZigRuntime: render prep outputs are smaller than count.' );

			}

			renderPrepIncludeFlags.set( input.includeFlags.subarray( 0, count ) );
			renderPrepBucketCodes.set( input.bucketCodes.subarray( 0, count ) );
			renderPrepGroupOrders.set( input.groupOrders.subarray( 0, count ) );
			renderPrepRenderOrders.set( input.renderOrders.subarray( 0, count ) );
			renderPrepMaterialIds.set( input.materialIds.subarray( 0, count ) );
			renderPrepMaterialVariants.set( input.materialVariants.subarray( 0, count ) );
			renderPrepDepths.set( input.depths.subarray( 0, count ) );
			renderPrepObjectIds.set( input.objectIds.subarray( 0, count ) );

			const ok = exports.prepare_render_list_batch( count );

			if ( ok !== true && ok !== 1 ) {

				throw new Error( 'ThreeZigRuntime: prepare_render_list_batch failed because the input data was invalid.' );

			}

			const opaqueCount = renderPrepCounts[ 0 ];
			const transmissiveCount = renderPrepCounts[ 1 ];
			const transparentCount = renderPrepCounts[ 2 ];

			output.opaqueIndices.set( renderPrepOpaqueIndices.subarray( 0, opaqueCount ), 0 );
			output.transmissiveIndices.set( renderPrepTransmissiveIndices.subarray( 0, transmissiveCount ), 0 );
			output.transparentIndices.set( renderPrepTransparentIndices.subarray( 0, transparentCount ), 0 );
			recordTelemetry( 'prepareRenderListBatch', startedAt, count, opaqueCount + transmissiveCount + transparentCount );

			return {
				opaqueCount,
				transmissiveCount,
				transparentCount
			};

		}
	} );

}

export async function initThreeZigRuntime( options = {} ) {

	const requestedVariant = options.variant !== undefined ? options.variant : 'auto';
	const shouldReload = options.reload === true || runtimeBindings !== null && requestedVariant !== 'auto' && runtimeInfo.variant !== requestedVariant;

	if ( runtimePromise === null || shouldReload ) {

		runtimePromise = ( async () => {

			const candidates = getWasmCandidates( options );
			let lastError = null;

			for ( const candidate of candidates ) {

				try {

					const wasmBytes = await loadWasmBytes( candidate );
					const { instance } = await WebAssembly.instantiate( wasmBytes, {} );

					runtimeBindings = createBindings( instance );
					runtimeInfo = createRuntimeInfo( candidate.variant, candidate.wasmUrl !== undefined ? candidate.wasmUrl : null );
					telemetryState.runtimeInitializations ++;

					return runtimeBindings;

				} catch ( error ) {

					lastError = error;

					if ( candidates.length === 1 || candidate.variant !== 'simd' ) {

						throw error;

					}

				}

			}

			throw lastError !== null ? lastError : new Error( 'ThreeZigRuntime: failed to initialize any WASM runtime candidate.' );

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

export function getThreeZigRuntimeInfo() {

	return runtimeInfo;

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

export function cullBoundingSpheresFrustumBatchWithZig( planes, centersX, centersY, centersZ, radii, visibleIndices, count ) {

	if ( runtimeBindings === null ) {

		throw new Error( 'ThreeZigRuntime: initialize the runtime before using batched Zig helpers.' );

	}

	return runtimeBindings.cullBoundingSpheresFrustumBatch( planes, centersX, centersY, centersZ, radii, visibleIndices, count );

}

export function prepareRenderListBatchWithZig( input, output, count ) {

	if ( runtimeBindings === null ) {

		throw new Error( 'ThreeZigRuntime: initialize the runtime before using batched Zig helpers.' );

	}

	return runtimeBindings.prepareRenderListBatch( input, output, count );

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
			unitsProcessed: telemetry.unitsProcessed,
			outputsProduced: telemetry.outputsProduced,
			lastOutputsProduced: telemetry.lastOutputsProduced
		};

	}

	return {
		enabled: telemetryEnabled,
		runtimeVariant: runtimeInfo.variant,
		runtimeWasmUrl: runtimeInfo.wasmUrl,
		runtimeInitializations: telemetryState.runtimeInitializations,
		runtimeEnables: telemetryState.runtimeEnables,
		runtimeDisables: telemetryState.runtimeDisables,
		operations
	};

}
