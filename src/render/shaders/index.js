// Tập hợp export của thư mục shader để renderer và các tác vụ sau (T06, T08, T10) dùng chung.

export {
  PALETTE,
  createLanternUniforms,
  bindSharedUniforms,
  computeFlicker,
  applyFlameColor,
} from './lantern-uniforms.js';

export { createToonLanternMaterial } from './toon-lantern-material.js';

export {
  createOutlineMaterial,
  buildSmoothNormalGeometry,
  attachOutline,
} from './outline-material.js';

export {
  createLanternFlameMaterial,
  createLanternHaloMaterial,
  createAttackArcMaterial,
  createThrustLanceMaterial,
  createFinisherScorchMaterial,
  createAfterimageMaterial,
  createBurstRingMaterial,
  createContactShadowMaterial,
} from './lantern-fx-materials.js';

export {
  createSelfLitMaterial,
  createBossShieldMaterial,
  createBossDrainMaterial,
  createBossWindupDiscMaterial,
  createDangerTelegraphMaterial,
  createEnergyBeamMaterial,
  createFireHazardMaterial,
  createSmokePuffMaterial,
} from './enemy-fx-materials.js';

export {
  createFloorMotifMaterial,
  createSubterraneanWaterMaterial,
} from './environment-fx-materials.js';
