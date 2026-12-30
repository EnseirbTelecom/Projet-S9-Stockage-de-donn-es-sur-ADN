import { useEffect, useState } from 'react';
import { runTransmission } from '../lib/api';
import ControlPanel from './ControlPanel';
import Pipeline from './Pipeline';
import StepDetail from './StepDetail';
import SummaryPanel from './SummaryPanel';

const STEP_DURATION = 1500;

const ARCHITECTURE = [
  {
    role: 'Classe abstraite (core/)',
    items: [
      ['BaseEncodeur', 'core/base_encoder.py — contrat encode(data) -> str'],
      ['BaseDecodeur', 'core/base_decoder.py — contrat decode(sequence) -> str'],
      ['BaseCanal', 'core/base_channel.py — contrat transmit(sequence) -> dict'],
      ['BaseProtection', 'core/base_protection.py — contrats protect / restore'],
    ],
  },
  {
    role: 'Implémentations',
    items: [
      ['One2OneEncoder', 'encoders/ — 0 -> A/T, 1 -> C/G'],
      ['One2OneDecoder', 'decoders/ — A/T -> 0, C/G -> 1'],
      ['SubstitutionChannel', 'channels/ — substitutions aléatoires de bases'],
      ['ReplicationProtection', 'protections/ — réplication ×3 et vote majoritaire'],
    ],
  },
  {
    role: 'Wrappers (wrappers/)',
    items: [
      ['EncodeWrapper / DecodeWrapper', 'interface homogène pour encoder et décoder'],
      ['ChannelWrapper', 'interface homogène pour les modèles de canal'],
      ['ProtectionWrapper', 'interface homogène pour la protection'],
    ],
  },
];

