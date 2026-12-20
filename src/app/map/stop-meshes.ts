/**
 * The shelter and the person, built in meters. X runs along the street and Y away from it, with the
 * curb at zero. Each vertex is position, normal and material.
 */
export const MATERIAL = {
  concrete: 0,
  frame: 1,
  glass: 2,
  sign: 3,
  trousers: 4,
  top: 5,
  skin: 6,
  hair: 7,
  bag: 8,
} as const

type Point = [number, number, number]

class Mesh {
  readonly vertices: number[] = []

  private face(corners: Point[], material: number): void {
    const [a, b, c] = corners as [Point, Point, Point]
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...n) || 1
    for (let i = 2; i < corners.length; i++) {
      for (const corner of [corners[0]!, corners[i - 1]!, corners[i]!]) {
        this.vertices.push(...corner, ...n.map((x) => x / length), material)
      }
    }
  }

  box([x0, y0, z0]: Point, [x1, y1, z1]: Point, material: number): this {
    this.face(
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      material,
    )
    this.face(
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
      material,
    )
    this.face(
      [
        [x0, y1, z0],
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
      ],
      material,
    )
    this.face(
      [
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z1],
      ],
      material,
    )
    this.face(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      material,
    )
    return this
  }

  /** A round shape given by its radius at each height, squashed by `depth` front to back. */
  turned(
    [x, y]: [number, number],
    rings: [z: number, radius: number][],
    depth: number,
    material: number,
  ): this {
    const SIDES = 8
    const at = ([z, radius]: [number, number], side: number): Point => {
      const angle = (side / SIDES) * 2 * Math.PI
      return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius * depth, z]
    }
    for (let r = 1; r < rings.length; r++) {
      for (let s = 0; s < SIDES; s++) {
        const [low, high] = [rings[r - 1]!, rings[r]!]
        this.face([at(low, s), at(low, s + 1), at(high, s + 1), at(high, s)], material)
      }
    }
    this.face(
      Array.from({ length: SIDES }, (_, s) => at(rings.at(-1)!, s)),
      material,
    )
    return this
  }
}

/** Glass comes last so that it blends over everything else. */
export function shelterMesh(): { solid: Float32Array; glass: Float32Array } {
  const { concrete, frame, glass, sign } = MATERIAL
  const solid = new Mesh().box([-2.5, 0.9, 0], [2.5, 2.9, 0.12], concrete)
  for (const x of [-2.1, 2.02]) {
    for (const y of [1.2, 2.62]) solid.box([x, y, 0.12], [x + 0.08, y + 0.08, 2.4], frame)
  }
  solid
    .box([-2.4, 0.95, 2.4], [2.4, 2.85, 2.56], frame)
    .box([-1.4, 2.15, 0.5], [1.4, 2.5, 0.58], frame)
    .box([-1.3, 2.28, 0.12], [-1.2, 2.38, 0.5], frame)
    .box([1.2, 2.28, 0.12], [1.3, 2.38, 0.5], frame)
    .box([-3.2, 0.45, 0], [-3.12, 0.53, 2.9], frame)
    .box([-3.46, 0.46, 2.3], [-2.86, 0.52, 3], sign)
  const panes = new Mesh()
    .box([-2.02, 2.64, 0.3], [2.02, 2.68, 2.3], glass)
    .box([-2.08, 1.3, 0.3], [-2.04, 2.6, 2.3], glass)
    .box([2.04, 1.3, 0.3], [2.08, 2.6, 2.3], glass)
  return { solid: new Float32Array(solid.vertices), glass: new Float32Array(panes.vertices) }
}

export function personMesh(): Float32Array {
  const { trousers, top, skin, hair, bag } = MATERIAL
  const mesh = new Mesh()
  for (const x of [-0.1, 0.1]) {
    mesh.turned(
      [x, 0],
      [
        [0, 0.07],
        [0.45, 0.075],
        [0.88, 0.1],
      ],
      1,
      trousers,
    )
  }
  for (const x of [-0.27, 0.27]) {
    mesh.turned(
      [x, 0],
      [
        [0.78, 0.045],
        [1.1, 0.055],
        [1.4, 0.065],
      ],
      1,
      top,
    )
  }
  mesh
    .turned(
      [0, 0],
      [
        [0.82, 0.18],
        [1.05, 0.19],
        [1.35, 0.24],
        [1.46, 0.17],
        [1.5, 0.07],
      ],
      0.62,
      top,
    )
    .turned(
      [0, 0],
      [
        [1.47, 0.06],
        [1.53, 0.08],
        [1.6, 0.115],
        [1.68, 0.12],
        [1.72, 0.11],
      ],
      1,
      skin,
    )
    .turned(
      [0, 0.02],
      [
        [1.66, 0.128],
        [1.74, 0.125],
        [1.79, 0.08],
        [1.81, 0.03],
      ],
      1,
      hair,
    )
    .box([-0.16, 0.13, 0.98], [0.16, 0.3, 1.4], bag)
  return new Float32Array(mesh.vertices)
}
