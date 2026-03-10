import { cullBoundingSpheresFrustumBatchWithZig, getThreeZigRuntimeInfo, initThreeZigRuntime, prepareRenderListBatchWithZig } from './ThreeZigRuntime.js';

const RENDER_PREP_BUCKET_NAMES = Object.freeze( [ 'opaque', 'transmissive', 'transparent' ] );

function getSortableInt32( value ) {

	return ( value ^ 0x80000000 ) >>> 0;

}

function getSortableFloat32Ascending( value ) {

	const view = new DataView( new ArrayBuffer( 4 ) );

	view.setFloat32( 0, value, true );

	const bits = view.getUint32( 0, true );

	return ( bits & 0x80000000 ) !== 0 ? ( ~ bits ) >>> 0 : ( bits ^ 0x80000000 ) >>> 0;

}

function getSortableFloat32Descending( value ) {

	return ( ~ getSortableFloat32Ascending( value ) ) >>> 0;

}

function createRenderPrepOutput( count ) {

	return {
		opaqueIndices: new Uint32Array( count ),
		transmissiveIndices: new Uint32Array( count ),
		transparentIndices: new Uint32Array( count )
	};

}

function validateRenderPrepInput( input, count ) {

	if ( count < 0 || Number.isInteger( count ) !== true ) {

		throw new Error( `ZigLab.prepareRenderListBatch: count ${ count } must be a non-negative integer.` );

	}

	if ( input.includeFlags.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: includeFlags length ${ input.includeFlags.length } is smaller than count ${ count }.` );
	if ( input.bucketCodes.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: bucketCodes length ${ input.bucketCodes.length } is smaller than count ${ count }.` );
	if ( input.groupOrders.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: groupOrders length ${ input.groupOrders.length } is smaller than count ${ count }.` );
	if ( input.renderOrders.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: renderOrders length ${ input.renderOrders.length } is smaller than count ${ count }.` );
	if ( input.materialIds.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: materialIds length ${ input.materialIds.length } is smaller than count ${ count }.` );
	if ( input.materialVariants.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: materialVariants length ${ input.materialVariants.length } is smaller than count ${ count }.` );
	if ( input.depths.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: depths length ${ input.depths.length } is smaller than count ${ count }.` );
	if ( input.objectIds.length < count ) throw new Error( `ZigLab.prepareRenderListBatch: objectIds length ${ input.objectIds.length } is smaller than count ${ count }.` );

}

function buildOpaqueSortKeys( input, indices, count ) {

	const groupOrders = new Uint32Array( count );
	const renderOrders = new Uint32Array( count );
	const materialIds = new Uint32Array( count );
	const materialVariants = new Uint8Array( count );
	const depths = new Uint32Array( count );
	const objectIds = new Uint32Array( count );

	for ( let i = 0; i < count; i ++ ) {

		const index = indices[ i ];

		groupOrders[ i ] = getSortableInt32( input.groupOrders[ index ] );
		renderOrders[ i ] = getSortableInt32( input.renderOrders[ index ] );
		materialIds[ i ] = input.materialIds[ index ];
		materialVariants[ i ] = input.materialVariants[ index ];
		depths[ i ] = getSortableFloat32Ascending( input.depths[ index ] );
		objectIds[ i ] = input.objectIds[ index ];

	}

	return { groupOrders, renderOrders, materialIds, materialVariants, depths, objectIds };

}

function buildTransparentSortKeys( input, indices, count ) {

	const groupOrders = new Uint32Array( count );
	const renderOrders = new Uint32Array( count );
	const depths = new Uint32Array( count );
	const objectIds = new Uint32Array( count );

	for ( let i = 0; i < count; i ++ ) {

		const index = indices[ i ];

		groupOrders[ i ] = getSortableInt32( input.groupOrders[ index ] );
		renderOrders[ i ] = getSortableInt32( input.renderOrders[ index ] );
		depths[ i ] = getSortableFloat32Descending( input.depths[ index ] );
		objectIds[ i ] = input.objectIds[ index ];

	}

	return { groupOrders, renderOrders, depths, objectIds };

}

export function extractFrustumPlanes( frustum, output = new Float32Array( 24 ) ) {

	if ( output.length < 24 ) {

		throw new Error( `ZigLab.extractFrustumPlanes: output length ${ output.length } is smaller than 24.` );

	}

	const planes = frustum.planes;

	for ( let i = 0; i < 6; i ++ ) {

		const plane = planes[ i ];
		const offset = i * 4;

		output[ offset + 0 ] = plane.normal.x;
		output[ offset + 1 ] = plane.normal.y;
		output[ offset + 2 ] = plane.normal.z;
		output[ offset + 3 ] = plane.constant;

	}

	return output;

}

export function cullBoundingSpheresFrustumBatch( planes, centersX, centersY, centersZ, radii, visibleIndices, count ) {

	return cullBoundingSpheresFrustumBatchWithZig( planes, centersX, centersY, centersZ, radii, visibleIndices, count );

}

export function prepareRenderListBatch( input, options = {} ) {

	const count = input.count !== undefined ? input.count : input.objectIds.length;

	validateRenderPrepInput( input, count );

	const output = options.output !== undefined ? options.output : createRenderPrepOutput( count );
	const counts = prepareRenderListBatchWithZig( input, output, count );
	const result = {
		opaqueCount: counts.opaqueCount,
		transmissiveCount: counts.transmissiveCount,
		transparentCount: counts.transparentCount,
		opaqueIndices: output.opaqueIndices.subarray( 0, counts.opaqueCount ),
		transmissiveIndices: output.transmissiveIndices.subarray( 0, counts.transmissiveCount ),
		transparentIndices: output.transparentIndices.subarray( 0, counts.transparentCount )
	};

	if ( options.includeKeys === true ) {

		result.sortKeys = {
			opaque: buildOpaqueSortKeys( input, result.opaqueIndices, counts.opaqueCount ),
			transmissive: buildTransparentSortKeys( input, result.transmissiveIndices, counts.transmissiveCount ),
			transparent: buildTransparentSortKeys( input, result.transparentIndices, counts.transparentCount )
		};

	}

	if ( options.includeCountsByBucket === true ) {

		result.counts = Object.freeze( {
			opaque: counts.opaqueCount,
			transmissive: counts.transmissiveCount,
			transparent: counts.transparentCount
		} );

	}

	return result;

}

export const ZigLab = Object.freeze( {
	initRuntime: initThreeZigRuntime,
	getRuntimeInfo: getThreeZigRuntimeInfo,
	extractFrustumPlanes,
	cullBoundingSpheresFrustumBatch,
	prepareRenderListBatch,
	renderPrepBuckets: RENDER_PREP_BUCKET_NAMES
} );
