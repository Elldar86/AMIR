import { cars, earned, partsFor } from '../garage/cars.mjs';
import { browserLocks } from '../progress/browser-locks.mjs';
import { loadWorkshop, playWorkshop } from '../education/track-workshop.mjs';
import { loadMechanicMission, playMission } from '../education/mission-screen.mjs';
import { createProgressStore } from '../progress/store.mjs';
import { createVehicle, stepSeconds } from './vehicle.mjs';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const status = document.querySelector('#status');
const gas = document.querySelector('#gas');
const brake = document.querySelector('#brake');
const restart = document.querySelector('#restart');
const root = new URL('../../', import.meta.url);

async function loadSprites() {
  const response = await fetch(new URL('assets/manifest.json', root));
  if (!response.ok) throw new Error('Манифест недоступен');
  const manifest = await response.json();
  const entries = manifest.assets.filter(asset =>
    /^(vehicle-|terrain-|mountain-|track-|upgrade-engine$|garage-bg$|pickup-coin$)/.test(asset.id));
  const sprites = new Map();
  for (const asset of entries) {
    const image = new Image();
    image.src = new URL(asset.path, root);
    try { await image.decode(); } catch { throw new Error(asset.path); }
    if (image.naturalWidth !== asset.width || image.naturalHeight !== asset.height) {
      throw new Error('Размер отличается от манифеста: ' + asset.id);
    }
    sprites.set(asset.id, { ...asset, image });
  }
  return sprites;
}

