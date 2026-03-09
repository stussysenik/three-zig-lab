import { Euler } from '../../../../src/math/Euler.js';
import { Matrix4 } from '../../../../src/math/Matrix4.js';
import { Object3D } from '../../../../src/core/Object3D.js';
import { Quaternion } from '../../../../src/math/Quaternion.js';
import { Vector3 } from '../../../../src/math/Vector3.js';
import { composeMatricesBatchWithZig, disableThreeZigRuntime, enableThreeZigRuntime, getThreeZigTelemetrySnapshot, initThreeZigRuntime, isThreeZigRuntimeActive, propagateWorldMatricesBatchWithZig, resetThreeZigTelemetry, setThreeZigTelemetryEnabled } from '../../../../src/zig/ThreeZigRuntime.js';

function matrixClose( assert, actual, expected, message ) {

	for ( let i = 0; i < 16; i ++ ) {

		assert.numEqual( actual.elements[ i ], expected.elements[ i ], `${ message } [${ i }]` );

	}

}

function vectorClose( assert, actual, expected, message ) {

	assert.numEqual( actual.x, expected.x, `${ message } x` );
	assert.numEqual( actual.y, expected.y, `${ message } y` );
	assert.numEqual( actual.z, expected.z, `${ message } z` );

}

function quaternionClose( assert, actual, expected, message ) {

	assert.numEqual( actual.x, expected.x, `${ message } x` );
	assert.numEqual( actual.y, expected.y, `${ message } y` );
	assert.numEqual( actual.z, expected.z, `${ message } z` );
	assert.numEqual( actual.w, expected.w, `${ message } w` );

}

