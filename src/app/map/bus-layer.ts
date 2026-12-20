import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibreMap } from 'maplibre-gl'
import type { LngLat } from '../../core/geo.ts'
import type { Route } from '../../core/network.ts'
import { CENTER, centeredMatrix, compile, sunDirection, UNITS_PER_METER } from './gl.ts'
import { drawLabelAtlas } from './label-atlas.ts'

export interface DrawnBus {
  position: LngLat
  heading: number
  length: number
  /** 0 to 1. */
  load: number
  color: [number, number, number]
  route: number
  /** How far to raise the label, in label heights. */
  lift: number
  extra: boolean
  faded: boolean
}

const FLOATS = 12

/** Buses are never shorter than this many pixels, from afar and from close by. */
const SMALLEST_FAR = 26
const SMALLEST_NEAR = 46

/** Six faces of a box from -1 to 1 across, 0 to 1 high, each vertex with its normal. */
function boxVertices(): Float32Array {
  const faces: [normal: number[], corners: number[][]][] = [
    [
      [0, 0, 1],
      [
        [-1, -1, 1],
        [1, -1, 1],
        [1, 1, 1],
        [-1, 1, 1],
      ],
    ],
    [
      [1, 0, 0],
      [
        [1, -1, 0],
        [1, 1, 0],
        [1, 1, 1],
        [1, -1, 1],
      ],
    ],
    [
      [-1, 0, 0],
      [
        [-1, 1, 0],
        [-1, -1, 0],
        [-1, -1, 1],
        [-1, 1, 1],
      ],
    ],
    [
      [0, 1, 0],
      [
        [1, 1, 0],
        [-1, 1, 0],
        [-1, 1, 1],
        [1, 1, 1],
      ],
    ],
    [
      [0, -1, 0],
      [
        [-1, -1, 0],
        [1, -1, 0],
        [1, -1, 1],
        [-1, -1, 1],
      ],
    ],
  ]
  const out: number[] = []
  for (const [normal, corners] of faces) {
    for (const i of [0, 1, 2, 0, 2, 3]) out.push(...corners[i]!, ...normal)
  }
  return new Float32Array(out)
}

const VERTEX = `#version 300 es
layout(location=0) in vec3 a_corner;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec4 a_place;   // x, y, heading, length
layout(location=3) in vec4 a_color;   // rgb, load
layout(location=4) in vec3 a_flags;   // extra, faded, route
uniform mat4 u_matrix;
uniform float u_unit;
uniform float u_scale;
uniform float u_pass;
out vec3 v_corner; out vec3 v_normal; out vec4 v_color; out vec2 v_flags; out float v_half;
void main() {
  float grow = u_pass > 0.5 ? (a_flags.x > 0.5 ? 1.9 : 0.5) : 0.0;
  vec3 size = vec3(a_place.w * 0.5 + grow, 1.5 + grow, u_pass > 0.5 ? 0.1 : 3.1) * u_scale;
  vec3 p = a_corner * size;
  float c = cos(a_place.z), s = sin(a_place.z);
  // Mercator y runs south, so the rotation is mirrored.
  vec2 ground = vec2(c * p.x - s * p.y, -(s * p.x + c * p.y));
  gl_Position = u_matrix * vec4(a_place.xy + ground * u_unit, p.z * u_unit, 1.0);
  v_corner = a_corner;
  v_normal = vec3(c * a_normal.x - s * a_normal.y, s * a_normal.x + c * a_normal.y, a_normal.z);
  v_color = a_color; v_flags = a_flags.xy; v_half = a_place.w * 0.5;
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 v_corner; in vec3 v_normal; in vec4 v_color; in vec2 v_flags; in float v_half;
uniform float u_pass;
uniform float u_light;
uniform vec3 u_sun;
out vec4 color;
void main() {
  float alpha = v_flags.y > 0.5 ? 0.22 : 1.0;
  if (u_pass > 0.5) {
    vec4 ring = v_flags.x > 0.5 ? vec4(1.0, 1.0, 1.0, 0.95) : vec4(0.03, 0.06, 0.1, 0.38);
    color = vec4(ring.rgb * ring.a, ring.a) * alpha;
    return;
  }
  vec3 body = v_color.rgb;
  vec3 pale = mix(body, vec3(1.0), 0.78);
  vec3 c;
  if (v_normal.z > 0.5) {
    // The roof fills from the back as people board.
    float along = (v_corner.x + 1.0) * 0.5;
    c = along <= v_color.a ? body : pale;
    float edge = max(abs(v_corner.x) * v_half - v_half + 0.35, (abs(v_corner.y) - 1.0) * 1.5 + 0.35);
    if (edge > 0.0) c = body;
  } else {
    bool window = v_corner.z > 0.45 && v_corner.z < 0.82;
    bool front = v_corner.x > 0.99;
    c = window ? mix(vec3(0.10, 0.14, 0.19), vec3(1.0, 0.86, 0.55), 1.0 - min(u_light, 1.0)) : body;
    if (front && v_corner.z < 0.3 && abs(v_corner.y) > 0.55) c = vec3(1.0, 0.97, 0.85);
    c *= 0.72 + 0.28 * max(0.0, dot(normalize(v_normal), u_sun));
  }
  c *= mix(0.82, 1.0, min(u_light, 1.0));
  color = vec4(c * alpha, alpha);
}`

