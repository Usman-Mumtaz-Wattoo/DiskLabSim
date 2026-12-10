/**
 * DiskLab — Interactive Simulator Page Controller.
 */

(function () {
  'use strict';

  function parseEmbeddedJson(id, fallback) {
    const el = document.getElementById(id);
    if (!el || !el.textContent) return fallback;
    try {
      return JSON.parse(el.textContent);
    } catch (_err) {
      return fallback;
    }
  }

  function validateClientInputs(rawDiskSize, rawHead, rawRequests, direction, algorithm) {
    const diskStr = String(rawDiskSize).trim();
    if (!/^-?\d+$/.test(diskStr)) {
      return { ok: false, error: 'Disk size must be a valid positive integer.' };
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
        error:
          'Initial head position (' +
          headPos +
          ') must be within cylinder range 0 to ' +
          maxCyl +
          '.',
      };
    }

    const reqText = String(rawRequests);
    const parsedReqs = [];
    if (reqText.trim() !== '') {
      const parts = reqText.split(',');
      for (let i = 0; i < parts.length; i += 1) {
        const token = parts[i].trim();
        if (!token) {
          return {
            ok: false,
            error:
              'Request queue has an empty value at position ' +
              (i + 1) +
              '. Remove duplicate commas or enter an integer.',
          };
        }
        if (!/^-?\d+$/.test(token)) {
          return {
            ok: false,
            error:
              "Invalid request '" +
              token +
              "' at position " +
              (i + 1) +
              ': every request must be an integer.',
          };
        }
        const cyl = Number.parseInt(token, 10);
        if (cyl < 0 || cyl > maxCyl) {
          return {
            ok: false,
            error:
              'Request #' +
              (i + 1) +
              ' (' +
              cyl +
              ') is outside cylinder range 0 to ' +
              maxCyl +
              '.',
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
        algorithm: algorithm || 'FCFS',
      },
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('simulator-form');
    if (!form) return;

    const examples = parseEmbeddedJson('predefined-examples-json', []);
    const algoMap = parseEmbeddedJson('algorithm-metadata-json', {});

    const diskInput = document.getElementById('sim-disk-size');
    const diskSlider = document.getElementById('sim-disk-slider');
    const diskSizeMeta = document.getElementById('disk-size-meta');
    const headInput = document.getElementById('sim-head-pos');
    const headSlider = document.getElementById('sim-head-slider');
    const requestsInput = document.getElementById('sim-requests');
    const directionInput = document.getElementById('sim-direction');
    const algoInput = document.getElementById('sim-algorithm');

    const rangeIndicator = document.getElementById('range-indicator');
    const headRangeHelper = document.getElementById('head-range-helper');
    const reqCountBadge = document.getElementById('request-count-badge');
    const selectedAlgoDesc = document.getElementById('selected-algo-desc');
    const directionHelper = document.getElementById('direction-helper');

    const exampleSelect = document.getElementById('sim-example-select');
    const exampleDesc = document.getElementById('example-helper-desc');
    const loadExampleBtn = document.getElementById('btn-load-example');

    const randDiskInput = document.getElementById('rand-disk-size');
    const randCountInput = document.getElementById('rand-count');
    const generateRandomBtn = document.getElementById('btn-generate-random');
    const clearRequestsBtn = document.getElementById('btn-clear-requests');

    const runBtn = document.getElementById('btn-run-sim');
    const resetBtn = document.getElementById('btn-reset-sim');
    const downloadCsvBtn = document.getElementById('btn-download-csv');

    const alertBox = document.getElementById('sim-alert');
    const alertText = document.getElementById('sim-alert-text');
    const resultsRegion = document.getElementById('simulator-results-region');

    const playBtn = document.getElementById('btn-anim-play');
    const playIcon = document.getElementById('anim-play-icon');
    const pauseIcon = document.getElementById('anim-pause-icon');
    const playLabel = document.getElementById('anim-play-label');
    const prevBtn = document.getElementById('btn-anim-prev');
    const nextBtn = document.getElementById('btn-anim-next');
    const restartBtn = document.getElementById('btn-anim-restart');
    const speedBtns = document.querySelectorAll('.speed-btn');

    const telStep = document.getElementById('tel-step');
    const telCurrent = document.getElementById('tel-current-cyl');
    const telDest = document.getElementById('tel-dest-cyl');
    const telStepDist = document.getElementById('tel-step-dist');
    const telCumDist = document.getElementById('tel-cum-dist');
    const telStatus = document.getElementById('tel-status');

    const stepsTbody = document.getElementById('sim-steps-tbody');
    const notesList = document.getElementById('sim-notes-list');
    const actionReasoningEl = document.getElementById('sim-action-reasoning');
    const execTimeEl = document.getElementById('metric-exec-time');

    let lastPayload = null;
    let currentSimulation = null;

    const initialDefaults = {
      disk_size: '200',
      head_position: '53',
      requests: '98, 183, 37, 122, 14, 124, 65, 67',
      direction: 'right',
      algorithm: 'FCFS',
    };

    const visualizer = new window.DiskLabViz.DiskVisualizer(
      document.getElementById('sim-viz-svg'),
      {
        onStateChange: handleVizStateChange,
      }
    );

    function showAlert(message, kind) {
      alertBox.className = 'alert-banner alert-' + (kind || 'error');
      alertText.textContent = message;
      alertBox.hidden = false;
    }

    function clearAlert() {
      alertBox.hidden = true;
      alertText.textContent = '';
    }

    function updateHelperIndicators() {
      const ds = Number.parseInt(diskInput.value, 10);
      if (Number.isInteger(ds) && ds >= 1) {
        const maxCyl = ds - 1;
        rangeIndicator.textContent = '0 – ' + maxCyl;
        headRangeHelper.textContent = 'Valid: 0–' + maxCyl;
        if (diskSizeMeta) {
          diskSizeMeta.textContent = ds + ' (0–' + maxCyl + ')';
        }
        if (diskSlider && ds <= 1000 && ds >= 10) {
          diskSlider.value = String(ds);
        }
        if (headSlider) {
          headSlider.max = String(maxCyl);
          const hd = Number.parseInt(headInput.value, 10);
          if (Number.isInteger(hd)) {
            headSlider.value = String(Math.max(0, Math.min(maxCyl, hd)));
          }
        }
        const rightBtnSpan = document.querySelector('[data-direction="right"] span');
        if (rightBtnSpan) {
          rightBtnSpan.textContent = 'Right (' + maxCyl + ')';
        }
      }

      const raw = requestsInput.value.trim();
      if (!raw) {
        reqCountBadge.textContent = '0 items';
      } else {
        const count = raw.split(',').filter(function (s) {
          return s.trim().length > 0;
        }).length;
        reqCountBadge.textContent = count + (count === 1 ? ' item' : ' items');
      }

      const code = algoInput.value;
      if (algoMap[code]) {
        selectedAlgoDesc.textContent = algoMap[code].full_name + ' · ' + algoMap[code].category;
        if (!algoMap[code].uses_direction) {
          directionHelper.textContent =
            code + ' ignores initial direction (processes strictly by arrival or nearest distance).';
        } else {
          directionHelper.textContent =
            'Active for ' + code + ': sets initial sweep toward 0 (Left) or max cylinder (Right).';
        }
      }
    }

    function selectDirectionUI(dir) {
      directionInput.value = dir;
      document.querySelectorAll('[data-direction]').forEach(function (btn) {
        const active = btn.getAttribute('data-direction') === dir;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

    function selectAlgorithmUI(code) {
      algoInput.value = code;
      document.querySelectorAll('[data-algorithm]').forEach(function (btn) {
        const active = btn.getAttribute('data-algorithm') === code;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
      updateHelperIndicators();
    }

    function handleVizStateChange(state) {
      telStep.textContent = 'Step ' + state.currentStep + ' / ' + state.totalSteps;
      telCurrent.textContent = state.liveCylinder !== null ? String(state.liveCylinder) : '--';
      telDest.textContent = state.destinationCylinder !== null ? String(state.destinationCylinder) : '--';
      telStepDist.textContent = state.stepDistance + ' cyl';
      telCumDist.textContent = state.cumulativeDistance + ' cyl';
      telStatus.textContent = state.statusLabel;

      const hasSteps = state.totalSteps > 0;
      playBtn.disabled = !hasSteps;
      restartBtn.disabled = !hasSteps;
      prevBtn.disabled = !hasSteps || state.currentStep <= 0;
      nextBtn.disabled = !hasSteps || state.currentStep >= state.totalSteps;

      if (state.isPlaying) {
        playIcon.style.display = 'none';
        pauseIcon.style.display = 'inline';
        playLabel.textContent = 'Pause';
      } else {
        playIcon.style.display = 'inline';
        pauseIcon.style.display = 'none';
        playLabel.textContent =
          hasSteps && state.currentStep >= state.totalSteps ? 'Replay' : 'Play';
      }

      const rows = stepsTbody.querySelectorAll('tr[data-step]');
      rows.forEach(function (row) {
        const rowStep = Number(row.getAttribute('data-step'));
        row.classList.toggle('is-active-step', rowStep === state.currentStep);
      });

      if (actionReasoningEl && currentSimulation) {
        if (state.activeStepObj && state.activeStepObj.reason) {
          actionReasoningEl.textContent = state.activeStepObj.reason;
        } else if (currentSimulation.explanatory_messages && currentSimulation.explanatory_messages.length) {
          actionReasoningEl.textContent = currentSimulation.explanatory_messages.join(' ');
        }
      }
    }

    function badgeClassForStep(stepType) {
      if (stepType === 'boundary') return 'badge badge-boundary';
      if (stepType === 'wrap') return 'badge badge-wrap';
      return 'badge badge-service';
    }

    function statusShortLabel(step, isLast) {
      if (step.step_type === 'boundary') return 'Boundary';
      if (step.step_type === 'wrap') return 'Wrap';
      return isLast ? 'Completed' : 'Serviced';
    }

    function renderSimulationResult(sim, elapsedMs) {
      currentSimulation = sim;
      document.getElementById('metric-total-movement').textContent = sim.total_head_movement + ' cyl';
      document.getElementById('metric-avg-movement').textContent =
        Number(sim.average_head_movement).toFixed(2) + ' cyl';
      document.getElementById('metric-total-requests').textContent = String(sim.number_of_requests);
      document.getElementById('metric-serviced-requests').textContent = String(sim.requests_serviced);
      document.getElementById('metric-initial-head').textContent = String(sim.initial_head);
      document.getElementById('metric-final-head').textContent = String(sim.final_head);
      if (execTimeEl && typeof elapsedMs === 'number') {
        execTimeEl.textContent = elapsedMs.toFixed(1) + ' ms';
      }

      document.getElementById('viz-card-heading').textContent =
        'Disk Head Trajectory — ' + sim.algorithm + ' (' + sim.algorithm_full_name + ')';
      document.getElementById('viz-algo-pill').textContent =
        sim.algorithm + ' · ' + sim.direction.toUpperCase();

      const serviceBadge = document.getElementById('seq-service-badge');
      const serviceChain = document.getElementById('seq-service-order');
      serviceBadge.textContent = sim.requests_serviced + ' serviced';
      if (sim.service_order.length === 0) {
        serviceChain.textContent = 'No requests serviced (empty request queue).';
      } else {
        serviceChain.textContent =
          '[' + sim.initial_head + ' start] → ' + sim.service_order.join(' → ');
      }

      const pathDiffBadge = document.getElementById('seq-path-diff-badge');
      const pathChain = document.getElementById('seq-movement-path');
      pathChain.textContent = sim.movement_path.join(' → ');

      const hasExtraPhysicalMoves = sim.steps.some(function (s) {
        return !s.services_request;
      });
      if (hasExtraPhysicalMoves) {
        pathDiffBadge.className = 'badge badge-boundary';
        pathDiffBadge.textContent = 'Includes boundary / wrap';
      } else {
        pathDiffBadge.className = 'badge badge-violet';
        pathDiffBadge.textContent = 'Direct seeks';
      }

      while (notesList.firstChild) {
        notesList.removeChild(notesList.firstChild);
      }
      (sim.explanatory_messages || []).forEach(function (msg) {
        const li = document.createElement('li');
        li.textContent = msg;
        notesList.appendChild(li);
      });

      while (stepsTbody.firstChild) {
        stepsTbody.removeChild(stepsTbody.firstChild);
      }

      if (!sim.steps || sim.steps.length === 0) {
        const emptyRow = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.className = 'empty-state';
        td.textContent =
          'No physical movements recorded because the request queue is empty (head stays at cylinder ' +
          sim.initial_head +
          ').';
        emptyRow.appendChild(td);
        stepsTbody.appendChild(emptyRow);
      } else {
        sim.steps.forEach(function (step, idx) {
          const isLast = idx === sim.steps.length - 1;
          const tr = document.createElement('tr');
          tr.setAttribute('data-step', String(step.step));
          tr.setAttribute('tabindex', '0');
          tr.title = step.reason;

          const tdStep = document.createElement('td');
          tdStep.className = 'mono';
          tdStep.textContent = String(step.step);

          const tdFrom = document.createElement('td');
          tdFrom.className = 'mono num-col';
          tdFrom.textContent = String(step.from_cylinder);

          const tdTo = document.createElement('td');
          tdTo.className = 'mono num-col';
          tdTo.textContent = String(step.to_cylinder);

          const tdDist = document.createElement('td');
          tdDist.className = 'mono num-col';
          tdDist.textContent = step.distance + ' cyl';

          const tdCum = document.createElement('td');
          tdCum.className = 'mono num-col';
          tdCum.textContent = step.cumulative_distance + ' cyl';

          const tdAction = document.createElement('td');
          const badge = document.createElement('span');
          badge.className = badgeClassForStep(step.step_type);
          badge.textContent = statusShortLabel(step, isLast);
          tdAction.appendChild(badge);

          tr.appendChild(tdStep);
          tr.appendChild(tdFrom);
          tr.appendChild(tdTo);
          tr.appendChild(tdDist);
          tr.appendChild(tdCum);
          tr.appendChild(tdAction);

          tr.addEventListener('click', function () {
            visualizer.goToStep(step.step);
          });
          tr.addEventListener('keydown', function (evt) {
            if (evt.key === 'Enter' || evt.key === ' ') {
              evt.preventDefault();
              visualizer.goToStep(step.step);
            }
          });

          stepsTbody.appendChild(tr);
        });
      }

      downloadCsvBtn.disabled = false;
      visualizer.setData(sim, { startAtStart: false });
    }

    async function executeSimulation(autoPlayAfterLoad) {
      clearAlert();
      const check = validateClientInputs(
        diskInput.value,
        headInput.value,
        requestsInput.value,
        directionInput.value,
        algoInput.value
      );

      if (!check.ok) {
        showAlert(check.error, 'error');
        return;
      }

      runBtn.disabled = true;
      resultsRegion.classList.add('is-loading');
      const t0 = performance.now();

      try {
        const res = await fetch('/api/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(check.payload),
        });
        const data = await res.json();
        const elapsed = performance.now() - t0;
        if (!res.ok || data.status === 'error') {
          showAlert(data.error || 'Simulation request failed.', 'error');
          return;
        }
        lastPayload = check.payload;
        renderSimulationResult(data, elapsed);
        if (autoPlayAfterLoad && data.steps && data.steps.length > 0) {
          visualizer.restart();
          visualizer.play();
        }
      } catch (_err) {
        showAlert('Network error while contacting Python simulation backend.', 'error');
      } finally {
        runBtn.disabled = false;
        resultsRegion.classList.remove('is-loading');
      }
    }

    diskInput.addEventListener('input', function () {
      if (randDiskInput) {
        randDiskInput.value = diskInput.value;
      }
      updateHelperIndicators();
    });

    if (diskSlider) {
      diskSlider.addEventListener('input', function () {
        diskInput.value = diskSlider.value;
        if (randDiskInput) randDiskInput.value = diskSlider.value;
        const maxCyl = Math.max(0, Number.parseInt(diskSlider.value, 10) - 1);
        if (Number.parseInt(headInput.value, 10) > maxCyl) {
          headInput.value = String(maxCyl);
        }
        updateHelperIndicators();
      });
    }

    headInput.addEventListener('input', updateHelperIndicators);

    if (headSlider) {
      headSlider.addEventListener('input', function () {
        headInput.value = headSlider.value;
      });
    }

    requestsInput.addEventListener('input', updateHelperIndicators);

    if (clearRequestsBtn) {
      clearRequestsBtn.addEventListener('click', function () {
        requestsInput.value = '';
        updateHelperIndicators();
      });
    }

    document.querySelectorAll('[data-direction]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectDirectionUI(btn.getAttribute('data-direction'));
      });
    });

    document.querySelectorAll('[data-algorithm]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectAlgorithmUI(btn.getAttribute('data-algorithm'));
        executeSimulation(false);
      });
    });

    exampleSelect.addEventListener('change', function () {
      const found = examples.find(function (ex) {
        return ex.id === exampleSelect.value;
      });
      if (found && exampleDesc) {
        exampleDesc.textContent = found.description;
      }
    });

    loadExampleBtn.addEventListener('click', function () {
      const found = examples.find(function (ex) {
        return ex.id === exampleSelect.value;
      });
      if (!found) return;
      diskInput.value = String(found.disk_size);
      randDiskInput.value = String(found.disk_size);
      headInput.value = String(found.head_position);
      requestsInput.value = found.requests.join(', ');
      selectDirectionUI(found.direction);
      updateHelperIndicators();
      executeSimulation(false);
    });

    generateRandomBtn.addEventListener('click', async function () {
      clearAlert();
      const dsStr = String(randDiskInput.value).trim();
      const cntStr = String(randCountInput.value).trim();
      if (!/^-?\d+$/.test(dsStr) || Number.parseInt(dsStr, 10) < 1) {
        showAlert('Random generator disk size must be a positive integer.', 'error');
        return;
      }
      if (!/^-?\d+$/.test(cntStr)) {
        showAlert('Random generator request count must be an integer.', 'error');
        return;
      }
      const ds = Number.parseInt(dsStr, 10);
      const cnt = Number.parseInt(cntStr, 10);
      if (cnt < 1 || cnt > 200) {
        showAlert('Choose between 1 and 200 random requests.', 'error');
        return;
      }

      try {
        const res = await fetch('/api/random', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ disk_size: ds, count: cnt }),
        });
        const data = await res.json();
        if (!res.ok || data.status === 'error') {
          showAlert(data.error || 'Could not generate random requests.', 'error');
          return;
        }
        diskInput.value = String(data.disk_size);
        requestsInput.value = data.requests_str;
        updateHelperIndicators();
        executeSimulation(false);
      } catch (_err) {
        const arr = [];
        for (let i = 0; i < cnt; i += 1) {
          arr.push(Math.floor(Math.random() * ds));
        }
        diskInput.value = String(ds);
        requestsInput.value = arr.join(', ');
        updateHelperIndicators();
      }
    });

    form.addEventListener('submit', function (evt) {
      evt.preventDefault();
      executeSimulation(false);
    });

    resetBtn.addEventListener('click', function () {
      visualizer.stopLoop();
      clearAlert();
      diskInput.value = initialDefaults.disk_size;
      randDiskInput.value = initialDefaults.disk_size;
      headInput.value = initialDefaults.head_position;
      requestsInput.value = initialDefaults.requests;
      selectDirectionUI(initialDefaults.direction);
      selectAlgorithmUI(initialDefaults.algorithm);
      executeSimulation(false);
    });

    downloadCsvBtn.addEventListener('click', async function () {
      if (!lastPayload || !currentSimulation) return;
      try {
        const res = await fetch('/api/report/csv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(lastPayload),
        });
        if (!res.ok) {
          showAlert('Unable to download CSV report.', 'error');
          return;
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download =
          'disklab_' + currentSimulation.algorithm.toLowerCase().replace('-', '') + '_report.csv';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch (_err) {
        showAlert('Failed to export CSV simulation report.', 'error');
      }
    });

    playBtn.addEventListener('click', function () {
      visualizer.togglePlay();
    });
    prevBtn.addEventListener('click', function () {
      visualizer.prevStep();
    });
    nextBtn.addEventListener('click', function () {
      visualizer.nextStep();
    });
    restartBtn.addEventListener('click', function () {
      visualizer.restart();
    });

    speedBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const spd = Number(btn.getAttribute('data-speed'));
        visualizer.setSpeed(spd);
        speedBtns.forEach(function (b) {
          b.classList.toggle('is-active', b === btn);
        });
      });
    });

    updateHelperIndicators();
    executeSimulation(false);
  });
})();
