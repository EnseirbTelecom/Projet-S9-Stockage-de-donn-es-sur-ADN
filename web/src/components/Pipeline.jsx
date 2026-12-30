const STEP_ROLES = {
  source: 'Information initiale',
  bits: 'Conversion UTF-8',
  encode: 'Conversion en bases ADN',
  protect: 'Protection des données',
  channel: 'Transmission avec altérations',
  restore: 'Correction des erreurs',
  decode: 'Reconversion en bits',
  result: 'Message reconstruit',
};

const STATE_LABELS = {
  done: 'Terminée',
  active: 'En cours',
  waiting: 'En attente',
};

export default function Pipeline({ steps = [], current, onSelect }) {
  if (steps.length === 0) return null;

  return (
    <ol className="pipeline" aria-label="Étapes de la transmission" tabIndex={0}>
      {steps.map((step, i) => {
        const state = i < current ? 'done' : i === current ? 'active' : 'waiting';
        const isDone = state === 'done';
        const isActive = state === 'active';

        return (
          <li className="pipeline-node-wrap" key={step.id}>
            {i > 0 && (
              <div
                className={`pipeline-link ${isDone || isActive ? 'link-done' : ''}`}
                aria-hidden="true"
              />
            )}
            <button
              type="button"
              className={`pipeline-node ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}`}
              onClick={() => onSelect(i)}
              aria-current={isActive ? 'step' : undefined}
            >
              <span className="sr-only">Étape {i + 1} sur {steps.length}, </span>
              <span className="node-index" aria-hidden="true">{isDone ? 'OK' : i + 1}</span>
              <span className="node-label">{step.label}</span>
              <span className="node-role">{STEP_ROLES[step.id] ?? 'Transformation de données'}</span>
              <span className="node-state">{STATE_LABELS[state]}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