/** Route numbers float above the buses at a fixed size, with a bar for how full each one is. */
const LABEL_VERTEX = `#version 300 es
layout(location=0) in vec3 a_corner;
layout(location=2) in vec4 a_place;
layout(location=3) in vec4 a_color;
layout(location=4) in vec4 a_flags;   // extra, faded, route, lift
uniform mat4 u_matrix;
uniform float u_height;
uniform vec2 u_viewport;
uniform vec2 u_size;
out vec2 v_at; out float v_load; out vec3 v_flags;
void main() {
  vec4 anchor = u_matrix * vec4(a_place.xy, u_height, 1.0);
  vec2 pixels = vec2(a_corner.x * 0.5, a_corner.y * 0.5 + 0.8 + a_flags.w) * u_size;
  anchor.xy += pixels / u_viewport * 2.0 * anchor.w;
  gl_Position = anchor;
  v_at = a_corner.xy * 0.5 + 0.5; v_load = a_color.a; v_flags = a_flags.xyz;
}`

const LABEL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_at; in float v_load; in vec3 v_flags;
uniform sampler2D u_atlas;
uniform float u_rows;
uniform vec2 u_size;
out vec4 color;
void main() {
  if (v_flags.y > 0.5) discard;
  vec2 p = v_at * u_size;
  float edge = min(min(p.x, p.y), min(u_size.x - p.x, u_size.y - p.y));
  float border = v_flags.x > 0.5 ? 0.11 : 0.06;
  vec3 c = texture(u_atlas, vec2(v_at.x, (v_flags.z + 1.0 - v_at.y) / u_rows)).rgb;
  if (v_at.y < 0.27) {
    float at = (v_at.x - 0.08) / 0.84;
    vec3 fill = v_load > 0.95 ? vec3(0.87, 0.16, 0.10) : vec3(0.95, 0.55, 0.14);
    c = at < v_load ? fill : vec3(0.80, 0.83, 0.86);
  }
  if (edge < border * u_size.y) c = v_flags.x > 0.5 ? vec3(0.10, 0.45, 0.95) : vec3(1.0);
  color = vec4(c, 1.0);
}`

/** Draws every bus as a small 3D vehicle in one call. */
export class BusLayer implements CustomLayerInterface {
  readonly id = 'buses'
  readonly type = 'custom'
  readonly renderingMode = '3d'
  light = 2
  sunAzimuth = 180
  private map: MapLibreMap | undefined
  private program: WebGLProgram | undefined
  private labels: WebGLProgram | undefined
  private atlas: WebGLTexture | undefined
  private readonly routes: Route[]
  private vertexArray: WebGLVertexArrayObject | undefined
  private instances: WebGLBuffer | undefined
  private data = new Float32Array(0)
  private count = 0

  constructor(routes: Route[]) {
    this.routes = routes
  }

  setBuses(buses: DrawnBus[]): void {
    if (this.data.length < buses.length * FLOATS)
      this.data = new Float32Array(buses.length * FLOATS * 2)
    buses.forEach((bus, i) => {
      const at = MercatorCoordinate.fromLngLat(bus.position)
      this.data.set(
        [
          at.x - CENTER.x,
          at.y - CENTER.y,
          bus.heading,
          bus.length,
          ...bus.color,
          bus.load,
          bus.extra ? 1 : 0,
          bus.faded ? 1 : 0,
          bus.route,
          bus.lift,
        ],
        i * FLOATS,
      )
    })
    this.count = buses.length
    this.map?.triggerRepaint()
  }

  /** How much larger than life buses are drawn at this zoom. */
  static scaleAt(zoom: number): number {
    const metersPerPixel = (78271.517 * Math.cos((40.11 * Math.PI) / 180)) / 2 ** zoom
    const near = Math.min(1, Math.max(0, (zoom - 14.6) / 2))
    const smallest = SMALLEST_FAR + (SMALLEST_NEAR - SMALLEST_FAR) * near
    return Math.max(1.15, (smallest * metersPerPixel) / 12)
  }

  /** Width and height of a route label in pixels. */
  static labelSize(zoom: number): [number, number] {
    const size = Math.min(1, Math.max(0, (zoom - 12) / 2.5))
    return [20 + 6 * size, 15 + 4.5 * size]
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map
    this.program = compile(gl, VERTEX, FRAGMENT)
    this.labels = compile(gl, LABEL_VERTEX, LABEL_FRAGMENT)
    this.atlas = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.atlas)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawLabelAtlas(this.routes))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    this.vertexArray = gl.createVertexArray()
    this.instances = gl.createBuffer()
    gl.bindVertexArray(this.vertexArray)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, boxVertices(), gl.STATIC_DRAW)
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances)
    for (const [i, size, offset] of [
      [2, 4, 0],
      [3, 4, 16],
      [4, 4, 32],
    ] as const) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, offset)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.bindVertexArray(null)
  }

  render(
    gl: WebGL2RenderingContext,
    args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } },
  ): void {
    const { map, program } = this
    if (!map || !program || this.count === 0) return
    const uniform = (name: string) => gl.getUniformLocation(program, name)
    gl.useProgram(program)
    gl.bindVertexArray(this.vertexArray!)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances!)
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * FLOATS), gl.DYNAMIC_DRAW)
    const matrix = centeredMatrix(args.defaultProjectionData.mainMatrix)
    gl.uniformMatrix4fv(uniform('u_matrix'), false, matrix)
    gl.uniform1f(uniform('u_unit'), UNITS_PER_METER)
    gl.uniform1f(uniform('u_scale'), BusLayer.scaleAt(map.getZoom()))
    gl.uniform1f(uniform('u_light'), this.light)
    gl.uniform3f(uniform('u_sun'), ...sunDirection(this.sunAzimuth))
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.STENCIL_TEST)
    gl.disable(gl.DEPTH_TEST)
    gl.uniform1f(uniform('u_pass'), 1)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.depthFunc(gl.LEQUAL)
    gl.uniform1f(uniform('u_pass'), 0)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, this.count)
    this.drawLabels(gl, matrix, map.getZoom())
    gl.bindVertexArray(null)
  }

  private drawLabels(gl: WebGL2RenderingContext, matrix: Float32Array, zoom: number): void {
    if (zoom < 11.5) return
    const [width, height] = BusLayer.labelSize(zoom)
    const program = this.labels!
    const uniform = (name: string) => gl.getUniformLocation(program, name)
    const ratio = devicePixelRatio
    gl.useProgram(program)
    gl.disable(gl.DEPTH_TEST)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.atlas!)
    gl.uniform1i(uniform('u_atlas'), 0)
    gl.uniform1f(uniform('u_rows'), this.routes.length)
    gl.uniformMatrix4fv(uniform('u_matrix'), false, matrix)
    gl.uniform1f(uniform('u_height'), 3.2 * BusLayer.scaleAt(zoom) * UNITS_PER_METER)
    gl.uniform2f(uniform('u_viewport'), gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.uniform2f(uniform('u_size'), width * ratio, height * ratio)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count)
  }
}
