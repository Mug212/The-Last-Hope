import RAPIER from '@dimforge/rapier3d-compat';
import { tuning } from '../config/tuning';
import { DEG, set, type V3 } from './math';

let ready: Promise<void> | null = null;
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

const PLAYER = 0x0001, STATIC = 0x0002, PROP = 0x0004;
const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;

/** Capsule movement and loose props. Bullets and sight use the BVH instead. */
export class Physics {
  readonly world: RAPIER.World;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private kcc: RAPIER.KinematicCharacterController;
  private height = tuning.body.stand;
  private moved = { x: 0, y: 0, z: 0 };
  private next = { x: 0, y: 1, z: 0 };
  private loose: RAPIER.RigidBody[] = [];
  /** Something was added or removed since the last full step. */
  private changed = true;
  grounded = false;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1, 0));
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.halfHeight(this.height), tuning.body.radius).setCollisionGroups(groups(PLAYER, STATIC | PROP)), this.body,
    );
    this.kcc = this.world.createCharacterController(0.02);
    this.kcc.enableSnapToGround(0.3);
    this.kcc.setMaxSlopeClimbAngle(tuning.body.slopeDeg * DEG);
    this.kcc.setMinSlopeSlideAngle((tuning.body.slopeDeg + 4) * DEG);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
  }

  private halfHeight(h: number): number { return Math.max(0.005, h / 2 - tuning.body.radius); }

  addBox(c: V3, half: V3, q: { x: number; y: number; z: number; w: number }): RAPIER.Collider {
    this.changed = true;
    return this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(c.x, c.y, c.z).setRotation(q).setCollisionGroups(groups(STATIC, 0xffff)),
    );
  }

  /**
   * Any size of box. Capsule contacts lose precision against big cuboids: at 350 m half-width a standing
   * player sinks 0.7 m, at 800 m he falls through. Large boxes become one mesh of small triangles instead.
   */
  addLargeBox(c: V3, half: V3, q: { x: number; y: number; z: number; w: number }, cell = 8): RAPIER.Collider {
    if (Math.max(half.x, half.y, half.z) <= cell) return this.addBox(c, half, q);
    const verts: number[] = [], idx: number[] = [];
    const h = [half.x, half.y, half.z];
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3, w = (axis + 2) % 3;
      const nu = Math.ceil((h[u]! * 2) / cell), nw = Math.ceil((h[w]! * 2) / cell);
      for (const side of [-1, 1]) {
        const base = verts.length / 3;
        for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) {
          const p = [0, 0, 0];
          p[axis] = side * h[axis]!; p[u] = -h[u]! + (2 * h[u]! * i) / nu; p[w] = -h[w]! + (2 * h[w]! * j) / nw;
          verts.push(p[0]!, p[1]!, p[2]!);
        }
        for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) {
          const k = base + i * (nw + 1) + j, r = k + nw + 1;
          if (side > 0) idx.push(k, r, r + 1, k, r + 1, k + 1); else idx.push(k, r + 1, r, k, k + 1, r + 1);
        }
      }
    }
    return this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(idx), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)
        .setTranslation(c.x, c.y, c.z).setRotation(q).setCollisionGroups(groups(STATIC, 0xffff)),
    );
  }

  /** Ground or any other fixed surface. */
  addMesh(position: Float32Array, index: Uint32Array): void {
    this.changed = true;
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(position, index, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(groups(STATIC, 0xffff)));
  }

  addCylinder(c: V3, radius: number, halfHeight: number): RAPIER.Collider {
    this.changed = true;
    return this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(c.x, c.y, c.z).setCollisionGroups(groups(STATIC, 0xffff)),
    );
  }

  addProp(c: V3, radius: number, halfHeight: number, mass: number): RAPIER.RigidBody {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y, c.z).setLinearDamping(0.15).setAngularDamping(0.4).setCcdEnabled(true),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(halfHeight, radius).setMass(mass).setFriction(0.7).setRestitution(0.25).setCollisionGroups(groups(PROP, 0xffff)), body,
    );
    this.loose.push(body); this.changed = true;
    return body;
  }

  /** Fixed boxes by their number in the level file. */
  readonly numbered = new Map<number, RAPIER.Collider>();
  solid(i: number, on: boolean): void { const c = this.numbered.get(i); if (c) this.enable(c, on); }
  /** A door swings out of the way, or a truck's box appears. */
  enable(c: RAPIER.Collider, on: boolean): void { if (c.isEnabled() === on) return; c.setEnabled(on); this.changed = true; }
  /** A box that is moved by hand and that nobody can push. */
  addMover(half: V3): RAPIER.Collider {
    this.changed = true; const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setCollisionGroups(groups(STATIC, 0xffff)), body);
  }
  moveMover(c: RAPIER.Collider, at: V3, yaw: number): void { const b = c.parent()!; b.setTranslation(at, true); b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); this.changed = true; }
  remove(c: RAPIER.Collider): void { this.world.removeCollider(c, true); this.changed = true; }

  place(feet: V3): void {
    const p = this.next; p.x = feet.x; p.y = feet.y + this.height / 2; p.z = feet.z;
    this.body.setTranslation(p, true);
    this.body.setNextKinematicTranslation(p);
    this.world.propagateModifiedBodyPositionsToColliders(); // or the next move starts from the old place
  }

  /** True when a body of this height fits with its feet here. */
  fits(feet: V3, height: number): boolean {
    const shape = new RAPIER.Capsule(this.halfHeight(height) - 0.01, tuning.body.radius - 0.03);
    return this.world.intersectionWithShape(
      { x: feet.x, y: feet.y + height / 2 + 0.03, z: feet.z }, { x: 0, y: 0, z: 0, w: 1 }, shape,
      undefined, groups(PLAYER, STATIC), this.collider,
    ) === null;
  }

  setHeight(feet: V3, height: number): void {
    if (height === this.height) return;
    this.height = height;
    this.collider.setShape(new RAPIER.Capsule(this.halfHeight(height), tuning.body.radius));
    this.place(feet);
  }

  /** Slide the capsule, write the new feet position, and return the vertical distance actually moved. */
  move(feet: V3, dx: number, dy: number, dz: number, snap: boolean): number {
    if (snap) this.kcc.enableSnapToGround(0.3); else this.kcc.disableSnapToGround();
    this.moved.x = dx; this.moved.y = dy; this.moved.z = dz;
    this.kcc.computeColliderMovement(this.collider, this.moved, undefined, groups(PLAYER, STATIC | PROP));
    const m = this.kcc.computedMovement();
    this.grounded = this.kcc.computedGrounded();
    const want = Math.hypot(dx, dz);
    const from = feet.y;
    if (snap && want > 1e-4 && (m.x * dx + m.z * dz) / want < want * 0.6 && this.stepUp(feet, dx, dz, want)) this.grounded = true;
    else set(feet, feet.x + m.x, feet.y + m.y, feet.z + m.z);
    const p = this.next; p.x = feet.x; p.y = feet.y + this.height / 2; p.z = feet.z; this.body.setNextKinematicTranslation(p);
    return feet.y - from;
  }

  private cast(x: number, y: number, z: number, vx: number, vy: number, vz: number, shape: RAPIER.Capsule): number {
    const hit = this.world.castShape(
      { x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, { x: vx, y: vy, z: vz }, shape, 0, 1, false, undefined, groups(PLAYER, STATIC), this.collider,
    );
    return hit ? Math.max(0, hit.time_of_impact - 0.02 / Math.hypot(vx, vy, vz)) : 1;
  }

  /**
   * Up, forward, down. Rapier's own autostep misses normal stairs at walking speed, and its
   * controller sometimes loses a whole tick at a mesh seam. This handles both.
   */
  private stepUp(feet: V3, dx: number, dz: number, want: number): boolean {
    const max = tuning.body.autostep, r = tuning.body.radius, shape = new RAPIER.Capsule(this.halfHeight(this.height), r - 0.01);
    const ux = dx / want, uz = dz / want, ahead = r + 0.06;
    // There must be a real, flat-enough step just ahead, not a slope or a wall.
    const ray = new RAPIER.Ray({ x: feet.x + ux * ahead, y: feet.y + max + 0.02, z: feet.z + uz * ahead }, { x: 0, y: -1, z: 0 });
    const floor = this.world.castRayAndGetNormal(ray, max + 0.1, false, undefined, groups(PLAYER, STATIC), this.collider);
    if (!floor || floor.normal.y < 0.7) return false;
    const c = feet.y + this.height / 2;
    const up = max * this.cast(feet.x, c, feet.z, 0, max, 0, shape);
    if (up < 0.01) return false;
    const go = this.cast(feet.x, c + up, feet.z, dx, 0, dz, shape);
    if (go < 0.3) return false;
    const x = feet.x + dx * go, z = feet.z + dz * go;
    const down = (up + 0.02) * this.cast(x, c + up, z, 0, -(up + 0.02), 0, shape);
    set(feet, x, feet.y + up - down, z);
    return true;
  }

  /** A full step costs over a millisecond in a forest, so it only runs while something loose is moving. */
  step(): void {
    let still = !this.changed; for (let i = 0; still && i < this.loose.length; i++) still = this.loose[i]!.isSleeping();
    if (still) { this.body.setTranslation(this.next, false); this.world.propagateModifiedBodyPositionsToColliders(); return; }
    this.changed = false; this.world.step();
  }
  dispose(): void { this.world.free(); }
}
