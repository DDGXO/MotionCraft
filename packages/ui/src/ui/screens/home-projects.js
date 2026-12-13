import { escapeHtml, getAspectClass } from '../shared/dom-formatting.js';
import { mcInternal } from '../shared/ui-store.js';
import { enterEditor, openStoredProject } from './home-navigation.js';

export function tutorialMarkup() {
  const lessons = [
    ['icon-083.svg', 'Keyframe', 'Animation Basics & Keyframe', 'Learn how to add keyframes to animate layer position, size, rotation, and opacity.'],
    ['icon-047.svg', 'Easing', 'Speed Curve (Easing)', 'Master the Bezier curve editor, ease in/out acceleration, and bounce curves for natural motion.'],
    ['icon-066.svg', 'Effects', 'Visual Effects & Shaders', 'Apply distortion, motion blur, color grading, and lighting effects to any layer.'],
    ['icon-092.svg', 'Masking', 'Group & Masking', 'Group multiple layers for unified editing or use shapes as interactive masks.'],
    ['icon-078.svg', 'Project', 'Import & Export MotionCraft Format', 'Share your work through MotionCraft project files (.json) and online MotionCraft preset links. External presets open through the bundled preset support addon.'],
  ];
  return lessons.map(([icon, alt, title, description]) => `
    <div class="mc-tutorial-card">
      <div class="mc-tutorial-icon"><img src="/icons/${icon}" alt="${alt}"></div>
      <div class="mc-tutorial-info">
        <div class="mc-tutorial-title">${title}</div>
        <div class="mc-tutorial-desc">${description}</div>
      </div>
    </div>`).join('');
}

export function elementsMarkup() {
  return `
    <div class="mc-home-empty" style="grid-column: 1 / -1;">
      <img src="/icons/icon-121.svg" alt="Element">
      <p style="font-weight:700;color:#fff;margin-bottom:4px;">Saved Element Packages</p>
      <p>Save your favorite animations, styled text, or layer groups as Elements to use directly in any project.</p>
    </div>`;
}

// Home project search and sorting. The toolbar lives directly above the
// project grid and shares the home screen's dark input styling. Search
// matches project titles; sorting covers date, title, file size,
// resolution, and frame rate in either direction.
const SORT_FIELDS = ['date', 'title', 'size', 'resolution', 'fps'];
const SORT_STORAGE_KEY = 'mc-home-project-sort';

const projectView = {
  projects: null,
  query: '',
  sort: 'date',
  direction: 'desc',
  lastLogKey: '',
};

function restoreSortPreference() {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_STORAGE_KEY) || 'null');
    if (saved && SORT_FIELDS.includes(saved.sort)) {
      projectView.sort = saved.sort;
      projectView.direction = saved.direction === 'asc' ? 'asc' : 'desc';
    }
  } catch { /* a blocked or broken store keeps the date default */ }
}

function saveSortPreference() {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify({
      sort: projectView.sort,
      direction: projectView.direction,
    }));
  } catch { /* sorting still works for this visit */ }
}

export function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB'];
  let size = value / 1024;
  let unit = units[0];
  for (let index = 1; index < units.length && size >= 1024; index++) {
    size /= 1024;
    unit = units[index];
  }
  return `${size >= 10 ? size.toFixed(0) : size.toFixed(1)} ${unit}`;
}

function projectTitle(project) {
  return String(project.name || project.id || 'Untitled Project');
}

