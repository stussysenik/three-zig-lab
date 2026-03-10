const builtin = @import("builtin");

const XYZ: u32 = 0;
const YXZ: u32 = 1;
const ZXY: u32 = 2;
const ZYX: u32 = 3;
const YZX: u32 = 4;
const XZY: u32 = 5;
const MAX_BATCH: usize = 16384;
const MAX_CULL_BATCH: usize = 262144;
const MAX_RENDER_PREP_BATCH: usize = 262144;
const SIMD_LANES: usize = 4;
const RENDER_PREP_BUCKET_OPAQUE: u8 = 0;
const RENDER_PREP_BUCKET_TRANSMISSIVE: u8 = 1;
const RENDER_PREP_BUCKET_TRANSPARENT: u8 = 2;

var matrix_a: [16]f64 = [_]f64{0} ** 16;
var matrix_b: [16]f64 = [_]f64{0} ** 16;
var matrix_out: [16]f64 = [_]f64{0} ** 16;
var vector_out: [4]f64 = [_]f64{0} ** 4;
var quaternion_out: [4]f64 = [_]f64{0} ** 4;
var batch_positions: [MAX_BATCH * 3]f64 = [_]f64{0} ** ( MAX_BATCH * 3 );
var batch_quaternions: [MAX_BATCH * 4]f64 = [_]f64{0} ** ( MAX_BATCH * 4 );
var batch_scales: [MAX_BATCH * 3]f64 = [_]f64{0} ** ( MAX_BATCH * 3 );
var batch_matrices: [MAX_BATCH * 16]f64 = [_]f64{0} ** ( MAX_BATCH * 16 );
var batch_parent_indices: [MAX_BATCH]i32 = [_]i32{0} ** MAX_BATCH;
var batch_local_matrices: [MAX_BATCH * 16]f64 = [_]f64{0} ** ( MAX_BATCH * 16 );
var batch_world_matrices: [MAX_BATCH * 16]f64 = [_]f64{0} ** ( MAX_BATCH * 16 );
var cull_planes: [24]f32 = [_]f32{0} ** 24;
var cull_centers_x: [MAX_CULL_BATCH]f32 = [_]f32{0} ** MAX_CULL_BATCH;
var cull_centers_y: [MAX_CULL_BATCH]f32 = [_]f32{0} ** MAX_CULL_BATCH;
var cull_centers_z: [MAX_CULL_BATCH]f32 = [_]f32{0} ** MAX_CULL_BATCH;
var cull_radii: [MAX_CULL_BATCH]f32 = [_]f32{0} ** MAX_CULL_BATCH;
var cull_visible_indices: [MAX_CULL_BATCH]u32 = [_]u32{0} ** MAX_CULL_BATCH;
var render_prep_include_flags: [MAX_RENDER_PREP_BATCH]u8 = [_]u8{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_bucket_codes: [MAX_RENDER_PREP_BATCH]u8 = [_]u8{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_group_orders: [MAX_RENDER_PREP_BATCH]i32 = [_]i32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_render_orders: [MAX_RENDER_PREP_BATCH]i32 = [_]i32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_material_ids: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_material_variants: [MAX_RENDER_PREP_BATCH]u8 = [_]u8{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_depths: [MAX_RENDER_PREP_BATCH]f32 = [_]f32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_object_ids: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_group_order_keys: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_render_order_keys: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_depth_asc_keys: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_depth_desc_keys: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_sort_scratch: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_opaque_indices: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_transmissive_indices: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_transparent_indices: [MAX_RENDER_PREP_BATCH]u32 = [_]u32{0} ** MAX_RENDER_PREP_BATCH;
var render_prep_counts: [3]u32 = [_]u32{0} ** 3;

pub export fn get_matrix_a_ptr() usize {
	return @intFromPtr( &matrix_a[ 0 ] );
}

pub export fn get_matrix_b_ptr() usize {
	return @intFromPtr( &matrix_b[ 0 ] );
}

pub export fn get_matrix_out_ptr() usize {
	return @intFromPtr( &matrix_out[ 0 ] );
}

pub export fn get_vector_out_ptr() usize {
	return @intFromPtr( &vector_out[ 0 ] );
}

pub export fn get_quaternion_out_ptr() usize {
	return @intFromPtr( &quaternion_out[ 0 ] );
}

pub export fn get_batch_capacity() usize {
	return MAX_BATCH;
}

pub export fn get_batch_positions_ptr() usize {
	return @intFromPtr( &batch_positions[ 0 ] );
}

pub export fn get_batch_quaternions_ptr() usize {
	return @intFromPtr( &batch_quaternions[ 0 ] );
}

pub export fn get_batch_scales_ptr() usize {
	return @intFromPtr( &batch_scales[ 0 ] );
}

pub export fn get_batch_matrices_ptr() usize {
	return @intFromPtr( &batch_matrices[ 0 ] );
}

pub export fn get_batch_parent_indices_ptr() usize {
	return @intFromPtr( &batch_parent_indices[ 0 ] );
}

pub export fn get_batch_local_matrices_ptr() usize {
	return @intFromPtr( &batch_local_matrices[ 0 ] );
}

pub export fn get_batch_world_matrices_ptr() usize {
	return @intFromPtr( &batch_world_matrices[ 0 ] );
}

pub export fn get_cull_capacity() usize {
	return MAX_CULL_BATCH;
}

pub export fn get_cull_planes_ptr() usize {
	return @intFromPtr( &cull_planes[ 0 ] );
}

pub export fn get_cull_centers_x_ptr() usize {
	return @intFromPtr( &cull_centers_x[ 0 ] );
}

pub export fn get_cull_centers_y_ptr() usize {
	return @intFromPtr( &cull_centers_y[ 0 ] );
}

pub export fn get_cull_centers_z_ptr() usize {
	return @intFromPtr( &cull_centers_z[ 0 ] );
}

pub export fn get_cull_radii_ptr() usize {
	return @intFromPtr( &cull_radii[ 0 ] );
}

pub export fn get_cull_visible_indices_ptr() usize {
	return @intFromPtr( &cull_visible_indices[ 0 ] );
}

pub export fn get_render_prep_capacity() usize {
	return MAX_RENDER_PREP_BATCH;
}

pub export fn get_render_prep_include_flags_ptr() usize {
	return @intFromPtr( &render_prep_include_flags[ 0 ] );
}

pub export fn get_render_prep_bucket_codes_ptr() usize {
	return @intFromPtr( &render_prep_bucket_codes[ 0 ] );
}

pub export fn get_render_prep_group_orders_ptr() usize {
	return @intFromPtr( &render_prep_group_orders[ 0 ] );
}

pub export fn get_render_prep_render_orders_ptr() usize {
	return @intFromPtr( &render_prep_render_orders[ 0 ] );
}

pub export fn get_render_prep_material_ids_ptr() usize {
	return @intFromPtr( &render_prep_material_ids[ 0 ] );
}

pub export fn get_render_prep_material_variants_ptr() usize {
	return @intFromPtr( &render_prep_material_variants[ 0 ] );
}

pub export fn get_render_prep_depths_ptr() usize {
	return @intFromPtr( &render_prep_depths[ 0 ] );
}

pub export fn get_render_prep_object_ids_ptr() usize {
	return @intFromPtr( &render_prep_object_ids[ 0 ] );
}

pub export fn get_render_prep_opaque_indices_ptr() usize {
	return @intFromPtr( &render_prep_opaque_indices[ 0 ] );
}

pub export fn get_render_prep_transmissive_indices_ptr() usize {
	return @intFromPtr( &render_prep_transmissive_indices[ 0 ] );
}

pub export fn get_render_prep_transparent_indices_ptr() usize {
	return @intFromPtr( &render_prep_transparent_indices[ 0 ] );
}

pub export fn get_render_prep_counts_ptr() usize {
	return @intFromPtr( &render_prep_counts[ 0 ] );
}

fn copy_matrix( target: []f64, source: []const f64 ) void {
	var i: usize = 0;

	while ( i < 16 ) : ( i += 1 ) {
		target[ i ] = source[ i ];
	}
}

fn multiply_matrix_into( target: []f64, left: []const f64, right: []const f64 ) void {
	const a11 = left[ 0 ];
	const a12 = left[ 4 ];
	const a13 = left[ 8 ];
	const a14 = left[ 12 ];
	const a21 = left[ 1 ];
	const a22 = left[ 5 ];
	const a23 = left[ 9 ];
	const a24 = left[ 13 ];
	const a31 = left[ 2 ];
	const a32 = left[ 6 ];
	const a33 = left[ 10 ];
	const a34 = left[ 14 ];
	const a41 = left[ 3 ];
	const a42 = left[ 7 ];
	const a43 = left[ 11 ];
	const a44 = left[ 15 ];

	const b11 = right[ 0 ];
	const b12 = right[ 4 ];
	const b13 = right[ 8 ];
	const b14 = right[ 12 ];
	const b21 = right[ 1 ];
	const b22 = right[ 5 ];
	const b23 = right[ 9 ];
	const b24 = right[ 13 ];
	const b31 = right[ 2 ];
	const b32 = right[ 6 ];
	const b33 = right[ 10 ];
	const b34 = right[ 14 ];
	const b41 = right[ 3 ];
	const b42 = right[ 7 ];
	const b43 = right[ 11 ];
	const b44 = right[ 15 ];

	target[ 0 ] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
	target[ 4 ] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
	target[ 8 ] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
	target[ 12 ] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;

	target[ 1 ] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
	target[ 5 ] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
	target[ 9 ] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
	target[ 13 ] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;

	target[ 2 ] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
	target[ 6 ] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
	target[ 10 ] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
	target[ 14 ] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;

	target[ 3 ] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
	target[ 7 ] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
	target[ 11 ] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
	target[ 15 ] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
}

fn load_vec4( source: []const f32, start: usize ) @Vector( SIMD_LANES, f32 ) {
	return .{
		source[ start + 0 ],
		source[ start + 1 ],
		source[ start + 2 ],
		source[ start + 3 ],
	};
}

fn sortable_i32(value: i32) u32 {
	const bits: u32 = @bitCast( value );
	return bits ^ 0x80000000;
}

fn sortable_f32_ascending(value: f32) u32 {
	const bits: u32 = @bitCast( value );

	if ( ( bits & 0x80000000 ) != 0 ) {
		return ~bits;
	}

	return bits ^ 0x80000000;
}

fn sortable_f32_descending(value: f32) u32 {
	return ~sortable_f32_ascending( value );
}

fn radix_sort_indices_by_u32(indices: []u32, scratch: []u32, keys: []const u32) void {
	var counts: [256]usize = [_]usize{0} ** 256;
	const shifts = [_]u5{ 0, 8, 16, 24 };

	for ( shifts ) | shift | {
		var count_index: usize = 0;

		while ( count_index < 256 ) : ( count_index += 1 ) {
			counts[ count_index ] = 0;
		}

		for ( indices ) | index_value | {
			const key_index: usize = @intCast( index_value );
			const bucket: usize = @intCast( ( keys[ key_index ] >> shift ) & 0xff );
			counts[ bucket ] += 1;
		}

		var total: usize = 0;

		for ( &counts ) | *bucket_count | {
			const start = total;
			total += bucket_count.*;
			bucket_count.* = start;
		}

		for ( indices ) | index_value | {
			const key_index: usize = @intCast( index_value );
			const bucket: usize = @intCast( ( keys[ key_index ] >> shift ) & 0xff );
			const output_index = counts[ bucket ];
			scratch[ output_index ] = index_value;
			counts[ bucket ] += 1;
		}

		@memcpy( indices, scratch[ 0..indices.len ] );
	}
}

fn radix_sort_indices_by_u8(indices: []u32, scratch: []u32, keys: []const u8) void {
	var counts: [256]usize = [_]usize{0} ** 256;
	var count_index: usize = 0;

	while ( count_index < 256 ) : ( count_index += 1 ) {
		counts[ count_index ] = 0;
	}

	for ( indices ) | index_value | {
		const key_index: usize = @intCast( index_value );
		counts[ keys[ key_index ] ] += 1;
	}

	var total: usize = 0;

	for ( &counts ) | *bucket_count | {
		const start = total;
		total += bucket_count.*;
		bucket_count.* = start;
	}

	for ( indices ) | index_value | {
		const key_index: usize = @intCast( index_value );
		const bucket = keys[ key_index ];
		const output_index = counts[ bucket ];
		scratch[ output_index ] = index_value;
		counts[ bucket ] += 1;
	}

	@memcpy( indices, scratch[ 0..indices.len ] );
}

fn sort_opaque_indices(indices: []u32) void {
	const scratch = render_prep_sort_scratch[ 0..indices.len ];

	radix_sort_indices_by_u32( indices, scratch, render_prep_object_ids[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_depth_asc_keys[ 0.. ] );
	radix_sort_indices_by_u8( indices, scratch, render_prep_material_variants[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_material_ids[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_render_order_keys[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_group_order_keys[ 0.. ] );
}

fn sort_transparent_indices(indices: []u32) void {
	const scratch = render_prep_sort_scratch[ 0..indices.len ];

	radix_sort_indices_by_u32( indices, scratch, render_prep_object_ids[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_depth_desc_keys[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_render_order_keys[ 0.. ] );
	radix_sort_indices_by_u32( indices, scratch, render_prep_group_order_keys[ 0.. ] );
}

fn cull_spheres_frustum_batch_scalar( start_index: usize, count: usize, visible_count: *u32 ) void {
	var i: usize = start_index;

	while ( i < count ) : ( i += 1 ) {
		const x = cull_centers_x[ i ];
		const y = cull_centers_y[ i ];
		const z = cull_centers_z[ i ];
		const radius = cull_radii[ i ];
		const neg_radius = - radius;
		var visible = true;
		var plane_index: usize = 0;

		while ( plane_index < 24 ) : ( plane_index += 4 ) {
			const distance =
				cull_planes[ plane_index + 0 ] * x +
				cull_planes[ plane_index + 1 ] * y +
				cull_planes[ plane_index + 2 ] * z +
				cull_planes[ plane_index + 3 ];

			if ( distance < neg_radius ) {
				visible = false;
				break;
			}
		}

		if ( visible ) {
			const output_index: usize = @intCast( visible_count.* );
			cull_visible_indices[ output_index ] = @intCast( i );
			visible_count.* += 1;
		}
	}
}

fn cull_spheres_frustum_batch_simd( count: usize ) u32 {
	const Vec = @Vector( SIMD_LANES, f32 );
	const BoolVec = @Vector( SIMD_LANES, bool );
	const lanes = SIMD_LANES;
	var visible_count: u32 = 0;
	var i: usize = 0;

	while ( i + lanes <= count ) : ( i += lanes ) {
		const x: Vec = load_vec4( cull_centers_x[ 0.. ], i );
		const y: Vec = load_vec4( cull_centers_y[ 0.. ], i );
		const z: Vec = load_vec4( cull_centers_z[ 0.. ], i );
		const radius: Vec = load_vec4( cull_radii[ 0.. ], i );
		var visible: BoolVec = @splat( true );
		var plane_index: usize = 0;

		while ( plane_index < 24 ) : ( plane_index += 4 ) {
			const nx: Vec = @splat( cull_planes[ plane_index + 0 ] );
			const ny: Vec = @splat( cull_planes[ plane_index + 1 ] );
			const nz: Vec = @splat( cull_planes[ plane_index + 2 ] );
			const constant: Vec = @splat( cull_planes[ plane_index + 3 ] );
			const distance = nx * x + ny * y + nz * z + constant;

			visible = visible & ( distance >= - radius );
		}

		inline for ( 0..lanes ) | lane | {
			if ( visible[ lane ] ) {
				const output_index: usize = @intCast( visible_count );
				cull_visible_indices[ output_index ] = @intCast( i + lane );
				visible_count += 1;
			}
		}
	}

	cull_spheres_frustum_batch_scalar( i, count, &visible_count );

	return visible_count;
}

pub export fn compose_matrix(
	px: f64,
	py: f64,
	pz: f64,
	qx: f64,
	qy: f64,
	qz: f64,
	qw: f64,
	sx: f64,
	sy: f64,
	sz: f64,
) void {
	const x2 = qx + qx;
	const y2 = qy + qy;
	const z2 = qz + qz;
	const xx = qx * x2;
	const xy = qx * y2;
	const xz = qx * z2;
	const yy = qy * y2;
	const yz = qy * z2;
	const zz = qz * z2;
	const wx = qw * x2;
	const wy = qw * y2;
	const wz = qw * z2;

	matrix_out[ 0 ] = ( 1.0 - ( yy + zz ) ) * sx;
	matrix_out[ 1 ] = ( xy + wz ) * sx;
	matrix_out[ 2 ] = ( xz - wy ) * sx;
	matrix_out[ 3 ] = 0.0;

	matrix_out[ 4 ] = ( xy - wz ) * sy;
	matrix_out[ 5 ] = ( 1.0 - ( xx + zz ) ) * sy;
	matrix_out[ 6 ] = ( yz + wx ) * sy;
	matrix_out[ 7 ] = 0.0;

	matrix_out[ 8 ] = ( xz + wy ) * sz;
	matrix_out[ 9 ] = ( yz - wx ) * sz;
	matrix_out[ 10 ] = ( 1.0 - ( xx + yy ) ) * sz;
	matrix_out[ 11 ] = 0.0;

	matrix_out[ 12 ] = px;
	matrix_out[ 13 ] = py;
	matrix_out[ 14 ] = pz;
	matrix_out[ 15 ] = 1.0;
}

pub export fn multiply_matrices() void {
	multiply_matrix_into( matrix_out[ 0..16 ], matrix_a[ 0..16 ], matrix_b[ 0..16 ] );
}

pub export fn apply_matrix4( x: f64, y: f64, z: f64 ) void {
	const e = matrix_a;
	const w = 1.0 / ( e[ 3 ] * x + e[ 7 ] * y + e[ 11 ] * z + e[ 15 ] );

	vector_out[ 0 ] = ( e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ] ) * w;
	vector_out[ 1 ] = ( e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ] ) * w;
	vector_out[ 2 ] = ( e[ 2 ] * x + e[ 6 ] * y + e[ 10 ] * z + e[ 14 ] ) * w;
	vector_out[ 3 ] = w;
}

pub export fn set_quaternion_from_euler( x: f64, y: f64, z: f64, order: u32 ) bool {
	const c1 = @cos( x / 2.0 );
	const c2 = @cos( y / 2.0 );
	const c3 = @cos( z / 2.0 );

	const s1 = @sin( x / 2.0 );
	const s2 = @sin( y / 2.0 );
	const s3 = @sin( z / 2.0 );

	switch ( order ) {
		XYZ => {
			quaternion_out[ 0 ] = s1 * c2 * c3 + c1 * s2 * s3;
			quaternion_out[ 1 ] = c1 * s2 * c3 - s1 * c2 * s3;
			quaternion_out[ 2 ] = c1 * c2 * s3 + s1 * s2 * c3;
			quaternion_out[ 3 ] = c1 * c2 * c3 - s1 * s2 * s3;
		},
		YXZ => {
			quaternion_out[ 0 ] = s1 * c2 * c3 + c1 * s2 * s3;
			quaternion_out[ 1 ] = c1 * s2 * c3 - s1 * c2 * s3;
			quaternion_out[ 2 ] = c1 * c2 * s3 - s1 * s2 * c3;
			quaternion_out[ 3 ] = c1 * c2 * c3 + s1 * s2 * s3;
		},
		ZXY => {
			quaternion_out[ 0 ] = s1 * c2 * c3 - c1 * s2 * s3;
			quaternion_out[ 1 ] = c1 * s2 * c3 + s1 * c2 * s3;
			quaternion_out[ 2 ] = c1 * c2 * s3 + s1 * s2 * c3;
			quaternion_out[ 3 ] = c1 * c2 * c3 - s1 * s2 * s3;
		},
		ZYX => {
			quaternion_out[ 0 ] = s1 * c2 * c3 - c1 * s2 * s3;
			quaternion_out[ 1 ] = c1 * s2 * c3 + s1 * c2 * s3;
			quaternion_out[ 2 ] = c1 * c2 * s3 - s1 * s2 * c3;
			quaternion_out[ 3 ] = c1 * c2 * c3 + s1 * s2 * s3;
		},
		YZX => {
			quaternion_out[ 0 ] = s1 * c2 * c3 + c1 * s2 * s3;
			quaternion_out[ 1 ] = c1 * s2 * c3 + s1 * c2 * s3;
			quaternion_out[ 2 ] = c1 * c2 * s3 - s1 * s2 * c3;
			quaternion_out[ 3 ] = c1 * c2 * c3 - s1 * s2 * s3;
		},
		XZY => {
			quaternion_out[ 0 ] = s1 * c2 * c3 - c1 * s2 * s3;
			quaternion_out[ 1 ] = c1 * s2 * c3 - s1 * c2 * s3;
			quaternion_out[ 2 ] = c1 * c2 * s3 + s1 * s2 * c3;
			quaternion_out[ 3 ] = c1 * c2 * c3 + s1 * s2 * s3;
		},
		else => return false,
	}

	return true;
}

pub export fn compose_matrices_batch( count: usize ) bool {
	if ( count > MAX_BATCH ) return false;

	var i: usize = 0;

	while ( i < count ) : ( i += 1 ) {
		const pi = i * 3;
		const qi = i * 4;
		const mi = i * 16;

		const px = batch_positions[ pi + 0 ];
		const py = batch_positions[ pi + 1 ];
		const pz = batch_positions[ pi + 2 ];

		const qx = batch_quaternions[ qi + 0 ];
		const qy = batch_quaternions[ qi + 1 ];
		const qz = batch_quaternions[ qi + 2 ];
		const qw = batch_quaternions[ qi + 3 ];

		const sx = batch_scales[ pi + 0 ];
		const sy = batch_scales[ pi + 1 ];
		const sz = batch_scales[ pi + 2 ];

		const x2 = qx + qx;
		const y2 = qy + qy;
		const z2 = qz + qz;
		const xx = qx * x2;
		const xy = qx * y2;
		const xz = qx * z2;
		const yy = qy * y2;
		const yz = qy * z2;
		const zz = qz * z2;
		const wx = qw * x2;
		const wy = qw * y2;
		const wz = qw * z2;

		batch_matrices[ mi + 0 ] = ( 1.0 - ( yy + zz ) ) * sx;
		batch_matrices[ mi + 1 ] = ( xy + wz ) * sx;
		batch_matrices[ mi + 2 ] = ( xz - wy ) * sx;
		batch_matrices[ mi + 3 ] = 0.0;

		batch_matrices[ mi + 4 ] = ( xy - wz ) * sy;
		batch_matrices[ mi + 5 ] = ( 1.0 - ( xx + zz ) ) * sy;
		batch_matrices[ mi + 6 ] = ( yz + wx ) * sy;
		batch_matrices[ mi + 7 ] = 0.0;

		batch_matrices[ mi + 8 ] = ( xz + wy ) * sz;
		batch_matrices[ mi + 9 ] = ( yz - wx ) * sz;
		batch_matrices[ mi + 10 ] = ( 1.0 - ( xx + yy ) ) * sz;
		batch_matrices[ mi + 11 ] = 0.0;

		batch_matrices[ mi + 12 ] = px;
		batch_matrices[ mi + 13 ] = py;
		batch_matrices[ mi + 14 ] = pz;
		batch_matrices[ mi + 15 ] = 1.0;
	}

	return true;
}

pub export fn propagate_world_matrices_batch( count: usize ) bool {
	if ( count > MAX_BATCH ) return false;

	var i: usize = 0;

	while ( i < count ) : ( i += 1 ) {
		const matrix_index = i * 16;
		const local_matrix = batch_local_matrices[ matrix_index .. matrix_index + 16 ];
		const world_matrix = batch_world_matrices[ matrix_index .. matrix_index + 16 ];
		const parent_index = batch_parent_indices[ i ];

		if ( parent_index < 0 ) {
			copy_matrix( world_matrix, local_matrix );
			continue;
		}

		const parent_usize: usize = @intCast( parent_index );

		if ( parent_usize >= i ) return false;

		const parent_matrix_index = parent_usize * 16;
		const parent_world_matrix = batch_world_matrices[ parent_matrix_index .. parent_matrix_index + 16 ];

		multiply_matrix_into( world_matrix, parent_world_matrix, local_matrix );
	}

	return true;
}

pub export fn cull_spheres_frustum_batch( count: usize ) u32 {
	if ( count > MAX_CULL_BATCH ) return 0;

	if ( builtin.cpu.has( .wasm, .simd128 ) ) {
		return cull_spheres_frustum_batch_simd( count );
	}

	var visible_count: u32 = 0;
	cull_spheres_frustum_batch_scalar( 0, count, &visible_count );
	return visible_count;
}

pub export fn prepare_render_list_batch( count: usize ) bool {
	if ( count > MAX_RENDER_PREP_BATCH ) return false;

	var opaque_count: usize = 0;
	var transmissive_count: usize = 0;
	var transparent_count: usize = 0;
	var i: usize = 0;

	while ( i < count ) : ( i += 1 ) {
		if ( render_prep_include_flags[ i ] == 0 ) continue;

		render_prep_group_order_keys[ i ] = sortable_i32( render_prep_group_orders[ i ] );
		render_prep_render_order_keys[ i ] = sortable_i32( render_prep_render_orders[ i ] );
		render_prep_depth_asc_keys[ i ] = sortable_f32_ascending( render_prep_depths[ i ] );
		render_prep_depth_desc_keys[ i ] = sortable_f32_descending( render_prep_depths[ i ] );

		switch ( render_prep_bucket_codes[ i ] ) {
			RENDER_PREP_BUCKET_OPAQUE => {
				render_prep_opaque_indices[ opaque_count ] = @intCast( i );
				opaque_count += 1;
			},
			RENDER_PREP_BUCKET_TRANSMISSIVE => {
				render_prep_transmissive_indices[ transmissive_count ] = @intCast( i );
				transmissive_count += 1;
			},
			RENDER_PREP_BUCKET_TRANSPARENT => {
				render_prep_transparent_indices[ transparent_count ] = @intCast( i );
				transparent_count += 1;
			},
			else => return false,
		}
	}

	sort_opaque_indices( render_prep_opaque_indices[ 0..opaque_count ] );
	sort_transparent_indices( render_prep_transmissive_indices[ 0..transmissive_count ] );
	sort_transparent_indices( render_prep_transparent_indices[ 0..transparent_count ] );

	render_prep_counts[ 0 ] = @intCast( opaque_count );
	render_prep_counts[ 1 ] = @intCast( transmissive_count );
	render_prep_counts[ 2 ] = @intCast( transparent_count );

	return true;
}
