import { cars, earned } from '../garage/cars.mjs';
const storageKey = 'amirkhan-racing:progress';
const schemaVersion = 1;

function emptyProgress() {
  return { schemaVersion, revision: 0, coins: 0, missionAwards: {}, raceAwards: {}, unlockedUpgrades: [], selectedCar: cars[0].id };
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function parseProgress(json) {
  const value = JSON.parse(json);
  if (!value || value.schemaVersion !== schemaVersion ||
      !isCount(value.revision) || !isCount(value.coins) ||
      !value.missionAwards || Object.getPrototypeOf(value.missionAwards) !== Object.prototype) {
    throw new Error('Некорректное сохранение или неподдерживаемая версия');
  }
  for (const [key, amount] of Object.entries(value.missionAwards)) {
    if (!awardKeyPattern.test(key) || !isCount(amount)) {
      throw new Error('Некорректная запись о награде');
    }
  }
  const raceAwards = value.raceAwards === undefined ? {} : value.raceAwards;
  if (!raceAwards || Object.getPrototypeOf(raceAwards) !== Object.prototype ||
      Object.entries(raceAwards).some(([key, amount]) => !runPattern.test(key) || !isCount(amount))) {
    throw new Error('Некорректная запись о заезде');
  }
  const unlockedUpgrades = value.unlockedUpgrades === undefined ? [] : value.unlockedUpgrades;
  if (!Array.isArray(unlockedUpgrades) || unlockedUpgrades.some(id => !['engine','suspension','turbo'].includes(id)) ||
      new Set(unlockedUpgrades).size !== unlockedUpgrades.length) {
    throw new Error('Некорректные улучшения');
  }
  return {
    schemaVersion,
    revision: value.revision,
    coins: value.coins,
    missionAwards: value.missionAwards,
    raceAwards,
    selectedCar: cars.find(car => car.id === value.selectedCar && earned(car, unlockedUpgrades))?.id ?? cars[0].id,
    unlockedUpgrades,
  };
}

const runPattern = /^run-[a-f0-9]{32}$/;
const id = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';
const awardKeyPattern = new RegExp(`^${id}:${id}$`);

export function createProgressStore({ storage, locks }) {
  function load() {
    const json = storage.getItem(storageKey);
    return json === null ? emptyProgress() : parseProgress(json);
  }

  function write(previous, next) {
    const snapshot = { ...next, revision: previous.revision + 1 };
    const json = JSON.stringify(snapshot);
    parseProgress(json);
    storage.setItem(storageKey, json);
    return snapshot;
  }

  function exclusive(callback) {
    if (!locks) throw new Error('Блокировка хранилища недоступна');
    return locks.request(storageKey, callback);
  }

  function credit(ledger, key, coins, championship = false) {
    return exclusive(() => {
      const previous = load();
      if (Object.hasOwn(previous[ledger], key)) return previous;
      return write(previous, {
        ...previous,
        coins: previous.coins + coins,
        ...(championship && {missionAwards: {...previous.missionAwards, 'season-01:championship': 0}}),
        [ledger]: { ...previous[ledger], [key]: coins },
      });
    });
  }

  return {
    load,
    exportProgress() {
      return JSON.stringify(load());
    },
    async replaceFromExport(json, expectedRevision) {
      const imported = parseProgress(json);
      return exclusive(() => {
        const previous = load();
        if (previous.revision !== expectedRevision) throw new Error('Прогресс изменился после подтверждения');
        return write(previous, imported);
      });
    },
    async awardMission(moduleId, missionId, coins) {
      const key = `${moduleId}:${missionId}`;
      if (!awardKeyPattern.test(key) || !isCount(coins)) throw new Error('Некорректная награда');
      return credit('missionAwards', key, coins);
    },
    async unlockUpgrades(ids) {
      return exclusive(() => {
        const previous = load();
        const unlockedUpgrades = [...new Set([...previous.unlockedUpgrades, ...ids])];
        if (unlockedUpgrades.length === previous.unlockedUpgrades.length) return previous;
        return write(previous, { ...previous, unlockedUpgrades });
      });
    },
    async selectCar(id) {
      return exclusive(() => {
        const previous = load();
        const car = cars.find(item => item.id === id);
        if (!car || !earned(car, previous.unlockedUpgrades)) throw new Error('Машина ещё закрыта');
        return previous.selectedCar === id ? previous : write(previous, {...previous, selectedCar:id});
      });
    },
    async finishRace(runId, coins, championship = false) {
      if (!runPattern.test(runId) || !isCount(coins)) throw new Error('Некорректный результат заезда');
      return credit('raceAwards', runId, coins, championship);
    },
  };
}
