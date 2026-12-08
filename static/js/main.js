/**
 * DiskLab — Shared UI behaviors (Obsidian/Light theme toggle, mobile nav, hero preview).
 */

(function () {
  'use strict';

  const THEME_STORAGE_KEY = 'disklab-v2-theme';

  function syncThemeIcons(theme) {
    const sunIcon = document.getElementById('theme-icon-sun');
    const moonIcon = document.getElementById('theme-icon-moon');
    if (!sunIcon || !moonIcon) return;
    if (theme === 'light') {
      sunIcon.style.display = 'none';
      moonIcon.style.display = 'block';
    } else {
      sunIcon.style.display = 'block';
      moonIcon.style.display = 'none';
    }
  }

  function initThemeToggle() {
    const html = document.documentElement;
    const toggleBtn = document.getElementById('theme-toggle-btn');
    const initialTheme = html.getAttribute('data-theme') || 'dark';
    syncThemeIcons(initialTheme);

    if (!toggleBtn) return;
    toggleBtn.addEventListener('click', function () {
      const current = html.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', next);
      syncThemeIcons(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch (_err) {}
      window.dispatchEvent(new CustomEvent('disklab:themechange', { detail: { theme: next } }));
    });
  }

  function initMobileNav() {
    const menuBtn = document.getElementById('mobile-menu-toggle');
    const navList = document.getElementById('primary-nav-links');
    if (!menuBtn || !navList) return;

    menuBtn.addEventListener('click', function () {
      const isOpen = navList.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    document.addEventListener('click', function (evt) {
      if (!navList.classList.contains('is-open')) return;
      if (!navList.contains(evt.target) && !menuBtn.contains(evt.target)) {
        navList.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('keydown', function (evt) {
      if (evt.key === 'Escape' && navList.classList.contains('is-open')) {
        navList.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  function initHeroPreview() {
    const previewSvg = document.getElementById('hero-preview-svg');
    const pills = document.querySelectorAll('[data-preview-algo]');
    const totalEl = document.getElementById('hero-preview-total');
    const openLink = document.getElementById('hero-preview-open-link');
    if (!previewSvg || !pills.length) return;

    let cachedByAlgo = null;

    function renderPreview(sim) {
      if (!sim) return;
      const svgNS = 'http://www.w3.org/2000/svg';
      while (previewSvg.firstChild) {
        previewSvg.removeChild(previewSvg.firstChild);
      }

      const left = 36;
      const right = 444;
      const top = 34;
      const bottom = 206;
      const width = right - left;
      const height = bottom - top;
      const maxCyl = Math.max(1, sim.max_cylinder || 199);

      const xFor = function (cyl) {
        return left + (cyl / maxCyl) * width;
      };

      // Subtle horizontal grid lines
      [0, 0.25, 0.5, 0.75, 1].forEach(function (ratio, idx) {
        const line = document.createElementNS(svgNS, 'line');
        const y = top + ratio * height;
        line.setAttribute('x1', String(left));
        line.setAttribute('y1', String(y));
        line.setAttribute('x2', String(right));
        line.setAttribute('y2', String(y));
        line.setAttribute('stroke', idx === 0 ? 'var(--viz-grid-major)' : 'var(--viz-grid)');
        line.setAttribute('stroke-width', '1');
        previewSvg.appendChild(line);
      });

      // Cylinder axis ticks
      const ticks = [
        { cyl: 0, anchor: 'start', color: 'var(--viz-axis-text)' },
        { cyl: sim.initial_head, anchor: 'middle', color: 'var(--accent-soft)' },
        { cyl: Math.round(maxCyl / 2), anchor: 'middle', color: 'var(--viz-axis-text)' },
        { cyl: maxCyl, anchor: 'end', color: 'var(--viz-axis-text)' },
      ];
      ticks.forEach(function (t) {
        const txt = document.createElementNS(svgNS, 'text');
        txt.setAttribute('x', String(xFor(t.cyl)));
        txt.setAttribute('y', '20');
        txt.setAttribute('fill', t.color);
        txt.setAttribute('font-size', '11');
        txt.setAttribute('font-family', 'var(--font-mono)');
        txt.setAttribute('text-anchor', t.anchor);
        txt.textContent = String(t.cyl);
        previewSvg.appendChild(txt);
      });

      const steps = sim.steps || [];
      const totalSteps = Math.max(1, steps.length);
      const yForStep = function (stepNum) {
        return top + (stepNum / totalSteps) * height;
      };

      // Trajectory segments encoded by Python step_type
      steps.forEach(function (step, idx) {
        const seg = document.createElementNS(svgNS, 'line');
        seg.setAttribute('x1', String(xFor(step.from_cylinder)));
        seg.setAttribute('y1', String(yForStep(idx)));
        seg.setAttribute('x2', String(xFor(step.to_cylinder)));
        seg.setAttribute('y2', String(yForStep(idx + 1)));
        seg.setAttribute('stroke-width', '2.4');
        seg.setAttribute('stroke-linecap', 'round');

        if (step.step_type === 'boundary') {
          seg.setAttribute('stroke', 'var(--warning)');
          seg.setAttribute('stroke-dasharray', '5 4');
        } else if (step.step_type === 'wrap') {
          seg.setAttribute('stroke', 'var(--info)');
          seg.setAttribute('stroke-dasharray', '5 4');
        } else {
          seg.setAttribute('stroke', 'var(--accent)');
        }
        previewSvg.appendChild(seg);
      });

      // Start node (soft lavender)
      const startDot = document.createElementNS(svgNS, 'circle');
      startDot.setAttribute('cx', String(xFor(sim.initial_head)));
      startDot.setAttribute('cy', String(top));
      startDot.setAttribute('r', '5');
      startDot.setAttribute('fill', 'var(--accent-soft)');
      previewSvg.appendChild(startDot);

      // Step destination nodes (emerald completed, champagne final head)
      steps.forEach(function (step, idx) {
        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(xFor(step.to_cylinder)));
        dot.setAttribute('cy', String(yForStep(idx + 1)));
        dot.setAttribute('r', idx === steps.length - 1 ? '4.8' : '3.8');
        if (!step.services_request) {
          dot.setAttribute('fill', step.step_type === 'boundary' ? 'var(--warning)' : 'var(--info)');
        } else if (idx === steps.length - 1) {
          dot.setAttribute('fill', 'var(--highlight)');
        } else {
          dot.setAttribute('fill', 'var(--success)');
        }
        previewSvg.appendChild(dot);
      });

      if (totalEl) {
        totalEl.textContent = sim.total_head_movement + ' cylinders';
      }
      if (openLink) {
        openLink.setAttribute('href', '/simulator?algorithm=' + encodeURIComponent(sim.algorithm));
      }
    }

    fetch('/api/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        disk_size: 200,
        head_position: 53,
        requests: [98, 183, 37, 122, 14, 124, 65, 67],
        direction: 'right',
      }),
    })
      .then(function (res) {
        return res.ok ? res.json() : null;
      })
      .then(function (data) {
        if (data && data.results_by_algorithm) {
          cachedByAlgo = data.results_by_algorithm;
          renderPreview(cachedByAlgo.SSTF);
        }
      })
      .catch(function () {});

    pills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        const algo = pill.getAttribute('data-preview-algo');
        pills.forEach(function (p) {
          const active = p === pill;
          p.classList.toggle('is-active', active);
          p.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (cachedByAlgo && cachedByAlgo[algo]) {
          renderPreview(cachedByAlgo[algo]);
        } else if (openLink) {
          openLink.setAttribute('href', '/simulator?algorithm=' + encodeURIComponent(algo));
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initThemeToggle();
    initMobileNav();
    initHeroPreview();
  });
})();
