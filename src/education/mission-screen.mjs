import { panelTabs } from './mobile-panel.mjs';
import { countDivisors } from './task-types.mjs';
import { importModule } from './module-import.mjs';
import { createTaskSession } from './session.mjs';

export async function loadMechanicMission() {
  const url = new URL('../../03_Education/modules/mechanic-secret.json', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error('Не удалось загрузить миссию');
  return importModule(await response.text(), new Set(['engine']));
}

export function playMission(module, progress, onResume) {
  const mission = module.missions.find(item => item.id === 'mechanic-secret');
  const tasks = new Map(module.tasks.map(task => [task.id, task]));
  const required = mission.lessonIds.flatMap(id => module.lessons.find(lesson => lesson.id === id).taskIds);
  const upgrades = mission.rewardIds.map(id => module.rewards.find(reward => reward.id === id).catalogId);
  const dialog = document.querySelector('#mission');
  const content = dialog.querySelector('section');
  const title = dialog.querySelector('h2');
  title.textContent = mission.title;
  dialog.oncancel = event => event.preventDefault();
  dialog.showModal();
  let index = 0;

  function element(tag, text, parent = content) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function parts(parent, count) {
    for (let i = 0; i < count; i++) {
      const image = document.createElement('img');
      image.className = 'part';
      image.src = new URL('../../assets/vehicle/vehicle-11-wheel.png', import.meta.url);
      image.alt = '';
      parent.append(image);
    }
  }
  function trays(parent, groups, perGroup) {
    parent.replaceChildren();
    for (let i = 0; i < groups; i++) {
      const tray = element('div', '', parent);
      tray.className = 'tray';
      parts(tray, perGroup);
    }
  }
  function button(text, click) {
    const node = element('button', text);
    node.onclick = click;
    return node;
  }
  function lines(at, done) {
    const messages = mission.dialogues.filter(line => line.at === at);
    let current = 0;
    function next() {
      if (current === messages.length) return done();
      content.replaceChildren();
      element('p', messages[current++].text);
      button(at === 'completion' && current === messages.length ? 'Продолжить заезд' : 'Дальше', next).focus();
    }
    next();
  }
  async function save() {
    content.replaceChildren();
    element('p', 'Сохраняем награду…');
    try {
      await progress.unlockUpgrades(upgrades);
    } catch {
      content.replaceChildren();
      element('p', 'Не удалось сохранить двигатель.');
      button('Повторить сохранение', save).focus();
      return;
    }
    dialog.close();
    onResume();
  }
  function taskView(id, returnToTask) {
    const task = tasks.get(id);
    const session = createTaskSession(task);
    let kitCount = 1, rows = 0;
    let draft = '', message = '', practiceId, hintsDone = false;
    function render() {
      content.replaceChildren();
      title.textContent = returnToTask ? 'Запасная коробка' : 'Ремонт двигателя';
      element('small', returnToTask ? 'Тренировка' : `Коробка ${index + 1} из ${required.length}`);
      const total = task.params.number;
      const targetCount = countDivisors(total);
      element('p', `Разложи ${total} деталей по равным комплектам без остатка. Найди ${targetCount} вариантов, чтобы завершить коробку.`);
      content.lastElementChild.classList.add('panel-help');
      const next = element('p', '');
      next.className = 'next-action';
      const form = element('form', '');
      const original = element('details', '', form);
      original.className = 'panel-help';
      element('summary', 'Условие механика', original);
      element('p', task.prompt, original);
      const input = element('input', '', form);
      const bench = element('div', '', form);
      bench.className = 'bench';
      const kitLabel = element('label', 'Разложить по комплектам · ', bench);
      const selector = element('select', '', kitLabel);
      for (let count = 1; count <= total; count++) {
        selector.add(new Option(String(count), String(count)));
      }
      selector.value = String(kitCount);
      const kits = element('div', '', bench);
      kits.className = 'kits';
      kits.setAttribute('aria-hidden', 'true');
      const unpacked = element('div', '', bench);
      unpacked.className = 'unpacked';
      const inventory = element('div', '', bench);
      inventory.setAttribute('aria-live', 'polite');
      const move = element('button', 'Разложить по одной', bench);
      move.className = 'single-row';
      move.type = 'button';
      const fill = element('button', 'Разложить поровну', bench);
      fill.type = 'button';
      const add = element('button', 'Записать вариант', bench);
      add.type = 'button';
      const swap = element('button', 'Поменять ряды и столбцы', bench);
      swap.type = 'button';
      swap.onclick = () => {
        selector.value = String(rows);
        rows = kitCount;
        distribute();
        add.focus();
      };
      function distribute() {
        const entries = input.value.trim().split(/[\s,;]+/u).filter(Boolean);
        const valid = entries.map(token => /^\d+$/.test(token) ? Number(token) : NaN)
          .filter(n => n > 0 && total % n === 0);
        const count = new Set(valid).size;
        kitCount = Number(selector.value);
        const perKit = rows;
        const leftover = total - perKit * kitCount;
        move.disabled = fill.disabled = leftover < kitCount;
        trays(kits, kitCount, perKit);
        unpacked.replaceChildren();
        parts(unpacked, leftover);
        inventory.textContent = `В каждом комплекте — ${perKit}. Осталось в коробке — ${leftover}.`;
        const recorded = valid.includes(kitCount);
        add.disabled = leftover !== 0 || recorded;
        swap.hidden = !(recorded && !leftover && !valid.includes(rows));
        const nextSmall = Array.from({length: Math.floor(Math.sqrt(total))}, (_,i) => i + 1)
          .find(n => !valid.includes(n) && total % n === 0);
        move.hidden = move.disabled;
        let instruction;
        if (count === targetCount) instruction = entries.length === count ? 'Все варианты найдены.' : 'Открой список и убери лишние или повторяющиеся числа.';
        else if (!swap.hidden) instruction = `Записано: ${kitCount} × ${rows}. Поменяй ряды и столбцы. Сколько комплектов получится теперь?`;
        else if (recorded && rows === kitCount && !leftover) instruction = `В паре ${kitCount} × ${rows} оба числа одинаковы. Этот вариант нужен один раз. Ищи другую пару.`;
        else if (recorded) instruction = nextSmall ? 'Пара записана. Ищи следующую пару множителей: начни с меньшего числа и проверь, делятся ли детали поровну.' : 'Проверь пары: записаны ли оба числа каждой пары?';
        else if (!rows) instruction = `Сколько деталей поместится в каждый комплект? Нажми «Разложить поровну».`;
        else if (!leftover) instruction = 'Коробка пуста. Нажми «Записать вариант».';
        else if (leftover < kitCount) instruction = 'Деталей на ещё один ряд не хватает. Попробуй другое число комплектов.';
        else instruction = 'Продолжай раскладку, пока хватает деталей на все комплекты.';
        next.textContent = `Найдено вариантов: ${count} из ${targetCount}. ${instruction}`;
      }
      selector.onchange = () => { rows = 0; distribute(); };
      move.onclick = () => { rows++; distribute(); };
      fill.onclick = () => { rows = Math.floor(total / kitCount); distribute(); };
      add.onclick = () => {
        input.value = [input.value.trim(), kitCount].filter(Boolean).join(', ');
        answerChanged();
      };
      input.oninput = answerChanged;
      input.value = draft;
      distribute();

      // Keep the answer after the workbench and retain an accessible field name.
      input.remove();
      input.setAttribute('aria-label', 'Найденные варианты количества комплектов');
      const manual = element('details','',form);
      manual.className = 'panel-help';
      element('summary','Ввести или исправить список вручную',manual);
      manual.append(input);
      const found = element('p','',bench);
      const updateList = () => {found.textContent = 'Собрано: ' + (input.value || '—');};
      function answerChanged() {
        distribute();
        updateList();
        if (readAnswer().length >= targetCount) checkAnswer(false);
      }
      updateList();
      input.placeholder = 'Числа через пробел или запятую';
      input.autocomplete = 'off';
      element('button', 'Проверить', manual);
      const feedback = element('p', message);
      feedback.setAttribute('role', 'status');
      function readAnswer() {
        draft = input.value.trim();
        return draft ? draft.split(/[\s,;]+/u).map(token => /^\d+$/.test(token) ? Number(token) : NaN) : [];
      }
      function checkAnswer(manualSubmit) {
        if (!session.submit(readAnswer()).correct) {
          if (!manualSubmit) return;
          feedback.textContent = message = 'Пока не получилось. Исправь ответ или открой подсказку.';
          content.querySelector('.panel-tabs button:last-child')?.click();
          manual.open = true;
          input.focus();
          return;
        }
        if (returnToTask) return returnToTask();
        if (++index < required.length) return taskView(required[index]);
        lines('completion', save);
      }
      form.onsubmit = event => {
        event.preventDefault();
        checkAnswer(true);
      };
      panelTabs(content, 'Условие и помощь');
      const help = button('Подсказка', () => {
        draft = input.value;
        const hint = session.requestHint();
        if (hint) {
          message = hint.text;
          practiceId = hint.practiceTaskId;
        }
        hintsDone = !hint || hint.level === Math.max(...task.hintSteps.map(step => step.level));
        render();
      });
      help.className = 'panel-help';
      feedback.className = 'panel-help';
      if (message || practiceId) content.querySelector('.panel-tabs button:last-child').click();
      help.disabled = hintsDone;
      if (practiceId) button('Открыть тренировку', () => {
        draft = input.value;
        taskView(practiceId, render);
      });
      if (returnToTask) button('Вернуться к заданию', returnToTask);
      selector.focus({ preventScroll: true });
    }
    render();
  }
  lines('intro', () => taskView(required[index]));
}
