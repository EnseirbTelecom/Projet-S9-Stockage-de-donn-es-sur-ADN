import { StepData, DataLegend } from './DataViews';

const KIND_LABELS = {
  text: 'Texte',
  bits: 'Bits',
  dna: 'Séquence ADN',
};

const STEP_PURPOSE = {
  source: 'Conserver le point de départ pour pouvoir comparer le message final.',
  bits: 'Représenter le texte sous une forme que les encodeurs ADN peuvent traiter.',
  encode: 'Transformer les bits en symboles A, T, C et G.',
  protect: 'Ajouter une redondance pour faciliter la correction des altérations.',
  channel: 'Simuler les altérations possibles lors de la transmission ou de la lecture.',
  restore: 'Utiliser la redondance pour restaurer les bases altérées.',
  decode: 'Reconvertir la séquence ADN en bits exploitables.',
  result: 'Vérifier si le message reconstruit est identique à l’original.',
};

const ERROR_TYPE_LABELS = {
  insertion: 'Insertion',
  deletion: 'Suppression',
  substitution: 'Substitution',
};

function indexList(items, key = 'index') {
  return new Set((items ?? []).map((item) => item[key]));
}

function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function ErrorTable({ items, columns, emptyText }) {
  if (!items || items.length === 0) {
    return <p className="empty-note">{emptyText}</p>;
  }

  return (
    <div className="table-scroll">
      <table className="detail-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col">{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i}>
              {columns.map((col) => (
                <td key={col.key} data-label={col.label}>{col.format(item)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function StepDetail({ step, index = 0, total = 1 }) {
  const isChannel = step.id === 'channel';
  const isRestore = step.id === 'restore';
  const errors = step.errors ?? [];
  const corrections = step.corrections ?? [];
  const inputKind = step.input_kind || step.kind;
  const outputKind = step.output_kind || step.kind;

  const outputMarked = isChannel ? indexList(errors) : new Set();
  const inputMarked = isRestore ? indexList(corrections) : new Set();
  const sameData = step.input === step.output;
  const purpose = STEP_PURPOSE[step.id] ?? 'Observer comment cette étape transforme les données.';

  return (
    <section className="card step-detail" aria-label={`Détail de l’étape ${step.label}`}>
      <header className="step-detail-header">
        <div>
          <p className="step-kicker">Étape {index + 1} sur {total}</p>
          <h2>{step.label}</h2>
        </div>
        <div className="step-badges">
          {step.strategy && <span className="badge">Stratégie : {step.strategy}</span>}
          {isChannel && (
            <span className={`badge ${errors.length > 0 ? 'badge-error' : 'badge-ok'}`}>
              {countLabel(errors.length, 'altération', 'altérations')}
            </span>
          )}
          {isRestore && (
            <span className={`badge ${corrections.length > 0 ? 'badge-ok' : 'badge-neutral'}`}>
              {countLabel(corrections.length, 'base corrigée', 'bases corrigées')}
            </span>
          )}
        </div>
      </header>

      <div className="step-explainer">
        <div>
          <h3>Entrée</h3>
          <p>{KIND_LABELS[inputKind] || inputKind || 'Données'}</p>
        </div>
        <div>
          <h3>Opération</h3>
          <p>{step.description}</p>
        </div>
        <div>
          <h3>Sortie</h3>
          <p>{KIND_LABELS[outputKind] || outputKind || 'Données'}</p>
        </div>
      </div>
      <p className="step-purpose">
        <strong>Pourquoi cette étape ?</strong> {purpose}
      </p>

      <div className={`step-data-grid ${sameData ? 'single' : ''}`}>
        <div className="data-panel">
          <h3>
            Données d'entrée <span className="data-kind">({KIND_LABELS[inputKind] || inputKind})</span>
          </h3>
          <StepData
            kind={inputKind}
            value={step.input}
            markedIndices={inputMarked}
            markType="corrected"
          />
          <DataLegend kind={inputKind} />
        </div>

        {!sameData && (
          <div className="data-panel">
            <h3>
              Données de sortie <span className="data-kind">({KIND_LABELS[outputKind] || outputKind})</span>
            </h3>
            <StepData
              kind={outputKind}
              value={step.output}
              markedIndices={outputMarked}
              markType="error"
            />
            {outputKind !== inputKind && <DataLegend kind={outputKind} />}
          </div>
        )}
      </div>
      {sameData && (
        <p className="same-data-note">Entrée et sortie sont identiques à cette étape.</p>
      )}

      {isChannel && (
        <div className="event-section">
          <h4>Altérations introduites par le canal</h4>
          <ErrorTable
            items={errors}
            columns={[
              { key: 'pos', label: 'Position', format: (e) => e.index + 1 },
              {
                key: 'type',
                label: 'Type',
                format: (e) => e.type ? ERROR_TYPE_LABELS[e.type] ?? e.type : 'Substitution',
              },
              { key: 'original', label: 'Émise', format: (e) => e.original || '(vide)' },
              { key: 'received', label: 'Reçue', format: (e) => e.received || '(vide)' },
            ]}
            emptyText="Aucune altération n’a été introduite : la séquence reçue est identique à la séquence émise."
          />
        </div>
      )}

      {isRestore && (
        <div className="event-section">
          <h4>Corrections appliquées par la protection</h4>
          <ErrorTable
            items={corrections}
            columns={[
              { key: 'block', label: 'Bloc', format: (e) => e.block + 1 },
              { key: 'pos', label: 'Position', format: (e) => e.index + 1 },
              { key: 'received', label: 'Reçue', format: (e) => e.received || '(vide)' },
              { key: 'corrected', label: 'Restaurée', format: (e) => e.corrected || '(vide)' },
            ]}
            emptyText="Aucune correction n’a été nécessaire pour cette séquence."
          />
        </div>
      )}
    </section>
  );
}
