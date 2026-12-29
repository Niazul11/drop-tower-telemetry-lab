import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleHelp, Download, Eye, Link, Moon, Pause, Play, RotateCcw, SlidersHorizontal, Sun, TowerControl } from 'lucide-react';
import { Graph, MEASURES, type Measure } from './components/Graph';
import { HowItWorks } from './components/HowItWorks';
import { PLANETS, PLANET_IDS, type PlanetId } from './lib/planets';
import { fromQuery, toCsv, toQuery, type Experiment } from './lib/share';
import { SHAPES, SHAPE_IDS } from './lib/shapes';
import { LIMITS, simulate, stateAt, type Setup } from './lib/simulate';
import { inSentence, kmh, raceResult, verdict } from './lib/words';
import { Stage } from './scene/Stage';

const RATES = [
  { value: 1, name: '1×' },
  { value: 0.5, name: '½×' },
  { value: 0.2, name: '⅕×' },
];

export default function App() {
  const [experiment, setExperiment] = useState<Experiment>(() => fromQuery(location.search));
  const [dropped, setDropped] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(1);
  const [inside, setInside] = useState(false);
  const [measure, setMeasure] = useState<Measure>('speed');
  const [help, setHelp] = useState(false);
  const [notice, setNotice] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [noWebgl, setNoWebgl] = useState(false);

  const { setup, rival, night, shape } = experiment;
  const runs = useMemo(() => [setup, ...(rival ? [{ ...setup, planet: rival }] : [])].map((s: Setup) => simulate(s)), [setup, rival]);
  const drop = Math.max(...runs.map((run) => run.duration));
  // Play on for a moment after the end, so that an impact can be seen.
  const length = drop + 0.8;
  const texts = useMemo(() => runs.map(verdict), [runs]);
  const finished = dropped && time >= drop;

  useEffect(() => {
    try {
      stage.current = new Stage(canvas.current!);
    } catch {
      setNoWebgl(true);
    }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);

  useEffect(() => {
    stage.current?.show({
      towerHeight: setup.height,
      shape,
      inside,
      follow: dropped,
      night,
      lanes: runs.map((run) => ({
        planet: run.setup.planet,
        state: stateAt(run, time),
        sinceImpact: dropped && run.ending === 'hit' && time >= run.duration ? time - run.duration : null,
      })),
    });
  }, [runs, time, inside, dropped, night, shape, setup.height]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const passed = Math.min(0.1, (now - last) / 1000) * rate;
      last = now;
      setTime((t) => Math.min(length, t + passed));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, rate, length]);

  useEffect(() => {
    if (playing && time >= length) setPlaying(false);
  }, [playing, time, length]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const letGo = useCallback(() => {
    setTime(0);
    setDropped(true);
    setPlaying(true);
  }, []);

  const back = () => {
    setPlaying(false);
    setDropped(false);
    setTime(0);
    setInside(false);
    stage.current?.resetView();
  };

  const playPause = useCallback(() => {
    if (!dropped || (finished && !playing)) letGo();
    else setPlaying((p) => !p);
  }, [dropped, finished, playing, letGo]);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || (e.target as HTMLElement).closest('button, a, dialog')) return;
      e.preventDefault();
      playPause();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [playPause]);

  const change = (next: Partial<Setup>) => setExperiment((e) => ({ ...e, setup: { ...e.setup, ...next } }));
  const choosePlanet = (planet: PlanetId) => setExperiment((e) => ({ ...e, setup: { ...e.setup, planet }, rival: e.rival === planet ? e.setup.planet : e.rival }));
  const chooseRival = (planet: PlanetId) => setExperiment((e) => ({ ...e, setup: planet === e.setup.planet ? { ...e.setup, planet: e.rival! } : e.setup, rival: planet }));
  const race = (two: boolean) => setExperiment((e) => ({ ...e, rival: two ? (e.rival ?? (e.setup.planet === 'moon' ? 'earth' : 'moon')) : null }));

  const share = async () => {
    const link = `${location.origin}${location.pathname}?${toQuery(experiment)}`;
    history.replaceState(null, '', link);
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Link copied');
    } catch {
      setNotice('The link is in the address bar');
    }
  };

  const save = () => {
    const url = URL.createObjectURL(new Blob([toCsv(runs)], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `drop-${runs.map((r) => r.setup.planet).join('-')}-${setup.height}m.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className={night ? 'app night' : 'app'}>
      <main className={inside ? 'view inside' : 'view'}>
        <canvas ref={canvas} aria-label={`3D view of the drop tower on ${runs.map((r) => inSentence(r.setup.planet)).join(' and ')}. Drag to look around.`} role="img" />
        {noWebgl && <p className="no-webgl">This browser cannot show 3D, but the numbers and the graph below still work.</p>}

        <div className="lanes">
          {runs.map((run, i) => {
            const now = stateAt(run, time);
            const over = dropped && time >= run.duration;
            const text = texts[i];
            return (
              <section key={run.setup.planet} className={night || run.setup.planet === 'moon' ? 'lane dark' : 'lane'}>
                {!dropped && (rival ? (
                  <h2 className="world">{PLANETS[run.setup.planet].name}</h2>
                ) : (
                  <div className="intro">
                    <h1>Drop Tower</h1>
                    <p>A ride simulator with real physics. See how gravity changes the fall and the stop.</p>
                  </div>
                ))}
                {dropped && (
                <div className="card">
                  <h2 className="world">
                    {rival && <i className={i ? 'key second' : 'key'} aria-hidden="true" />}
                    {PLANETS[run.setup.planet].name}
                  </h2>
                  <dl className="now">
                    <div>
                      <dt>Speed</dt>
                      <dd>
                        {kmh(now.speed)}
                        <small>km/h</small>
                      </dd>
                    </div>
                    <div>
                      <dt>Height</dt>
                      <dd>
                        {now.height.toFixed(1)}
                        <small>m</small>
                      </dd>
                    </div>
                    <div>
                      <dt>Force on rider</dt>
                      <dd>
                        {now.feltG.toFixed(1)}
                        <small>g</small>
                      </dd>
                    </div>
                  </dl>
                <div className={over ? 'verdict shown' : 'verdict'} aria-hidden={!over}>
                  <div>
                    <strong>{text.title}</strong>
                    <p>{text.detail}</p>
                  </div>
                </div>
                </div>
                )}
              </section>
            );
          })}
        </div>

        {!dropped && (
          <div className="shapes">
            <span aria-hidden="true">Tower</span>
            <Choice label="Tower" options={SHAPE_IDS.map((value) => ({ value, name: SHAPES[value] }))} value={shape} onPick={(next) => setExperiment((e) => ({ ...e, shape: next }))} />
          </div>
        )}

        <div className="views">
          <button type="button" onClick={() => setHelp(true)}>
            <CircleHelp size={18} aria-hidden />
            <span>How it works</span>
          </button>
          <button type="button" onClick={() => setExperiment((e) => ({ ...e, night: !e.night }))}>
            {night ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
            <span>{night ? 'Day' : 'Night'}</span>
          </button>
          <button type="button" onClick={() => setInside(!inside)}>
            {inside ? <TowerControl size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            <span>{inside ? 'See the tower' : 'Ride inside'}</span>
          </button>
        </div>
        <p className="sr-only" aria-live="polite">
          {finished ? [...runs.map((run) => `${PLANETS[run.setup.planet].name}: ${verdict(run).title}. ${verdict(run).detail}`), rival ? raceResult(runs) : ''].join(' ') : ''}
        </p>
      </main>

      {!dropped ? (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            letGo();
          }}
        >
          <div className="worlds">
            <div className="tabs" role="group" aria-label="How many worlds">
              <button type="button" aria-pressed={!rival} onClick={() => race(false)}>
                One world
              </button>
              <button type="button" aria-pressed={!!rival} onClick={() => race(true)}>
                Compare two
              </button>
            </div>
            <PlanetPicker label="World" value={setup.planet} onPick={choosePlanet} />
            {rival && <PlanetPicker label="Second world" value={rival} onPick={chooseRival} />}
          </div>
          <div className="sliders">
            <Slider name="Height" unit="m" value={setup.height} limits={LIMITS.height} onChange={(height) => change({ height })} />
            <Slider name="Capsule weight" unit="kg" value={setup.mass} limits={LIMITS.mass} onChange={(mass) => change({ mass })} />
          </div>
          <label className="switch">
            <input type="checkbox" role="switch" checked={setup.air} onChange={(e) => change({ air: e.target.checked })} />
            <i aria-hidden="true" />
            <span>
              Air<span className="long"> resistance</span>
            </span>
          </label>
          <button type="submit" className="go">
            Drop
          </button>
        </form>
      ) : (
        <div className="panel playback">
          <button type="button" className="play" onClick={playPause} aria-label={playing ? 'Pause' : finished ? 'Drop again' : 'Play'}>
            {playing ? <Pause size={22} /> : finished ? <RotateCcw size={22} /> : <Play size={22} />}
          </button>
          <div className="recording">
            <div className="recording-top">
              <Choice label="Graph" options={(Object.keys(MEASURES) as Measure[]).map((value) => ({ value, name: MEASURES[value].name }))} value={measure} onPick={setMeasure} />
              <p className="clock">
                {rival && finished ? raceResult(runs) : <>{Math.min(time, drop).toFixed(1)} s</>}
              </p>
              <Choice label="Playback speed" options={RATES} value={rate} onPick={setRate} />
            </div>
            <Graph
              runs={runs}
              measure={measure}
              time={Math.min(time, drop)}
              length={length}
              onTime={(t) => {
                setPlaying(false);
                setTime(t);
              }}
            />
          </div>
          <div className="after">
            <button type="button" className="go" onClick={back}>
              <SlidersHorizontal size={18} aria-hidden />
              New drop
            </button>
            <div>
              <button type="button" className="text-button" onClick={share}>
                <Link size={16} aria-hidden />
                Copy link
              </button>
              <button type="button" className="text-button" onClick={save}>
                <Download size={16} aria-hidden />
                Data
              </button>
            </div>
          </div>
        </div>
      )}
      <HowItWorks
        open={help}
        onClose={() => setHelp(false)}
        onTry={() => {
          setHelp(false);
          setInside(false);
          setExperiment((e) => ({ ...e, setup: { planet: 'earth', height: 40, mass: 800, air: true }, rival: 'jupiter' }));
          letGo();
        }}
      />
      <p className={notice ? 'notice shown' : 'notice'} role="status">
        {notice}
      </p>
    </div>
  );
}

function PlanetPicker({ label, value, onPick }: { label: string; value: PlanetId; onPick: (planet: PlanetId) => void }) {
  return <Choice label={label} big options={PLANET_IDS.map((id) => ({ value: id, name: PLANETS[id].name }))} value={value} onPick={onPick} />;
}

interface ChoiceProps<T> {
  label: string;
  options: { value: T; name: string }[];
  value: T;
  onPick: (value: T) => void;
  big?: boolean;
}

function Choice<T extends string | number>({ label, options, value, onPick, big }: ChoiceProps<T>) {
  return (
    <div className={big ? 'choice big' : 'choice'} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onPick(option.value)}>
          {option.name}
        </button>
      ))}
    </div>
  );
}

interface SliderProps {
  name: string;
  unit: string;
  value: number;
  limits: { min: number; max: number; step: number };
  onChange: (value: number) => void;
}

function Slider({ name, unit, value, limits, onChange }: SliderProps) {
  const filled = ((value - limits.min) / (limits.max - limits.min)) * 100;
  return (
    <label className="slider">
      <span>{name}</span>
      <output>
        {value} {unit}
      </output>
      <input type="range" {...limits} value={value} aria-valuetext={`${value} ${unit}`} onChange={(e) => onChange(Number(e.target.value))} style={{ '--filled': `${filled}%` } as React.CSSProperties} />
    </label>
  );
}
