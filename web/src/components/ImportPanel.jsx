import { useEffect, useState } from 'react';
import {
  importDnaFile,
  fetchDnaFiles,
  dnaFileDownloadUrl,
  renameDnaFile,
  deleteDnaFile,
} from '../lib/api';

function formatBytes(size) {
  if (size < 1024) return `${size} o`;
  return `${(size / 1024).toFixed(1)} Ko`;
}

function formatSizeBases(count) {
  return count.toLocaleString('fr-FR');
}

function formatDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fr-FR');
}

export function getFileIcon(filename) {
  const extension = filename.includes('.')
    ? filename.split('.').pop().toLowerCase()
    : filename.toLowerCase();

  const icons = {
    pdf: 'bi-file-earmark-pdf',

    doc: 'bi-file-earmark-word',
    docx: 'bi-file-earmark-word',

    xls: 'bi-file-earmark-ruled',
    xlsx: 'bi-file-earmark-ruled',
    csv: 'bi-file-earmark-spreadsheet',

    png: 'bi-file-earmark-image',
    jpg: 'bi-file-earmark-image',
    jpeg: 'bi-file-earmark-image',
    gif: 'bi-file-earmark-image',
    svg: 'bi-file-earmark-image',

    zip: 'bi-file-earmark-zip',
    rar: 'bi-file-earmark-zip',

    txt: 'bi-file-earmark-text',

    mp3: 'bi-file-earmark-music',
    wav: 'bi-file-earmark-music',

    mp4: 'bi-file-earmark-play',
    avi: 'bi-file-earmark-play',

    py : 'bi-filetype-py',

    archiv : 'bi-archive',
    param : 'bi-gear',
    upload : 'bi-cloud-upload',
  };

  return icons[extension] || 'bi-file-earmark';
}

const sortOptions = [
  {
    label: "Date d'ajout : plus récent",
    compare: (a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0),
  },
  {
    label: "Date d'ajout : plus ancien",
    compare: (a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0),
  },
  {
    label: 'Nom : A à Z',
    compare: (a, b) => a.filename.localeCompare(b.filename, 'fr', { sensitivity: 'base', numeric: true }),
  },
  {
    label: 'Nom : Z à A',
    compare: (a, b) => b.filename.localeCompare(a.filename, 'fr', { sensitivity: 'base', numeric: true }),
  },
];

