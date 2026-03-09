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

	} );

} );
