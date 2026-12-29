import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { BRAKE, ROUGH_G } from '../lib/simulate';
import { kmh } from '../lib/words';

interface Props {
  open: boolean;
  onClose: () => void;
  onTry: () => void;
}

export function HowItWorks({ open, onClose, onTry }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog ref={dialog} className="help" aria-labelledby="help-title" onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <div className="help-body">
        <header>
          <h2 id="help-title">How it works</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </header>
        <p>
          This is a drop tower, like the ride in an amusement park. You choose the world, the height and the weight of the capsule. The program then calculates the whole drop, 240 steps for every second.
        </p>
        <ol>
          <li>
            <Fall />
            <div>
              <h3>The fall</h3>
              <p>Gravity pulls the capsule down. The Moon pulls six times weaker than Earth, and Jupiter two and a half times stronger. Air slows the fall a little.</p>
            </div>
          </li>
          <li>
            <Brake />
            <div>
              <h3>The brake</h3>
              <p>
                The lower part of the tower has copper fins, and the capsule carries magnets. When the magnets pass the copper they slow the capsule without touching it. The brake is strongest at {kmh(BRAKE.criticalSpeed)} km/h, so a capsule that is too fast or too heavy can break through.
              </p>
            </div>
          </li>
          <li>
            <Stop />
            <div>
              <h3>The stop</h3>
              <p>The force on the rider is measured in g, and 1 g is your normal weight on Earth. A safe stop stays under {ROUGH_G} g and ends above the ground.</p>
            </div>
          </li>
        </ol>
        <footer>
          <p>Good first test: the same capsule on Earth and on Jupiter.</p>
          <button type="button" className="go" onClick={onTry}>
            Drop both
          </button>
        </footer>
      </div>
    </dialog>
  );
}

const Capsule = ({ y }: { y: number }) => (
  <g transform={`translate(24 ${y})`}>
    <rect width="26" height="22" rx="4" className="pic-capsule" />
    <rect y="7" width="26" height="6" className="pic-window" />
  </g>
);

const Mast = () => <path d="M58 4V92M70 4V92M58 14L70 26M70 26L58 38M58 38L70 50M70 50L58 62M58 62L70 74M70 74L58 86" className="pic-line" />;

function Fall() {
  return (
    <svg viewBox="0 0 88 96" aria-hidden="true">
      <Mast />
      <Capsule y={10} />
      <path d="M37 42V76M30 69L37 77L44 69" className="pic-arrow" />
    </svg>
  );
}

function Brake() {
  return (
    <svg viewBox="0 0 88 96" aria-hidden="true">
      <Mast />
      {[44, 56, 68, 80].map((y) => (
        <rect key={y} x="55" y={y} width="7" height="10" className="pic-copper" />
      ))}
      <Capsule y={50} />
      <path d="M37 42V12M30 19L37 11L44 19" className="pic-arrow" />
    </svg>
  );
}

function Stop() {
  return (
    <svg viewBox="0 0 88 96" aria-hidden="true">
      <Mast />
      <path d="M6 92H82" className="pic-arrow" />
      <Capsule y={46} />
      <path d="M37 73V87M32 73H42M32 87H42" className="pic-line" />
    </svg>
  );
}
