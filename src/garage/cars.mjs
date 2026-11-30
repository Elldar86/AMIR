export const cars = [
  { id: 'vehicle-11', name: 'Внедорожник №11', handling: 'Устойчив на холмах.', physics: {} },
  { id: 'vehicle-rally', name: 'Раллийный хэтчбек', reward: 'suspension',
    goal: 'Расставь три флага в испытательной гонке.', handling: 'Быстрее разгоняется и резче тормозит.',
    physics: { driveFactor: 1.25, brakeFactor: 1.35 } },
  { id: 'vehicle-buggy', name: 'Прыжковый багги', reward: 'turbo',
    goal: 'Открой ворота при первом общем сигнале.', handling: 'Длинный ход подвески для прыжков.',
    physics: { stiffness: 54, damping: 9, droop: 38 } },
];

export function earned(car, upgrades) {
  return !car.reward || upgrades.includes(car.reward);
}

export function partsFor(car, sprites) {
  const parts = {};
  for (const part of ['body','wheel','chassis','shock']) {
    const sprite = sprites.get(car.id + '-' + part);
    if (!sprite) return null;
    parts[part] = sprite;
  }
  return parts;
}
