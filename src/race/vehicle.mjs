// Distances are in the source artwork's pixels, time is in seconds.
export const stepSeconds = 1 / 60;
const gravity = 1050;
export function createVehicle(body, wheel, ground, startX, tuning = {}) {
  const {stiffness = 75, damping = 11, droop = 22, driveFactor = 1, brakeFactor = 1} = tuning;
  const sag = gravity / (2 * stiffness);
  const offsets = [body.rearAxle, body.frontAxle].map(([x,y]) => [x-body.pivot[0], y-body.pivot[1]]);
  const [rear, front] = offsets;
  const inertia = ((front[0] - rear[0]) / 2) ** 2;
  const state = {
    x: startX, y: ground(startX) - wheel.outerRadius - rear[1],
    angle: 0, rotation: 0, speed: 0, wheels: [],
  };
  let verticalSpeed = 0;
  let angularSpeed = 0;

  function contacts() {
    const cos = Math.cos(state.angle), sin = Math.sin(state.angle);
    return offsets.map(([dx,dy]) => {
      const arm = dx*cos - dy*sin;
      const x = state.x + arm;
      const nominalY = state.y + dx*sin + dy*cos;
      const floor = ground(x) - wheel.outerRadius;
      const compression = nominalY + droop - floor;
      return { x, y: Math.min(nominalY + droop, floor), grounded: compression >= 0, arm, compression };
    });
  }
  state.wheels = contacts();

  function step(gas, brake, upgradedEngine = false) {
    let support = 0, torque = 0, slopeForce = 0;
    for (const contact of state.wheels) {
      if (!contact.grounded) continue;
      const slope = (ground(contact.x + 1) - ground(contact.x - 1)) / 2;
      const closingSpeed = verticalSpeed + angularSpeed * contact.arm - state.speed * slope;
      const force = Math.max(0, stiffness * (contact.compression - droop + sag) + damping * closingSpeed);
      support += force;
      torque -= force * contact.arm;
      slopeForce += force * slope;
    }
    const traction = Math.min(1, support / gravity);
    const acceleration = upgradedEngine ? 970 : 740;
    const drive = brake ? -1150 * brakeFactor : gas ? acceleration * driveFactor : -155;
    state.speed = Math.max(0, Math.min(upgradedEngine ? 1050 : 920, state.speed + (drive * traction + slopeForce) * stepSeconds));
    verticalSpeed += (gravity - support) * stepSeconds;
    angularSpeed += torque / inertia * stepSeconds;
    state.x += state.speed * stepSeconds;
    state.y += verticalSpeed * stepSeconds;
    state.angle += angularSpeed * stepSeconds;
    state.rotation += state.speed * stepSeconds / wheel.outerRadius;
    state.wheels = contacts();
  }
  return { state, step };
}