export default function ImportPanel() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [stored, setStored] = useState([]);
  const [sortIndex, setSortIndex] = useState(0);
  const [error, setError] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  const refreshStored = () => {
    fetchDnaFiles()
      .then((files) => setStored(files))
      .catch(() => setStored([]));
  };

  useEffect(() => {
    refreshStored();
  }, []);

  // Ferme le menu à points quand on clique en dehors.
  useEffect(() => {
    if (openMenuId === null) return undefined;
    const close = () => setOpenMenuId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openMenuId]);

  const startRename = (item) => {
    setOpenMenuId(null);
    setActionError(null);
    setRenamingId(item.id);
    setRenameValue(item.filename);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameValue('');
  };

  const confirmRename = async (item) => {
    const filename = renameValue.trim();
    if (!filename || filename === item.filename) {
      cancelRename();
      return;
    }
    setBusyId(item.id);
    setActionError(null);
    try {
      const updated = await renameDnaFile(item.id, filename);
      setStored((files) => files.map((f) => (f.id === item.id ? updated : f)));
      cancelRename();
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async (item) => {
    setOpenMenuId(null);
    if (!window.confirm(`Supprimer définitivement « ${item.filename} » ?`)) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      await deleteDnaFile(item.id);
      setStored((files) => files.filter((f) => f.id !== item.id));
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const canImport = file && !loading;
  const sortedFiles = [...stored].sort(sortOptions[sortIndex].compare);

  const submit = async (event) => {
    event.preventDefault();
    if (!canImport) return;

    setLoading(true);
    setError(null);
    try {
      await importDnaFile(file);
      refreshStored();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="card import-panel">
      <h2>Importer un fichier dans le drive ADN</h2>
      <p className="import-intro">
        Importez un fichier : son contenu binaire est converti en bits (UTF-8, 8 bits par octet)
        puis encodé en bases azotées par l'API, et la séquence ADN obtenue est enregistrée en base
        de données. Le fichier ADN reste téléchargeable à tout moment. Pour choisir l'encodeur, la
        protection ou le canal, utilisez la page <a href="#demo">Chaîne de transmission</a>.
      </p>

      <form className="import-form" onSubmit={submit}>
        <label className="field field-file">
          <span className="field-label">
            <i className={`bi ${getFileIcon('upload')} file-icon`} aria-hidden="true" />
            Fichier à encoder (512 Ko maximum)
          </span>
          <input
            type="file"
            onChange={(e) => setFile(e.target.files.length > 0 ? e.target.files[0] : null)}
          />
          {file && (
            <span className="file-meta">
              {file.name} — {formatBytes(file.size)}
            </span>
          )}
        </label>

        <button type="submit" className="btn-primary" disabled={!canImport}>
          {loading ? 'Encodage en cours...' : 'Importer un fichier'}
        </button>
      </form>

      {error && <div className="banner banner-error">{error}</div>}

      <div className="stored-files">
        <div className="stored-heading">
          <h3>Fichiers ADN stockés en base</h3>
          <button
            type="button"
            className="stored-sort-button"
            aria-label={`Tri actuel : ${sortOptions[sortIndex].label}. Cliquer pour changer le tri.`}
            title={`Tri : ${sortOptions[sortIndex].label}`}
            onClick={() => setSortIndex((index) => (index + 1) % sortOptions.length)}
          >
            <span aria-hidden="true">↕</span>
            <span>{sortOptions[sortIndex].label}</span>
          </button>
        </div>
        {stored.length === 0 ? (
          <p className="stored-empty">Aucun fichier pour l'instant : importez-en un ci-dessus.</p>
        ) : (
          <>
            {actionError && <div className="banner banner-error">{actionError}</div>}
            <ul className="stored-list">
              <li className="stored-header" aria-hidden="true">
                <span>Nom</span>
                <span>Taille</span>
                <span>Bases</span>
                <span>Date d'ajout</span>
                <span />
              </li>
              {sortedFiles.map((item) => (
                <li key={item.id} className={busyId === item.id ? 'stored-busy' : ''}>
                  {renamingId === item.id ? (
                    <form
                      className="rename-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        confirmRename(item);
                      }}
                    >
                      <input
                        className="rename-input"
                        value={renameValue}
                        autoFocus
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') cancelRename();
                        }}
                      />
                      <button type="submit" className="btn-secondary" disabled={busyId === item.id}>
                        Valider
                      </button>
                      <button type="button" className="btn-secondary" onClick={cancelRename}>
                        Annuler
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="stored-name" title={item.filename}>
                        <i
                          className={`bi ${getFileIcon(item.filename)} file-icon`}
                          aria-hidden="true"
                        />
                        <span>{item.filename}</span>
                      </span>
                      <span className="stored-cell">{formatBytes(item.byte_size)}</span>
                      <span className="stored-cell">{formatSizeBases(item.base_count)}</span>
                      <span className="stored-cell">{formatDate(item.created_at)}</span>
                      <div className="stored-actions">
                        <button
                          type="button"
                          className="kebab-button"
                          aria-label={`Actions pour ${item.filename}`}
                          aria-expanded={openMenuId === item.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(openMenuId === item.id ? null : item.id);
                          }}
                        >
                          ⋮
                        </button>
                        {openMenuId === item.id && (
                          <div className="kebab-menu" onClick={(e) => e.stopPropagation()}>
                            <a
                              className="kebab-item"
                              href={dnaFileDownloadUrl(item.id)}
                              download
                              onClick={() => setOpenMenuId(null)}
                            >
                              Télécharger
                            </a>
                            <button
                              type="button"
                              className="kebab-item"
                              onClick={() => startRename(item)}
                            >
                              Renommer
                            </button>
                            <button
                              type="button"
                              className="kebab-item kebab-danger"
                              disabled={busyId === item.id}
                              onClick={() => confirmDelete(item)}
                            >
                              Supprimer
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
