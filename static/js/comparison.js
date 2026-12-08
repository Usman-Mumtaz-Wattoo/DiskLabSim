/**
 * DiskLab — Algorithm Comparison Dashboard Controller.
 *
 * Renders:
 * 1. Best / Highest / Spread KPI highlights
 * 2. Four interactive algorithm result cards
 * 3. Violet & Champagne bar chart (Chart.js with automatic native SVG fallback)
 * 4. Performance ranking table
 * 5. Workload behavior & OS fairness trade-off analysis
 * 6. Individual algorithm trajectory inspector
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

    const exampleSelect = document.getElementById('cmp-example-select');
    const loadPresetBtn = document.getElementById('btn-cmp-load-example');

    const alertBox = document.getElementById('cmp-alert');
    const alertText = document.getElementById('cmp-alert-text');

    const algoCardsGrid = document.getElementById('cmp-algo-cards-grid');
    const chartCanvas = document.getElementById('comparison-chart-canvas');
    const chartFallback = document.getElementById('comparison-chart-fallback');
    const rankingTbody = document.getElementById('cmp-ranking-tbody');
    const inspectorTabs = document.querySelectorAll('[data-inspect-algo]');

    let chartInstance = null;
    let latestComparison = null;
    let selectedInspectAlgo = 'FCFS';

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

    function renderAlgorithmCards(data) {
      if (!algoCardsGrid) return;
      while (algoCardsGrid.firstChild) {
        algoCardsGrid.removeChild(algoCardsGrid.firstChild);
      }

      const rankByAlgo = {};
      (data.ranking || []).forEach(function (r) {
        rankByAlgo[r.algorithm] = r;
      });
      const lowestVal = data.lowest_movement.total_head_movement;

      (data.results || []).forEach(function (sim) {
        const rankInfo = rankByAlgo[sim.algorithm];
        const isBest = sim.total_head_movement === lowestVal;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'cmp-algo-mini-card' + (isBest ? ' is-best' : '');
        card.setAttribute('data-mini-algo', sim.algorithm);

        const topRow = document.createElement('div');
        topRow.className = 'cmp-mini-top';

        const codeSpan = document.createElement('span');
        codeSpan.className = 'cmp-mini-code';
        codeSpan.textContent = sim.algorithm;

        const rankBadge = document.createElement('span');
        rankBadge.className = isBest ? 'badge badge-champagne' : 'badge badge-violet';
        rankBadge.textContent = rankInfo ? '#' + rankInfo.rank : '';

        topRow.appendChild(codeSpan);
        topRow.appendChild(rankBadge);

        const totalDiv = document.createElement('div');
        totalDiv.className = 'cmp-mini-total';
        totalDiv.textContent = sim.total_head_movement + ' cyl';

        const avgDiv = document.createElement('div');
        avgDiv.className = 'cmp-mini-avg';
        avgDiv.textContent = 'Avg ' + Number(sim.average_head_movement).toFixed(2) + ' / req';

        card.appendChild(topRow);
        card.appendChild(totalDiv);
        card.appendChild(avgDiv);

        card.addEventListener('click', function () {
          selectInspectorAlgorithm(sim.algorithm);
          document
            .getElementById('cmp-inspector-section')
            .scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });

        algoCardsGrid.appendChild(card);
      });
    }

    function renderFallbackSvgChart(results, lowestVal) {
      chartCanvas.style.display = 'none';
      chartFallback.hidden = false;
      while (chartFallback.firstChild) {
        chartFallback.removeChild(chartFallback.firstChild);
      }

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 540 270');
      svg.setAttribute('class', 'preview-svg');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'Bar chart of total head movement per algorithm');

      const left = 52;
      const right = 520;
      const top = 28;
      const bottom = 232;
      const width = right - left;
      const height = bottom - top;

      const maxMovement = Math.max(
        1,
        ...results.map(function (r) {
          return r.total_head_movement;
        })
      );

      [0, 0.25, 0.5, 0.75, 1].forEach(function (t) {
        const y = bottom - t * height;
        const line = document.createElementNS(SVG_NS, 'line');
        line.setAttribute('x1', String(left));
        line.setAttribute('y1', String(y));
        line.setAttribute('x2', String(right));
        line.setAttribute('y2', String(y));
        line.setAttribute('stroke', t === 0 ? 'var(--viz-grid-major)' : 'var(--viz-grid)');
        line.setAttribute('stroke-width', '1');
        svg.appendChild(line);

        const lbl = document.createElementNS(SVG_NS, 'text');
        lbl.setAttribute('x', String(left - 8));
        lbl.setAttribute('y', String(y + 4));
        lbl.setAttribute('fill', 'var(--viz-axis-text)');
        lbl.setAttribute('font-size', '10.5');
        lbl.setAttribute('font-family', 'var(--font-mono)');
        lbl.setAttribute('text-anchor', 'end');
        lbl.textContent = String(Math.round(t * maxMovement));
        svg.appendChild(lbl);
      });

      const slotWidth = width / results.length;
      const barWidth = Math.min(44, slotWidth * 0.58);

      results.forEach(function (item, idx) {
        const val = item.total_head_movement;
        const barHeight = maxMovement === 0 ? 2 : Math.max(3, (val / maxMovement) * height);
        const cx = left + slotWidth * (idx + 0.5);
        const bx = cx - barWidth / 2;
        const by = bottom - barHeight;
        const isLowest = val === lowestVal;

        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(bx));
        rect.setAttribute('y', String(by));
        rect.setAttribute('width', String(barWidth));
        rect.setAttribute('height', String(barHeight));
        rect.setAttribute('rx', '6');
        rect.setAttribute('fill', isLowest ? 'var(--highlight)' : 'var(--accent)');
        rect.style.cursor = 'pointer';
        rect.addEventListener('click', function () {
          selectInspectorAlgorithm(item.algorithm);
        });
        svg.appendChild(rect);

        const valTxt = document.createElementNS(SVG_NS, 'text');
        valTxt.setAttribute('x', String(cx));
        valTxt.setAttribute('y', String(by - 7));
        valTxt.setAttribute('fill', isLowest ? 'var(--highlight)' : 'var(--text-primary)');
        valTxt.setAttribute('font-size', '11');
        valTxt.setAttribute('font-family', 'var(--font-mono)');
        valTxt.setAttribute('font-weight', '600');
        valTxt.setAttribute('text-anchor', 'middle');
        valTxt.textContent = String(val);
        svg.appendChild(valTxt);

        const algoTxt = document.createElementNS(SVG_NS, 'text');
        algoTxt.setAttribute('x', String(cx));
        algoTxt.setAttribute('y', String(bottom + 20));
        algoTxt.setAttribute('fill', 'var(--viz-axis-text)');
        algoTxt.setAttribute('font-size', '11.5');
        algoTxt.setAttribute('font-family', 'var(--font-mono)');
        algoTxt.setAttribute('font-weight', '600');
        algoTxt.setAttribute('text-anchor', 'middle');
        algoTxt.textContent = item.algorithm;
        svg.appendChild(algoTxt);
      });

      chartFallback.appendChild(svg);
    }

    function renderBarChart(data) {
      const results = data.results || [];
      const lowestVal = data.lowest_movement.total_head_movement;

      if (typeof window.Chart === 'undefined') {
        renderFallbackSvgChart(results, lowestVal);
        return;
      }

      chartFallback.hidden = true;
      chartCanvas.style.display = 'block';

      const styles = getComputedStyle(document.documentElement);
      const axisColor = styles.getPropertyValue('--viz-axis-text').trim() || '#A09CAF';
      const gridColor = styles.getPropertyValue('--viz-grid').trim() || 'rgba(160,156,175,0.09)';
      const champagne = styles.getPropertyValue('--highlight').trim() || '#D8C49A';
      const violet = styles.getPropertyValue('--accent').trim() || '#9B7BFF';
      const softViolet = styles.getPropertyValue('--accent-soft').trim() || '#B9A5FF';
      const tooltipBg = styles.getPropertyValue('--surface-elevated').trim() || '#1B1B2A';
      const tooltipBorder = styles.getPropertyValue('--border').trim() || '#29283A';
      const textPrimary = styles.getPropertyValue('--text-primary').trim() || '#F4F2FA';

      const labels = results.map(function (r) {
        return r.algorithm;
      });
      const values = results.map(function (r) {
        return r.total_head_movement;
      });
      const bgColors = values.map(function (v) {
        return v === lowestVal ? champagne : violet;
      });
      const hoverColors = values.map(function (v) {
        return v === lowestVal ? champagne : softViolet;
      });

      if (chartInstance) {
        chartInstance.destroy();
      }

      chartInstance = new window.Chart(chartCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Total Head Movement (Cylinders)',
              data: values,
              backgroundColor: bgColors,
              hoverBackgroundColor: hoverColors,
              borderRadius: 6,
              maxBarThickness: 46,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          onClick: function (_evt, elements) {
            if (elements && elements.length > 0) {
              const idx = elements[0].index;
              if (results[idx]) {
                selectInspectorAlgorithm(results[idx].algorithm);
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
                  return ' ' + ctx.parsed.y + ' cylinders';
                },
              },
            },
          },
          scales: {
            x: {
              ticks: { color: axisColor },
              grid: { display: false },
            },
            y: {
              beginAtZero: true,
              ticks: { color: axisColor, precision: 0 },
              grid: { color: gridColor },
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

      if (algoCardsGrid) {
        algoCardsGrid.querySelectorAll('[data-mini-algo]').forEach(function (card) {
          card.classList.toggle(
            'is-inspected',
            card.getAttribute('data-mini-algo') === algoCode
          );
        });
      }

      if (!latestComparison || !latestComparison.results_by_algorithm[algoCode]) return;
      const sim = latestComparison.results_by_algorithm[algoCode];

      document.getElementById('cmp-inspect-service').textContent =
        sim.service_order.length > 0
          ? '[' + sim.initial_head + ' start] → ' + sim.service_order.join(' → ')
          : 'Empty queue (no requests serviced)';
      document.getElementById('cmp-inspect-path').textContent = sim.movement_path.join(' → ');
      document.getElementById('cmp-inspect-total').textContent =
        sim.total_head_movement + ' cylinders total';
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
      document.getElementById('cmp-best-detail').textContent =
        data.lowest_movement.total_head_movement +
        ' cylinders (avg ' +
        Number(data.lowest_movement.average_head_movement).toFixed(2) +
        ')';

      document.getElementById('cmp-worst-algo').textContent = worstTied;
      document.getElementById('cmp-worst-detail').textContent =
        data.highest_movement.total_head_movement +
        ' cylinders (avg ' +
        Number(data.highest_movement.average_head_movement).toFixed(2) +
        ')';

      document.getElementById('cmp-spread-val').textContent =
        data.movement_difference + ' cyl';

      document.getElementById('cmp-req-count-tag').textContent =
        data.inputs.number_of_requests + ' requests';

      document.getElementById('cmp-exp-lowest').textContent = data.explanation.lowest_summary;
      document.getElementById('cmp-exp-highest').textContent = data.explanation.highest_summary;
      document.getElementById('cmp-exp-behavior').textContent = data.explanation.workload_behavior;
      document.getElementById('cmp-exp-tradeoff').textContent =
        'OS Design Note: ' + data.explanation.tradeoff_note;

      renderAlgorithmCards(data);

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
        fullSub.style.fontSize = '0.76rem';
        fullSub.style.color = 'var(--text-muted)';
        fullSub.textContent = row.algorithm_full_name;
        tdAlgo.appendChild(codeStrong);
        tdAlgo.appendChild(fullSub);

        const tdTotal = document.createElement('td');
        tdTotal.className = 'mono num-col';
        tdTotal.textContent = row.total_head_movement + ' cyl';

        const tdAvg = document.createElement('td');
        tdAvg.className = 'mono num-col';
        tdAvg.textContent = Number(row.average_head_movement).toFixed(2) + ' cyl';

        const tdReqs = document.createElement('td');
        tdReqs.className = 'mono num-col';
        tdReqs.textContent = String(row.number_of_requests);

        const tdInspect = document.createElement('td');
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'btn btn-subtle btn-sm';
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
        tr.appendChild(tdReqs);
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

    runComparison();
  });
})();
