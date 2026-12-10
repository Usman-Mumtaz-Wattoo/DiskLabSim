/**
 * DiskLab — Interactive SVG Disk-Head Trajectory Visualizer & Animation Controller.
 *
 * Clean Light-Canvas Analytics Palette:
 * - Standard Seek Path: Royal Indigo (#4F46E5)
 * - Active Head Carriage & Halo: Indigo (#4F46E5) + Soft Indigo Ring
 * - Initial Head Position: Slate (#64748B)
 * - Serviced Requests: Emerald (#059669)
 * - Physical Boundary Sweep: Warm Amber (#D97706, dashed)
 * - Circular Wrap Jump: Cyan (#0891B2, dashed)
 *
 * Consumes authoritative Python simulation output without recalculating logic.
 */

(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        el.setAttribute(key, String(attrs[key]));
      });
    }
    return el;
  }

  class DiskVisualizer {
    constructor(svgEl, options) {
      this.svg = svgEl;
      this.opts = options || {};
      this.tooltip = this.opts.tooltipEl || document.getElementById('viz-floating-tooltip');
      this.data = null;

      this.isPlaying = false;
      this.speed = 1;
      this.completedSteps = 0;
      this.segmentProgress = 0;
      this.rafId = null;
      this.lastTimestamp = null;

      this.prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    stopLoop() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.lastTimestamp = null;
      this.isPlaying = false;
    }

    setData(simResult, config) {
      this.stopLoop();
      this.data = simResult;
      const cfg = config || {};
      const totalSteps = simResult && Array.isArray(simResult.steps) ? simResult.steps.length : 0;
      this.completedSteps = cfg.startAtStart ? 0 : totalSteps;
      this.segmentProgress = 0;
      this.render();
      this.emitState();
    }

    setSpeed(multiplier) {
      const parsed = Number(multiplier);
      if (parsed > 0) {
        this.speed = parsed;
      }
    }

    play() {
      if (!this.data || !this.data.steps || this.data.steps.length === 0) {
        return;
      }
      this.stopLoop();
      if (this.completedSteps >= this.data.steps.length) {
        this.completedSteps = 0;
        this.segmentProgress = 0;
      }
      this.isPlaying = true;
      this.emitState();

      const self = this;
      const baseStepMs = this.prefersReducedMotion ? 360 : 840;

      function frame(now) {
        if (!self.isPlaying || !self.data) return;
        if (self.lastTimestamp === null) {
          self.lastTimestamp = now;
        }
        const elapsed = now - self.lastTimestamp;
        self.lastTimestamp = now;

        const duration = baseStepMs / self.speed;
        self.segmentProgress += elapsed / duration;

        while (self.segmentProgress >= 1 && self.completedSteps < self.data.steps.length) {
          self.segmentProgress -= 1;
          self.completedSteps += 1;
        }

        if (self.completedSteps >= self.data.steps.length) {
          self.completedSteps = self.data.steps.length;
          self.segmentProgress = 0;
          self.stopLoop();
        }

        self.render();
        self.emitState();

        if (self.isPlaying) {
          self.rafId = requestAnimationFrame(frame);
        }
      }

      this.rafId = requestAnimationFrame(frame);
    }

    pause() {
      if (!this.isPlaying) return;
      this.stopLoop();
      if (this.segmentProgress >= 0.5 && this.data && this.completedSteps < this.data.steps.length) {
        this.completedSteps += 1;
      }
      this.segmentProgress = 0;
      this.render();
      this.emitState();
    }

    togglePlay() {
      if (this.isPlaying) {
        this.pause();
      } else {
        this.play();
      }
    }

    restart() {
      this.stopLoop();
      this.completedSteps = 0;
      this.segmentProgress = 0;
      this.render();
      this.emitState();
    }

    nextStep() {
      if (!this.data || !this.data.steps) return;
      this.stopLoop();
      this.segmentProgress = 0;
      if (this.completedSteps < this.data.steps.length) {
        this.completedSteps += 1;
      }
      this.render();
      this.emitState();
    }

    prevStep() {
      if (!this.data || !this.data.steps) return;
      this.stopLoop();
      this.segmentProgress = 0;
      if (this.completedSteps > 0) {
        this.completedSteps -= 1;
      }
      this.render();
      this.emitState();
    }

    goToStep(stepNumber) {
      if (!this.data || !this.data.steps) return;
      this.stopLoop();
      const clamped = Math.max(0, Math.min(this.data.steps.length, Number(stepNumber) || 0));
      this.completedSteps = clamped;
      this.segmentProgress = 0;
      this.render();
      this.emitState();
    }

    computeTelemetry() {
      if (!this.data) {
        return {
          isPlaying: false,
          currentStep: 0,
          totalSteps: 0,
          liveCylinder: null,
          destinationCylinder: null,
          stepDistance: 0,
          cumulativeDistance: 0,
          statusLabel: 'Idle',
          activeStepObj: null,
        };
      }

      const steps = this.data.steps || [];
      const totalSteps = steps.length;

      if (totalSteps === 0) {
        return {
          isPlaying: false,
          currentStep: 0,
          totalSteps: 0,
          liveCylinder: this.data.initial_head,
          destinationCylinder: this.data.initial_head,
          stepDistance: 0,
          cumulativeDistance: 0,
          statusLabel: 'Empty Queue',
          activeStepObj: null,
        };
      }

      if (this.isPlaying && this.completedSteps < totalSteps) {
        const activeStep = steps[this.completedSteps];
        const t = this.prefersReducedMotion ? 0 : this.segmentProgress;
        const interpCyl = Math.round(
          activeStep.from_cylinder + (activeStep.to_cylinder - activeStep.from_cylinder) * t
        );
        const prevCum = this.completedSteps > 0 ? steps[this.completedSteps - 1].cumulative_distance : 0;
        const liveCum = Math.round(prevCum + activeStep.distance * t);
        return {
          isPlaying: true,
          currentStep: activeStep.step,
          totalSteps: totalSteps,
          liveCylinder: interpCyl,
          destinationCylinder: activeStep.to_cylinder,
          stepDistance: activeStep.distance,
          cumulativeDistance: liveCum,
          statusLabel: activeStep.action_label + ' (Cylinder ' + activeStep.to_cylinder + ')',
          activeStepObj: activeStep,
        };
      }

      if (this.completedSteps === 0) {
        const nextOne = steps[0];
        return {
          isPlaying: false,
          currentStep: 0,
          totalSteps: totalSteps,
          liveCylinder: this.data.initial_head,
          destinationCylinder: nextOne ? nextOne.to_cylinder : this.data.initial_head,
          stepDistance: nextOne ? nextOne.distance : 0,
          cumulativeDistance: 0,
          statusLabel: 'Ready at Initial Head (' + this.data.initial_head + ')',
          activeStepObj: null,
        };
      }

      const finishedStep = steps[this.completedSteps - 1];
      const upcomingStep = this.completedSteps < totalSteps ? steps[this.completedSteps] : null;
      return {
        isPlaying: false,
        currentStep: finishedStep.step,
        totalSteps: totalSteps,
        liveCylinder: finishedStep.to_cylinder,
        destinationCylinder: upcomingStep ? upcomingStep.to_cylinder : finishedStep.to_cylinder,
        stepDistance: finishedStep.distance,
        cumulativeDistance: finishedStep.cumulative_distance,
        statusLabel:
          this.completedSteps >= totalSteps
            ? 'Completed (' + finishedStep.action_label + ' ' + finishedStep.to_cylinder + ')'
            : finishedStep.action_label + ' (Cylinder ' + finishedStep.to_cylinder + ')',
        activeStepObj: finishedStep,
      };
    }

    emitState() {
      if (typeof this.opts.onStateChange === 'function') {
        this.opts.onStateChange(this.computeTelemetry());
      }
    }

    showTooltip(evt, lines) {
      if (!this.tooltip) return;
      while (this.tooltip.firstChild) {
        this.tooltip.removeChild(this.tooltip.firstChild);
      }
      lines.forEach(function (lineText, i) {
        const div = document.createElement('div');
        if (i === 0) {
          div.style.fontWeight = '600';
          div.style.color = 'var(--text-primary)';
          div.style.marginBottom = '3px';
        } else {
          div.style.color = 'var(--text-secondary)';
        }
        div.textContent = lineText;
        this.tooltip.appendChild(div);
      }, this);

      this.tooltip.hidden = false;
      const pad = 14;
      const maxX = window.innerWidth - 290;
      const maxY = window.innerHeight - 115;
      const left = Math.max(8, Math.min(maxX, evt.clientX + pad));
      const top = Math.max(8, Math.min(maxY, evt.clientY + pad));
      this.tooltip.style.left = left + 'px';
      this.tooltip.style.top = top + 'px';
    }

    hideTooltip() {
      if (this.tooltip) {
        this.tooltip.hidden = true;
      }
    }

    render() {
      if (!this.svg) return;
      while (this.svg.firstChild) {
        this.svg.removeChild(this.svg.firstChild);
      }

      if (!this.data) {
        this.svg.setAttribute('viewBox', '0 0 820 260');
        const emptyTxt = createSvgEl('text', {
          x: 410,
          y: 135,
          fill: 'var(--viz-axis-text)',
          'font-size': 14,
          'text-anchor': 'middle',
        });
        emptyTxt.textContent = 'Run a simulation to generate the disk-head movement trajectory.';
        this.svg.appendChild(emptyTxt);
        return;
      }

      const sim = this.data;
      const steps = sim.steps || [];
      const totalSteps = steps.length;
      const maxCyl = Math.max(0, sim.max_cylinder);

      const svgWidth = 820;
      const plotLeft = 58;
      const plotRight = svgWidth - 36;
      const plotWidth = plotRight - plotLeft;

      const trackY = 38;
      const plotTop = 102;
      const rowSpacing = totalSteps > 28 ? 22 : totalSteps > 14 ? 26 : 34;
      const plotHeight = Math.max(200, Math.max(1, totalSteps) * rowSpacing);
      const plotBottom = plotTop + plotHeight;
      const svgHeight = plotBottom + 40;

      this.svg.setAttribute('viewBox', '0 0 ' + svgWidth + ' ' + svgHeight);

      const xForCyl = function (cyl) {
        if (maxCyl === 0) {
          return plotLeft + plotWidth / 2;
        }
        return plotLeft + (cyl / maxCyl) * plotWidth;
      };

      const yForStep = function (stepIdx) {
        if (totalSteps === 0) {
          return plotTop + plotHeight / 2;
        }
        return plotTop + (stepIdx / totalSteps) * plotHeight;
      };

      const servicedSet = new Set();
      for (let i = 0; i < this.completedSteps && i < totalSteps; i += 1) {
        if (steps[i].services_request && steps[i].request_index !== null) {
          servicedSet.add(steps[i].request_index);
        }
      }

      let headCyl = sim.initial_head;
      let headX = xForCyl(sim.initial_head);
      let headY = yForStep(0);

      if (this.isPlaying && this.completedSteps < totalSteps) {
        const active = steps[this.completedSteps];
        const t = this.prefersReducedMotion ? 0 : this.segmentProgress;
        headCyl = active.from_cylinder + (active.to_cylinder - active.from_cylinder) * t;
        headX = xForCyl(headCyl);
        headY = yForStep(this.completedSteps) + (yForStep(this.completedSteps + 1) - yForStep(this.completedSteps)) * t;
      } else if (this.completedSteps > 0 && totalSteps > 0) {
        const doneStep = steps[Math.min(this.completedSteps, totalSteps) - 1];
        headCyl = doneStep.to_cylinder;
        headX = xForCyl(headCyl);
        headY = yForStep(Math.min(this.completedSteps, totalSteps));
      }

      // --- 1. Top Physical Cylinder Track Strip ---
      const stripLabel = createSvgEl('text', {
        x: plotLeft,
        y: 16,
        fill: 'var(--viz-axis-text)',
        'font-size': 10.5,
        'font-weight': 600,
      });
      stripLabel.textContent = 'Live Cylinder Track (0 – ' + maxCyl + ')';
      this.svg.appendChild(stripLabel);

      const trackBar = createSvgEl('rect', {
        x: plotLeft,
        y: trackY - 5,
        width: plotWidth,
        height: 10,
        rx: 5,
        fill: 'var(--bg-secondary)',
        stroke: 'var(--border-strong)',
        'stroke-width': 1,
      });
      this.svg.appendChild(trackBar);

      (sim.request_queue || []).forEach(function (reqCyl, reqIdx) {
        const isDone = servicedSet.has(reqIdx);
        const pin = createSvgEl('circle', {
          cx: xForCyl(reqCyl),
          cy: trackY,
          r: 4,
          fill: isDone ? 'var(--success)' : 'var(--viz-node-bg)',
          stroke: isDone ? 'var(--success)' : 'var(--text-muted)',
          'stroke-width': 1.6,
        });
        this.svg.appendChild(pin);
      }, this);

      // Active Read/Write Head Carriage
      const trackHead = createSvgEl('rect', {
        x: headX - 6,
        y: trackY - 10,
        width: 12,
        height: 20,
        rx: 3.5,
        fill: 'var(--accent)',
        stroke: 'var(--viz-node-bg)',
        'stroke-width': 1.6,
      });
      this.svg.appendChild(trackHead);

      // --- 2. Cylinder Axis & Smart Non-Overlapping Vertical Grid Lines ---
      const axisLineTop = createSvgEl('line', {
        x1: plotLeft,
        y1: plotTop - 16,
        x2: plotRight,
        y2: plotTop - 16,
        stroke: 'var(--viz-grid-major)',
        'stroke-width': 1.2,
      });
      this.svg.appendChild(axisLineTop);

      const axisLineBot = createSvgEl('line', {
        x1: plotLeft,
        y1: plotBottom,
        x2: plotRight,
        y2: plotBottom,
        stroke: 'var(--viz-grid-major)',
        'stroke-width': 1.2,
      });
      this.svg.appendChild(axisLineBot);

      const mandatoryCyls = [0, maxCyl, sim.initial_head];
      const quarterCyls =
        maxCyl >= 4
          ? [Math.round(maxCyl * 0.25), Math.round(maxCyl * 0.5), Math.round(maxCyl * 0.75)]
          : [];
      const requestCyls = Array.from(new Set(sim.request_queue || [])).sort(function (a, b) {
        return a - b;
      });

      const placedXs = [];
      const addTickIfClear = function (cyl, highlight, minGapPx) {
        const x = xForCyl(cyl);
        for (let i = 0; i < placedXs.length; i += 1) {
          if (Math.abs(placedXs[i] - x) < minGapPx) {
            return;
          }
        }
        placedXs.push(x);

        const vGrid = createSvgEl('line', {
          x1: x,
          y1: plotTop - 16,
          x2: x,
          y2: plotBottom,
          stroke: highlight ? 'var(--viz-grid-major)' : 'var(--viz-grid)',
          'stroke-width': 1,
          'stroke-dasharray': highlight ? '' : '3 3',
        });
        this.svg.appendChild(vGrid);

        // Top & Bottom axis cylinder labels
        const lblTop = createSvgEl('text', {
          x: x,
          y: plotTop - 22,
          fill: cyl === sim.initial_head ? 'var(--accent-soft)' : 'var(--viz-axis-text)',
          'font-size': 10.5,
          'font-family': 'var(--font-mono)',
          'font-weight': cyl === sim.initial_head ? 700 : 500,
          'text-anchor': 'middle',
        });
        lblTop.textContent = String(cyl);
        this.svg.appendChild(lblTop);

        const lblBot = createSvgEl('text', {
          x: x,
          y: plotBottom + 18,
          fill: cyl === sim.initial_head ? 'var(--accent-soft)' : 'var(--viz-axis-text)',
          'font-size': 10.5,
          'font-family': 'var(--font-mono)',
          'font-weight': cyl === sim.initial_head ? 700 : 500,
          'text-anchor': 'middle',
        });
        lblBot.textContent = String(cyl);
        this.svg.appendChild(lblBot);
      }.bind(this);

      mandatoryCyls.forEach(function (c) {
        addTickIfClear(c, true, 24);
      });
      requestCyls.forEach(function (c) {
        addTickIfClear(c, false, 28);
      });
      quarterCyls.forEach(function (c) {
        addTickIfClear(c, false, 34);
      });

      // --- 3. Horizontal Step Grid Lines & Y-Axis Labels ---
      const yLabelStride = totalSteps > 30 ? 5 : totalSteps > 16 ? 2 : 1;
      for (let s = 0; s <= totalSteps; s += 1) {
        const y = yForStep(s);
        const hGrid = createSvgEl('line', {
          x1: plotLeft,
          y1: y,
          x2: plotRight,
          y2: y,
          stroke: s === 0 ? 'var(--viz-grid-major)' : 'var(--viz-grid)',
          'stroke-width': 1,
        });
        this.svg.appendChild(hGrid);

        if (s === 0 || s === totalSteps || s % yLabelStride === 0) {
          const stepTxt = createSvgEl('text', {
            x: plotLeft - 10,
            y: y + 3.5,
            fill: 'var(--viz-axis-text)',
            'font-size': 10,
            'font-family': 'var(--font-mono)',
            'text-anchor': 'end',
          });
          stepTxt.textContent = s === 0 ? 'Start' : 'S' + s;
          this.svg.appendChild(stepTxt);
        }
      }

      // --- 4. Future / Unplayed Segments ---
      steps.forEach(function (step, idx) {
        if (idx < this.completedSteps) return;
        const x1 = xForCyl(step.from_cylinder);
        const y1 = yForStep(idx);
        const x2 = xForCyl(step.to_cylinder);
        const y2 = yForStep(idx + 1);

        const ghost = createSvgEl('line', {
          x1: x1,
          y1: y1,
          x2: x2,
          y2: y2,
          stroke: 'var(--viz-path-future)',
          'stroke-width': 1.7,
          'stroke-dasharray': step.step_type === 'service' ? '3 3' : '5 4',
        });
        this.svg.appendChild(ghost);
      }, this);

      // --- 5. Completed & Active Trajectory Segments ---
      const strokeForType = function (stepType) {
        if (stepType === 'boundary') return 'var(--warning)';
        if (stepType === 'wrap') return 'var(--info)';
        return 'var(--accent)';
      };

      const dashForType = function (stepType) {
        if (stepType === 'boundary') return '7 4';
        if (stepType === 'wrap') return '6 4';
        return '';
      };

      const drawArrowHead = function (x1, y1, x2, y2, color) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 20) return;
        const mx = x1 + dx * 0.56;
        const my = y1 + dy * 0.56;
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const arrow = createSvgEl('polygon', {
          points: '-4.5,-3 5,0 -4.5,3',
          fill: color,
          transform: 'translate(' + mx + ',' + my + ') rotate(' + angle + ')',
        });
        this.svg.appendChild(arrow);
      }.bind(this);

      for (let i = 0; i < this.completedSteps && i < totalSteps; i += 1) {
        const step = steps[i];
        const x1 = xForCyl(step.from_cylinder);
        const y1 = yForStep(i);
        const x2 = xForCyl(step.to_cylinder);
        const y2 = yForStep(i + 1);
        const color = strokeForType(step.step_type);
        const isCurrentSelected = !this.isPlaying && i === this.completedSteps - 1;

        if (isCurrentSelected) {
          const halo = createSvgEl('line', {
            x1: x1,
            y1: y1,
            x2: x2,
            y2: y2,
            stroke: 'var(--accent-tint-strong)',
            'stroke-width': 7,
            'stroke-linecap': 'round',
          });
          this.svg.appendChild(halo);
        }

        const seg = createSvgEl('line', {
          x1: x1,
          y1: y1,
          x2: x2,
          y2: y2,
          stroke: color,
          'stroke-width': isCurrentSelected ? 3 : 2.35,
          'stroke-linecap': 'round',
        });
        const dash = dashForType(step.step_type);
        if (dash) seg.setAttribute('stroke-dasharray', dash);
        this.svg.appendChild(seg);
        drawArrowHead(x1, y1, x2, y2, color);
      }

      if (this.isPlaying && this.completedSteps < totalSteps) {
        const active = steps[this.completedSteps];
        const x1 = xForCyl(active.from_cylinder);
        const y1 = yForStep(this.completedSteps);
        const color = strokeForType(active.step_type);

        const activeHalo = createSvgEl('line', {
          x1: x1,
          y1: y1,
          x2: headX,
          y2: headY,
          stroke: 'var(--accent-tint-strong)',
          'stroke-width': 7,
          'stroke-linecap': 'round',
        });
        this.svg.appendChild(activeHalo);

        const partial = createSvgEl('line', {
          x1: x1,
          y1: y1,
          x2: headX,
          y2: headY,
          stroke: color,
          'stroke-width': 3,
          'stroke-linecap': 'round',
        });
        const dash = dashForType(active.step_type);
        if (dash) partial.setAttribute('stroke-dasharray', dash);
        this.svg.appendChild(partial);
      }

      // --- 6. Vertex Markers & Interactive Tooltips ---
      const self = this;

      const startX = xForCyl(sim.initial_head);
      const startY = yForStep(0);
      const startGroup = createSvgEl('g', { style: 'cursor:pointer' });
      startGroup.appendChild(
        createSvgEl('circle', {
          cx: startX,
          cy: startY,
          r: 7,
          fill: 'var(--neutral-tint)',
          stroke: 'var(--text-muted)',
          'stroke-width': 1.6,
        })
      );
      startGroup.appendChild(
        createSvgEl('circle', {
          cx: startX,
          cy: startY,
          r: 3.5,
          fill: 'var(--text-muted)',
        })
      );
      startGroup.addEventListener('mousemove', function (e) {
        self.showTooltip(e, [
          'Initial Head: Cylinder ' + sim.initial_head,
          'Step 0 (Starting Position)',
        ]);
      });
      startGroup.addEventListener('mouseleave', function () {
        self.hideTooltip();
      });
      startGroup.addEventListener('click', function () {
        self.goToStep(0);
        if (typeof self.opts.onStepSelect === 'function') {
          self.opts.onStepSelect(0);
        }
      });
      this.svg.appendChild(startGroup);

      steps.forEach(function (step, idx) {
        const stepNum = idx + 1;
        const cx = xForCyl(step.to_cylinder);
        const cy = yForStep(stepNum);
        const isReached = stepNum <= self.completedSteps;

        const g = createSvgEl('g', { style: 'cursor:pointer' });

        if (!step.services_request) {
          const dColor = step.step_type === 'boundary' ? 'var(--warning)' : 'var(--info)';
          const size = 5.4;
          const pts = [
            cx + ',' + (cy - size),
            cx + size + ',' + cy,
            cx + ',' + (cy + size),
            cx - size + ',' + cy,
          ].join(' ');
          g.appendChild(
            createSvgEl('polygon', {
              points: pts,
              fill: isReached ? dColor : 'var(--viz-node-bg)',
              stroke: dColor,
              'stroke-width': 1.9,
            })
          );
        } else {
          g.appendChild(
            createSvgEl('circle', {
              cx: cx,
              cy: cy,
              r: isReached ? 5.1 : 4.2,
              fill: isReached ? 'var(--success)' : 'var(--viz-node-bg)',
              stroke: isReached ? 'var(--viz-node-bg)' : 'var(--text-muted)',
              'stroke-width': 1.8,
            })
          );
        }

        if (totalSteps <= 24 || stepNum === totalSteps || !step.services_request) {
          const labelOffset = cx > svgWidth - 95 ? -10 : 10;
          const anchor = cx > svgWidth - 95 ? 'end' : 'start';
          const nodeLbl = createSvgEl('text', {
            x: cx + labelOffset,
            y: cy + 3.5,
            fill: isReached ? 'var(--text-primary)' : 'var(--text-muted)',
            'font-size': 10.5,
            'font-weight': 600,
            'font-family': 'var(--font-mono)',
            'text-anchor': anchor,
          });
          nodeLbl.textContent = String(step.to_cylinder);
          g.appendChild(nodeLbl);
        }

        g.addEventListener('mousemove', function (e) {
          self.showTooltip(e, [
            'Step ' + step.step + ': ' + step.from_cylinder + ' → ' + step.to_cylinder + ' (' + step.action_label + ')',
            'Movement: ' + step.distance + ' cyl | Cumulative: ' + step.cumulative_distance + ' cyl',
            step.services_request ? 'Services Request #' + (step.request_index + 1) : 'Physical travel only (no request serviced)',
          ]);
        });
        g.addEventListener('mouseleave', function () {
          self.hideTooltip();
        });
        g.addEventListener('click', function () {
          self.goToStep(stepNum);
          if (typeof self.opts.onStepSelect === 'function') {
            self.opts.onStepSelect(stepNum);
          }
        });

        self.svg.appendChild(g);
      });

      // --- 7. Active Disk Head Indicator Ring ---
      const headGroup = createSvgEl('g', { 'pointer-events': 'none' });
      headGroup.appendChild(
        createSvgEl('circle', {
          cx: headX,
          cy: headY,
          r: 10.5,
          fill: 'var(--accent-tint-strong)',
          stroke: 'var(--accent)',
          'stroke-width': 1.6,
        })
      );
      headGroup.appendChild(
        createSvgEl('circle', {
          cx: headX,
          cy: headY,
          r: 4.5,
          fill: 'var(--accent)',
        })
      );
      this.svg.appendChild(headGroup);
    }
  }

  global.DiskLabViz = {
    DiskVisualizer: DiskVisualizer,
  };
})(window);