export default QUnit.module( 'Zig', () => {

	QUnit.module( 'ThreeZigRuntime', () => {

		QUnit.test( 'initializes and matches core math hot paths', async ( assert ) => {

			disableThreeZigRuntime();

			const euler = new Euler( 0.31, - 0.74, 1.28, 'ZYX' );
			const position = new Vector3( 2.5, - 4.25, 1.75 );
			const scale = new Vector3( 1.5, 0.75, 2.25 );
			const probeVector = new Vector3( - 3, 1.5, 0.25 );

			const expectedQuaternion = new Quaternion().setFromEuler( euler );
			const expectedComposed = new Matrix4().compose( position, expectedQuaternion, scale );
			const expectedMultiplier = new Matrix4().makeRotationFromEuler( new Euler( - 0.12, 0.8, 0.33, 'XYZ' ) );
			const expectedMultiplied = new Matrix4().multiplyMatrices( expectedComposed, expectedMultiplier );
			const expectedVector = probeVector.clone().applyMatrix4( expectedMultiplied );
			const expectedObject = new Object3D();
			expectedObject.position.copy( position );
			expectedObject.quaternion.copy( expectedQuaternion );
			expectedObject.scale.copy( scale );
			expectedObject.updateMatrix();

			await initThreeZigRuntime();
			assert.true( isThreeZigRuntimeActive(), 'runtime enabled after initialization' );

			const actualQuaternion = new Quaternion().setFromEuler( euler );
			const actualComposed = new Matrix4().compose( position, actualQuaternion, scale );
			const actualMultiplier = new Matrix4().makeRotationFromEuler( new Euler( - 0.12, 0.8, 0.33, 'XYZ' ) );
			const actualMultiplied = new Matrix4().multiplyMatrices( actualComposed, actualMultiplier );
			const actualVector = probeVector.clone().applyMatrix4( actualMultiplied );
			const actualObject = new Object3D();
			actualObject.position.copy( position );
			actualObject.quaternion.copy( actualQuaternion );
			actualObject.scale.copy( scale );
			actualObject.updateMatrix();

			quaternionClose( assert, actualQuaternion, expectedQuaternion, 'Quaternion.setFromEuler parity' );
			matrixClose( assert, actualComposed, expectedComposed, 'Matrix4.compose parity' );
			matrixClose( assert, actualMultiplied, expectedMultiplied, 'Matrix4.multiplyMatrices parity' );
			vectorClose( assert, actualVector, expectedVector, 'Vector3.applyMatrix4 parity' );
			matrixClose( assert, actualObject.matrix, expectedObject.matrix, 'Object3D.updateMatrix parity through Matrix4.compose' );

			disableThreeZigRuntime();
			assert.false( isThreeZigRuntimeActive(), 'runtime can be disabled' );

			enableThreeZigRuntime();
			assert.true( isThreeZigRuntimeActive(), 'runtime can be re-enabled without reloading wasm' );

			disableThreeZigRuntime();

		} );

		QUnit.test( 'batched compose matches JS and telemetry records Zig usage', async ( assert ) => {

			await initThreeZigRuntime();
			enableThreeZigRuntime();
			resetThreeZigTelemetry();
			setThreeZigTelemetryEnabled( true );

			const count = 4;
			const positions = new Float64Array( [
				1, 2, 3,
				- 4, 5, - 6,
				0.5, - 0.25, 0.75,
				10, 20, 30
			] );
			const quaternions = new Float64Array( count * 4 );
			const scales = new Float64Array( [
				1, 1, 1,
				2, 1, 0.5,
				1.5, 1.5, 1.5,
				0.25, 0.5, 0.75
			] );
			const actual = new Float64Array( count * 16 );
			const expected = new Float64Array( count * 16 );
			const matrix = new Matrix4();
			const position = new Vector3();
			const quaternion = new Quaternion();
			const scale = new Vector3();
			const eulers = [
				new Euler( 0.1, 0.2, 0.3, 'XYZ' ),
				new Euler( - 0.3, 0.5, - 0.7, 'ZYX' ),
				new Euler( 1.2, - 0.2, 0.4, 'YZX' ),
				new Euler( - 0.4, - 0.5, 0.6, 'XZY' )
			];

			for ( let i = 0; i < count; i ++ ) {

				const pi = i * 3;
				const qi = i * 4;
				const mi = i * 16;
				const expectedQuaternion = new Quaternion().setFromEuler( eulers[ i ] );

				quaternions[ qi + 0 ] = expectedQuaternion.x;
				quaternions[ qi + 1 ] = expectedQuaternion.y;
				quaternions[ qi + 2 ] = expectedQuaternion.z;
				quaternions[ qi + 3 ] = expectedQuaternion.w;

				position.set( positions[ pi + 0 ], positions[ pi + 1 ], positions[ pi + 2 ] );
				quaternion.copy( expectedQuaternion );
				scale.set( scales[ pi + 0 ], scales[ pi + 1 ], scales[ pi + 2 ] );
				matrix.compose( position, quaternion, scale );
				expected.set( matrix.elements, mi );

			}

			composeMatricesBatchWithZig( positions, quaternions, scales, actual, count );

			for ( let i = 0; i < actual.length; i ++ ) {

				assert.numEqual( actual[ i ], expected[ i ], `composeMatricesBatchWithZig parity [${ i }]` );

			}

			const telemetry = getThreeZigTelemetrySnapshot();
			assert.true( telemetry.enabled, 'telemetry enabled' );
			assert.equal( telemetry.operations.composeMatricesBatch.calls, 1, 'telemetry counted one batched call' );
			assert.equal( telemetry.operations.composeMatricesBatch.unitsProcessed, count, 'telemetry tracked composed matrix count' );

			setThreeZigTelemetryEnabled( false );
			disableThreeZigRuntime();

		} );

		QUnit.test( 'batched world propagation matches Object3D hierarchy semantics', async ( assert ) => {

			disableThreeZigRuntime();

			const root = new Object3D();
			const childA = new Object3D();
			const childB = new Object3D();
			const grandChildA = new Object3D();
			const grandChildB = new Object3D();

			root.add( childA, childB );
			childA.add( grandChildA );
			childB.add( grandChildB );

			root.position.set( 1, 2, 3 );
			root.rotation.set( 0.1, - 0.2, 0.05, 'XYZ' );
			root.scale.setScalar( 1.25 );

			childA.position.set( - 3, 0.5, 2 );
			childA.rotation.set( - 0.3, 0.4, 0.2, 'ZYX' );
			childA.scale.set( 0.5, 1.5, 2 );

			childB.position.set( 4, - 1, - 2 );
			childB.rotation.set( 0.15, 0.25, - 0.35, 'YZX' );
			childB.scale.set( 1.1, 0.9, 1.4 );

			grandChildA.position.set( 0.2, 1.4, - 0.8 );
			grandChildA.rotation.set( 0.8, - 0.1, 0.6, 'XZY' );
			grandChildA.scale.set( 2, 0.75, 0.5 );

			grandChildB.position.set( - 1.5, 0.25, 3 );
			grandChildB.rotation.set( - 0.45, 0.2, - 0.1, 'YXZ' );
			grandChildB.scale.set( 0.8, 1.6, 1.2 );

			root.updateMatrixWorld( true );

			const orderedObjects = [ root, childA, childB, grandChildA, grandChildB ];
			const parentIndices = new Int32Array( [ - 1, 0, 0, 1, 2 ] );
			const localMatrices = new Float64Array( orderedObjects.length * 16 );
			const actual = new Float64Array( orderedObjects.length * 16 );
			const expected = new Float64Array( orderedObjects.length * 16 );

			for ( let i = 0; i < orderedObjects.length; i ++ ) {

				const matrixIndex = i * 16;
				localMatrices.set( orderedObjects[ i ].matrix.elements, matrixIndex );
				expected.set( orderedObjects[ i ].matrixWorld.elements, matrixIndex );

			}

			await initThreeZigRuntime();
			enableThreeZigRuntime();
			resetThreeZigTelemetry();
			setThreeZigTelemetryEnabled( true );

			propagateWorldMatricesBatchWithZig( parentIndices, localMatrices, actual, orderedObjects.length );

			for ( let i = 0; i < actual.length; i ++ ) {

				assert.numEqual( actual[ i ], expected[ i ], `propagateWorldMatricesBatchWithZig parity [${ i }]` );

			}

			const telemetry = getThreeZigTelemetrySnapshot();
			assert.equal( telemetry.operations.propagateWorldMatricesBatch.calls, 1, 'telemetry counted one world propagation batch' );
			assert.equal( telemetry.operations.propagateWorldMatricesBatch.unitsProcessed, orderedObjects.length, 'telemetry tracked propagated matrix count' );

			setThreeZigTelemetryEnabled( false );
			disableThreeZigRuntime();

		} );

		QUnit.test( 'batched world propagation rejects invalid parent ordering', async ( assert ) => {

			await initThreeZigRuntime();
			enableThreeZigRuntime();

			const parentIndices = new Int32Array( [ 1, - 1 ] );
			const localMatrices = new Float64Array( 32 );
			const actual = new Float64Array( 32 );
			const identity = new Matrix4();

			localMatrices.set( identity.elements, 0 );
			localMatrices.set( identity.elements, 16 );

			assert.throws(
				() => propagateWorldMatricesBatchWithZig( parentIndices, localMatrices, actual, 2 ),
				/topologically ordered/,
				'invalid parent ordering is rejected'
			);

			disableThreeZigRuntime();

		} );

	} );

} );
