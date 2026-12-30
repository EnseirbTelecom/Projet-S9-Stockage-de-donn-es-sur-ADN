const BASE_CLASS = { A: 'base-a', T: 'base-t', C: 'base-c', G: 'base-g' };

const MAX_TILES = 1200;

export function TextBlock({ value = '' }) {
  return <div className="text-block">{value}</div>;
}

export function BitsBlock({ value = '' }) {
  const bytes = [];
  for (let i = 0; i < value.length; i += 8) {
    bytes.push(value.slice(i, i + 8));
  }

  return (
    <div
      className="bits-block"
      role="group"
      aria-label={`Suite de ${value.length} bits groupés par octets. Bits : ${value}`}
    >
      {bytes.map((byte, i) => (
        <span className="byte" key={i} aria-hidden="true">
          {byte.split('').map((bit, j) => (
            <span key={j} className={`bit bit-${bit}`}>{bit}</span>
          ))}
        </span>
      ))}
    </div>
  );
}

export function DnaBlock({ value = '', markedIndices = new Set(), markType = 'error' }) {
  const tiles = [];
  const limit = Math.min(value.length, MAX_TILES);
  const truncated = value.length > MAX_TILES;
  const markedPositions = [...markedIndices]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < limit)
    .sort((a, b) => a - b);
  const sequenceDescription = value.length <= 120
    ? ` Séquence : ${value}.`
    : ` Aperçu des 120 premières bases : ${value.slice(0, 120)}...`;
  const markedDescription = markedPositions.length > 0
    ? ` ${markType === 'error' ? 'Erreurs injectées' : 'Bases corrigées'} aux positions ${markedPositions
        .slice(0, 20)
        .map((index) => index + 1)
        .join(', ')}${markedPositions.length > 20 ? ' et autres' : ''}.`
    : '';
  const description = `Séquence ADN de ${value.length} bases.${truncated ? ` Affichage limité aux ${MAX_TILES} premières.` : ''}${sequenceDescription}${markedDescription}`;

  for (let i = 0; i < limit; i++) {
    const base = value[i];
    const marked = markedIndices.has(i);
    const classes = ['dna-tile', BASE_CLASS[base] || ''];
    if (marked) classes.push(markType === 'error' ? 'tile-error' : 'tile-corrected');
    tiles.push(
      <span
        key={i}
        className={classes.join(' ')}
        title={`Position ${i + 1}`}
        aria-hidden="true"
      >
        {base}
      </span>
    );
  }

  return (
    <div className="dna-block" role="group" aria-label={description}>
      {tiles}
      {truncated && (
        <p className="dna-truncated">
          Affichage limité aux {MAX_TILES} premières bases sur {value.length}.
        </p>
      )}
    </div>
  );
}

export function StepData({ kind, value, markedIndices, markType }) {
  if (kind === 'bits') return <BitsBlock value={value} />;
  if (kind === 'dna') return <DnaBlock value={value} markedIndices={markedIndices} markType={markType} />;
  return <TextBlock value={value} />;
}

export function DataLegend({ kind }) {
  if (kind === 'dna') {
    return (
      <div className="legend" aria-label="Légende de la séquence ADN">
        <span><span className="legend-swatch base-a">A</span> Adénine</span>
        <span><span className="legend-swatch base-t">T</span> Thymine</span>
        <span><span className="legend-swatch base-c">C</span> Cytosine</span>
        <span><span className="legend-swatch base-g">G</span> Guanine</span>
        <span><span className="legend-swatch tile-error">E</span> Erreur injectée</span>
        <span><span className="legend-swatch tile-corrected">C</span> Base corrigée</span>
      </div>
    );
  }
  if (kind === 'bits') {
    return (
      <div className="legend" aria-label="Légende des bits">
        <span><span className="legend-swatch bit bit-0">0</span> Bit 0</span>
        <span><span className="legend-swatch bit bit-1">1</span> Bit 1</span>
        <span>Groupement par octets de 8 bits</span>
      </div>
    );
  }
  return null;
}