export default function DemoPage({ catalog }) {
  const [result, setResult] = useState(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const start = async (params) => {
    setLoading(true);
    setPlaying(false);
    setError(null);
    try {
      const data = await runTransmission(params);
      setResult(data);
      setCurrentStep(0);
      setPlaying(true);
    } catch (e) {
      setError(e.message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const isComplete = Boolean(result && currentStep >= result.steps.length - 1);
  const statusState = error
    ? 'error'
    : loading
      ? 'loading'
      : result
        ? isComplete
          ? 'complete'
          : playing
            ? 'playing'
            : 'ready'
        : 'idle';
  const statusLabel = error
    ? 'Erreur de simulation'
    : loading
      ? 'Transmission en cours'
      : result
        ? isComplete
          ? 'Simulation terminée'
          : playing
            ? 'Lecture en cours'
            : 'Simulation prête'
        : 'En attente';

  useEffect(() => {
    if (!playing || !result) return undefined;

    if (currentStep >= result.steps.length - 1) {
      setPlaying(false);
      return undefined;
    }

    const timer = setTimeout(() => setCurrentStep((s) => s + 1), STEP_DURATION);
    return () => clearTimeout(timer);
  }, [playing, currentStep, result]);

  const goTo = (index) => {
    setPlaying(false);
    setCurrentStep(Math.max(0, Math.min(index, result ? result.steps.length - 1 : 0)));
  };

  const togglePlay = () => {
    if (!result) return;
    if (isComplete) {
      setCurrentStep(0);
      setPlaying(true);
    } else {
      setPlaying((p) => !p);
    }
  };

  const scrollToConfiguration = () => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    document.getElementById('configuration-demo')?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <>
      <section className="demo-hero" aria-labelledby="demo-title">
        <div className="demo-hero-content">
          <p className="demo-eyebrow">Démonstration pédagogique</p>
          <h2 id="demo-title">Simuler la transmission de données sur ADN</h2>
          <p className="demo-hero-description">
            Découvrez comment un message numérique devient une séquence de bases, traverse un canal
            bruité, puis est reconstruit à la réception. Cette simulation ne stocke pas de fichier.
          </p>
          <div className="demo-hero-steps" aria-label="Les trois temps de la simulation">
            <span>Encodage</span>
            <span>Transmission</span>
            <span>Correction</span>
          </div>
          <button type="button" className="btn-primary demo-hero-cta" onClick={scrollToConfiguration}>
            Configurer la simulation
          </button>
        </div>
        <div className="demo-status" data-state={statusState} role="status" aria-live="polite">
          <span className="demo-status-dot" aria-hidden="true" />
          {statusLabel}
        </div>
      </section>

      <section id="configuration-demo" className="demo-section" aria-labelledby="configuration-title">
        <div className="demo-section-heading">
          <span className="demo-section-number" aria-hidden="true">01</span>
          <div>
            <h2 id="configuration-title">Configurer la simulation</h2>
            <p>Choisissez un message et les conditions de transmission avant de lancer l’expérience.</p>
          </div>
        </div>
        <ControlPanel catalog={catalog} onRun={start} loading={loading} result={result} />
      </section>

      {error && <div className="banner banner-error" role="alert">{error}</div>}

      <section id="observation-demo" className="demo-section" aria-labelledby="observation-title">
        <div className="demo-section-heading">
          <span className="demo-section-number" aria-hidden="true">02</span>
          <div>
            <h2 id="observation-title">Observer la transmission</h2>
            <p>Parcourez les étapes et comparez les données avant et après chaque transformation.</p>
          </div>
        </div>

        {result ? (
          <>
            <section className="card pipeline-card" aria-label="Étapes de la transmission">
              <Pipeline steps={result.steps} current={currentStep} onSelect={goTo} />

              <div className="player-controls" role="group" aria-label="Commandes de lecture">
                <button type="button" className="btn-secondary" onClick={() => goTo(0)} disabled={loading}>
                  Revenir au début
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => goTo(currentStep - 1)}
                  disabled={currentStep === 0}
                >
                  Étape précédente
                </button>
                <button type="button" className="btn-primary btn-play" onClick={togglePlay}>
                  {isComplete ? "Revoir l'animation" : playing ? 'Pause' : 'Lecture'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => goTo(currentStep + 1)}
                  disabled={isComplete}
                >
                  Étape suivante
                </button>
                <span className="progress-note" aria-live="polite">
                  Étape {currentStep + 1} / {result.steps.length}
                </span>
              </div>
            </section>

            <StepDetail
              step={result.steps[currentStep]}
              index={currentStep}
              total={result.steps.length}
            />
          </>
        ) : (
          <div className="demo-empty-state">
            <p>
              {loading
                ? 'La simulation est en cours de préparation.'
                : 'Lancez la simulation pour découvrir chaque transformation étape par étape.'}
            </p>
          </div>
        )}
      </section>

      <section id="analysis-demo" className="demo-section" aria-labelledby="analysis-title">
        <div className="demo-section-heading">
          <span className="demo-section-number" aria-hidden="true">03</span>
          <div>
            <h2 id="analysis-title">Analyser les résultats</h2>
            <p>Comparez le message initial et le message reconstruit, puis consultez les statistiques.</p>
          </div>
        </div>
        {isComplete ? (
          <SummaryPanel result={result} />
        ) : (
          <div className="demo-empty-state">
            <p>Le bilan de la transmission apparaîtra à la fin de l’observation.</p>
          </div>
        )}
      </section>

      <details className="card architecture-card demo-architecture">
        <summary className="architecture-summary">
          <span className="architecture-title">Architecture logicielle</span>
          <span className="architecture-summary-note">
            Classes abstraites, wrappers et implémentations
          </span>
        </summary>
        <div className="architecture-content">
          <p className="architecture-intro">
            Chaque composant de la chaîne suit la même architecture : une classe abstraite définissant le
            contrat, un wrapper offrant une interface homogène, et une ou plusieurs implémentations
            concrètes testables indépendamment via les endpoints de l'API.
          </p>
          <div className="architecture-grid">
            {ARCHITECTURE.map((group) => (
              <div className="arch-group" key={group.role}>
                <h3>{group.role}</h3>
                <ul>
                  {group.items.map(([name, desc]) => (
                    <li key={name}>
                      <strong>{name}</strong>
                      <span>{desc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </details>
    </>
  );
}