function start(sprites, mission, route, workshop) {
  const get = id => sprites.get(id);
  let currentCar = cars[0];
  let {body, wheel, chassis, shock} = partsFor(currentCar, sprites);
  const backgrounds = ['sky', 'far', 'mid', 'near'].map(name => get('mountain-' + name));
  const {width, height} = backgrounds[0];
  canvas.width = width;
  canvas.height = height;

  const tiles = [];
  let length = 0;
  let finish, coins;
  function buildTrack(layout) {
    tiles.length = 0;
    length = 0;
    let surface = height * .84;
    const scale = layout.verticalScale ?? 1;
    for (const name of layout.tiles) {
      const sprite = get('terrain-grass-' + name);
      tiles.push({sprite, x:length, y:surface - scale * sprite.surfaceLeft, scale});
      length += sprite.width;
      surface += scale * (sprite.surfaceRight - sprite.surfaceLeft);
    }
    finish = length - width * .35;
    coins = layout.coinFractions.map(fraction => finish * fraction);
  }
  function ground(x) {
    const tile = tiles.find(tile => x < tile.x + tile.sprite.width) ?? tiles.at(-1);
    const t = Math.max(0, Math.min(1, (x - tile.x) / tile.sprite.width));
    return tile.y + tile.scale * (tile.sprite.surfaceLeft + t * (tile.sprite.surfaceRight - tile.sprite.surfaceLeft));
  }
  function draw(sprite, x, y, anchor = [0, 0]) {
    ctx.drawImage(sprite.image, x - anchor[0], y - anchor[1], sprite.width, sprite.height);
  }

  function stopPosition(fraction) {
    const tile = tiles.find(tile => tile.x >= finish * fraction &&
      tile.sprite.surfaceLeft === tile.sprite.surfaceRight);
    return tile.x + tile.sprite.width / 2;
  }
  let stops = [], stopIndex = 0, flagOrigin = 0;


  let vehicle, accumulator, collected, finished;
  const balance = document.querySelector('#balance');
  const retrySave = document.querySelector('#retry-save');
  const progress = createProgressStore({
    storage: {
      getItem: key => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
    locks: browserLocks(),
  });
  function showBalance(coins) {
    balance.hidden = false;
    balance.textContent = 'Баланс · ' + coins;
  }
  try { showBalance(progress.load().coins); } catch { balance.hidden = true; }
  const garage = document.querySelector('#garage');
  const depart = document.querySelector('#depart');
  const pedals = document.querySelector('footer');
  const distance = document.querySelector('#distance');
  const mode = document.querySelector('#mode');
  const variant = document.querySelector('#variant');
  const service = document.querySelector('#service');
  for (const item of workshop.missions) mode.add(new Option(item.title, item.id));
  const finalOption = new Option('Большой финал', 'championship');
  mode.add(finalOption);
  const bonusOption = new Option('Трасса чемпиона · прыжки', 'bonus');
  mode.add(bonusOption);
  const bonusStart = document.querySelector('#bonus-start');
  bonusStart.onclick = () => {
    mode.value = 'bonus';
    mode.onchange();
    depart.click();
  };
  const goals = {
    bonus: 'Разгонись перед трамплином, перелети гребень и приземлись за ним. Впереди три трамплина и финиш.',
    repair: 'Двигатель: доедь до поломки и открой капот. Собери все варианты для двух коробок, затем доедь до финиша.',
    markers: 'Подвеска: доедь до разметки, поставь три флага на разных подходящих отметках и финишируй.',
    cycles: 'Турбо: доедь до ворот, найди первый общий сигнал двух датчиков и проезжай к финишу.',
    championship: 'Кубок: за один заезд почини машину, расставь флаги, открой ворота и пересеки финиш.',
  };
  function showGoal() {
    document.querySelector('#run-goal').textContent = goals[mode.value];
  }
  mode.onchange = () => {
    showGoal();
    const lesson = workshop.lessons.find(item => item.id === mode.value);
    document.querySelector('#variant-wrap').hidden = !lesson;
    variant.replaceChildren();
    for (const id of lesson?.taskIds ?? []) {
      const {params} = workshop.tasks.find(item => item.id === id);
      variant.add(new Option(params.base ? params.base + ' м' : params.a + ' и ' + params.b, id));
    }
  };
  let installedFlags = [];
  let pixelsPerMetre = 80, gateLift = 0;
  let inGarage = true, upgradedEngine = false;
  const picker = document.querySelector('#car-picker');
  const carInfo = document.querySelector('#car-info');
  function useCar(car) {
    currentCar = car;
    ({body, wheel, chassis, shock} = partsFor(car, sprites));
    vehicle = createVehicle(body, wheel, ground, body.width * .6, car.physics);
  }
  function showCars(upgrades, selected) {
    picker.replaceChildren();
    const descriptions = [];
    for (const car of cars) {
      const unlocked = earned(car, upgrades);
      const ready = Boolean(partsFor(car, sprites));
      const option = new Option(car.name, car.id);
      option.disabled = !unlocked || !ready;
      picker.add(option);
      const detail = document.createElement('li');
      detail.textContent = car.name + ' — ' + (!unlocked ? car.goal : !ready ? 'Открыт. Ожидается графика.' : car.handling);
      descriptions.push(detail);
    }
    carInfo.replaceChildren(...descriptions);
    const choice = cars.find(car => car.id === selected && earned(car, upgrades) && partsFor(car, sprites)) ?? cars[0];
    picker.value = choice.id;
    useCar(choice);
  }
  picker.onchange = async () => {
    const choice = cars.find(car => car.id === picker.value);
    picker.disabled = depart.disabled = true;
    try {
      await progress.selectCar(choice.id);
      useCar(choice);
    } catch {
      picker.value = currentCar.id;
      status.textContent = 'Не удалось сохранить выбор машины';
    } finally {
      picker.disabled = depart.disabled = false;
    }
  };
  function openGarage() {
    inGarage = true;
    garage.hidden = false;
    pedals.hidden = true;
    distance.hidden = true;
    status.textContent = 'Гараж';
    let upgrades = [];
    let selected = cars[0].id;
    try { const saved = progress.load(); upgrades = saved.unlockedUpgrades; selected = saved.selectedCar; } catch {}
    showCars(upgrades, selected);
    finalOption.disabled = !['engine','suspension','turbo'].every(id => upgrades.includes(id));
    finalOption.textContent = finalOption.disabled ? 'Большой финал · нужны три улучшения' : 'Большой финал';
    try {
      document.querySelector('#cup').hidden = !Object.hasOwn(progress.load().missionAwards, 'season-01:championship');
    } catch { document.querySelector('#cup').hidden = true; }
    upgradedEngine = upgrades.includes('engine');
    document.querySelector('#engine-state').textContent = upgrades.length ? 'Открыто · ' + upgrades.map(id => ({engine:'двигатель',suspension:'подвеска',turbo:'турбо'})[id]).join(', ') : 'Штатный двигатель';
    const cupWon = !document.querySelector('#cup').hidden;
    bonusOption.disabled = !cupWon;
    bonusOption.textContent = cupWon ? 'Трасса чемпиона · прыжки' : 'Трасса чемпиона · нужен кубок';
    document.querySelector('#season-goal').textContent = cupWon ? 'Кубок твой! Открыта призовая трасса с трамплинами.' :
      finalOption.disabled ? `Цель сезона — кубок. Для выхода в финал собери три улучшения. Получено ${upgrades.length} из 3.` :
      'Все три улучшения собраны. Выиграй «Большой финал», чтобы получить кубок.';
    const nextMode = [['engine','repair'],['suspension','markers'],['turbo','cycles']]
      .find(([upgrade]) => !upgrades.includes(upgrade));
    mode.value = cupWon ? 'bonus' : nextMode?.[1] ?? 'championship';
    mode.onchange();
    depart.disabled = false;
    depart.focus();
  }
  depart.onclick = () => {
    reset();
    inGarage = false;
    garage.hidden = true;
    pedals.hidden = false;
    distance.hidden = false;
    gas.focus();
  };
  let runId, paused, drivingTime;
  const bestTimes = new Map();
  async function saveFinish() {
    const id = runId;
    retrySave.hidden = true;
    restart.disabled = true;
    try {
      const saved = await progress.finishRace(id, collected, mode.value === 'championship');
      showBalance(saved.coins);
      if (mode.value === 'championship') {
        bonusOption.disabled = false;
        bonusStart.hidden = false;
      }
      const bestTime = Math.min(bestTimes.get(mode.value) ?? Infinity, drivingTime);
      bestTimes.set(mode.value, bestTime);
      status.textContent = (mode.value === 'championship' ? 'Кубок чемпиона · ' : 'Финиш · ') + drivingTime.toFixed(1) + ' с · Лучшее ' + bestTime.toFixed(1) + ' с';
    } catch {
      status.textContent = 'Финиш · Монеты ' + collected + ' · Сохранение недоступно';
      retrySave.hidden = false;
    } finally {
      restart.disabled = false;
    }
  }
  retrySave.onclick = saveFinish;
  function reset() {
    runId = 'run-' + Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    retrySave.hidden = true;
    bonusStart.hidden = true;
    buildTrack(mode.value === 'bonus' ? route.bonus : route);
    vehicle = createVehicle(body, wheel, ground, body.width * .6, currentCar.physics);
    drivingTime = accumulator = collected = 0;
    stops = (mode.value === 'bonus' ? [] : mode.value === 'championship' ? route.championship :
      [{mode:mode.value, fraction:route.checkpointFraction, task:variant.value}])
      .map(stop => ({...stop, x:stopPosition(stop.fraction)}));
    stopIndex = 0;
    installedFlags = [];
    pixelsPerMetre = 80;
    gateLift = 0;
    service.hidden = true;
    finished = paused = false;
    status.textContent = mode.value === 'bonus' ? 'Газ — на разгон к трамплину' : 'Удерживай газ до флага';
    restart.hidden = true;
  }
  reset();
  openGarage();

  function drawCar() {
    const { x, y, angle, rotation, wheels } = vehicle.state;
    const axlePositions = wheels.map(wheel => {
      const dx = wheel.x - x, dy = wheel.y - y;
      return [body.pivot[0] + dx*Math.cos(angle) + dy*Math.sin(angle),
        body.pivot[1] - dx*Math.sin(angle) + dy*Math.cos(angle)];
    });
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(-body.pivot[0], -body.pivot[1]);
    draw(chassis, ...chassis.originInBody);
    for (const [mount, axle] of [[body.rearShockMount, axlePositions[0]], [body.frontShockMount, axlePositions[1]]]) {
      const dx = axle[0] - mount[0], dy = axle[1] - mount[1];
      const eyeX = shock.bottomEye[0] - shock.topEye[0];
      const eyeY = shock.bottomEye[1] - shock.topEye[1];
      ctx.save();
      ctx.translate(...mount);
      ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2);
      ctx.scale(1, Math.hypot(dx, dy) / Math.hypot(eyeX, eyeY));
      ctx.rotate(Math.PI / 2 - Math.atan2(eyeY, eyeX));
      draw(shock, 0, 0, shock.topEye);
      ctx.restore();
    }
    for (const axle of axlePositions) {
      ctx.save();
      ctx.translate(...axle);
      ctx.rotate(rotation - angle);
      draw(wheel, 0, 0, wheel.pivot);
      ctx.restore();
    }
    draw(body, ...body.pivot, body.pivot);
    ctx.restore();
  }

  const held = new Map();
  for (const [button, action] of [[gas,'gas'], [brake,'brake']]) {
    button.disabled = false;
    button.onpointerdown = event => {
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId, action);
    };
    button.onlostpointercapture = event => held.delete(event.pointerId);
  }
  const keys = {ArrowRight:'gas', ArrowLeft:'brake'};
  window.onkeydown = event => {
    if (!inGarage && !paused && keys[event.key]) { event.preventDefault(); held.set(event.key, keys[event.key]); }
  };
  window.onkeyup = event => held.delete(event.key);
  window.onblur = () => held.clear();
  document.onvisibilitychange = () => held.clear();
  restart.onclick = () => { held.clear(); reset(); openGarage(); };
  let previous;
  function frame(time) {
    const dt = Math.min((time - (previous ?? time)) / 1000, .05);
    previous = time;
    if (inGarage) {
      draw(get('garage-bg'), 0, 0);
      ctx.save();
      ctx.translate(width * .55, height * .68);
      ctx.scale(1.65, 1.65);
      ctx.translate(-vehicle.state.x, -vehicle.state.y);
      drawCar();
      ctx.restore();
      requestAnimationFrame(frame);
      return;
    }
    if (!finished && !paused) {
      const actions = new Set(held.values());
      accumulator += dt;
      while (accumulator >= stepSeconds) {
        vehicle.step(actions.has('gas'), actions.has('brake'), upgradedEngine);
        drivingTime += stepSeconds;
        accumulator -= stepSeconds;
      }
      const { x } = vehicle.state;
      const stop = stops[stopIndex];
      const target = stop?.x ?? finish;
      distance.textContent = (stop ? 'Пит-стоп' : 'Финиш') + ' · ' +
        Math.max(0, Math.ceil((target - x) / pixelsPerMetre)) + ' м';
      if (x >= coins[collected]) status.textContent = 'Монеты · ' + ++collected;
      if (stop && x >= stop.x) {
        paused = true;
        held.clear();
        accumulator = 0;
        vehicle.state.speed = 0;
        // Complete the landing and let the suspension settle before opening the workbench.
        for (let i = 0; i < 90; i++) vehicle.step(false, true);
        gas.disabled = brake.disabled = true;
        const repair = stop.mode === 'repair';
        status.textContent = repair ? 'Поломка двигателя' : mode.selectedOptions[0].textContent;
        service.textContent = repair ? 'Открыть капот' : stop.mode === 'markers' ? 'Разметить трассу' : 'Настроить ворота';
        service.hidden = false;
        service.focus();
        const prize = cars.find(car => car.reward && workshop.missions.find(m => m.id === stop.mode)?.rewardIds.includes(car.reward));
        let newCar;
        try { newCar = prize && !earned(prize, progress.load().unlockedUpgrades); } catch {}
        service.onclick = () => {
          service.hidden = true;
          function resume(flags = []) {
            if (repair) upgradedEngine = true;
            stopIndex++;
            if (flags.length) {
              flagOrigin = stop.x;
              installedFlags = flags;
              pixelsPerMetre = Math.min(80, ((stops[stopIndex]?.x ?? finish) - stop.x - 180) / Math.max(...flags));
            }
            held.clear();
            paused = false;
            gas.disabled = brake.disabled = false;
            status.textContent = stopIndex < stops.length ? 'Удерживай газ до следующего флага' : 'Удерживай газ до финиша';
            if (newCar) status.textContent = 'Открыт ' + prize.name.toLowerCase() + ' · газ до следующего флага';
            gas.focus();
          }
          if (repair) playMission(mission, progress, resume);
          else playWorkshop(workshop, workshop.missions.find(item => item.id === stop.mode),
            workshop.tasks.find(item => item.id === stop.task), progress, resume);
        };
      }
      if (x >= finish) {
        finished = true;
        restart.hidden = false;
        status.textContent = 'Сохранение результата…';
        void saveFinish();
      }
    }
    const camera = Math.max(0, Math.min(length - width, vehicle.state.x - width * .28));
    for (const layer of backgrounds) {
      const offset = -(camera * layer.parallax % layer.width);
      draw(layer, offset, 0, layer.origin);
      if (layer.repeatX) draw(layer, offset + layer.width, 0, layer.origin);
    }
    ctx.save();
    ctx.translate(-camera, 0);
    for (const tile of tiles) {
      if (tile.x + tile.sprite.width >= camera && tile.x < camera + width) {
        ctx.drawImage(tile.sprite.image, tile.x, tile.y, tile.sprite.width, tile.sprite.height * tile.scale);
        const bottom = tile.y + tile.sprite.height * tile.scale;
        if (bottom < height) {
          ctx.drawImage(tile.sprite.image, 0, tile.sprite.height - 8, tile.sprite.width, 8,
            tile.x, bottom, tile.sprite.width, height - bottom);
        }
      }
    }
    for (const [id, pos] of [...stops.map(stop => ['track-checkpoint-flag', stop.x]), ['track-finish-banner', finish]]) {
      const sprite = get(id);
      draw(sprite, pos, ground(pos), sprite.ground);
    }
    const coin = get('pickup-coin');
    for (const pos of coins.slice(collected)) draw(coin, pos, ground(pos) - wheel.height, coin.pivot);

    for (const metres of installedFlags) {
      const pos = flagOrigin + metres * pixelsPerMetre;
      const flag = get('track-checkpoint-flag');
      if (pos >= camera - flag.width && pos <= camera + width + flag.width) {
        draw(flag, pos, ground(pos), flag.ground);
        ctx.font = 'bold 22px system-ui';
        ctx.fillStyle = '#162331';
        ctx.fillText(metres + ' м', pos, ground(pos) - flag.height);
      }
    }
    const gateStop = stops.find(stop => stop.mode === 'cycles');
    if (gateStop) {
      const gate = get('track-finish-banner');
      const gateX = gateStop.x + body.width;
      draw(gate, gateX, ground(gateX), gate.ground);
      if (stopIndex > stops.indexOf(gateStop)) gateLift = Math.min(1, gateLift + dt * 1.8);
      ctx.save();
      ctx.translate(gateX - gate.width * .36, ground(gateX) - gate.height * .32);
      ctx.rotate(Math.PI / 2 * (1 - gateLift));
      const arm = get('track-checkpoint-flag');
      draw(arm, 0, 0, arm.ground);
      ctx.restore();
    }
    drawCar();
    if (paused && stops[stopIndex]?.mode === 'repair') {
      const engine = get('upgrade-engine');
      draw(engine, vehicle.state.x + body.width / 4, vehicle.state.y - body.height * .75, engine.pivot);
    }
    ctx.restore();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

try { start(...await Promise.all([loadSprites(), loadMechanicMission(),
  fetch(new URL('./mountain-route.json', import.meta.url)).then(response => response.json()), loadWorkshop()])); }
catch (error) { status.textContent = 'Ошибка загрузки · ' + error.message; console.error(error); }
