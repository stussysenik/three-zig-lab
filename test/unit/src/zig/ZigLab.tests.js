import { Frustum } from '../../../../src/math/Frustum.js';
import { Plane } from '../../../../src/math/Plane.js';
import { Sphere } from '../../../../src/math/Sphere.js';
import { Vector3 } from '../../../../src/math/Vector3.js';
import { ZigLab } from '../../../../src/zig/ZigLab.js';
import { disableThreeZigRuntime, getThreeZigTelemetrySnapshot, getThreeZigRuntimeInfo, initThreeZigRuntime, resetThreeZigTelemetry, setThreeZigTelemetryEnabled } from '../../../../src/zig/ThreeZigRuntime.js';

function createBenchmarkFrustum() {

	return new Frustum(
		new Plane( new Vector3( 1, 0, 0 ), 1 ),
		new Plane( new Vector3( - 1, 0, 0 ), 1 ),
		new Plane( new Vector3( 0, 1, 0 ), 1 ),
		new Plane( new Vector3( 0, - 1, 0 ), 1 ),
		new Plane( new Vector3( 0, 0, 1 ), 1 ),
		new Plane( new Vector3( 0, 0, - 1 ), 1 )
	);

}

function createRenderPrepFixture() {

	return {
		count: 8,
		includeFlags: new Uint8Array( [ 1, 1, 1, 0, 1, 1, 1, 1 ] ),
		bucketCodes: new Uint8Array( [ 0, 2, 1, 0, 0, 2, 1, 0 ] ),
		groupOrders: new Int32Array( [ 0, 0, 0, 1, - 1, 0, 2, - 1 ] ),
		renderOrders: new Int32Array( [ 2, 1, 1, 7, 3, 1, 0, 3 ] ),
		materialIds: new Uint32Array( [ 10, 11, 12, 13, 7, 9, 2, 7 ] ),
		materialVariants: new Uint8Array( [ 0, 0, 1, 0, 1, 0, 0, 0 ] ),
		depths: new Float32Array( [ 0.8, 0.3, 0.6, 0.1, - 0.2, 0.9, 0.5, 0.7 ] ),
		objectIds: new Uint32Array( [ 101, 105, 108, 109, 100, 115, 90, 99 ] )
	};

}

function compareOpaque( input, leftIndex, rightIndex ) {

	if ( input.groupOrders[ leftIndex ] !== input.groupOrders[ rightIndex ] ) {

		return input.groupOrders[ leftIndex ] - input.groupOrders[ rightIndex ];

	}

	if ( input.renderOrders[ leftIndex ] !== input.renderOrders[ rightIndex ] ) {

		return input.renderOrders[ leftIndex ] - input.renderOrders[ rightIndex ];

	}

	if ( input.materialIds[ leftIndex ] !== input.materialIds[ rightIndex ] ) {

		return input.materialIds[ leftIndex ] - input.materialIds[ rightIndex ];

	}

	if ( input.materialVariants[ leftIndex ] !== input.materialVariants[ rightIndex ] ) {

		return input.materialVariants[ leftIndex ] - input.materialVariants[ rightIndex ];

	}

	if ( input.depths[ leftIndex ] !== input.depths[ rightIndex ] ) {

		return input.depths[ leftIndex ] - input.depths[ rightIndex ];

	}

	return input.objectIds[ leftIndex ] - input.objectIds[ rightIndex ];

}

function compareTransparent( input, leftIndex, rightIndex ) {

	if ( input.groupOrders[ leftIndex ] !== input.groupOrders[ rightIndex ] ) {

		return input.groupOrders[ leftIndex ] - input.groupOrders[ rightIndex ];

	}

	if ( input.renderOrders[ leftIndex ] !== input.renderOrders[ rightIndex ] ) {

		return input.renderOrders[ leftIndex ] - input.renderOrders[ rightIndex ];

	}

	if ( input.depths[ leftIndex ] !== input.depths[ rightIndex ] ) {

		return input.depths[ rightIndex ] - input.depths[ leftIndex ];

	}

	return input.objectIds[ leftIndex ] - input.objectIds[ rightIndex ];

}

