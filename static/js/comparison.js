/**
 * DiskLab — Algorithm Comparison Dashboard Controller.
 *
 * Renders:
 * 1. Interactive queue chips & randomize/clear controls
 * 2. Benchmark Results highlight cards & compact performance ranking table
 * 3. Ranked Horizontal Bar Chart (Chart.js with native SVG horizontal bar fallback)
 * 4. Live Trajectory Comparison & Inspection widget (DiskVisualizer)
 * 5. Workload Behavior & OS Scheduling Trade-Off Analysis
 */

(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function parseExamples() {
    const el = document.getElementById('predefined-examples-json');
    if (!el || !el.textContent) return [];
    try {
      return JSON.parse(el.textContent);
    } catch (_err) {
      return [];
    }
  }

  function validateCompareInputs(rawDisk, rawHead, rawReqs, direction) {
    const diskStr = String(rawDisk).trim();
    if (!/^-?\d+$/.test(diskStr)) {
      return { ok: false, error: 'Disk size must be a positive integer.' };
    }
    const diskSize = Number.parseInt(diskStr, 10);
    if (diskSize < 1 || diskSize > 100000) {
      return { ok: false, error: 'Disk size must be between 1 and 100,000 cylinders.' };
    }
    const maxCyl = diskSize - 1;

    const headStr = String(rawHead).trim();
    if (!/^-?\d+$/.test(headStr)) {
      return { ok: false, error: 'Initial head position must be an integer.' };
    }
    const headPos = Number.parseInt(headStr, 10);
    if (headPos < 0 || headPos > maxCyl) {
      return {
        ok: false,
        error: 'Initial head (' + headPos + ') must be between 0 and ' + maxCyl + '.',
      };
    }

    const reqText = String(rawReqs);
    const parsedReqs = [];
    if (reqText.trim() !== '') {
      const tokens = reqText.split(',');
      for (let i = 0; i < tokens.length; i += 1) {
        const piece = tokens[i].trim();
        if (!piece) {
          return {
            ok: false,
            error: 'Request queue contains an empty item at position ' + (i + 1) + '.',
          };
        }
        if (!/^-?\d+$/.test(piece)) {
          return {
            ok: false,
            error: "Invalid cylinder value '" + piece + "' at position " + (i + 1) + '.',
          };
        }
        const cyl = Number.parseInt(piece, 10);
        if (cyl < 0 || cyl > maxCyl) {
          return {
            ok: false,
            error:
              'Request #' + (i + 1) + ' (' + cyl + ') exceeds cylinder bounds 0 to ' + maxCyl + '.',
          };
        }
        parsedReqs.push(cyl);
      }
    }

    return {
      ok: true,
      payload: {
        disk_size: diskSize,
        head_position: headPos,
        requests: parsedReqs,
        direction: direction || 'right',
      },
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('comparison-form');
    if (!form) return;

    const examples = parseExamples();
    const diskInput = document.getElementById('cmp-disk-size');
    const headInput = document.getElementById('cmp-head-pos');
    const reqInput = document.getElementById('cmp-requests');
    const dirSelect = document.getElementById('cmp-direction');
    const compareBtn = document.getElementById('btn-run-compare');
    const rangeHint = document.getElementById('cmp-range-hint');
    const chipsContainer = document.getElementById('cmp-queue-chips');
    const reqCountTag = document.getElementById('cmp-req-count-tag');

    const randomBtn = document.getElementById('btn-cmp-random');
    const clearBtn = document.getElementById('btn-cmp-clear');
    const exampleSelect = document.getElementById('cmp-example-select');
    const loadPresetBtn = document.getElementById('btn-cmp-load-example');

    const alertBox = document.getElementById('cmp-alert');
    const alertText = document.getElementById('cmp-alert-text');

    const chartCanvas = document.getElementById('comparison-chart-canvas');
    const chartFallback = document.getElementById('comparison-chart-fallback');
    const rankingTbody = document.getElementById('cmp-ranking-tbody');
    const inspectorTabs = document.querySelectorAll('[data-inspect-algo]');

    let chartInstance = null;
    let latestComparison = null;
    let selectedInspectAlgo = 'SSTF';

    const inspectorViz = new window.DiskLabViz.DiskVisualizer(
      document.getElementById('cmp-viz-svg'),
      {}
    );

    function showAlert(msg) {
      alertText.textContent = msg;
      alertBox.hidden = false;
    }

    function clearAlert() {
      alertBox.hidden = true;
      alertText.textContent = '';
    }

    function syncQueueChipsAndHints() {
      const ds = Number.parseInt(diskInput.value, 10);
      if (rangeHint && Number.isInteger(ds) && ds >= 1) {
        rangeHint.textContent = '0–' + (ds - 1);
      }

      const raw = String(reqInput.value || '').trim();
      const tokens = raw
        ? raw
            .split(',')
            .map(function (s) {
              return s.trim();
            })
            .filter(function (s) {
              return s.length > 0;
            })
        : [];

      if (reqCountTag) {
        reqCountTag.textContent = tokens.length + (tokens.length === 1 ? ' item' : ' items');
      }

      if (chipsContainer) {
        while (chipsContainer.firstChild) {
          chipsContainer.removeChild(chipsContainer.firstChild);
        }
        const previewSlice = tokens.slice(0, 14);
        previewSlice.forEach(function (tok) {
          const span = document.createElement('span');
          span.className = 'queue-chip';
          span.textContent = tok;
          chipsContainer.appendChild(span);
        });
        if (tokens.length > 14) {
          const more = document.createElement('span');
          more.className = 'queue-chip';
          more.textContent = '+' + (tokens.length - 14) + ' more';
          chipsContainer.appendChild(more);
        }
      }
    }

    function barColorForRank(rank, isWorst) {
      if (rank === 1) return '#D97706'; // Amber #1 Best
      if (rank === 2) return '#5B4FE9'; // Indigo #2
      if (rank === 3 && !isWorst) return '#06B6D4'; // Cyan #3
      return '#4F46E5'; // Royal Indigo #4
    }

    function renderFallbackHorizontalSvgChart(ranking, highestVal) {
      chartCanvas.style.display = 'none';
      chartFallback.hidden = false;
      while (chartFallback.firstChild) {
        chartFallback.removeChild(chartFallback.firstChild);
      }

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 520 310');
      svg.setAttribute('class', 'preview-svg');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'Horizontal bar chart of total head movement by algorithm');

      const left = 72;
      const right = 432;
      const top = 20;
      const bottom = 266;
      const width = right - left;
      const height = bottom - top;
      const maxMovement = Math.max(1, highestVal);

      [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
        const x = left + t * width;
        const gridLine = document.createElementNS(SVG_NS, 'line');
        gridLine.setAttribute('x1', String(x));
        gridLine.setAttribute('y1', String(top));
        gridLine.setAttribute('x2', String(x));
        gridLine.setAttribute('y2', String(bottom));
        gridLine.setAttribute('stroke', t === 0 ? 'var(--viz-grid-major)' : 'var(--viz-grid)');
        gridLine.setAttribute('stroke-width', '1');
        svg.appendChild(gridLine);

        const xLbl = document.createElementNS(SVG_NS, 'text');
        xLbl.setAttribute('x', String(x));
        xLbl.setAttribute('y', String(bottom + 18));
        xLbl.setAttribute('fill', 'var(--viz-axis-text)');
        xLbl.setAttribute('font-size', '10.5');
        xLbl.setAttribute('font-family', 'var(--font-mono)');
        xLbl.setAttribute('text-anchor', 'middle');
        xLbl.textContent = String(Math.round(t * maxMovement));
        svg.appendChild(xLbl);
      });

      const slotH = height / Math.max(1, ranking.length);
      const barH = Math.min(40, slotH * 0.58);

      ranking.forEach(function (row, idx) {
        const val = row.total_head_movement;
        const bw = maxMovement === 0 ? 4 : Math.max(4, (val / maxMovement) * width);
        const cy = top + slotH * (idx + 0.5);
        const by = cy - barH / 2;
        const fillCol = barColorForRank(row.rank, val === highestVal);

        const yLbl = document.createElementNS(SVG_NS, 'text');
        yLbl.setAttribute('x', String(left - 10));
        yLbl.setAttribute('y', String(cy + 4));
        yLbl.setAttribute('fill', 'var(--text-primary)');
        yLbl.setAttribute('font-size', '11');
        yLbl.setAttribute('font-weight', '600');
        yLbl.setAttribute('font-family', 'var(--font-mono)');
        yLbl.setAttribute('text-anchor', 'end');
        yLbl.textContent = row.algorithm;
        svg.appendChild(yLbl);

        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(left));
        rect.setAttribute('y', String(by));
        rect.setAttribute('width', String(bw));
        rect.setAttribute('height', String(barH));
        rect.setAttribute('rx', '6');
        rect.setAttribute('fill', fillCol);
        rect.style.cursor = 'pointer';
        rect.addEventListener('click', function () {
          selectInspectorAlgorithm(row.algorithm);
        });
        svg.appendChild(rect);

        const valTxt = document.createElementNS(SVG_NS, 'text');
        valTxt.setAttribute('x', String(left + bw + 8));
        valTxt.setAttribute('y', String(cy + 4));
        valTxt.setAttribute('fill', 'var(--text-primary)');
        valTxt.setAttribute('font-size', '11');
        valTxt.setAttribute('font-weight', '700');
        valTxt.setAttribute('font-family', 'var(--font-mono)');
        valTxt.textContent = val + ' cyl (#' + row.rank + (row.rank === 1 ? ' Best' : '') + ')';
        svg.appendChild(valTxt);
      });

      chartFallback.appendChild(svg);
    }

    function renderBarChart(data) {
      const ranking = data.ranking || [];
      const highestVal = data.highest_movement.total_head_movement;

      if (typeof window.Chart === 'undefined') {
        renderFallbackHorizontalSvgChart(ranking, highestVal);
        return;
      }

      chartFallback.hidden = true;
      chartCanvas.style.display = 'block';

      const mainEl = document.getElementById('main-content') || document.documentElement;
      const styles = getComputedStyle(mainEl);
      const axisColor = styles.getPropertyValue('--viz-axis-text').trim() || '#475569';
      const gridColor = styles.getPropertyValue('--viz-grid').trim() || 'rgba(15,23,42,0.07)';
      const textPrimary = styles.getPropertyValue('--text-primary').trim() || '#0F172A';
      const textMuted = styles.getPropertyValue('--text-muted').trim() || '#64748B';
      const bestTextCol = styles.getPropertyValue('--kpi-best-text').trim() || '#B45309';
      const tooltipBg = styles.getPropertyValue('--surface-elevated').trim() || '#FFFFFF';
      const tooltipBorder = styles.getPropertyValue('--border-strong').trim() || '#CBD5E1';

      const labels = ranking.map(function (r) {
        return r.algorithm;
      });
      const values = ranking.map(function (r) {
        return r.total_head_movement;
      });
      const bgColors = ranking.map(function (r) {
        return barColorForRank(r.rank, r.total_head_movement === highestVal);
      });

      if (chartInstance) {
        chartInstance.destroy();
      }

      const valueLabelsPlugin = {
        id: 'disklabBarValueLabels',
        afterDatasetsDraw: function (chart) {
          const ctx = chart.ctx;
          const meta = chart.getDatasetMeta(0);
          ctx.save();
          ctx.textBaseline = 'middle';
          meta.data.forEach(function (bar, i) {
            const row = ranking[i];
            if (!row) return;
            const xPos = bar.x + 8;
            const yPos = bar.y;
            ctx.font = '700 12px "JetBrains Mono", monospace';
            ctx.fillStyle = textPrimary;
            ctx.fillText(row.total_head_movement + ' cyl', xPos, yPos - 6);
            ctx.font = '500 10.5px Inter, sans-serif';
            ctx.fillStyle = row.rank === 1 ? bestTextCol : textMuted;
            const tag = row.rank === 1 ? '#1 Best' : '#' + row.rank + (row.total_head_movement === highestVal ? ' Worst' : '');
            ctx.fillText(tag, xPos, yPos + 8);
          });
          ctx.restore();
        },
      };

      chartInstance = new window.Chart(chartCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Total Head Movement (Cylinders)',
              data: values,
              backgroundColor: bgColors,
              borderRadius: 6,
              barThickness: 36,
            },
          ],
        },
        plugins: [valueLabelsPlugin],
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          layout: {
            padding: { right: 86 },
          },
          onClick: function (_evt, elements) {
            if (elements && elements.length > 0) {
              const idx = elements[0].index;
              if (ranking[idx]) {
                selectInspectorAlgorithm(ranking[idx].algorithm);
              }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: tooltipBg,
              titleColor: textPrimary,
              bodyColor: axisColor,
              borderColor: tooltipBorder,
              borderWidth: 1,
              padding: 10,
              callbacks: {
                label: function (ctx) {
                  return ' ' + ctx.parsed.x + ' cylinders';
                },
              },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              suggestedMax: highestVal > 0 ? Math.ceil(highestVal * 1.15) : 10,
              ticks: { color: axisColor, precision: 0 },
              grid: { color: gridColor },
              title: {
                display: true,
                text: 'cyl',
                color: axisColor,
                font: { size: 11 },
              },
            },
            y: {
              ticks: { color: textPrimary, font: { weight: '600', size: 12 } },
              grid: { display: false },
            },
          },
        },
      });
    }

    function selectInspectorAlgorithm(algoCode) {
      selectedInspectAlgo = algoCode;
      inspectorTabs.forEach(function (tab) {
        const active = tab.getAttribute('data-inspect-algo') === algoCode;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      if (!latestComparison || !latestComparison.results_by_algorithm[algoCode]) return;
      const sim = latestComparison.results_by_algorithm[algoCode];

      document.getElementById('cmp-inspect-service').textContent =
        sim.service_order.length > 0
          ? '[' + sim.initial_head + ' start] → ' + sim.service_order.join(' → ')
          : 'Empty queue (no requests serviced)';
      document.getElementById('cmp-inspect-path').textContent =
        'Physical Path: ' + sim.movement_path.join(' → ');
      document.getElementById('cmp-inspect-total').textContent =
        sim.total_head_movement + ' cyl total';
      document
        .getElementById('cmp-open-in-sim-link')
        .setAttribute('href', '/simulator?algorithm=' + encodeURIComponent(algoCode));

      inspectorViz.setData(sim, { startAtStart: false });
    }

    function renderComparisonData(data) {
      latestComparison = data;

      const bestTied = data.lowest_movement.tied_algorithms.join(', ');
      const worstTied = data.highest_movement.tied_algorithms.join(', ');

      document.getElementById('cmp-best-algo').textContent = bestTied;
      document.getElementById('cmp-best-num').textContent =
        data.lowest_movement.total_head_movement + ' cyl';
      document.getElementById('cmp-best-detail').textContent =
        'Avg ' + Number(data.lowest_movement.average_head_movement).toFixed(2) + ' cyl / request';

      document.getElementById('cmp-worst-algo').textContent = worstTied;
      document.getElementById('cmp-worst-num').textContent =
        data.highest_movement.total_head_movement + ' cyl';
      document.getElementById('cmp-worst-detail').textContent =
        'Avg ' + Number(data.highest_movement.average_head_movement).toFixed(2) + ' cyl / request';

      document.getElementById('cmp-spread-val').textContent =
        data.movement_difference + ' cyl';

      document.getElementById('cmp-exp-lowest').textContent = data.explanation.lowest_summary;
      document.getElementById('cmp-exp-highest').textContent = data.explanation.highest_summary;
      document.getElementById('cmp-exp-behavior').textContent = data.explanation.workload_behavior;
      document.getElementById('cmp-exp-tradeoff').textContent = data.explanation.tradeoff_note;

      while (rankingTbody.firstChild) {
        rankingTbody.removeChild(rankingTbody.firstChild);
      }

      data.ranking.forEach(function (row) {
        const tr = document.createElement('tr');

        const tdRank = document.createElement('td');
        const rankBadge = document.createElement('span');
        rankBadge.className = row.rank === 1 ? 'badge badge-champagne' : 'badge badge-violet';
        rankBadge.textContent = '#' + row.rank + (row.is_tie ? ' (tie)' : '');
        tdRank.appendChild(rankBadge);

        const tdAlgo = document.createElement('td');
        const codeStrong = document.createElement('strong');
        codeStrong.className = 'mono';
        codeStrong.textContent = row.algorithm;
        const fullSub = document.createElement('div');
        fullSub.style.fontSize = '0.7rem';
        fullSub.style.color = 'var(--text-muted)';
        fullSub.textContent = row.algorithm_full_name;
        tdAlgo.appendChild(codeStrong);
        tdAlgo.appendChild(fullSub);

        const tdTotal = document.createElement('td');
        tdTotal.className = 'mono num-col';
        tdTotal.textContent = row.total_head_movement + ' cyl';

        const tdAvg = document.createElement('td');
        tdAvg.className = 'mono num-col';
        tdAvg.textContent = Number(row.average_head_movement).toFixed(2);

        const tdInspect = document.createElement('td');
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'btn btn-secondary btn-sm';
        inspectBtn.style.minHeight = '1.75rem';
        inspectBtn.style.padding = '0.18rem 0.5rem';
        inspectBtn.style.fontSize = '0.72rem';
        inspectBtn.textContent = 'View Path';
        inspectBtn.addEventListener('click', function (evt) {
          evt.stopPropagation();
          selectInspectorAlgorithm(row.algorithm);
          document
            .getElementById('cmp-inspector-section')
            .scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
        tdInspect.appendChild(inspectBtn);

        tr.appendChild(tdRank);
        tr.appendChild(tdAlgo);
        tr.appendChild(tdTotal);
        tr.appendChild(tdAvg);
        tr.appendChild(tdInspect);

        tr.addEventListener('click', function () {
          selectInspectorAlgorithm(row.algorithm);
        });

        rankingTbody.appendChild(tr);
      });

      renderBarChart(data);
      selectInspectorAlgorithm(data.lowest_movement.algorithm || selectedInspectAlgo);
    }

    async function runComparison() {
      clearAlert();
      const check = validateCompareInputs(
        diskInput.value,
        headInput.value,
        reqInput.value,
        dirSelect.value
      );
      if (!check.ok) {
        showAlert(check.error);
        return;
      }

      compareBtn.disabled = true;
      try {
        const res = await fetch('/api/compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(check.payload),
        });
        const data = await res.json();
        if (!res.ok || data.status === 'error') {
          showAlert(data.error || 'Comparison failed.');
          return;
        }
        renderComparisonData(data);
      } catch (_err) {
        showAlert('Network error while executing multi-algorithm comparison.');
      } finally {
        compareBtn.disabled = false;
      }
    }

    diskInput.addEventListener('input', syncQueueChipsAndHints);
    reqInput.addEventListener('input', syncQueueChipsAndHints);

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        reqInput.value = '';
        syncQueueChipsAndHints();
        runComparison();
      });
    }

    if (randomBtn) {
      randomBtn.addEventListener('click', async function () {
        clearAlert();
        const ds = Number.parseInt(diskInput.value, 10) || 200;
        try {
          const res = await fetch('/api/random', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ disk_size: ds, count: 8 }),
          });
          const data = await res.json();
          if (res.ok && data.requests_str) {
            reqInput.value = data.requests_str;
            syncQueueChipsAndHints();
            runComparison();
          }
        } catch (_err) {
          showAlert('Unable to generate random requests.');
        }
      });
    }

    form.addEventListener('submit', function (evt) {
      evt.preventDefault();
      runComparison();
    });

    loadPresetBtn.addEventListener('click', function () {
      const found = examples.find(function (ex) {
        return ex.id === exampleSelect.value;
      });
      if (!found) return;
      diskInput.value = String(found.disk_size);
      headInput.value = String(found.head_position);
      reqInput.value = found.requests.join(', ');
      dirSelect.value = found.direction;
      syncQueueChipsAndHints();
      runComparison();
    });

    inspectorTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        selectInspectorAlgorithm(tab.getAttribute('data-inspect-algo'));
      });
    });

    window.addEventListener('disklab:themechange', function () {
      if (latestComparison) {
        renderBarChart(latestComparison);
      }
    });

    syncQueueChipsAndHints();
    runComparison();
  });
})();
