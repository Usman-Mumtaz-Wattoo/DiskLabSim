/**
 * DiskLab — Shared UI behaviors (theme toggle, mobile nav, interactive hero trace preview).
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
    const tooltip = document.getElementById('viz-floating-tooltip');
    if (!previewSvg || !pills.length) return;

    let cachedByAlgo = null;
    const svgNS = 'http://www.w3.org/2000/svg';

    function createEl(tag, attrs) {
      const el = document.createElementNS(svgNS, tag);
      if (attrs) {
        Object.keys(attrs).forEach(function (k) {
          el.setAttribute(k, String(attrs[k]));
        });
      }
      return el;
    }

    function showTip(evt, lines) {
      if (!tooltip) return;
      while (tooltip.firstChild) {
        tooltip.removeChild(tooltip.firstChild);
      }
      lines.forEach(function (txt, idx) {
        const div = document.createElement('div');
        div.textContent = txt;
        if (idx === 0) {
          div.style.fontWeight = '600';
          div.style.color = 'var(--text-primary)';
          div.style.marginBottom = '2px';
        } else {
          div.style.color = 'var(--text-secondary)';
        }
        tooltip.appendChild(div);
      });
      tooltip.hidden = false;
      const left = Math.max(8, Math.min(window.innerWidth - 260, evt.clientX + 12));
      const top = Math.max(8, Math.min(window.innerHeight - 90, evt.clientY + 12));
      tooltip.style.left = left + 'px';
      tooltip.style.top = top + 'px';
    }

    function hideTip() {
      if (tooltip) tooltip.hidden = true;
    }

    function renderPreview(sim) {
      if (!sim) return;
      while (previewSvg.firstChild) {
        previewSvg.removeChild(previewSvg.firstChild);
      }

      const left = 40;
      const right = 474;
      const top = 30;
      const bottom = 212;
      const width = right - left;
      const height = bottom - top;
      const maxCyl = Math.max(1, sim.max_cylinder || 199);

      const xFor = function (cyl) {
        return left + (cyl / maxCyl) * width;
      };

      const steps = sim.steps || [];
      const totalSteps = Math.max(1, steps.length);
      const yForStep = function (stepNum) {
        return top + (stepNum / totalSteps) * height;
      };

      // Subtle vertical cylinder grid lines (0, 50, 100, 150, 199)
      [0, 50, 100, 150, maxCyl].forEach(function (cyl, idx) {
        const x = xFor(cyl);
        previewSvg.appendChild(
          createEl('line', {
            x1: x,
            y1: top,
            x2: x,
            y2: bottom,
            stroke: idx === 0 || idx === 4 ? 'var(--viz-grid-major)' : 'var(--viz-grid)',
            'stroke-width': 1,
            'stroke-dasharray': idx === 0 || idx === 4 ? '' : '3 3',
          })
        );
        const tickTxt = createEl('text', {
          x: x,
          y: bottom + 18,
          fill: 'var(--viz-axis-text)',
          'font-size': 10,
          'font-family': 'var(--font-mono)',
          'text-anchor': 'middle',
        });
        tickTxt.textContent = String(cyl);
        previewSvg.appendChild(tickTxt);
      });

      // Horizontal step grid lines + step labels
      for (let s = 0; s <= totalSteps; s += 1) {
        const y = yForStep(s);
        previewSvg.appendChild(
          createEl('line', {
            x1: left,
            y1: y,
            x2: right,
            y2: y,
            stroke: s === 0 || s === totalSteps ? 'var(--viz-grid-major)' : 'var(--viz-grid)',
            'stroke-width': 1,
          })
        );
        if (s === 0 || s % 2 === 0 || s === totalSteps) {
          const yLbl = createEl('text', {
            x: left - 8,
            y: y + 3.5,
            fill: 'var(--viz-axis-text)',
            'font-size': 9.5,
            'font-family': 'var(--font-mono)',
            'text-anchor': 'end',
          });
          yLbl.textContent = s === 0 ? 'Start' : 'S' + s;
          previewSvg.appendChild(yLbl);
        }
      }

      // Trajectory segments colored by Python step_type
      steps.forEach(function (step, idx) {
        const attrs = {
          x1: xFor(step.from_cylinder),
          y1: yForStep(idx),
          x2: xFor(step.to_cylinder),
          y2: yForStep(idx + 1),
          'stroke-width': 2.2,
          'stroke-linecap': 'round',
        };
        if (step.step_type === 'boundary') {
          attrs.stroke = 'var(--warning)';
          attrs['stroke-dasharray'] = '5 4';
        } else if (step.step_type === 'wrap') {
          attrs.stroke = 'var(--info)';
          attrs['stroke-dasharray'] = '5 4';
        } else {
          attrs.stroke = 'var(--accent)';
        }
        previewSvg.appendChild(createEl('line', attrs));
      });

      // Initial Head Node + label
      const startX = xFor(sim.initial_head);
      const startGroup = createEl('g', { style: 'cursor:pointer' });
      startGroup.appendChild(
        createEl('circle', {
          cx: startX,
          cy: top,
          r: 4.5,
          fill: 'var(--text-muted)',
          stroke: 'var(--viz-node-bg)',
          'stroke-width': 1.5,
        })
      );
      const startLbl = createEl('text', {
        x: startX,
        y: top - 9,
        fill: 'var(--text-primary)',
        'font-size': 10,
        'font-weight': 600,
        'font-family': 'var(--font-mono)',
        'text-anchor': 'middle',
      });
      startLbl.textContent = String(sim.initial_head);
      startGroup.appendChild(startLbl);
      startGroup.addEventListener('mousemove', function (e) {
        showTip(e, ['Initial Head: Cylinder ' + sim.initial_head, sim.algorithm + ' starting position']);
      });
      startGroup.addEventListener('mouseleave', hideTip);
      previewSvg.appendChild(startGroup);

      // Step destination nodes + coordinate labels
      steps.forEach(function (step, idx) {
        const cx = xFor(step.to_cylinder);
        const cy = yForStep(idx + 1);
        const isLast = idx === steps.length - 1;
        const fillCol = !step.services_request
          ? step.step_type === 'boundary'
            ? 'var(--warning)'
            : 'var(--info)'
          : isLast
          ? 'var(--success)'
          : 'var(--accent)';

        const g = createEl('g', { style: 'cursor:pointer' });
        g.appendChild(
          createEl('circle', {
            cx: cx,
            cy: cy,
            r: isLast ? 4.8 : 3.8,
            fill: fillCol,
            stroke: 'var(--viz-node-bg)',
            'stroke-width': 1.4,
          })
        );

        const lbl = createEl('text', {
          x: cx > right - 34 ? cx - 8 : cx + 8,
          y: cy + 3.5,
          fill: 'var(--text-primary)',
          'font-size': 9.8,
          'font-weight': 600,
          'font-family': 'var(--font-mono)',
          'text-anchor': cx > right - 34 ? 'end' : 'start',
        });
        lbl.textContent = String(step.to_cylinder);
        g.appendChild(lbl);

        g.addEventListener('mousemove', function (e) {
          showTip(e, [
            'Step ' + step.step + ': ' + step.from_cylinder + ' → ' + step.to_cylinder,
            step.action_label + ' · +' + step.distance + ' cyl (Total: ' + step.cumulative_distance + ' cyl)',
          ]);
        });
        g.addEventListener('mouseleave', hideTip);
        previewSvg.appendChild(g);
      });

      if (totalEl) {
        totalEl.textContent = sim.total_head_movement + ' cylinders (' + sim.algorithm + ')';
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
