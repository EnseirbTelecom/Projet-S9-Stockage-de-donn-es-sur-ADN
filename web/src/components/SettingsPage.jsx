export default function SettingsPage({ catalog, settings, onSettingsChange, onBack }) {
  const updateSettings = (changes) => {
    onSettingsChange((current) => ({ ...current, ...changes }));
  };

  const selectedChannel = catalog?.channel?.find((item) => item.slug === settings.channel);
  const selectedProtection = catalog?.protection
    ?.find((item) => item.slug === settings.protection);
  const channelParameters = Object.entries(selectedChannel?.parameters ?? {})
    .filter(([name]) => name !== 'seed');
  const protectionParameters = Object.entries(selectedProtection?.parameters ?? {})
    .filter(([name]) => !['pi', 'pd', 'pts'].includes(name));
  const probabilityTotal = ['pts', 'pi', 'pd'].reduce(
    (total, name) => total + (settings.channelParameters[name] ?? 0),
    0,
  );
  const validChannelParameters = settings.protection === 'bcjr_ldpc'
    ? probabilityTotal < 1
    : probabilityTotal <= 1;

  const syncProtectionChannelModel = (slug, parameters, currentParameters) => {
    if (settings.protection !== 'bcjr_ldpc') return currentParameters;
    if (slug === 'modele1') {
      return {
        ...currentParameters,
        pi: parameters.pi ?? 0.01,
        pd: parameters.pd ?? 0.01,
        pts: parameters.pts ?? 0.01,
      };
    }
    if (slug === 'substitution') {
      return {
        ...currentParameters,
        pi: 0,
        pd: 0,
        pts: parameters.error_rate ?? 0.05,
      };
    }
    return currentParameters;
  };

  const selectChannel = (slug) => {
    const channel = catalog?.channel?.find((item) => item.slug === slug);
    const parameters = Object.fromEntries(
      Object.entries(channel?.parameters ?? {})
        .filter(([name]) => name !== 'seed')
        .map(([name, parameter]) => [name, parameter.default ?? 0]),
    );
    const protectionParameters = syncProtectionChannelModel(
      slug,
      parameters,
      settings.protectionParameters ?? {},
    );
    updateSettings({ channel: slug, channelParameters: parameters, protectionParameters });
  };

  const updateChannelParameter = (name, value) => {
    const channelParameters = { ...settings.channelParameters, [name]: value };
    const protectionParameters = syncProtectionChannelModel(
      settings.channel,
      channelParameters,
      settings.protectionParameters ?? {},
    );
    updateSettings({ channelParameters, protectionParameters });
  };

  const selectProtection = (slug) => {
    const protection = catalog?.protection?.find((item) => item.slug === slug);
    const protectionParameters = Object.fromEntries(
      Object.entries(protection?.parameters ?? {})
        .map(([name, parameter]) => [name, parameter.default ?? 0]),
    );
    const channel = settings.channel;
    if (slug === 'bcjr_ldpc' && channel === 'modele1') {
      ['pi', 'pd', 'pts'].forEach((name) => {
        protectionParameters[name] = settings.channelParameters[name] ?? protectionParameters[name];
      });
    } else if (slug === 'bcjr_ldpc' && channel === 'substitution') {
      protectionParameters.pi = 0;
      protectionParameters.pd = 0;
      protectionParameters.pts = settings.channelParameters.error_rate ?? 0.05;
    }
    updateSettings({ protection: slug, protectionParameters });
  };

  const updateProtectionParameter = (name, value) => {
    updateSettings({
      protectionParameters: {
        ...settings.protectionParameters,
        [name]: value,
      },
    });
  };

  return (
    <section className="card settings-page">
      <div className="settings-heading">
        <div>
          <h2>Paramètres de la chaîne</h2>
          <p>Les modifications sont conservées lorsque tu navigues entre les pages.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={onBack}>
          Retour aux fichiers
        </button>
      </div>

      <section className="control-section">
        <h3>Encodage et protection à l'import</h3>
        <div className="controls-inline">
          <label className="field field-strategy">
            <span className="field-label">Encodeur</span>
            <select
              value={settings.encoder}
              onChange={(event) => updateSettings({ encoder: event.target.value })}
              disabled={!catalog?.encoder?.length}
            >
              {catalog?.encoder?.map((item) => (
                <option key={item.slug} value={item.slug} title={item.description}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field field-strategy">
            <span className="field-label">Protection appliquée à l'import</span>
            <select
              value={settings.protection}
              onChange={(event) => selectProtection(event.target.value)}
              disabled={!catalog?.protection?.length}
            >
              <option value="none">Aucune protection</option>
              {catalog?.protection?.map((item) => (
                <option key={item.slug} value={item.slug} title={item.description}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field field-seed">
            <span className="field-label">Graine aléatoire</span>
            <input
              type="number"
              value={settings.seed}
              placeholder="Aléatoire"
              onChange={(event) => updateSettings({ seed: event.target.value })}
            />
          </label>
        </div>

        {protectionParameters.length > 0 && (
          <div className="controls-inline">
            {protectionParameters.map(([name, parameter]) => (
              <label className="field field-parameter" key={name}>
                <span className="field-label">{parameter.label ?? name}</span>
                <input
                  type="number"
                  min={parameter.min}
                  max={parameter.max}
                  step={parameter.type === 'integer' ? 1 : 0.01}
                  value={settings.protectionParameters?.[name] ?? parameter.default ?? ''}
                  onChange={(event) => updateProtectionParameter(name, Number(event.target.value))}
                />
              </label>
            ))}
          </div>
        )}
      </section>

      <section className="control-section">
        <h3>Canal et décodage au téléchargement</h3>
        <div className="controls-inline">
          <label className="field field-strategy">
            <span className="field-label">Canal de transmission</span>
            <select
              value={settings.channel}
              onChange={(event) => selectChannel(event.target.value)}
            >
              <option value="">Aucun canal</option>
              {catalog?.channel?.map((item) => (
                <option key={item.slug} value={item.slug} title={item.description}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field field-strategy">
            <span className="field-label">Décodeur</span>
            <select
              value={settings.decoder}
              onChange={(event) => updateSettings({ decoder: event.target.value })}
              disabled={!catalog?.decoder?.length}
            >
              {catalog?.decoder?.map((item) => (
                <option key={item.slug} value={item.slug} title={item.description}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {channelParameters.length > 0 && (
          <div className="controls-inline">
            {channelParameters.map(([name, parameter]) => (
              <label className="field field-parameter" key={name}>
                <span className="field-label">{parameter.label ?? name}</span>
                <input
                  type="number"
                  min={parameter.min}
                  max={parameter.max}
                  step={parameter.type === 'integer' ? 1 : 0.01}
                  value={settings.channelParameters[name] ?? parameter.default ?? ''}
                  onChange={(event) => updateChannelParameter(name, Number(event.target.value))}
                />
              </label>
            ))}
          </div>
        )}

        {!validChannelParameters && (
          <span className="field-validation" role="alert">
            La somme de pts, pi et pd doit être inférieure à 1 pour le décodage BCJR.
          </span>
        )}
        <p className="control-note">
          {settings.protection === 'bcjr_ldpc'
            ? 'À l’import, la séquence est protégée par LDPC et des marqueurs de synchronisation. Au téléchargement, le canal est simulé puis le décodeur BCJR-LDPC restaure la séquence avant le décodage.'
            : settings.protection === 'replication'
              ? 'À l’import, la séquence est protégée par réplication. Cette protection ne corrige pas les insertions et suppressions.'
              : 'Aucune protection contre les erreurs n’est appliquée à l’import.'}
        </p>
      </section>
    </section>
  );
}
