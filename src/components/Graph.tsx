import { useMemo } from 'react';
import { PLANETS } from '../lib/planets';
import { stateAt, type Run } from '../lib/simulate';
import { kmh } from '../lib/words';

export type Measure = 'speed' | 'feltG' | 'height';

export const MEASURES: Record<Measure, { name: string; show: (value: number) => string }> = {
  speed: { name: 'Speed', show: (v) => `${kmh(v)} km/h` },
  feltG: { name: 'Force', show: (v) => `${v.toFixed(1)} g` },
  height: { name: 'Height', show: (v) => `${v.toFixed(0)} m` },
};

interface Props {
  runs: Run[];
  measure: Measure;
  time: number;
  length: number;
  onTime: (time: number) => void;
}

/** The recording of the drop. Dragging anywhere on it moves the drop to that moment. */
export function Graph({ runs, measure, time, length, onTime }: Props) {
  const top = useMemo(() => Math.max(...runs.flatMap((run) => run.samples.map((s) => s[measure]))) * 1.12 || 1, [runs, measure]);
  const x = (t: number) => (t / length) * 1000;
  const y = (value: number) => 100 - (value / top) * 100;

  const lines = useMemo(
    () =>
      runs.map((run) =>
        run.samples
          .filter((_, i) => i % 6 === 0 || i === run.samples.length - 1)
          .map((s, i) => `${i ? 'L' : 'M'}${x(s.time).toFixed(1)} ${y(s[measure]).toFixed(2)}`)
          .join(''),
      ),
    [runs, measure, length, top],
  );
  const brakeFrom = runs[0].samples.find((s) => s.braking)?.time ?? runs[0].duration;
  const names = MEASURES[measure];

  return (
    <div className="graph">
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        {runs.length === 1 && <rect className="graph-brake" x={x(brakeFrom)} y="0" width={x(runs[0].duration - brakeFrom)} height="100" />}
        {lines.map((d, i) => (
          <path key={i} d={d} className={i ? 'line second' : 'line'} vectorEffect="non-scaling-stroke" />
        ))}
        <line className="graph-now" x1={x(time)} x2={x(time)} y1="0" y2="100" vectorEffect="non-scaling-stroke" />
      </svg>
      {runs.length === 1 && (
        <span
          className={['graph-note', (runs[0].duration - brakeFrom) / length < 0.2 && 'before', measure === 'feltG' && 'high'].filter(Boolean).join(' ')}
          style={{ left: `${(brakeFrom / length) * 100}%` }}
        >
          Brake
        </span>
      )}
      {runs.map((run, i) => (
        <i key={i} className={i ? 'dot second' : 'dot'} style={{ left: `${(Math.min(time, run.duration) / length) * 100}%`, top: `${y(stateAt(run, Math.min(time, run.duration - 1e-4))[measure])}%` }} />
      ))}
      <input
        type="range"
        min={0}
        max={length}
        step={0.01}
        value={time}
        onChange={(e) => onTime(Number(e.target.value))}
        aria-label="Moment of the drop"
        aria-valuetext={`${time.toFixed(1)} seconds, ${runs.map((run) => `${PLANETS[run.setup.planet].name} ${names.show(stateAt(run, time)[measure])}`).join(', ')}`}
      />
    </div>
  );
}
