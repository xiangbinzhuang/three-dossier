export const MODEL = Object.freeze({
  voltage: 6,
  lampResistance: 12,
  rheostatMax: 24,
  duration: 12,
});

export const PRESETS = Object.freeze(['series', 'parallel', 'dimmer']);

export function createExperiment({
  preset = 'dimmer', mainClosed = true, branchAClosed = true, branchBClosed = true, slider = 0.5,
} = {}) {
  if (!PRESETS.includes(preset)) throw new RangeError(`Unknown circuit preset: ${preset}`);
  for (const [name, value] of Object.entries({ mainClosed, branchAClosed, branchBClosed })) {
    if (typeof value !== 'boolean') throw new TypeError(`${name} must be a boolean`);
  }
  if (!Number.isFinite(slider) || slider < 0 || slider > 1) {
    throw new RangeError('Rheostat position must be between 0 and 1');
  }
  return { preset, mainClosed, branchAClosed, branchBClosed, slider };
}

export function solveCircuit(experiment = createExperiment()) {
  const state = createExperiment(experiment);
  const { preset, mainClosed, branchAClosed, branchBClosed, slider } = state;
  const { voltage, lampResistance, rheostatMax } = MODEL;
  const rheostatResistance = preset === 'dimmer' ? slider * rheostatMax : null;
  let lampA = 0, lampB = 0, current = 0;

  if (mainClosed && preset === 'parallel') {
    lampA = branchAClosed ? voltage / lampResistance : 0;
    lampB = branchBClosed ? voltage / lampResistance : 0;
    current = lampA + lampB;
  } else if (mainClosed) {
    current = voltage / (2 * lampResistance + (rheostatResistance ?? 0));
    lampA = current;
    lampB = current;
  }

  const lampCurrents = [lampA, lampB];
  const lampVoltages = lampCurrents.map(value => value * lampResistance);
  const lampPowers = lampCurrents.map(value => value * value * lampResistance);
  return {
    ...state,
    current,
    totalResistance: current > 0 ? voltage / current : null,
    rheostatResistance,
    rheostatPower: current * current * (rheostatResistance ?? 0),
    lampCurrents,
    lampVoltages,
    lampPowers,
    sourcePower: voltage * current,
    active: {
      supply: current > 0,
      lampA: lampA > 0,
      lampB: lampB > 0,
      rheostat: preset === 'dimmer' && current > 0,
    },
  };
}
