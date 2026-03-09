import { cullBoundingSpheresFrustumBatchWithZig, getThreeZigRuntimeInfo, initThreeZigRuntime } from './ThreeZigRuntime.js';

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

export const ZigLab = Object.freeze( {
	initRuntime: initThreeZigRuntime,
	getRuntimeInfo: getThreeZigRuntimeInfo,
	extractFrustumPlanes,
	cullBoundingSpheresFrustumBatch
} );
