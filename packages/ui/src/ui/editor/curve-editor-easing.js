export const EASING_GROUPS = {
  bezier: [
    { label: 'LINEAR', value: 'linear', from: [0, 0], to: [1, 1], icon: './icons/icon-057.svg' },
    { label: 'EASE IN', value: 'bezier 0.42 0.0 1.0 1.0', from: [0.42, 0], to: [1, 1], icon: './icons/icon-053.svg' },
    { label: 'EASE OUT', value: 'bezier 0.0 0.0 0.58 1.0', from: [0, 0], to: [0.58, 1], icon: './icons/icon-055.svg' },
    { label: 'EASE IN OUT', value: 'bezier 0.42 0.0 0.58 1.0', from: [0.42, 0], to: [0.58, 1], icon: './icons/icon-054.svg' },
  ],
  bounce: [
    { label: 'BOUNCE IN', value: 'bounce 0.3 0.8', from: [0.3, 0], to: [0.8, 1], icon: './icons/icon-056.svg' },
    { label: 'BOUNCE OUT', value: 'bounce-reverse 0.3 0.8', from: [0.2, 0], to: [0.7, 1], icon: './icons/icon-056.svg' },
    { label: 'ELASTIC IN', value: 'spring-reverse 0.25 1 0.5 1', from: [0.5, 0], to: [0.5, 1], icon: './icons/icon-056.svg' },
    { label: 'ELASTIC OUT', value: 'spring 0.25 1 0.5 1', from: [0.5, 0], to: [0.5, 1], icon: './icons/icon-056.svg' },
  ],
  steps: [
    { label: 'STEP 2', value: 'steps 0.5 0', from: [0, 0], to: [1, 1], icon: './icons/icon-059.svg' },
    { label: 'STEP 4', value: 'steps 0.25 0', from: [0, 0], to: [1, 1], icon: './icons/icon-059.svg' },
    { label: 'STEP 8', value: 'steps 0.125 0', from: [0, 0], to: [1, 1], icon: './icons/icon-059.svg' },
    { label: 'STEP 16', value: 'steps 0.0625 0', from: [0, 0], to: [1, 1], icon: './icons/icon-059.svg' },
  ],
  custom: [
    { label: 'CYCLIC SINE', value: 'cycle 0.2857143 0 0.5 0 0', from: [0.5, 0], to: [0.5, 1], icon: './icons/icon-058.svg' },
    { label: 'FAST OSCILLATION', value: 'cycle 0.25 0.8 0.5 0 0', from: [0.25, 0], to: [0.8, 1], icon: './icons/icon-058.svg' },
    { label: 'ELASTIC STEP', value: 'spring-steps 0.2 0.5', from: [0.25, 0], to: [0.5, 1], icon: './icons/icon-058.svg' },
    { label: 'RANDOM', value: 'noise 0.5 0.5 0.5 0.5 0.5 0', from: [0.2, 0], to: [0.8, 1], icon: './icons/icon-058.svg' },
  ],
};

export function readEasingValue(value) {
  const fallback = { first: { x: 0, y: 0 }, second: { x: 1, y: 1 } };
  if (!value) return fallback;
  const text = String(value).trim();
  if (text === 'linear' || text === 'none') return fallback;
  const bezier = text.match(/bezier\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/i);
  if (bezier) {
    return {
      first: { x: parseFloat(bezier[1]) || 0, y: parseFloat(bezier[2]) || 0 },
      second: { x: parseFloat(bezier[3]) || 1, y: parseFloat(bezier[4]) || 1 },
    };
  }
  if (text.startsWith('steps')) return fallback;
  if (text.includes('bounce')) return { first: { x: 0.3, y: 0 }, second: { x: 0.8, y: 1 } };
  return { first: { x: 0.5, y: 0 }, second: { x: 0.5, y: 1 } };
}

export function groupForValue(value) {
  if (value.startsWith('steps')) return 'steps';
  if (value.includes('bounce') || value.includes('spring')) return 'bounce';
  if (value.includes('cycle') || value.includes('noise')) return 'custom';
  return 'bezier';
}

export function easingLabel(editor) {
  const value = editor.easingValue;
  if (value.startsWith('steps')) return 'STEP';
  if (value.includes('bounce')) return 'BOUNCE';
  if (value.includes('spring')) return 'ELASTIC';
  if (value.includes('cycle')) return 'CYCLIC';
  if (value === 'linear' || value === 'none') return 'LINEAR';
  const near = (point, x, y) => Math.abs(point.x - x) < 0.03 && Math.abs(point.y - y) < 0.03;
  const first = editor.firstHandle;
  const second = editor.secondHandle;
  if (near(first, 0, 0) && near(second, 1, 1)) return 'LINEAR';
  if (near(first, 0.42, 0) && near(second, 1, 1)) return 'EASE IN';
  if (near(first, 0, 0) && near(second, 0.58, 1)) return 'EASE OUT';
  if (near(first, 0.42, 0) && near(second, 0.58, 1)) return 'EASE IN OUT';
  return 'CUSTOM BEZIER';
}
