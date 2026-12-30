export default function SummaryPanel({ result }) {
  const { stats, integrity, original_message, received_message, seed } = result;
  const propagated = stats.errors_injected - stats.errors_corrected;

  const statItems = [
    { label: 'Bits du message', value: stats.bits },
    { label: 'Bases émises', value: stats.bases_source },
    { label: 'Bases transmises', value: stats.bases_sent },
    { label: 'Erreurs injectées', value: stats.errors_injected },
    { label: 'Erreurs corrigées', value: stats.errors_corrected },
    { label: 'Erreurs non corrigées (estimation)', value: propagated },
    { label: 'Protection', value: stats.protection ? 'Activée' : 'Désactivée' },
  ];

  return (
    <section className="card summary-panel" aria-label="Bilan de la transmission">
      <header className="summary-header">
        <div>
          <p className="summary-kicker">Résultat de la simulation</p>
          <h2>Bilan de la transmission</h2>
        </div>
        <span
          className={`summary-verdict ${integrity ? 'summary-verdict-ok' : 'summary-verdict-error'}`}
          role="status"
        >
          {integrity ? 'Transmission réussie' : 'Transmission altérée'}
        </span>
      </header>
      <p className={`summary-verdict-description ${integrity ? '' : 'summary-verdict-description-error'}`}>
        {integrity
          ? 'Le message reconstruit est identique au message initial.'
          : 'Le message reconstruit diffère du message initial.'}
      </p>

      <div className="compare-grid">
        <div className="compare-box">
          <h3>Message initial</h3>
          <p className="text-block">{original_message}</p>
        </div>
        <div className="compare-box">
          <h3>Message reconstruit</h3>
          <p className={`text-block ${integrity ? '' : 'text-corrupted'}`}>{received_message}</p>
        </div>
      </div>

      <div className="summary-stats">
        <h3>Statistiques de l’expérience</h3>
        <div className="stats-grid">
          {statItems.map((item) => (
            <div className="stat-item" key={item.label}>
              <span className="stat-value">{item.value}</span>
              <span className="stat-label">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="summary-note">
        Le verdict repose sur la comparaison des messages, pas sur le nombre d’erreurs.
      </p>
      <p className="seed-note">
        Graine aléatoire utilisée : <code>{seed}</code>. Réutilisez cette valeur avec les mêmes
        paramètres pour reproduire les erreurs du canal.
      </p>
      {stats.bits_incomplets_ignores > 0 && (
        <p className="summary-warning">
          {stats.bits_incomplets_ignores} bit(s) incomplet(s) en fin de séquence ont été ignorés.
        </p>
      )}
    </section>
  );
}
