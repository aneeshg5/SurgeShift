import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibreMap } from 'maplibre-gl'
import { BusLayer } from './bus-layer.ts'
import { CENTER, centeredMatrix, compile, sunDirection, UNITS_PER_METER } from './gl.ts'
import type { Platform } from './platforms.ts'
import { personMesh, shelterMesh } from './stop-meshes.ts'

/** Below this zoom there is no room for figures, and circles show the crowds instead. */
export const FIGURES_FROM_ZOOM = 15.4

/** A little larger than the buses, or people would be too small to see. */
const LARGER_THAN_BUSES = 1.6
const FLOATS = 8

const VERTEX = `#version 300 es
layout(location=0) in vec3 a_point;
layout(location=1) in vec3 a_normal;
layout(location=2) in float a_material;
layout(location=3) in vec4 a_place;   // x, y, heading, size
layout(location=4) in vec4 a_figure;  // offset along and away from the street, turn, look
uniform mat4 u_matrix;
uniform float u_unit;
uniform float u_scale;
out vec3 v_normal; flat out float v_material; flat out float v_look; out float v_height;
void main() {
  vec3 p = a_point * a_place.w;
  // About a third of people carry no bag.
  if (a_material > 7.5 && fract(a_figure.w * 7.0) < 0.33) p = vec3(0.0, 0.0, 0.5);
  float tc = cos(a_figure.z), ts = sin(a_figure.z);
  p.xy = vec2(tc * p.x - ts * p.y, ts * p.x + tc * p.y) + a_figure.xy;
  float c = cos(a_place.z), s = sin(a_place.z);
  vec2 ground = vec2(c * p.x - s * p.y, -(s * p.x + c * p.y));
  gl_Position = u_matrix * vec4(a_place.xy + ground * u_scale * u_unit, p.z * u_scale * u_unit, 1.0);
  vec3 n = vec3(tc * a_normal.x - ts * a_normal.y, ts * a_normal.x + tc * a_normal.y, a_normal.z);
  v_normal = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
  v_material = a_material; v_look = a_figure.w; v_height = a_point.z;
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 v_normal; flat in float v_material; flat in float v_look; in float v_height;
uniform float u_light;
uniform float u_fade;
uniform vec3 u_sun;
out vec4 color;
vec3 pick(vec3 a, vec3 b, vec3 c, vec3 d, float at) {
  return at < 0.25 ? a : at < 0.5 ? b : at < 0.75 ? c : d;
}
void main() {
  float night = 1.0 - min(u_light, 1.0);
  float alpha = u_fade;
  vec3 c;
  if (v_material < 0.5) c = vec3(0.74, 0.76, 0.77);
  else if (v_material < 1.5) c = vec3(0.20, 0.25, 0.30);
  else if (v_material < 2.5) { c = mix(vec3(0.62, 0.76, 0.84), vec3(1.0, 0.88, 0.62), night); alpha *= 0.42; }
  else if (v_material < 3.5) c = vec3(0.10, 0.32, 0.62);
  else if (v_material < 4.5) c = pick(vec3(0.16, 0.19, 0.25), vec3(0.24, 0.31, 0.43), vec3(0.36, 0.33, 0.30), vec3(0.12, 0.12, 0.14), fract(v_look * 3.0));
  else if (v_material < 5.5) c = pick(vec3(0.93, 0.92, 0.89), vec3(0.36, 0.45, 0.55), vec3(0.72, 0.42, 0.30), vec3(0.45, 0.53, 0.44), fract(v_look * 5.0));
  else if (v_material < 6.5) c = pick(vec3(0.95, 0.80, 0.69), vec3(0.80, 0.60, 0.46), vec3(0.55, 0.38, 0.27), vec3(0.36, 0.24, 0.17), fract(v_look * 11.0));
  else if (v_material < 7.5) c = pick(vec3(0.10, 0.08, 0.07), vec3(0.28, 0.18, 0.11), vec3(0.13, 0.11, 0.11), vec3(0.62, 0.46, 0.26), fract(v_look * 13.0));
  else c = pick(vec3(0.17, 0.20, 0.26), vec3(0.30, 0.22, 0.20), vec3(0.20, 0.30, 0.34), vec3(0.45, 0.44, 0.42), fract(v_look * 17.0));
  c *= 0.68 + 0.36 * max(0.0, dot(normalize(v_normal), u_sun));
  c *= mix(1.0, 0.72, night);
  color = vec4(c * alpha, alpha);
}`

/** Where the nth person stands: a few under the roof, then along the curb to either side. */
export function standingPlace(n: number): [along: number, away: number] {
  const nudge = (salt: number) => ((Math.sin(n * 12.9898 + salt) * 43758.5453) % 1) * 0.16
  if (n < 5) return [(n - 2) * 0.78 + nudge(1), 1.25 + (n % 2) * 0.35 + nudge(2)]
  const rest = n - 5
  const side = rest % 2 ? -1 : 1
  const beside = Math.floor(rest / 2)
  const row = beside % 4
  const start = side > 0 ? 3.1 : 3.9
  return [side * (start + Math.floor(beside / 4) * 0.8 + nudge(3)), 0.7 + row * 0.72 + nudge(4)]
}

