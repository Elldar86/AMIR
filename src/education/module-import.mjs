import { taskTypes } from './task-types.mjs';

const maxBytes = 256 * 1024;
const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export class ModuleImportError extends Error {
  constructor(path, message) {
    super(`${path} — ${message}`);
    this.name = 'ModuleImportError';
    this.path = path;
  }
}

function requireValue(condition, path, message) {
  if (!condition) throw new ModuleImportError(path, message);
}

function fields(value, path, required, optional = []) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), path, 'ожидается объект');
  for (const key of Object.keys(value)) {
    requireValue(required.includes(key) || optional.includes(key), `${path}.${key}`, 'неизвестное поле');
  }
  for (const key of required) {
    requireValue(Object.hasOwn(value, key), `${path}.${key}`, 'обязательное поле');
  }
}

function string(value, path, pattern) {
  requireValue(typeof value === 'string' && value.trim().length > 0, path, 'ожидается непустая строка');
  requireValue(!pattern || pattern.test(value), path, 'неверный формат');
}

function array(value, path, min = 0) {
  requireValue(Array.isArray(value) && value.length >= min, path, 'неверный массив');
}

function collection(value, path, required, min = 1, optional = []) {
  array(value, path, min);
  const byId = new Map();
  for (const [index, item] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    fields(item, itemPath, ['id', ...required], optional);
    string(item.id, `${itemPath}.id`, idPattern);
    requireValue(!byId.has(item.id), `${itemPath}.id`, 'повтор ID');
    byId.set(item.id, item);
  }
  return byId;
}

function references(value, path, target, min) {
  array(value, path, min);
  const seen = new Set();
  for (const [index, id] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    requireValue(target.has(id), itemPath, 'ссылка не найдена');
    requireValue(!seen.has(id), itemPath, 'повтор ссылки');
    seen.add(id);
  }
}

function validateTask(task, path, tasks) {
  string(task.prompt, `${path}.prompt`);
  const handler = taskTypes.get(task.type);
  requireValue(handler, `${path}.type`, 'неизвестный тип задания');
  fields(task.params, `${path}.params`, Object.keys(handler.limits));
  for (const [key, max] of Object.entries(handler.limits)) {
    const value = task.params[key];
    requireValue(Number.isSafeInteger(value) && value >= 1 && value <= max,
      `${path}.params.${key}`, `ожидается целое от 1 до ${max}`);
  }

  const hintsPath = `${path}.hintSteps`;
  array(task.hintSteps, hintsPath);
  const seen = new Set();
  for (const [index, hint] of task.hintSteps.entries()) {
    const hintPath = `${hintsPath}[${index}]`;
    fields(hint, hintPath, ['level', 'when', 'text'], ['practiceTaskId']);
    requireValue(Number.isInteger(hint.level) && hint.level >= 1 && hint.level <= 4,
      `${hintPath}.level`, 'ожидается уровень от 1 до 4');
    const diagnostics = ['default', 'empty', 'invalid-input', 'duplicates', ...handler.diagnostics];
    requireValue(diagnostics.includes(hint.when), `${hintPath}.when`, 'неизвестная диагностика');
    string(hint.text, `${hintPath}.text`);
    const key = `${hint.level}:${hint.when}`;
    requireValue(!seen.has(key), hintPath, 'повтор уровня для этой диагностики');
    seen.add(key);

    const practicePath = `${hintPath}.practiceTaskId`;
    if (hint.level === 4) {
      const practice = tasks.get(hint.practiceTaskId);
      requireValue(practice && practice !== task && practice.type === task.type, practicePath,
        'ожидается ссылка на другое задание того же типа');
    } else {
      requireValue(!Object.hasOwn(hint, 'practiceTaskId'), practicePath, 'поле доступно на уровне 4');
    }
  }
}

export function importModule(json, upgradeCatalog = new Set()) {
  requireValue(typeof json === 'string' && new TextEncoder().encode(json).length <= maxBytes,
    '$', 'ожидается JSON размером до 256 КиБ');
  let module;
  try {
    module = JSON.parse(json);
  } catch {
    throw new ModuleImportError('$', 'повреждённый JSON');
  }

  fields(module, '$', ['schemaVersion', 'id', 'version', 'title', 'missions', 'lessons', 'tasks', 'rewards']);
  requireValue(module.schemaVersion === 1, '$.schemaVersion', 'неподдерживаемая версия схемы');
  string(module.id, '$.id', idPattern);
  string(module.version, '$.version', /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  string(module.title, '$.title');

  const missions = collection(module.missions, '$.missions', ['title', 'lessonIds', 'rewardIds'], 1, ['dialogues']);
  const lessons = collection(module.lessons, '$.lessons', ['title', 'taskIds']);
  const tasks = collection(module.tasks, '$.tasks', ['type', 'prompt', 'params', 'hintSteps']);
  const rewards = collection(module.rewards, '$.rewards', ['kind', 'catalogId'], 0);

  for (const [index, mission] of [...missions.values()].entries()) {
    const path = `$.missions[${index}]`;
    string(mission.title, `${path}.title`);
    if (Object.hasOwn(mission, 'dialogues')) {
      array(mission.dialogues, `${path}.dialogues`, 1);
      for (const [i, line] of mission.dialogues.entries()) {
        const linePath = `${path}.dialogues[${i}]`;
        fields(line, linePath, ['at', 'speaker', 'text']);
        requireValue(['intro', 'completion'].includes(line.at), `${linePath}.at`, 'неизвестный момент диалога');
        requireValue(line.speaker === 'mechanic', `${linePath}.speaker`, 'неизвестный персонаж');
        string(line.text, `${linePath}.text`);
      }
    }
    references(mission.lessonIds, `${path}.lessonIds`, lessons, 1);
    references(mission.rewardIds, `${path}.rewardIds`, rewards, 0);
  }
  for (const [index, lesson] of [...lessons.values()].entries()) {
    const path = `$.lessons[${index}]`;
    string(lesson.title, `${path}.title`);
    references(lesson.taskIds, `${path}.taskIds`, tasks, 1);
  }
  for (const [index, task] of [...tasks.values()].entries()) {
    validateTask(task, `$.tasks[${index}]`, tasks);
  }
  for (const [index, reward] of [...rewards.values()].entries()) {
    const path = `$.rewards[${index}]`;
    requireValue(reward.kind === 'unlock-upgrade', `${path}.kind`, 'неизвестный тип награды');
    requireValue(upgradeCatalog.has(reward.catalogId), `${path}.catalogId`, 'улучшение отсутствует в каталоге');
  }
  return module;
}