function normalizeTitle(text) {
  return String(text).normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sortValue(project, field) {
  switch (field) {
    case 'title': return normalizeTitle(projectTitle(project));
    case 'size': return Number(project.sizeBytes) || 0;
    case 'resolution':
      return (Number(project.width) || 0) * (Number(project.height) || 0);
    case 'fps': return Number(project.fps) || 0;
    case 'date':
    default:
      return Number(project.updatedAt) || Number(project.lastSeen) || 0;
  }
}

function compareProjects(a, b) {
  const valueA = sortValue(a, projectView.sort);
  const valueB = sortValue(b, projectView.sort);
  let result = typeof valueA === 'string'
    ? valueA.localeCompare(valueB, undefined, { numeric: true })
    : valueA - valueB;
  if (projectView.direction === 'desc') result = -result;
  if (result !== 0) return result;
  // Deterministic ties: resolution falls back to width, then every field
  // falls back to title and newest first so equal cards never shuffle.
  if (projectView.sort === 'resolution') {
    const widthDiff = (Number(b.width) || 0) - (Number(a.width) || 0);
    if (widthDiff !== 0) {
      return projectView.direction === 'desc' ? widthDiff : -widthDiff;
    }
  }
  const titleDiff = normalizeTitle(projectTitle(a))
    .localeCompare(normalizeTitle(projectTitle(b)), undefined, { numeric: true });
  if (titleDiff !== 0) return titleDiff;
  return sortValue(b, 'date') - sortValue(a, 'date');
}

function visibleProjects() {
  const projects = projectView.projects || [];
  const query = normalizeTitle(projectView.query);
  const filtered = query
    ? projects.filter((project) => normalizeTitle(projectTitle(project)).includes(query))
    : [...projects];
  return filtered.sort(compareProjects);
}

function directionLabel() {
  const labels = {
    date: ['Oldest first', 'Newest first'],
    title: ['A to Z', 'Z to A'],
    size: ['Smallest first', 'Largest first'],
    resolution: ['Lowest first', 'Highest first'],
    fps: ['Lowest first', 'Highest first'],
  };
  const [ascending, descending] = labels[projectView.sort] || labels.date;
  return projectView.direction === 'asc' ? ascending : descending;
}

function ensureProjectTools(container) {
  let tools = document.getElementById('mc-home-project-tools');
  if (tools) return tools;
  restoreSortPreference();
  tools = document.createElement('div');
  tools.id = 'mc-home-project-tools';
  tools.className = 'mc-home-project-tools';
  tools.innerHTML = `
    <div class="mc-home-search-wrap">
      <svg class="mc-home-search-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/>
        <path d="m20 20-3.8-3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <input id="mc-home-project-search" class="mc-home-search-input" type="search"
        placeholder="Search projects by title" aria-label="Search projects by title"
        autocomplete="off" autocapitalize="off" spellcheck="false">
      <button id="mc-home-project-search-clear" class="mc-home-search-clear"
        type="button" aria-label="Clear search" title="Clear search" hidden>&times;</button>
    </div>
    <label class="mc-home-sort-wrap">
      <span>Sort</span>
      <select id="mc-home-project-sort" class="mc-home-sort-select" aria-label="Sort projects">
        <option value="date">Date</option>
        <option value="title">Title</option>
        <option value="size">File size</option>
        <option value="resolution">Resolution</option>
        <option value="fps">FPS</option>
      </select>
    </label>
    <button id="mc-home-project-sort-direction" class="mc-home-sort-direction"
      type="button" aria-label="Toggle sort direction"></button>
    <span id="mc-home-project-count" class="mc-home-project-count" aria-live="polite"></span>`;
  const content = container.closest('.mc-home-content') || container.parentElement;
  content?.parentElement?.insertBefore(tools, content);

  const search = tools.querySelector('#mc-home-project-search');
  const clear = tools.querySelector('#mc-home-project-search-clear');
  const sort = tools.querySelector('#mc-home-project-sort');
  const direction = tools.querySelector('#mc-home-project-sort-direction');
  sort.value = projectView.sort;

  search.addEventListener('input', () => {
    projectView.query = search.value;
    renderHomeProjects();
  });
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value) return;
    search.value = '';
    projectView.query = '';
    renderHomeProjects();
  });
  clear.addEventListener('click', () => {
    search.value = '';
    projectView.query = '';
    renderHomeProjects();
    search.focus();
  });
  sort.addEventListener('change', () => {
    projectView.sort = SORT_FIELDS.includes(sort.value) ? sort.value : 'date';
    // Title reads naturally A to Z; every other field leads with the
    // newest, largest, or highest project.
    projectView.direction = projectView.sort === 'title' ? 'asc' : 'desc';
    saveSortPreference();
    renderHomeProjects();
  });
  direction.addEventListener('click', () => {
    projectView.direction = projectView.direction === 'asc' ? 'desc' : 'asc';
    saveSortPreference();
    renderHomeProjects();
  });
  console.log(
    `[HOME] project search ready (sort=${projectView.sort} ${projectView.direction})`,
  );
  return tools;
}

function syncProjectTools(shown, total) {
  const clear = document.getElementById('mc-home-project-search-clear');
  if (clear) clear.hidden = !projectView.query;
  const sort = document.getElementById('mc-home-project-sort');
  if (sort && sort.value !== projectView.sort) sort.value = projectView.sort;
  const direction = document.getElementById('mc-home-project-sort-direction');
  if (direction) {
    const label = directionLabel();
    direction.textContent = `${projectView.direction === 'asc' ? '↑' : '↓'} ${label}`;
    direction.title = `Sort direction: ${label}. Activate to reverse.`;
  }
  const count = document.getElementById('mc-home-project-count');
  if (count) {
    count.textContent = shown === total
      ? `${total} project${total === 1 ? '' : 's'}`
      : `${shown} of ${total} projects`;
  }
}

