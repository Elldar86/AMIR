import { panelTabs } from './mobile-panel.mjs';
import { importModule } from './module-import.mjs';
import { evaluateAnswer } from './task-types.mjs';

export async function loadWorkshop() {
  const response = await fetch(new URL('../../03_Education/modules/track-workshop.json', import.meta.url));
  if (!response.ok) throw new Error('Не удалось загрузить испытания');
  return importModule(await response.text(), new Set(['suspension','turbo']));
}

export function playWorkshop(module, mission, task, progress, resume) {
  const dialog = document.querySelector('#mission');
  dialog.querySelector('h2').textContent = mission.title;
  const panel = dialog.querySelector('section');
  panel.replaceChildren();
  function add(tag, text, parent = panel) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  const markers = task.type === 'positive-multiples';
  add('p', task.prompt);
  const guide = add('p', markers ?
    `Каждый флаг отмечает целое число отрезков по ${task.params.base} м. Такие расстояния кратны ${task.params.base}.` :
    'Первый общий сигнал открывает ворота. Его такт — наименьшее общее кратное (НОК) двух периодов.');
  guide.className = 'next-action panel-help';
  panelTabs(panel, 'Зачем это нужно');
  const figure = add('div','');
  figure.className = 'instruments';
  const range = add('input','');
  range.type = 'range';
  range.min = '0';
  range.max = markers ? task.params.base * 8 : task.params.a * task.params.b;
  range.value = 0;
  const position = add('input','');
  position.type = 'number';
  position.min = '0';
  position.value = 0;
  for (const field of [range,position]) field.setAttribute('aria-label', markers ? 'Отметка трассы в метрах' : 'Такт');
  const action = add('button', markers ? 'Поставить флаг' : 'Открыть ворота');
  const feedback = add('p','');
  feedback.setAttribute('role','status');
  const flags = [];
  const tracks = markers ? [task.params.base] : [task.params.a,task.params.b];
  function redraw() {
    const n = Number(position.value);
    figure.replaceChildren();
    if (position.value === '' || !Number.isSafeInteger(n) || n < 0) {
      add('small', markers ? 'Введи целое расстояние в метрах.' : 'Введи целый номер такта.', figure);
      return;
    }
    const reading = add('div', '', figure);
    reading.className = 'track-reading';
    add('strong', markers ? `${n} м` : `Такт ${n}`, reading);
    let meaning;
    if (n === 0) {
      meaning = markers ? 'Старт. Передвинь шкалу к концу первого отрезка.' : 'Старт отсчёта. Передвинь шкалу и следи за сигналами.';
    } else if (markers) {
      const {base} = task.params;
      const rest = n % base;
      const full = Math.floor(n / base);
      meaning = rest ? `${full} × ${base} + ${rest} = ${n}. До конца отрезка ещё ${base - rest} м.` :
        `${full} × ${base} = ${n}. Здесь заканчивается целый отрезок — можно поставить флаг.`;
    } else {
      const active = tracks.filter(period => n % period === 0);
      if (active.length === 2) {
        const first = evaluateAnswer(task,n).correct;
        meaning = `${tracks.map(p => `${n/p} × ${p}`).join(' = ')} = ${n}. ` +
          (first ? 'Оба датчика впервые дали сигнал вместе. Открывай ворота!' : 'Оба дали сигнал, но первое совпадение было раньше.');
      } else {
        meaning = active.length ? 'Сработал один датчик. Для открытия нужны оба.' : 'Между сигналами. Посмотри, сколько тактов осталось каждому датчику.';
      }
    }
    add('span', meaning, reading);
    tracks.forEach((period,i) => {
      const row = add('div',markers ? 'Разметка трассы' : 'Датчик ' + (i+1) + ' · каждые ' + period + ' тактов',figure);
      const gauge = add('div','',row);
      gauge.className = 'gauge';
      const fill = add('span','',gauge);
      const phase = n % period;
      fill.style.width = (phase === 0 && n > 0 ? 100 : phase * 100 / period) + '%';
      fill.classList.toggle('pulse',phase === 0 && n > 0);
      add('small',markers ? 'Интервал ' + period + ' м' : phase === 0 && n > 0 ? 'Сигнал' : 'До сигнала · ' + (period-phase),row);
    });
    if (markers) {
      const rail = add('div','',figure);
      rail.className = 'marker-rail';
      const extent = Math.max(task.params.base * 8, n, ...flags);
      range.max = extent;
      rail.onclick = event => {
        const bounds = rail.getBoundingClientRect();
        const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
        position.value = range.value = Math.round(fraction * extent);
        redraw();
      };
      for (const mark of new Set([...flags, n])) {
        const pin = add('span',String(mark),rail);
        pin.style.left = (Math.max(0,mark) / extent * 100) + '%';
        pin.className = flags.includes(mark) ? 'placed' : 'cursor';
      }
    }
    if (markers) for (const flag of flags) {
      const chip = add('span',flag + ' м',figure);
      chip.className = 'flag-chip';
    }
  }
  position.oninput = () => {range.value = position.value; redraw();};
  range.oninput = () => {position.value = range.value; redraw();};
  let solved = false;
  action.onclick = async () => {
    const n = Number(position.value);
    if (!solved && markers) {
      if (!Number.isSafeInteger(n) || n <= 0 || n % task.params.base || flags.includes(n)) {
        feedback.textContent = flags.includes(n) ? 'На этой отметке уже стоит флаг.' :
          'Следующая подходящая отметка · ' + Math.max(1,Math.ceil((n || 0)/task.params.base))*task.params.base + ' м';
        return;
      }
      flags.push(n);
      redraw();
      if (!evaluateAnswer(task,flags).correct) {feedback.textContent = 'Флаги · ' + flags.length + ' из 3';return;}
    } else if (!solved) {
      const result = evaluateAnswer(task,n);
      if (!result.correct) {
        feedback.textContent = result.code === 'not-least' ? 'Сигналы уже совпадали раньше. Передвинь шкалу назад.' : 'Выбери такт, когда оба датчика подают сигнал.';
        return;
      }
    }
    solved = true;
    action.disabled = true;
    try {
      await progress.unlockUpgrades(mission.rewardIds.map(id => module.rewards.find(item => item.id === id).catalogId));
    } catch {
      action.textContent = 'Повторить сохранение';
      action.disabled = false;
      return;
    }
    dialog.close();
    resume(flags);
  };
  dialog.oncancel = event => event.preventDefault();
  redraw();
  dialog.showModal();
}
