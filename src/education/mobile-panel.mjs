// On phones the workbench and its explanation have separate views.
// The desktop presentation keeps both visible.
export function panelTabs(section, helpLabel = 'Условие') {
  section.dataset.view = 'play';
  const nav = document.createElement('nav');
  nav.className = 'panel-tabs';
  nav.setAttribute('aria-label', 'Разделы задания');
  for (const [view, label] of [['play','Действие'],['help',helpLabel]]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(view === 'play'));
    button.onclick = () => {
      section.dataset.view = view;
      for (const item of nav.children) item.setAttribute('aria-pressed', String(item === button));
      section.closest('dialog').scrollTop = 0;
    };
    nav.append(button);
  }
  section.prepend(nav);
}