function projectCard(project) {
  const card = document.createElement('div');
  card.className = 'mc-project-card';
  card.dataset.projectId = project.id;
  const title = projectTitle(project);
  const updated = project.updatedAt
    ? new Date(project.updatedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Just now';
  const width = project.width || 720;
  const height = project.height || 1280;
  const fps = Number(project.fps) || 30;
  const size = formatFileSize(project.sizeBytes);
  const qualityLabel = height >= 1080 ? '1080p FHD' : height >= 720 ? '720p HD' : `${height}p`;
  const preview = project.thumb
    ? `<img src="${project.thumb}" alt="Thumb" loading="lazy">`
    : `<div class="mc-project-thumb-placeholder">
         <img src="/icons/icon-122.svg" alt="Project">
       </div>`;
  card.innerHTML = `
    <div class="mc-project-thumb">
      <div class="mc-project-canvas-preview ratio-${getAspectClass(width, height)}">${preview}</div>
      <span class="mc-project-thumb-tag">${qualityLabel}</span>
    </div>
    <div class="mc-project-meta">
      <div class="mc-project-name" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
      <div class="mc-project-details">${project.hasPassword ? '🔒 ' : ''}${width}×${height} • ${fps} fps • ${size}</div>
      <div class="mc-project-details-row">
        <div class="mc-project-details">${updated}</div>
        <button class="mc-project-del" title="Delete Project" data-id="${project.id}">
          <img src="/icons/icon-049.svg" alt="Delete">
        </button>
      </div>
    </div>`;
  card.addEventListener('click', (event) => {
    if (!event.target.closest('.mc-project-del')) openProjectById(project.id);
  });
  card.querySelector('.mc-project-del')?.addEventListener('click', async (event) => {
    event.stopPropagation();
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
    try {
      await fetch(`/api/project/${project.id}`, { method: 'DELETE' });
      loadHomeProjects();
    } catch {}
  });
  return card;
}

function renderHomeProjects() {
  const container = document.getElementById('mc-home-project-list');
  if (!container || !projectView.projects) return;
  ensureProjectTools(container);
  const total = projectView.projects.length;
  const shown = visibleProjects();
  syncProjectTools(shown.length, total);

  const logKey = `${projectView.query}|${projectView.sort}|${projectView.direction}|${shown.length}/${total}`;
  if (logKey !== projectView.lastLogKey) {
    projectView.lastLogKey = logKey;
    console.log(
      `[HOME] projects view: search="${projectView.query}" `
      + `sort=${projectView.sort} ${projectView.direction} `
      + `showing ${shown.length}/${total}`
      + (shown.length ? ` first="${projectTitle(shown[0])}"` : ''),
    );
  }

  if (!total) {
    container.innerHTML = `
      <div class="mc-home-empty" style="grid-column: 1 / -1;">
        <img src="/icons/icon-122.svg" alt="Empty">
        <p>No projects yet.<br>Tap the <strong>+</strong> button below to create a new project.</p>
      </div>`;
    return;
  }
  if (!shown.length) {
    container.innerHTML = `
      <div class="mc-home-empty" style="grid-column: 1 / -1;">
        <img src="/icons/icon-122.svg" alt="No matches">
        <p>No projects match &ldquo;${escapeHtml(projectView.query.trim())}&rdquo;.</p>
        <button class="mc-home-clear-search-btn" type="button">Clear search</button>
      </div>`;
    container.querySelector('.mc-home-clear-search-btn')?.addEventListener('click', () => {
      const search = document.getElementById('mc-home-project-search');
      if (search) search.value = '';
      projectView.query = '';
      renderHomeProjects();
      search?.focus();
    });
    return;
  }
  container.replaceChildren(...shown.map(projectCard));
}

export async function loadHomeProjects() {
  const container = document.getElementById('mc-home-project-list');
  if (!container) return;
  ensureProjectTools(container);
  container.className = 'mc-project-grid';
  if (!projectView.projects) {
    container.innerHTML = '<div style="grid-column: 1 / -1; padding:30px; text-align:center; color:#8c93a7;">Loading projects...</div>';
  }
  try {
    const response = await fetch('/api/projects');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    projectView.projects = (await response.json()).projects || [];
    console.log(`[HOME] loaded ${projectView.projects.length} projects`);
    renderHomeProjects();
  } catch (error) {
    container.innerHTML = `<div style="grid-column: 1 / -1; padding:30px; text-align:center; color:#ff8a8a;">Failed to load projects: ${error.message}</div>`;
  }
}

export async function openProjectById(id) {
  enterEditor();
  if (history.pushState && location.pathname !== `/project/${id}`) {
    history.pushState({ projectId: id }, '', `/project/${id}`);
  }
  await openStoredProject(id);
  mcInternal.fitCanvas?.();
}
