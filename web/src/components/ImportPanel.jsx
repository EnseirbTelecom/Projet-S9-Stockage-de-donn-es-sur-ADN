import { useEffect, useState } from 'react';
import {
  importDnaFile,
  fetchDnaFiles,
  downloadDnaFile,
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

function getFileExtension(filename) {
  const dotIndex = filename.lastIndexOf('.');
  return dotIndex >= 0 && dotIndex < filename.length - 1
    ? filename.slice(dotIndex + 1).toLowerCase()
    : '';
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
    database : 'bi-database',
    filter : 'bi-filter',
    flask : 'bi-flask'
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

export default function ImportPanel({ chainSettings = {} }) {
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stored, setStored] = useState([]);
  const [sortIndex, setSortIndex] = useState(0);
  const [fileTypeFilter, setFileTypeFilter] = useState('all');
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

  useEffect(() => {
    if (
      fileTypeFilter !== 'all'
      && !stored.some((item) => getFileExtension(item.filename) === fileTypeFilter)
    ) {
      setFileTypeFilter('all');
    }
  }, [fileTypeFilter, stored]);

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

  const downloadFile = async (item) => {
    setOpenMenuId(null);
    setBusyId(item.id);
    setActionError(null);
    try {
      const blob = await downloadDnaFile(item.id, chainSettings);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = item.filename.replace(/[\\/]/g, '_');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (e) {
      setActionError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const canImport = file && !loading;
  const sortedFiles = [...stored].sort(sortOptions[sortIndex].compare);
  const fileTypes = [...new Set(stored.map((item) => getFileExtension(item.filename)))].sort();
  const activeFileType = fileTypeFilter === 'all' || fileTypes.includes(fileTypeFilter)
    ? fileTypeFilter
    : 'all';
  const visibleFiles = sortedFiles.filter(
    (item) => activeFileType === 'all' || getFileExtension(item.filename) === activeFileType,
  );

  const submit = async (event) => {
    event.preventDefault();
    if (!canImport) return;

    setLoading(true);
    setError(null);
    try {
      await importDnaFile(file, {
        encoder: chainSettings.encoder || 'gray',
        protection: chainSettings.protection === 'none'
          ? ''
          : chainSettings.protection || 'bcjr_ldpc',
        protectionParameters: chainSettings.protectionParameters,
        seed: chainSettings.seed,
      });
      refreshStored();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="card import-panel">
      <form className="import-form" onSubmit={submit}>
        <div className="import-toolbar">
          <div className="import-copy">
            <h1>Mes fichiers</h1>
          </div>
          <button type="submit" className="btn-primary" disabled={!canImport}>
            {loading ? 'Encodage en cours...' : 'Importer un fichier'}
          </button>
        </div>

        <label
          className={`file-drop-zone${isDragging ? ' file-drop-zone-active' : ''}`}
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            event.preventDefault();
            if (!event.currentTarget.contains(event.relatedTarget)) {
              setIsDragging(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            const droppedFile = event.dataTransfer.files[0];
            if (droppedFile) setFile(droppedFile);
          }}
        >
          <input
            type="file"
            className="file-input-hidden"
            aria-label="Sélectionner un fichier à importer"
            onChange={(e) => setFile(e.target.files.length > 0 ? e.target.files[0] : null)}
          />
          <i className={`bi ${getFileIcon('upload')} file-drop-icon`} aria-hidden="true" />
          <span>Déposer vos fichiers ou <span className="file-drop-select">sélectionner un fichier à importer</span></span>
          <span className="file-drop-hint">Un fichier à la fois · 512 Ko maximum</span>
          {file && (
            <span className="file-meta">
              {file.name} — {formatBytes(file.size)}
            </span>
          )}
        </label>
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
        <label className="stored-filter">
          <span>Type de fichier</span>
          <span className="stored-filter-control">
            <i className={`bi ${getFileIcon('filter')}`} aria-hidden="true" />
            <select
              value={activeFileType}
              onChange={(event) => setFileTypeFilter(event.target.value)}
            >
              <option value="all">Tous les types</option>
              {fileTypes.map((type) => (
                <option key={type || 'no-extension'} value={type}>
                  {type ? type.toUpperCase() : 'Sans extension'}
                </option>
              ))}
            </select>
          </span>
        </label>
        {stored.length === 0 ? (
          <p className="stored-empty">Aucun fichier pour l'instant : importez-en un ci-dessus.</p>
        ) : (
          <>
            {actionError && <div className="banner banner-error">{actionError}</div>}
            {visibleFiles.length === 0 ? (
              <p className="stored-empty">Aucun fichier pour ce type.</p>
            ) : (
              <ul className="stored-list">
                <li className="stored-header" aria-hidden="true">
                  <span>Nom</span>
                  <span>Taille</span>
                  <span>Bases</span>
                  <span>Date d'ajout</span>
                  <span />
                </li>
                {visibleFiles.map((item) => (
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
                              <button
                                type="button"
                                className="kebab-item"
                                disabled={busyId === item.id}
                                onClick={() => downloadFile(item)}
                              >
                                Télécharger
                              </button>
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
            )}
          </>
        )}
      </div>
    </section>
  );
}