interface Batch {
  vertexArray: WebGLVertexArrayObject
  vertices: number
}

/** Draws a shelter at every stop and one figure for every person waiting there. */
export class StopLayer implements CustomLayerInterface {
  readonly id = 'shelters'
  readonly type = 'custom'
  readonly renderingMode = '3d'
  light = 2
  sunAzimuth = 180
  private map: MapLibreMap | undefined
  private program: WebGLProgram | undefined
  private solid: Batch | undefined
  private glass: Batch | undefined
  private person: Batch | undefined
  private shelterBuffer: WebGLBuffer | undefined
  private peopleBuffer: WebGLBuffer | undefined
  private shelters = new Float32Array(0)
  private people = new Float32Array(0)
  private peopleCount = 0

  /** `crowds` gives people per platform. Fractions are people part way through appearing. */
  setStops(platforms: Platform[], crowds: number[]): void {
    const most = crowds.reduce((sum, n) => sum + Math.ceil(n), 0)
    this.shelters = new Float32Array(platforms.length * FLOATS)
    if (this.people.length < most * FLOATS) this.people = new Float32Array(most * FLOATS * 2)
    this.peopleCount = 0
    platforms.forEach((platform, i) => {
      const at = MercatorCoordinate.fromLngLat(platform.position)
      const x = at.x - CENTER.x
      const y = at.y - CENTER.y
      this.shelters.set([x, y, platform.heading, 1, 0, 0, 0, 0], i * FLOATS)
      for (let n = 0; n < crowds[i]!; n++) {
        const look = Math.abs((Math.sin(platform.stop * 78.233 + n * 37.719) * 43758.5453) % 1)
        const size = Math.min(1, crowds[i]! - n) * (0.92 + 0.14 * look)
        const turn = (look - 0.5) * 1.6
        const figure = [x, y, platform.heading, size, ...standingPlace(n), turn, look]
        this.people.set(figure, this.peopleCount++ * FLOATS)
      }
    })
  }

  static scaleAt(zoom: number): number {
    return BusLayer.scaleAt(zoom) * LARGER_THAN_BUSES
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map
    this.program = compile(gl, VERTEX, FRAGMENT)
    this.shelterBuffer = gl.createBuffer()
    this.peopleBuffer = gl.createBuffer()
    const shelter = shelterMesh()
    this.solid = this.batch(gl, shelter.solid, this.shelterBuffer)
    this.glass = this.batch(gl, shelter.glass, this.shelterBuffer)
    this.person = this.batch(gl, personMesh(), this.peopleBuffer)
  }

  private batch(gl: WebGL2RenderingContext, mesh: Float32Array, instances: WebGLBuffer): Batch {
    const vertexArray = gl.createVertexArray()
    gl.bindVertexArray(vertexArray)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW)
    for (const [i, size, offset] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 1, 24],
    ] as const) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, offset)
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instances)
    for (const [i, offset] of [
      [3, 0],
      [4, 16],
    ] as const) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, offset)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.bindVertexArray(null)
    return { vertexArray, vertices: mesh.length / 7 }
  }

  render(
    gl: WebGL2RenderingContext,
    args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } },
  ): void {
    const { map, program } = this
    const shelters = this.shelters.length / FLOATS
    if (!map || !program || shelters === 0 || map.getZoom() < FIGURES_FROM_ZOOM) return
    const uniform = (name: string) => gl.getUniformLocation(program, name)
    const zoom = map.getZoom()
    gl.useProgram(program)
    gl.uniformMatrix4fv(
      uniform('u_matrix'),
      false,
      centeredMatrix(args.defaultProjectionData.mainMatrix),
    )
    gl.uniform1f(uniform('u_unit'), UNITS_PER_METER)
    gl.uniform1f(uniform('u_scale'), StopLayer.scaleAt(zoom))
    gl.uniform1f(uniform('u_light'), this.light)
    gl.uniform1f(uniform('u_fade'), Math.min(1, (zoom - FIGURES_FROM_ZOOM) / 0.4))
    gl.uniform3f(uniform('u_sun'), ...sunDirection(this.sunAzimuth))
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.STENCIL_TEST)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shelterBuffer!)
    gl.bufferData(gl.ARRAY_BUFFER, this.shelters, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.peopleBuffer!)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.people.subarray(0, this.peopleCount * FLOATS),
      gl.DYNAMIC_DRAW,
    )
    const draw = ({ vertexArray, vertices }: Batch, count: number) => {
      gl.bindVertexArray(vertexArray)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, count)
    }
    draw(this.solid!, shelters)
    if (this.peopleCount > 0) draw(this.person!, this.peopleCount)
    gl.depthMask(false)
    draw(this.glass!, shelters)
    gl.depthMask(true)
    gl.bindVertexArray(null)
  }
}
