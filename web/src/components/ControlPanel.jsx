import { useEffect, useState } from 'react';
import { DnaBlock } from './DataViews';

const SAMPLE_MESSAGES = ['Bonjour, monde !', 'ADN vs SILICIUM', 'Projet S9', 'ATCG-2024'];

const NONE_PROTECTION = 'none';

function StrategySelect({ label, items, value, onChange }) {
  if (!items || items.length === 0) return null;

  return (
    <label className="field field-strategy">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {items.map((item) => (
          <option
            key={item.slug}
            value={item.slug}
            title={item.description}
          >
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

// Récupère la séquence ADN émise (protégée le cas échéant) depuis le
// dernier résultat de transmission : c'est elle qui est téléchargeable.
export function extractEmittedSequence(result) {
  if (!result?.steps) return null;
  const protectStep = result.steps.find((step) => step.id === 'protect');
  if (protectStep) return protectStep.output;
  const encodeStep = result.steps.find((step) => step.id === 'encode');
  return encodeStep ? encodeStep.output : null;
}

function downloadSequence(sequence, filename) {
  const blob = new Blob([sequence], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ControlPanel({ catalog, onRun, loading, result }) {
  const [message, setMessage] = useState('Bonjour, monde !');
  const [channelParameters, setChannelParameters] = useState({});
  const [protection, setProtection] = useState('');
  const [seed, setSeed] = useState('');
  const [encoder, setEncoder] = useState('');
  const [decoder, setDecoder] = useState('');
  const [channel, setChannel] = useState('');

  // Sélection par défaut : première implémentation du catalogue
  useEffect(() => {
    if (!catalog) return;
    setEncoder((v) => v || catalog.encoder?.[0]?.slug || '');
    setDecoder((v) => v || catalog.decoder?.[0]?.slug || '');
    setChannel((v) => v || catalog.channel?.[0]?.slug || '');
    setProtection((v) => v || catalog.protection?.[0]?.slug || NONE_PROTECTION);
  }, [catalog]);

  const selectedChannel = catalog?.channel?.find((item) => item.slug === channel);

  useEffect(() => {
    if (!selectedChannel) return;
    const defaults = Object.fromEntries(
      Object.entries(selectedChannel.parameters ?? {})
        .filter(([name]) => name !== 'seed')
        .map(([name, parameter]) => [name, parameter.default ?? 0]),
    );
    setChannelParameters(defaults);
  }, [selectedChannel]);

  const protectionEnabled = protection !== '' && protection !== NONE_PROTECTION;
  const probabilityTotal = ['pts', 'pi', 'pd'].reduce(
    (total, name) => total + (channelParameters[name] ?? 0),
    0,
  );
  const validChannelParameters = probabilityTotal <= 1;
  const canRun = message.trim().length > 0 && !loading && validChannelParameters;

  const sequence = extractEmittedSequence(result);
  const dnaFilename = `${(message.trim() || 'adn').replace(/[^\w.-]+/g, '_').slice(0, 40) || 'adn'}.dna.txt`;

  const submit = (event) => {
    event.preventDefault();
    if (canRun) {
      onRun({
        message: message.trim(),
        useProtection: protectionEnabled,
        seed: seed.trim(),
        encoder,
        decoder,
        channel,
        channelParameters,
        protection: protectionEnabled ? protection : undefined,
      });
    }
  };

  return (
    <form className="card control-panel" onSubmit={submit}>
      <section className="control-section">
        <h3>Message au départ</h3>
        <label className="field field-message">
          <span className="field-label">Texte à encoder (max 64 caractères)</span>
          <textarea
            value={message}
            maxLength={64}
            rows={2}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Saisir le message..."
          />
          <span className="message-samples">
            Exemples :
            {SAMPLE_MESSAGES.map((sample) => (
              <button key={sample} type="button" className="sample-btn" onClick={() => setMessage(sample)}>
                {sample}
              </button>
            ))}
          </span>
        </label>
      </section>

      <section className="control-section">
        <h3>Encodage et protection</h3>
        <div className="controls-inline">
          <StrategySelect
            label="Conversion : Binaire -> ADN"
            items={catalog?.encoder}
            value={encoder}
            onChange={setEncoder}
          />
          <label className="field field-strategy">
            <span className="field-label">Protection</span>
            <select
              value={protection}
              onChange={(e) => setProtection(e.target.value)}
              disabled={!catalog?.protection?.length}
            >
              <option value={NONE_PROTECTION}>Aucune protection</option>
              {catalog?.protection?.map((item) => (
                <option
                  key={item.slug}
                  value={item.slug}
                  title={item.description}
                >
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-seed">
            <span className="field-label">Graine aléatoire (reproductibilité)</span>
            <input
              type="number"
              value={seed}
              placeholder="aléatoire"
              onChange={(e) => setSeed(e.target.value)}
            />
          </label>
        </div>
      </section>

      <section className="control-section">
        <h3>Fichier ADN</h3>
        <p className="control-note">
          Séquence encodée (avec sa protection le cas échéant), téléchargeable comme depuis
          l'accueil — elle n'est pas enregistrée en base de données.
        </p>
        {sequence ? (
          <div className="dna-download">
            <DnaBlock value={sequence} />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => downloadSequence(sequence, dnaFilename)}
            >
              Télécharger le fichier ADN
            </button>
          </div>
        ) : (
          <p className="control-note">
            Lancez une transmission pour générer la séquence ADN.
          </p>
        )}
      </section>

      <section className="control-section">
        <h3>Canal de transmission et décodage</h3>
        <div className="controls-inline">
          <StrategySelect
            label="Canal de transmission"
            items={catalog?.channel}
            value={channel}
            onChange={setChannel}
          />
          <StrategySelect
            label="Conversion : ADN -> Binaire"
            items={catalog?.decoder}
            value={decoder}
            onChange={setDecoder}
          />
        </div>

        <div className="controls-inline">
          {Object.entries(selectedChannel?.parameters ?? {})
            .filter(([name]) => name !== 'seed')
            .map(([name, parameter]) => (
              <label className="field field-parameter" key={name}>
                <span className="field-label">{parameter.label ?? name}</span>
                <input
                  type="number"
                  min={parameter.min}
                  max={parameter.max}
                  step={parameter.type === 'integer' ? 1 : 0.01}
                  value={channelParameters[name] ?? parameter.default ?? ''}
                  onChange={(event) => setChannelParameters((current) => ({
                    ...current,
                    [name]: Number(event.target.value),
                  }))}
                />
              </label>
            ))}
        </div>

        {!validChannelParameters && (
          <span className="field-validation" role="alert">
            La somme de pts, pi et pd ne doit pas dépasser 1.
          </span>
        )}

        <button type="submit" className="btn-primary" disabled={!canRun}>
          {loading ? 'Transmission en cours...' : 'Lancer la transmission'}
        </button>
      </section>
    </form>
  );
}