function createRenderPrepReference( input ) {

	const opaque = [];
	const transmissive = [];
	const transparent = [];

	for ( let i = 0; i < input.count; i ++ ) {

		if ( input.includeFlags[ i ] === 0 ) continue;

		if ( input.bucketCodes[ i ] === 0 ) {

			opaque.push( i );

		} else if ( input.bucketCodes[ i ] === 1 ) {

			transmissive.push( i );

		} else if ( input.bucketCodes[ i ] === 2 ) {

			transparent.push( i );

		}

	}

	opaque.sort( ( left, right ) => compareOpaque( input, left, right ) );
	transmissive.sort( ( left, right ) => compareTransparent( input, left, right ) );
	transparent.sort( ( left, right ) => compareTransparent( input, left, right ) );

	return { opaque, transmissive, transparent };

}

export default QUnit.module( 'Zig', () => {

	QUnit.module( 'ZigLab', () => {

		QUnit.test( 'extractFrustumPlanes matches frustum coefficients', ( assert ) => {

			const frustum = createBenchmarkFrustum();
			const planes = ZigLab.extractFrustumPlanes( frustum );

			assert.equal( planes.length, 24, 'plane buffer size' );

			for ( let i = 0; i < 6; i ++ ) {

				const plane = frustum.planes[ i ];
				const offset = i * 4;

				assert.numEqual( planes[ offset + 0 ], plane.normal.x, `plane ${ i } normal.x` );
				assert.numEqual( planes[ offset + 1 ], plane.normal.y, `plane ${ i } normal.y` );
				assert.numEqual( planes[ offset + 2 ], plane.normal.z, `plane ${ i } normal.z` );
				assert.numEqual( planes[ offset + 3 ], plane.constant, `plane ${ i } constant` );

			}

		} );

		QUnit.test( 'cullBoundingSpheresFrustumBatch matches Frustum.intersectsSphere in scalar and simd runtimes', async ( assert ) => {

			const frustum = createBenchmarkFrustum();
			const planes = ZigLab.extractFrustumPlanes( frustum );
			const centersX = new Float32Array( [ 0, 2.5, 0.8, - 1.2, 0, 0 ] );
			const centersY = new Float32Array( [ 0, 0, 0.8, 0, 1.05, 0 ] );
			const centersZ = new Float32Array( [ 0, 0, 0.8, 0, 0, - 0.95 ] );
			const radii = new Float32Array( [ 0.25, 0.2, 0.35, 0.3, 0.1, 0.1 ] );
			const visibleIndices = new Uint32Array( centersX.length );
			const expectedVisible = [];

			for ( let i = 0; i < centersX.length; i ++ ) {

				const sphere = new Sphere( new Vector3( centersX[ i ], centersY[ i ], centersZ[ i ] ), radii[ i ] );

				if ( frustum.intersectsSphere( sphere ) ) {

					expectedVisible.push( i );

				}

			}

			await initThreeZigRuntime( { variant: 'scalar', reload: true } );
			resetThreeZigTelemetry();
			setThreeZigTelemetryEnabled( true );

			const scalarVisibleCount = ZigLab.cullBoundingSpheresFrustumBatch(
				planes,
				centersX,
				centersY,
				centersZ,
				radii,
				visibleIndices,
				centersX.length
			);

			assert.equal( getThreeZigRuntimeInfo().variant, 'scalar', 'scalar runtime loaded' );
			assert.equal( scalarVisibleCount, expectedVisible.length, 'scalar visible count parity' );

			for ( let i = 0; i < expectedVisible.length; i ++ ) {

				assert.equal( visibleIndices[ i ], expectedVisible[ i ], `scalar visible index ${ i }` );

			}

			await initThreeZigRuntime( { variant: 'simd', reload: true } );
			const simdVisibleCount = ZigLab.cullBoundingSpheresFrustumBatch(
				planes,
				centersX,
				centersY,
				centersZ,
				radii,
				visibleIndices,
				centersX.length
			);

			assert.equal( getThreeZigRuntimeInfo().variant, 'simd', 'simd runtime loaded' );
			assert.equal( simdVisibleCount, expectedVisible.length, 'simd visible count parity' );

			for ( let i = 0; i < expectedVisible.length; i ++ ) {

				assert.equal( visibleIndices[ i ], expectedVisible[ i ], `simd visible index ${ i }` );

			}

			const telemetry = getThreeZigTelemetrySnapshot();
			assert.equal( telemetry.operations.cullBoundingSpheresFrustumBatch.calls, 2, 'telemetry counted scalar and simd runs' );
			assert.equal( telemetry.operations.cullBoundingSpheresFrustumBatch.unitsProcessed, centersX.length * 2, 'telemetry tracked processed sphere count' );
			assert.equal( telemetry.operations.cullBoundingSpheresFrustumBatch.outputsProduced, expectedVisible.length * 2, 'telemetry tracked emitted visible indices' );

			setThreeZigTelemetryEnabled( false );
			disableThreeZigRuntime();

		} );

		QUnit.test( 'prepareRenderListBatch matches the JS render-list reference in scalar and simd runtimes', async ( assert ) => {

			const input = createRenderPrepFixture();
			const expected = createRenderPrepReference( input );

			await initThreeZigRuntime( { variant: 'scalar', reload: true } );
			resetThreeZigTelemetry();
			setThreeZigTelemetryEnabled( true );

			const scalarResult = ZigLab.prepareRenderListBatch( input, {
				includeKeys: true,
				includeCountsByBucket: true
			} );

			assert.equal( scalarResult.opaqueCount, expected.opaque.length, 'scalar opaque count parity' );
			assert.equal( scalarResult.transmissiveCount, expected.transmissive.length, 'scalar transmissive count parity' );
			assert.equal( scalarResult.transparentCount, expected.transparent.length, 'scalar transparent count parity' );
			assert.deepEqual( Array.from( scalarResult.opaqueIndices ), expected.opaque, 'scalar opaque order parity' );
			assert.deepEqual( Array.from( scalarResult.transmissiveIndices ), expected.transmissive, 'scalar transmissive order parity' );
			assert.deepEqual( Array.from( scalarResult.transparentIndices ), expected.transparent, 'scalar transparent order parity' );
			assert.equal( scalarResult.sortKeys.opaque.groupOrders.length, expected.opaque.length, 'opaque sort keys emitted' );
			assert.equal( scalarResult.sortKeys.transparent.depths.length, expected.transparent.length, 'transparent sort keys emitted' );

			await initThreeZigRuntime( { variant: 'simd', reload: true } );

			const simdResult = ZigLab.prepareRenderListBatch( input, {
				includeCountsByBucket: true
			} );

			assert.equal( getThreeZigRuntimeInfo().variant, 'simd', 'simd runtime loaded' );
			assert.deepEqual( Array.from( simdResult.opaqueIndices ), expected.opaque, 'simd opaque order parity' );
			assert.deepEqual( Array.from( simdResult.transmissiveIndices ), expected.transmissive, 'simd transmissive order parity' );
			assert.deepEqual( Array.from( simdResult.transparentIndices ), expected.transparent, 'simd transparent order parity' );

			const telemetry = getThreeZigTelemetrySnapshot();
			const totalOutputs = expected.opaque.length + expected.transmissive.length + expected.transparent.length;
			assert.equal( telemetry.operations.prepareRenderListBatch.calls, 2, 'telemetry counted scalar and simd runs' );
			assert.equal( telemetry.operations.prepareRenderListBatch.unitsProcessed, input.count * 2, 'telemetry tracked processed render items' );
			assert.equal( telemetry.operations.prepareRenderListBatch.outputsProduced, totalOutputs * 2, 'telemetry tracked emitted render items' );

			setThreeZigTelemetryEnabled( false );
			disableThreeZigRuntime();

		} );

		QUnit.test( 'prepareRenderListBatch validates typed array lengths', async ( assert ) => {

			await initThreeZigRuntime( { variant: 'scalar', reload: true } );

			const input = createRenderPrepFixture();
			const invalidInput = {
				...input,
				depths: new Float32Array( input.count - 1 )
			};

			assert.throws(
				() => ZigLab.prepareRenderListBatch( invalidInput ),
				/depths length/,
				'short depth buffer throws'
			);

			disableThreeZigRuntime();

		} );

	} );

} );
