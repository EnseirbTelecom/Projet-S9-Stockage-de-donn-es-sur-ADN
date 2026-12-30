import { useEffect, useId, useState } from 'react';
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedId = useId();
  const channelErrorId = useId();
  const messageId = useId();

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
    <form className="card control-panel" onSubmit={submit} aria-label="Configuration de la simulation">
      <section className="control-section">
        <h3>Message à transmettre</h3>
        <div className="field field-message">
          <label className="field-label" htmlFor={messageId}>Texte à encoder (max 64 caractères)</label>
          <textarea
            id={messageId}
            value={message}
            maxLength={64}
            rows={2}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Saisir un message..."
          />
          <span className="message-samples">
            <span>Exemples :</span>
            {SAMPLE_MESSAGES.map((sample) => (
              <button key={sample} type="button" className="sample-btn" onClick={() => setMessage(sample)}>
                {sample}
              </button>
            ))}
          </span>
        </div>
      </section>

      <section className="control-section">
        <div className="control-section-heading">
          <h3>Canal et protection</h3>
          <p className="control-note">Choisissez le modèle d’altération et le mécanisme de correction.</p>
        </div>
        <div className="controls-inline">
          <StrategySelect
            label="Canal de transmission"
            items={catalog?.channel}
            value={channel}
            onChange={setChannel}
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
        </div>

        {Object.entries(selectedChannel?.parameters ?? {}).some(([name]) => name !== 'seed') && (
          <div className="channel-parameters">
            <span className="field-label">Paramètres du canal</span>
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
                      aria-describedby={!validChannelParameters ? channelErrorId : undefined}
                      onChange={(event) => setChannelParameters((current) => ({
                        ...current,
                        [name]: Number(event.target.value),
                      }))}
                    />
                  </label>
                ))}
            </div>
          </div>
        )}

        {!validChannelParameters && (
          <span id={channelErrorId} className="field-validation" role="alert">
            La somme de pts, pi et pd ne doit pas dépasser 1.
          </span>
        )}
      </section>

      <button
        type="button"
        className="advanced-toggle"
        aria-expanded={advancedOpen}
        aria-controls={advancedId}
        onClick={() => setAdvancedOpen((open) => !open)}
      >
        <span>Paramètres avancés</span>
        <span className="advanced-toggle-label">{advancedOpen ? 'Masquer' : 'Afficher'}</span>
      </button>

      <section
        id={advancedId}
        className="advanced-options"
        aria-label="Paramètres avancés"
        hidden={!advancedOpen}
      >
        <div className="controls-inline">
          <StrategySelect
            label="Conversion : binaire -> ADN"
            items={catalog?.encoder}
            value={encoder}
            onChange={setEncoder}
          />
          <StrategySelect
            label="Conversion : ADN -> binaire"
            items={catalog?.decoder}
            value={decoder}
            onChange={setDecoder}
          />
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
        <p className="control-note">
          Réutiliser la graine et les mêmes paramètres permet de reproduire les erreurs du canal.
        </p>
      </section>

      {sequence && (
        <section className="control-section dna-output-section">
          <div className="control-section-heading">
            <h3>Fichier ADN généré</h3>
            <p className="control-note">
              Séquence encodée, avec sa protection le cas échéant. Elle n’est pas enregistrée en base de données.
            </p>
          </div>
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
        </section>
      )}

      <div className="config-submit">
        <button type="submit" className="btn-primary config-submit-button" disabled={!canRun}>
          {loading ? 'Simulation en cours...' : 'Lancer la simulation'}
        </button>
        <p className="control-note">
          Vous pourrez ensuite observer chaque transformation étape par étape.
        </p>
      </div>
    </form>
  );
}
